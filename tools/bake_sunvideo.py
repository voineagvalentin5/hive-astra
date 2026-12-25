"""Build the looping Sun footage for the VR "Above the Sun" view from one day of NASA/SDO 2048 px browse stills.
Usage: python3 tools/bake_sunvideo.py 2026-12-23 0304 0171 [--crf 27] [--work DIR]                     (needs ffmpeg with libx264)
       python3 tools/bake_sunvideo.py 2026-07-04 0193 --flares 0131 --name storm --crf 23 [--work DIR]  a day with big flares (also needs numpy and h5py)
Each clip is one real day, sped up. In-between frames are interpolated for smooth motion and the last second fades into the first so it loops.
Output: v4/video/sun_<code or name>.mp4, a still .webp, and an entry in sun.json with the date and the solar-limb radius as a fraction of the frame width.
--flares CODE lays the brightest parts of a second kind of light over the first, in white: 0131 sees 10-million-degree gas, which is where flares show best. It also writes
  sun_<name>_day.mp4 and .webp   the whole day at half the speed and 1080 px, for the replay on the page (storm.js)
  sun_<name>.json                the time of every still, that day's M and X flares with their places on the Sun (this site's record of NOAA's events, NOAA's region reports), and the X-rays GOES measured"""
import concurrent.futures as cf, datetime as dt, io, json, math, os, re, subprocess, sys, time, urllib.request
BASE = 'https://sdo.gsfc.nasa.gov/assets/img/browse/'; HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', 'v4', 'video')
XRAY = 'https://data.ngdc.noaa.gov/platforms/solar-space-observing-satellites/goes/goes{}/l2/data/xrsf-l2-avg1m_science/'
CROP, TIGHT = 1904, 1872   # px kept from the middle of each 2048 px still: cuts off the printed caption (on the page also the last trace of it)
FADE = 1.0                 # seconds
def get(url, tries=4):
    for i in range(tries):
        try: return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'sun-footage-bake/1.0'}), timeout=40).read()
        except Exception:
            if i == tries - 1: raise
            time.sleep(2 ** i)
def limb(day, crop):
    # solar radius 959.63 arcsec at 1 AU, corrected for Earth's distance that day; AIA pixels are 0.6 arcsec on 4096 px frames
    n = day.timetuple().tm_yday; r_au = 1 - 0.01672 * math.cos(2 * math.pi * (n - 4) / 365.256); return round(959.63 / r_au / 0.6 / 4096 * 2048 / crop, 4)
def ff(*a): subprocess.run(['ffmpeg', '-v', 'error', '-y', *a], check=True)
def stills(day, code, page, work):
    d = os.path.join(work, f'{day}_{code}'); os.makedirs(d, exist_ok=True); names = sorted(set(re.findall(r'href="(\d{8}_\d{6}_2048_' + code + r'\.jpg)"', page)))
    def one(n):
        f = os.path.join(d, n)
        if not os.path.exists(f): b = get(BASE + day.strftime('%Y/%m/%d/') + n); open(f + '.part', 'wb').write(b); os.replace(f + '.part', f)
    with cf.ThreadPoolExecutor(5) as ex: list(ex.map(one, names))
    return d, names
def playlist(d, names, f): f = os.path.join(d, f); open(f, 'w').write(''.join(f"file '{n}'\nduration 0.1\n" for n in names + names[-1:])); return f       # the last one twice, or its time is lost
def smooth(d, names, cut, fps):
    """In-between frames, one piece per processor core, each with a little overlap so that the pieces join without a seam."""
    n, P, k = len(names), max(os.cpu_count() or 1, 1), fps // 10; edge = [round(i * n / P) for i in range(P + 1)]; out = os.path.join(d, f'mid{fps}.mp4')
    if os.path.exists(out): return out
    def part(i):
        a, b = edge[i], edge[i + 1]; lo, hi = max(a - 3, 0), min(b + 3, n); f = os.path.join(d, f'mid{fps}_{i}.mp4'); tail = names[-1:] * (3 * (b == n))
        ff('-f', 'concat', '-i', playlist(d, names[lo:hi] + tail, f'list{fps}_{i}.txt'), '-vf', f'{cut},fps=10,minterpolate=fps={fps}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir,trim=start={(a - lo) / 10 - .001:.3f},setpts=PTS-STARTPTS',
           '-frames:v', str((b - a) * k), '-c:v', 'libx264', '-crf', '12', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', f); return f
    with cf.ThreadPoolExecutor(P) as ex: parts = list(ex.map(part, range(P)))
    j = os.path.join(d, 'parts.txt'); open(j, 'w').write(''.join(f"file '{os.path.basename(p)}'\n" for p in parts)); ff('-f', 'concat', '-i', j, '-c', 'copy', out); return out
def flare_list(day):
    """[minute, class, region, latitude, longitude west at 00:00] of that day's M and X flares. The last three are None if NOAA named no region."""
    sys.path.insert(0, HERE); import flare_model as F
    t = int(F.day(str(day))); spots = {}
    for k in (1, 0):       # a region that appeared during the day is only in the next morning's report
        e = day + dt.timedelta(k); r = F.read_report(get('https://www.ngdc.noaa.gov/stp/space-weather/swpc-products/daily_reports/solar_region_summaries/' + e.strftime('%Y/%m/%Y%m%dSRS.txt')).decode('latin-1')) or {}
        spots.update({n: (n, v[0], round(v[1] - F.SPIN * k, 1)) for n, v in r.items()})
    size = lambda v: ('X%.1f' % (v / 100)) if v >= 100 else 'M%.1f' % (v / 10)
    return [[round((p - t) * 1440), size(v), *spots.get(int(n), (None,) * 3)] for p, v, n in json.load(open(os.path.join(HERE, '..', 'data', 'flare', 'events.json'))) if t <= p < t + 1 and v >= 10]
def xrays(day):
    """What GOES measured (0.1 to 0.8 nm), as 100 x log10 of the flux in units of 1e-6 W/m2 (0 = C1, 100 = M1, 200 = X1): the highest minute of every two."""
    import h5py, numpy as np
    for g in range(19, 15, -1):
        try: u = XRAY.format(g) + day.strftime('%Y/%m/'); n = sorted(re.findall(r'href="(sci_xrsf-l2-avg1m_g\d\d_d' + day.strftime('%Y%m%d') + r'_v[\d-]+\.nc)"', get(u, 1).decode('latin-1')))
        except Exception: continue
        if n: h = h5py.File(io.BytesIO(get(u + n[-1])), 'r'); b = np.where(h['xrsb_flag'][:] == 0, h['xrsb_flux'][:].astype(float), 0).reshape(-1, 2).max(1); return f'GOES-{g}', [round(100 * math.log10(v / 1e-6)) if v > 1e-9 else None for v in b]
    raise SystemExit('No GOES X-ray file for ' + str(day))
def main():
    a = sys.argv[1:]; opt = lambda k, d=None: a.pop(a.index(k) + 1) if k in a else d
    work, extra, name, crf = opt('--work', '/tmp/sunvideo'), opt('--flares'), opt('--name'), opt('--crf', '27'); a = [x for x in a if not x.startswith('--')]
    day = dt.date.fromisoformat(a[0]); page = get(BASE + day.strftime('%Y/%m/%d/')).decode('latin-1'); os.makedirs(OUT, exist_ok=True); mf = os.path.join(OUT, 'sun.json')
    sec = lambda n: int(n[9:11]) * 3600 + int(n[11:13]) * 60 + int(n[13:15]); t = lambda n: f'{n[:4]}-{n[4:6]}-{n[6:8]}T{n[9:11]}:{n[11:13]}Z'; enc = ('-c:v', 'libx264', '-preset', 'slow', '-movflags', '+faststart', '-an')
    for code in a[1:]:
        d, names = stills(day, code, page, work); key = name or code; out = os.path.join(OUT, f'sun_{key}'); n = len(names); L = n / 10; big = f'crop={CROP}:{CROP}'; src = ['-i', smooth(d, names, big, 30)]; pic = '[0]'
        if extra:          # for every still the nearest one in the second light; its bright parts, turned white, are added on top
            d2, n2 = stills(day, extra, page, work); near = [min(n2, key=lambda q: abs(sec(q) - sec(n))) for n in names]; near = playlist(d2, near + near[-1:] * 3, 'near.txt')
            over = lambda cut, fps: f"[1]{cut},fps=10,format=gray,lut=y='clip((val-150)*2.6,0,255)',minterpolate=fps={fps}:mi_mode=blend,format=gbrp,lutrgb=r='val*0.86':g='val*0.95':b=val[f];[0]format=gbrp[p];[p][f]blend=all_mode=screen:shortest=1,format=yuv420p[q];[q]"
            src += ['-f', 'concat', '-i', near]; pic = over(big, 30); small = f'crop={TIGHT}:{TIGHT},scale=1080:1080:flags=lanczos'
            ff('-i', smooth(d, names, small, 60), '-f', 'concat', '-i', near, '-filter_complex', f'{over(small, 60)}setpts=2*PTS,fps=30', *enc, '-crf', '25', '-g', '30', out + '_day.mp4')     # a full picture every second, so that jumping about is quick
        ff(*src, '-filter_complex', f'{pic}split[a][b];[a]trim={FADE}:{L:.3f},setpts=PTS-STARTPTS[m];[b]trim=0:{FADE},setpts=PTS-STARTPTS[h];[m][h]xfade=transition=fade:duration={FADE}:offset={L - 2 * FADE:.3f},format=yuv420p', *enc, '-crf', crf, out + '.mp4')
        ff('-i', out + '.mp4', '-frames:v', '1', '-vf', 'scale=1024:1024', '-quality', '80', out + '.webp')
        if extra:
            flares, (sat, x) = flare_list(day), xrays(day); top = max(flares, key=lambda f: (f[1][0], float(f[1][1:]))); at = next((i for i, n in enumerate(names) if sec(n) / 60 >= top[0]), 0)       # the page's still: just after the biggest flare
            ff('-ss', f'{at / 5 + .1:.2f}', '-i', out + '_day.mp4', '-frames:v', '1', '-quality', '82', out + '_day.webp')
            json.dump(dict(day=str(day), light=[code, extra], radius=limb(day, TIGHT), rate=5, still=round(at / 5 + .1, 2), minutes=[round(sec(n) / 60) for n in names], flares=flares, sat=sat, xray=x), open(out + '.json', 'w'), separators=(',', ':'))
        man = json.load(open(mf)) if os.path.exists(mf) else {'source': 'NASA/SDO and the AIA, EVE, and HMI science teams', 'clips': {}}      # read late: another run may have finished meanwhile
        man['clips'][key] = {'from': t(names[0]), 'to': t(names[-1]), 'stills': n, 'radius': limb(day, CROP), 'bytes': os.path.getsize(out + '.mp4')}; print(key, man['clips'][key], flush=True); json.dump(man, open(mf, 'w'), indent=1)
if __name__ == '__main__': main()

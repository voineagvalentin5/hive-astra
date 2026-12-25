"""Build a small looping AIA 171 Å clip for the Flare chances card.
Usage: python3 tools/bake_sunclip.py [YYYY-MM-DD] [--out DIR]
Needs ffmpeg with libx264. Downloads NASA/SDO 512 px browse stills (public domain),
interpolates in-between frames for a smooth loop, and writes a phone-sized MP4 plus a still.
The daily workflow publishes the result to the `footage` branch so main is not filled with video history.
If the bake fails, the previous clip stays."""
import concurrent.futures as cf, datetime as dt, json, math, os, re, subprocess, sys, time, urllib.request

BASE = 'https://sdo.gsfc.nasa.gov/assets/img/browse/'
CODE = '0171'
UA = {'User-Agent': 'HiveAstra-sunclip/1.0 (codex-hive.com)'}

def get(url, tries=4):
    for i in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40).read()
        except Exception:
            if i == tries - 1:
                raise
            time.sleep(2 ** i)

def limb():
    # AIA 0.6 arcsec/px on 4096 px frames; 512 browse is 1/8 of that. Radius as a fraction of frame width.
    return 0.3905

def stamp(name):
    return f'{name[:4]}-{name[4:6]}-{name[6:8]}T{name[9:11]}:{name[11:13]}:{name[13:15]}Z'

def bake(day, out):
    url = BASE + day.strftime('%Y/%m/%d/')
    page = get(url).decode('latin-1')
    names = sorted(set(re.findall(r'href="(\d{8}_\d{6}_512_' + CODE + r'\.jpg)"', page)))
    if len(names) < 24:
        raise SystemExit(f'only {len(names)} stills for {day}, keeping the previous clip')
    work = os.path.join('/tmp', f'sunclip-{day}')
    os.makedirs(work, exist_ok=True)
    os.makedirs(out, exist_ok=True)

    def one(n):
        f = os.path.join(work, n)
        if os.path.exists(f) and os.path.getsize(f) > 1000:
            return
        b = get(url + n)
        open(f + '.part', 'wb').write(b)
        os.replace(f + '.part', f)

    with cf.ThreadPoolExecutor(6) as ex:
        list(ex.map(one, names))
    lst = os.path.join(work, 'list.txt')
    open(lst, 'w').write(''.join(f"file '{os.path.join(work, n)}'\nduration 0.08\n" for n in names))
    mid = os.path.join(work, 'mid.mp4')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst,
                    '-vf', 'fps=12,minterpolate=fps=24:mi_mode=mci:mc_mode=aobmc:me_mode=bidir,scale=512:512:flags=lanczos',
                    '-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', mid], check=True)
    L = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mid]))
    fade = 0.6
    dest = os.path.join(out, 'sun_0171.mp4')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', mid, '-filter_complex',
                    f'[0]split[a][b];[a]trim={fade}:{L:.3f},setpts=PTS-STARTPTS[m];[b]trim=0:{fade},setpts=PTS-STARTPTS[h];'
                    f'[m][h]xfade=transition=fade:duration={fade}:offset={L - 2 * fade:.3f},format=yuv420p',
                    '-c:v', 'libx264', '-crf', '28', '-preset', 'slow', '-movflags', '+faststart', '-an', dest], check=True)
    still = os.path.join(out, 'sun_0171.webp')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', dest, '-frames:v', '1', '-vf', 'scale=512:512', '-quality', '78', still], check=True)
    man = {
        'source': 'NASA/SDO and the AIA, EVE, and HMI science teams',
        'code': CODE,
        'from': stamp(names[0]),
        'to': stamp(names[-1]),
        'stills': len(names),
        'radius': limb(),
        'width': 512,
        'bytes': os.path.getsize(dest),
        'smoothed': True,
        'note': 'One real day of AIA 171 Å stills, sped up. In-between frames are smoothed so the loop looks continuous.'
    }
    json.dump(man, open(os.path.join(out, 'sun.json'), 'w'), indent=1)
    print(json.dumps(man), flush=True)
    return man

def latest_day():
    now = dt.datetime.now(dt.timezone.utc).date()
    for back in (1, 2, 0):
        day = now - dt.timedelta(days=back)
        try:
            page = get(BASE + day.strftime('%Y/%m/%d/')).decode('latin-1')
        except Exception:
            continue
        names = re.findall(r'href="(\d{8}_\d{6}_512_' + CODE + r'\.jpg)"', page)
        if len(set(names)) >= 24:
            return day
    raise SystemExit('no complete SDO day found')

def main():
    a = sys.argv[1:]
    out = a.pop(a.index('--out') + 1) if '--out' in a else os.path.join(os.path.dirname(__file__), '..', 'data', 'sunclip')
    a = [x for x in a if x != '--out']
    day = dt.date.fromisoformat(a[0]) if a else latest_day()
    bake(day, os.path.abspath(out))

if __name__ == '__main__':
    main()

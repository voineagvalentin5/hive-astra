"""Build the looping Sun footage for the VR "Above the Sun" view from one day of NASA/SDO 2048 px browse stills.
Usage: python3 tools/bake_sunvideo.py 2026-12-23 0304 0171 [--work DIR]   (needs ffmpeg with libx264)
Each clip is one real day, sped up. In-between frames are interpolated for smooth motion and the last second fades into the first so it loops.
Output: v4/video/sun_<code>.mp4, a still sun_<code>.webp, and sun.json with the date and the solar-limb radius as a fraction of the frame width."""
import concurrent.futures as cf, datetime as dt, json, math, os, re, subprocess, sys, time, urllib.request
BASE = 'https://sdo.gsfc.nasa.gov/assets/img/browse/'; OUT = os.path.join(os.path.dirname(__file__), '..', 'v4', 'video')
CROP = 1904            # px kept from the middle of each 2048 px still: cuts off the printed caption
def get(url, tries=4):
    for i in range(tries):
        try: return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'sun-footage-bake/1.0'}), timeout=40).read()
        except Exception:
            if i == tries - 1: raise
            time.sleep(2 ** i)
def limb(day):
    # solar radius 959.63 arcsec at 1 AU, corrected for Earth's distance that day; AIA pixels are 0.6 arcsec on 4096 px frames
    n = day.timetuple().tm_yday; r_au = 1 - 0.01672 * math.cos(2 * math.pi * (n - 4) / 365.256); return 959.63 / r_au / 0.6 / 4096 * 2048 / CROP
def main():
    a = sys.argv[1:]; work = a.pop(a.index('--work') + 1) if '--work' in a else '/tmp/sunvideo'; a = [x for x in a if x != '--work']
    day = dt.date.fromisoformat(a[0]); url = BASE + day.strftime('%Y/%m/%d/'); page = get(url).decode('latin-1'); os.makedirs(OUT, exist_ok=True)
    mf = os.path.join(OUT, 'sun.json'); man = json.load(open(mf)) if os.path.exists(mf) else {'source': 'NASA/SDO and the AIA, EVE, and HMI science teams', 'clips': {}}
    for code in a[1:]:
        d = os.path.join(work, f'{day}_{code}'); os.makedirs(d, exist_ok=True); names = sorted(set(re.findall(r'href="(\d{8}_\d{6}_2048_' + code + r'\.jpg)"', page)))
        def one(n):
            f = os.path.join(d, n)
            if not os.path.exists(f): b = get(url + n); open(f + '.part', 'wb').write(b); os.replace(f + '.part', f)
        with cf.ThreadPoolExecutor(5) as ex: list(ex.map(one, names))
        lst = os.path.join(d, 'list.txt'); open(lst, 'w').write(''.join(f"file '{n}'\nduration 0.1\n" for n in names)); total = len(names) / 10
        mid, out = os.path.join(d, 'mid.mp4'), os.path.join(OUT, f'sun_{code}.mp4')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-i', lst, '-vf', f'crop={CROP}:{CROP},fps=10,minterpolate=fps=30:mi_mode=mci:mc_mode=aobmc:me_mode=bidir', '-c:v', 'libx264', '-crf', '14', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', mid], check=True)
        L = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mid])); fade = 1.0
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', mid, '-filter_complex', f'[0]split[a][b];[a]trim={fade}:{L:.3f},setpts=PTS-STARTPTS[m];[b]trim=0:{fade},setpts=PTS-STARTPTS[h];[m][h]xfade=transition=fade:duration={fade}:offset={L - 2 * fade:.3f},format=yuv420p', '-c:v', 'libx264', '-crf', '27', '-preset', 'slow', '-movflags', '+faststart', '-an', out], check=True)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', out, '-frames:v', '1', '-vf', 'scale=1024:1024', '-quality', '80', out[:-4] + '.webp'], check=True)
        t = lambda n: f'{n[:4]}-{n[4:6]}-{n[6:8]}T{n[9:11]}:{n[11:13]}Z'
        if os.path.exists(mf): man = json.load(open(mf))   # another run may have finished meanwhile
        man['clips'][code] = {'from': t(names[0]), 'to': t(names[-1]), 'stills': len(names), 'radius': round(limb(day), 4), 'bytes': os.path.getsize(out)}; print(code, man['clips'][code], flush=True)
        json.dump(man, open(mf, 'w'), indent=1)
if __name__ == '__main__': main()

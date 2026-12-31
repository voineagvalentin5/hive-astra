"""Build a small looping AIA 171 Å clip for the Flare chances card.
Usage: python3 tools/bake_sunclip.py [YYYY-MM-DD] [--out DIR] [--stills DIR]
Needs ffmpeg with libx264. Downloads NASA/SDO 2048 px browse stills (public domain),
the same source as the VR Sun footage, then scales them down for a phone.
The clock uses the fireworks replay rule: each still keeps its own time, the film
runs at a fixed number of stills a second, and the published clip starts after the
loop fade, so video time t is read at source time t + fade.
The daily workflow publishes the result to the `footage` branch so main is not filled with video history.
If the bake fails, the previous clip stays."""
import concurrent.futures as cf, datetime as dt, json, os, re, subprocess, sys, time, urllib.request

BASE = 'https://sdo.gsfc.nasa.gov/assets/img/browse/'
CODE = '0171'
UA = {'User-Agent': 'HiveAstra-sunclip/1.0 (codex-hive.com)'}
FADE = 1.0          # seconds, same loop fade as tools/bake_sunvideo.py
RATE = 10           # stills per second of the source timeline, before the fade trim
FPS = 24
OUT_W = 512         # phone frame; source stills are 2048 px

def get(url, tries=4):
    for i in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read()
        except Exception:
            if i == tries - 1:
                raise
            time.sleep(2 ** i)

def stamp(name):
    return f'{name[:4]}-{name[4:6]}-{name[6:8]}T{name[9:11]}:{name[11:13]}:{name[13:15]}Z'

def minute_of(name):
    """Minute of the UTC day, kept fractional so a still at 01:26:58 is not rounded onto the next minute."""
    return int(name[9:11]) * 60 + int(name[11:13]) + int(name[13:15]) / 60

def limb_radius(day):
    """Solar radius as a fraction of the full frame. Same geometry as tools/bake_sunvideo.py, without the caption crop."""
    import math
    n = day.timetuple().tm_yday
    r_au = 1 - 0.01672 * math.cos(2 * math.pi * (n - 4) / 365.256)
    return round(959.63 / r_au / 0.6 / 4096, 4)

def bake(day, out, stills_dir=None):
    url = BASE + day.strftime('%Y/%m/%d/')
    work = stills_dir or os.path.join('/tmp', f'sunclip-{day}-2048')
    os.makedirs(work, exist_ok=True)
    os.makedirs(out, exist_ok=True)
    if stills_dir:
        names = sorted(n for n in os.listdir(work) if n.endswith('_2048_' + CODE + '.jpg') or n.endswith('_512_' + CODE + '.jpg'))
    else:
        page = get(url).decode('latin-1')
        names = sorted(set(re.findall(r'href="(\d{8}_\d{6}_2048_' + CODE + r'\.jpg)"', page)))
        def one(n):
            f = os.path.join(work, n)
            if os.path.exists(f) and os.path.getsize(f) > 1000:
                return
            b = get(url + n)
            open(f + '.part', 'wb').write(b)
            os.replace(f + '.part', f)
        with cf.ThreadPoolExecutor(5) as ex:
            list(ex.map(one, names))
    if len(names) < 24:
        raise SystemExit(f'only {len(names)} stills for {day}, keeping the previous clip')
    # Same playlist rule as the VR bake: each still lasts 0.1 s, and the last still is listed twice so its time is not lost.
    lst = os.path.join(work, 'list.txt')
    open(lst, 'w').write(''.join(f"file '{os.path.join(work, n)}'\nduration {1 / RATE}\n" for n in names + names[-1:]))
    mid = os.path.join(work, 'mid.mp4')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst,
                    '-vf', f'scale={OUT_W}:{OUT_W}:flags=lanczos,fps={RATE},minterpolate=fps={FPS}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir',
                    '-c:v', 'libx264', '-crf', '16', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', mid], check=True)
    L = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mid]))
    dest = os.path.join(out, 'sun_0171.mp4')
    # Trim the opening fade and blend the end into the start, matching bake_sunvideo.py.
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', mid, '-filter_complex',
                    f'[0]split[a][b];[a]trim={FADE}:{L:.3f},setpts=PTS-STARTPTS[m];[b]trim=0:{FADE},setpts=PTS-STARTPTS[h];'
                    f'[m][h]xfade=transition=fade:duration={FADE}:offset={L - 2 * FADE:.3f},format=yuv420p',
                    '-c:v', 'libx264', '-crf', '27', '-preset', 'slow', '-movflags', '+faststart', '-an', dest], check=True)
    still = os.path.join(out, 'sun_0171.webp')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', dest, '-frames:v', '1', '-vf', f'scale={OUT_W}:{OUT_W}', '-quality', '78', still], check=True)
    out_dur = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', dest]))
    minutes = [round(minute_of(n), 4) for n in names]
    gaps = [minutes[i] - minutes[i - 1] for i in range(1, len(minutes))]
    man = {
        'source': 'NASA/SDO and the AIA, EVE, and HMI science teams',
        'code': CODE,
        'day': day.isoformat(),
        'from': stamp(names[0]),
        'to': stamp(names[-1]),
        'stills': len(names),
        'minutes': minutes,
        'rate': RATE,
        'fade': FADE,
        'radius': limb_radius(day),
        'width': OUT_W,
        'sourceWidth': 2048 if names[0].endswith('_2048_' + CODE + '.jpg') else 512,
        'bytes': os.path.getsize(dest),
        'duration': round(out_dur, 3),
        'fps': FPS,
        'stillGapMin': round(sorted(gaps)[len(gaps) // 2], 2),
        'smoothed': True,
        'note': 'One real day of AIA 171 Å stills, from the 2048 px browse images and scaled down for a phone. Each still keeps its own time. The published clip starts after the one-second loop fade, the same clock rule as the fireworks replay. In-between frames are smoothed.'
    }
    json.dump(man, open(os.path.join(out, 'sun.json'), 'w'), indent=1)
    print(json.dumps({k: man[k] for k in man if k != 'minutes'}), 'minutes', len(minutes), flush=True)
    return man

def latest_day():
    now = dt.datetime.now(dt.timezone.utc).date()
    for back in (1, 2, 0):
        day = now - dt.timedelta(days=back)
        try:
            page = get(BASE + day.strftime('%Y/%m/%d/')).decode('latin-1')
        except Exception:
            continue
        names = re.findall(r'href="(\d{8}_\d{6}_2048_' + CODE + r'\.jpg)"', page)
        if len(set(names)) >= 24:
            return day
    raise SystemExit('no complete SDO day found')

def main():
    a = sys.argv[1:]
    out = a.pop(a.index('--out') + 1) if '--out' in a else os.path.join(os.path.dirname(__file__), '..', 'data', 'sunclip')
    stills = a.pop(a.index('--stills') + 1) if '--stills' in a else None
    a = [x for x in a if x not in ('--out', '--stills')]
    day = dt.date.fromisoformat(a[0]) if a else latest_day()
    bake(day, os.path.abspath(out), stills)

if __name__ == '__main__':
    main()

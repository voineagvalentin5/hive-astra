#!/usr/bin/env python3
"""Cache the latest NASA SDO 512 px browse images same-origin (data/sdo/) so the 3D Sun can use them as a texture
(sdo.gsfc.nasa.gov sends no CORS headers) and so each image has an exact observation time (from the browse file name).
Source: https://sdo.gsfc.nasa.gov/assets/img/browse/YYYY/MM/DD/ (public domain; NASA/SDO and the AIA, EVE and HMI science teams).
Run by .github/workflows/sdo-cache.yml (every 6 h, like the EPIC cache). If anything fails the previous files stay and the page falls back
to the live image or a dash; nothing is invented."""
import datetime as dt, io, json, os, re, sys, urllib.request
from PIL import Image
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'sdo')
CODES = ['HMIIC', 'HMIB', '1700', '1600', '0304', '0171', '0193', '0211', '0335', '0094', '0131', '211193171']
BASE = 'https://sdo.gsfc.nasa.gov/assets/img/browse/'
def get(u, binary=False):
    r = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'HiveAstra-bake/1.0 (codex-hive.com)'}), timeout=40).read()
    return r if binary else r.decode('latin-1')
def latest(code, now):
    for back in (0, 1):
        d = now - dt.timedelta(days=back); url = BASE + d.strftime('%Y/%m/%d/')
        try: names = re.findall(r'href="(\d{8}_\d{6}_512_' + code + r'\.jpg)"', get(url))
        except Exception: continue
        if names: return url + sorted(names)[-1], sorted(names)[-1]
    return None, None
def disk_radius(code):
    # solar-limb radius as a fraction of the image width, from the instrument plate scales (AIA 0.6 arcsec/px and HMI 0.5 arcsec/px on 4096 px frames,
    # solar radius ~959.6 arcsec at 1 AU). Used to map the disk onto the 3D Sun.
    return 0.469 if code.startswith('HMI') else 0.3905
def main():
    os.makedirs(ROOT, exist_ok=True); now = dt.datetime.now(dt.timezone.utc); man = {'generated': now.strftime('%Y-%m-%dT%H:%M:%SZ'), 'source': 'NASA/SDO browse images', 'filters': {}}
    try: old = json.load(open(os.path.join(ROOT, 'manifest.json'))).get('filters', {})
    except Exception: old = {}
    for c in CODES:
        try:
            url, name = latest(c, now)
            if not url: raise RuntimeError('no file')
            m = re.match(r'(\d{4})(\d\d)(\d\d)_(\d\d)(\d\d)(\d\d)_', name); obs = '%s-%s-%sT%s:%s:%sZ' % m.groups()
            if c in old and old[c].get('obs') == obs and old[c].get('radius') == disk_radius(c) and os.path.exists(os.path.join(ROOT, old[c]['file'])): man['filters'][c] = old[c]; continue
            im = Image.open(io.BytesIO(get(url, True))).convert('RGB'); f = c + '.webp'; im.save(os.path.join(ROOT, f), 'WEBP', quality=72, method=6)
            man['filters'][c] = {'file': f, 'obs': obs, 'source': url, 'radius': disk_radius(c)}
        except Exception as e:
            print('skip', c, e, file=sys.stderr)
            if c in old: man['filters'][c] = old[c]
    json.dump(man, open(os.path.join(ROOT, 'manifest.json'), 'w'), indent=1); print(json.dumps({k: v['obs'] for k, v in man['filters'].items()}))
main()

"""The sums behind "Flare chances today": what the forecast looks at, and how that becomes a chance. Used by the training script and the daily job alike. Needs only numpy.

Two steps, both plain logistic regression (a weighted sum turned into a percentage):
  1. every sunspot region facing us gets its own chance, from NOAA's daily Solar Region Summary (size, spots, McIntosh shape, magnetic type, position, growth) and the
     flares that region has already made;
  2. the whole Sun gets its chance from those regions, the Sun's X-ray glow, and how many flares there were, how strong and how recent.
Everything is known at 00:00 UTC of the day being forecast. "C" means C1 or bigger, "M" M1 or bigger, "X" X1 or bigger."""
import datetime as dt, json, re, urllib.request
import numpy as np

SWPC = 'https://services.swpc.noaa.gov/'
E0 = dt.datetime(1975, 1, 1)
SIZE = dict(A=.01, B=.1, C=1, M=10, X=100)
LEVELS = [('C', 1), ('M', 10), ('X', 100)]
TAU = np.array([.5, 1, 3, 9, 27, 81]); TR = TAU[:4]          # days of memory: whole Sun, one region
RESCALE = 16413                                              # 2019-12-09: before this NOAA listed flares at 0.7 of their true size
SPIN = 13.2                                                  # degrees a day, as seen from Earth
Zs, Ps, Cs = 'ABCDEFH', 'XRSAHK', 'XOIC'                     # McIntosh letters: group shape, largest spot, spots in between
days = lambda t: (t - E0).total_seconds() / 86400
day = lambda s: days(dt.datetime.fromisoformat(s[:19]))
date = lambda t: (E0 + dt.timedelta(float(t))).strftime('%Y-%m-%d')
get = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'flare-forecast'}), timeout=60).read()

# ---------- NOAA's Solar Region Summary ----------
SPOT = re.compile(r'^\s*(\d{3,5})\s+([NS])\s*(\d\d)([EW])\s*(\d\d|\*\*)\s+(\d{1,3}|\*+)\s+(\d{1,4})\s+([A-Za-z/-]{1,3})\s+(\d{1,2})\s+(\d{1,3})\s+([A-Za-z -]+?)\s*$')
BARE = re.compile(r'^\s*(\d{3,5})\s+([NS])\s*(\d\d)([EW])\s*(\d\d|\*\*)\s+(\d{1,3}|\*+)')
def read_report(text):
    """{region: (latitude, longitude west, area, length, spots, shape, magnetic type)}; regions without spots have area 0 and no shape. None if it is not a report."""
    m = re.search(r'^\s*I\.\s*REGIONS WITH SUNSPOTS(.*?)^\s*IA\.(.*?)(^\s*II\.|\Z)', text, re.S | re.M | re.I)
    if not m: return None
    at = lambda r: (int(r[3]) * (1 if r[2] == 'N' else -1), (99 if r[5] == '**' else int(r[5])) * (1 if r[4] == 'W' else -1)); out = {}
    for line in m[2].splitlines():
        r = BARE.match(line)
        if r: out[int(r[1]) % 10000] = (*at(r), 0, 0, 0, '', '')
    for line in m[1].splitlines():
        r = SPOT.match(line)
        if r: out[int(r[1]) % 10000] = (*at(r), int(r[7]), int(r[9]), int(r[10]), r[8].capitalize(), r[11].title())
    return out
def delta(mag): m = mag.upper(); return 4 if 'DELTA' in m else 3 if 'GAMMA' in m else 2 if 'BETA' in m else 1 if m else 0

# ---------- step 1: one region ----------
def region_features(t, n, reports, flares, now=None):
    """reports: {day: read_report()}. flares: this region's own, as rows of peak time and size. now: the last moment known, if earlier than t."""
    now = t if now is None else now; lat, lon, area, length, spots, shape, mag = reports[t][n]; p1 = reports.get(t - 1, {}).get(n); p3 = reports.get(t - 3, {}).get(n); f = flares[(flares[:, 0] < now) & (flares[:, 0] > now - 20)]
    w = np.exp(-(now - f[:, 0])[:, None] / TR) if len(f) else np.zeros((0, 4)); lg = np.log1p; z, p, c = (shape.upper().ljust(3, 'X') if shape else '???'); k = delta(mag)
    since = [np.log(min(max(now - max(f[f[:, 1] >= s, 0], default=-99), .02), 30)) for _, s in LEVELS[:2]]
    return [lg(area), lg(spots), length, lg(area) - lg(p1[2]) if p1 else 0, lg(area) - lg(p3[2]) if p3 else 0, lg(spots) - lg(p1[4]) if p1 else 0, p1 is None, abs(lon) / 90, lon / 90, lon >= 78, lon <= -75, abs(lat) / 40,
            *(q for _, s in LEVELS for q in lg((w * (f[:, 1:] >= s)).sum(0))), *lg((w * f[:, 1:]).sum(0)), *since,
            *(z == q for q in Zs), *(p == q for q in Ps[1:]), *(c == q for q in Cs[1:]), *(k == q for q in (1, 2, 3, 4))]
def by_region(a):
    o = {}
    for p, v, g in a[a[:, 2] >= 0]: o.setdefault(int(g), []).append((p, v))
    return {g: np.array(v) for g, v in o.items()}

# ---------- step 2: the whole Sun ----------
def flare_features(a, times):
    """a: rows of peak time (days since 1975), size (C1 = 1), region number or -1, in time order."""
    out = []; count = np.zeros((3, 6)); energy = np.zeros(6); t0 = a[0, 0]; last = [-1e3] * 3; regions = {}; i = 0
    for t in times:
        while i < len(a) and a[i, 0] < t:
            p, v, g = a[i]; k = np.exp(-(p - t0) / TAU); count *= k; energy *= k; t0 = p
            for j, (_, c) in enumerate(LEVELS):
                if v >= c: count[j] += 1; last[j] = p
            energy += v
            if g >= 0:
                if g in regions and p - regions[g][2] > 20: del regions[g]       # region numbers are reused after about 30 years
                q = regions.setdefault(g, [p, 0., p, 0.]); q[1] = q[1] * np.exp(-(p - q[2]) / 3) + np.log1p(v); q[3] = max(q[3] * np.exp(-(p - q[2]) / 9), np.log1p(v)); q[2] = p
            i += 1
        k = np.exp(-(t - t0) / TAU); act = [(q[1] * np.exp(-(t - q[2]) / 3), q[3] * np.exp(-(t - q[2]) / 9), t - q[0]) for q in regions.values() if t - q[2] < 6 and t - q[0] < 13.5]
        out.append([*np.log1p(count * k / TAU).ravel(), *np.log1p(energy * k / TAU), *[np.log(min(max(t - x, .01), 900)) for x in last], *max(act, default=(0, 0, 0)), len(act), sum(q[0] for q in act)])
        if len(regions) > 400: regions = {g: q for g, q in regions.items() if t - q[2] < 20}
    return np.array(out)
def glow_features(t, glow):
    """glow: {day: (background, average) X-ray flux of that day, W/m2}. Uses the latest full day before t."""
    k = next((t - i for i in range(1, 6) if t - i in glow), None)
    if k is None: return [np.nan] * 3
    b, m = glow[k]; return [np.log10(b), np.log10(m), np.log10(b) - np.log10(np.mean([glow[k - i][0] for i in range(3) if k - i in glow]))]
def disk_features(p):
    """p: chances of every region facing us (rows) for C, M, X."""
    lam = -np.log1p(-np.clip(np.reshape(p, (-1, 3)), 0, .995)); o = []
    for j in range(3): s = lam[:, j].sum(); o += [np.log(s + 1e-3), np.log(max(lam[:, j], default=0) + 1e-3), 1 - np.exp(-s)]
    return o

# ---------- chances ----------
def chance(weights, x): x = np.asarray(x, float); return np.array([1 / (1 + np.exp(-(x @ np.array(w['w']) + w['b']))) for w in weights]).T
def forecast(model, t, reports, a, glow):
    """Chances for the UTC day that starts at t: {region: [C, M, X]} and [[C, M, X] for this day, the next, the one after]."""
    f = by_region(a[a[:, 0] > t - 30]); none = np.zeros((0, 2)); names = sorted(reports[t]); p = chance(model['region'], [region_features(t, n, reports, f.get(n, none)) for n in names]) if names else np.zeros((0, 3))
    g = glow_features(t, glow); g = [m if q != q else q for q, m in zip(g, model['glow'])]; x = [*flare_features(a, [t])[0], *g, *disk_features(p)]
    return dict(zip(names, p.tolist())), [chance(w, x).tolist() for w in model['sun']]
def happened(a, times, c): e = a[a[:, 1] >= c, 0]; return (np.searchsorted(e, np.asarray(times) + 1) > np.searchsorted(e, times)).astype(float)

# ---------- live flares ----------
def recent(events=None):
    """NOAA's last 30 days of flares. Two satellites often report the same one, so peaks within 6 minutes count once."""
    out = []
    for e in json.loads(get(SWPC + 'json/edited_events.json')) if events is None else events:
        c = e.get('particulars1') or ''
        if e['type'] == 'XRA' and e['max_datetime'] and re.match(r'[ABCMX][\d.]+$', c): out.append((day(e['max_datetime']), SIZE[c[0]] * float(c[1:]), e['region'] % 10000 if e['region'] else -1))
    one = []
    for e in sorted(out):
        if one and e[0] - one[-1][0] < 6 / 1440: one[-1] = (one[-1][0], max(one[-1][1], e[1]), max(one[-1][2], e[2]))
        else: one.append(e)
    return np.array(one, float).reshape(-1, 3)

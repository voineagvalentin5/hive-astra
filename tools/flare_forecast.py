"""Chance of a solar flare in the next 24 hours, learned from the public GOES flare lists since 1975.

It looks only at flares that had already peaked: how many, how strong and how recent they were, and how busy the most active sunspot region is.
Trained on 1976-2009, tested on every day from 2010 on, which it never saw. It is an experiment, not an official warning: use NOAA SWPC for that.

  python tools/flare_forecast.py LISTS --test     score it on the unseen years
  python tools/flare_forecast.py LISTS            chances for the next 24 hours (adds NOAA's last 30 days of events)
  python tools/flare_forecast.py LISTS --noaa     compare with NOAA's own forecasts for the last 30 days

LISTS is a folder for the yearly lists; missing ones are downloaded. Needs numpy and scikit-learn.
Data: NASA GSFC / NOAA GOES X-ray event lists, NOAA SWPC. No measurements of the magnetic field are used."""
import datetime as dt, glob, json, os, re, sys, urllib.request
import warnings
import numpy as np
warnings.filterwarnings('ignore', category=FutureWarning)

LISTS = 'https://hesperia.gsfc.nasa.gov/goes/goes_event_listings/'
SWPC = 'https://services.swpc.noaa.gov/json/'
E0 = dt.datetime(1975, 1, 1)
SIZE = dict(A=.01, B=.1, C=1, M=10, X=100)
LEVELS = [('C1+', 1), ('M1+', 10), ('X1+', 100)]
TAU = np.array([.5, 1, 3, 9, 27, 81])                       # days of memory
ROW = re.compile(r'^\s*(\d{1,2}-[A-Z][a-z]{2}-\d{4}) (\d\d):(\d\d)\s+(\d\d):(\d\d)\s+\d\d:\d\d\s+([ABCMX])\s*([\d.]+)\s*(.*)$')
days = lambda t: (t - E0).total_seconds() / 86400
get = lambda u: urllib.request.urlopen(u, timeout=60).read()

def load(folder):
    """Rows of peak time (days since 1975), size (C1 = 1), region number or -1."""
    os.makedirs(folder, exist_ok=True); out = set()
    for y in range(1975, dt.datetime.now(dt.timezone.utc).year + 1):
        f = os.path.join(folder, f'goes_xray_event_list_{y}.txt')
        if not os.path.exists(f):
            with open(f, 'wb') as h: h.write(get(LISTS + os.path.basename(f)))
        for line in open(f, encoding='latin-1'):
            m = ROW.match(line)
            if not m: continue
            d = days(dt.datetime.strptime(m[1], '%d-%b-%Y')); s, p = d + (int(m[2]) * 60 + int(m[3])) / 1440, d + (int(m[4]) * 60 + int(m[5])) / 1440
            r = re.search(r'(\d{4,5})\s*$', m[8]); out.add((round(p + (p < s - 1e-6), 5), SIZE[m[6]] * float(m[7] or 1), int(r[1]) % 10000 if r else -1))
    return np.array(sorted(out))

def recent():
    """NOAA's last 30 days, in the same form. Two satellites often report the same flare, so peaks within 6 minutes count once."""
    out = []
    for e in json.loads(get(SWPC + 'edited_events.json')):
        c = e.get('particulars1') or ''
        if e['type'] == 'XRA' and e['max_datetime'] and re.match(r'[ABCMX][\d.]+$', c): out.append((days(dt.datetime.fromisoformat(e['max_datetime'])), SIZE[c[0]] * float(c[1:]), (e['region'] or -1) % 10000 if e['region'] else -1))
    one = []
    for e in sorted(out):
        if one and e[0] - one[-1][0] < 6 / 1440: one[-1] = (one[-1][0], max(one[-1][1], e[1]), max(one[-1][2], e[2]))
        else: one.append(e)
    return np.array(one)

def features(a, times):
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

def happened(a, times, c): e = a[a[:, 1] >= c, 0]; return (np.searchsorted(e, times + 1) > np.searchsorted(e, times)).astype(float)

def train(a, first, last):
    from sklearn.linear_model import LogisticRegression; from sklearn.pipeline import make_pipeline; from sklearn.preprocessing import StandardScaler
    t = np.arange(first, last); x = features(a, t); return {n: make_pipeline(StandardScaler(), LogisticRegression(C=.05, max_iter=4000)).fit(x, happened(a, t, c)) for n, c in LEVELS}

if __name__ == '__main__':
    folder = sys.argv[1]; a = load(folder); y0, y1 = days(dt.datetime(1976, 1, 1)), days(dt.datetime(2010, 1, 1)); m = train(a, y0, y1 - 1)
    if '--test' in sys.argv:
        from sklearn.metrics import roc_auc_score
        t = np.arange(y1, np.floor(a[-1, 0]) - 1); x = features(a, t)
        for n, c in LEVELS:
            y, was, p = happened(a, t, c), happened(a, t - 1, c), m[n].predict_proba(x)[:, 1]; tr = np.arange(y0, y1 - 1); a1, a0 = happened(a, tr, c), happened(a, tr - 1, c); base = np.where(was > 0, a1[a0 > 0].mean(), a1[a0 == 0].mean())
            print(f'{n}: {len(t)} days, flares on {y.mean():.0%} | ranking {roc_auc_score(y, p):.3f} (yesterday repeats {roc_auc_score(y, base):.3f}) | squared error {((p - y) ** 2).mean():.4f} (yesterday repeats {((base - y) ** 2).mean():.4f})')
    else:
        r = recent(); a = np.array(sorted(set(map(tuple, a[a[:, 0] < r[0, 0] - .01])) | set(map(tuple, r)))); now = days(dt.datetime.now(dt.timezone.utc).replace(tzinfo=None))
        if '--noaa' in sys.argv:
            f = json.loads(get(SWPC + 'solar_probabilities.json')); f = [q for q in f if days(dt.datetime.fromisoformat(q['date'])) + 2 <= now]; t = np.array([days(dt.datetime.fromisoformat(q['date'])) + 1 for q in f]); x = features(a, np.sort(t))[np.argsort(np.argsort(t))]
            for n, c in LEVELS:
                y, p, q = happened(a, t, c), m[n].predict_proba(x)[:, 1], np.array([k[n[0].lower() + '_class_1_day'] for k in f]) / 100
                print(f'{n}: {len(t)} days, flares on {int(y.sum())} | squared error: this {((p - y) ** 2).mean():.4f}, NOAA {((q - y) ** 2).mean():.4f} | average chance: this {p.mean():.0%}, NOAA {q.mean():.0%}')
        else: print('Next 24 hours:', ' · '.join(f'{n} {m[n].predict_proba(features(a, [now]))[0, 1]:.1%}' for n, _ in LEVELS))

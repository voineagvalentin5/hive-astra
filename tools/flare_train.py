"""Teaches the flare forecast (tools/flare_model.py) from 31 years of public records, and tests it honestly. Run by hand; the daily job never trains.

  python tools/flare_train.py FOLDER --fetch   download the archives into FOLDER (about 23,000 small files; allow half an hour)
  python tools/flare_train.py FOLDER --test    forecast every year since 2020 with a version that had only seen the years before it, and score NOAA on the same days;
                                               then again, stopping at 22:00 UTC the evening before, when NOAA sends its own
  python tools/flare_train.py FOLDER           the same test, then learn from everything up to STOP and write data/flare/model.json and record.json

Needs numpy and h5py. Sources: NASA GSFC / NOAA GOES flare lists; NOAA SWPC daily event reports and Solar Region Summaries; NOAA NCEI GOES X-ray daily background;
NOAA's own past forecasts from the NASA CCMC flare scoreboard. Three repairs: flares before 2019-12-09 are divided by 0.7 (NOAA's old listing scale); flares or region numbers
missing from the yearly lists are filled in from the daily reports; and where the lists give a peak outside the flare itself (28 since 1996) it is put at midnight, or at the start if the flare did not cross midnight, which is where the
eight that were checked against the satellite's 1-minute record had peaked: the lists seem to lose the time of a peak that falls exactly on 00:00."""
import datetime as dt, glob, json, os, sys, warnings
from concurrent.futures import ThreadPoolExecutor
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from flare_model import *
STOP = day('2026-11-01')                                      # what is published has not seen anything after this
REPLAY = '2026-07-04'                                         # the day replayed on the page (storm.js): what both forecasts said about it is kept in record.json
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'flare')
yr = lambda y: day(f'{y}-01-01')
NGDC = 'https://www.ngdc.noaa.gov/stp/space-weather/swpc-products/daily_reports/'
BOARD = 'https://iswa.gsfc.nasa.gov/IswaSystemWebApp/flarescoreboard/hapi/data?id={}&time.min={}-01T00:00:00Z&time.max={}-01T00:00:00Z'

def fetch(folder):
    now = dt.datetime.now(dt.timezone.utc).replace(tzinfo=None); want = [(f'lists/goes_xray_event_list_{y}.txt', f'https://hesperia.gsfc.nasa.gov/goes/goes_event_listings/goes_xray_event_list_{y}.txt') for y in range(1975, now.year + 1)]
    for i in range((now - dt.datetime(1996, 1, 1)).days): d = dt.datetime(1996, 1, 1) + dt.timedelta(i); want += [(f'srs/{d:%Y%m%d}.txt', NGDC + f'solar_region_summaries/{d:%Y/%m/%Y%m%d}SRS.txt'), (f'ev/{d:%Y%m%d}.txt', NGDC + f'solar_event_reports/{d:%Y/%m/%Y%m%d}events.txt')]
    for y in range(2016, now.year + 1):
        for m in range(1, 13):
            a, b = f'{y}-{m:02d}', f'{y + m // 12}-{m % 12 + 1:02d}'
            if '2016-05' <= a <= f'{now:%Y-%m}': want += [(f'board/{k}_{y}{m:02d}.json', BOARD.format(k, a, b)) for k in ('NOAA_1_FULLDISK', 'NOAA_1_REGIONS')]
    for g in range(8, 20):
        base = f'https://www.ncei.noaa.gov/data/goes-space-environment-monitor/access/science/xrs/goes{g:02d}/xrsf-l2-bkd1d_science/' if g < 16 else f'https://data.ngdc.noaa.gov/platforms/solar-space-observing-satellites/goes/goes{g}/l2/data/xrsf-l2-bkd1d_science/'
        want += [('bkd/' + n, base + n) for n in set(re.findall(r'sci_xrsf-l2-bkd1d_g\d\d_s\d+_e\d+_v[\d-]+\.nc', get(base).decode()))]
    def one(w):
        f = os.path.join(folder, w[0]); os.makedirs(os.path.dirname(f), exist_ok=True)
        if os.path.exists(f): return 0
        try: b = get(w[1])
        except Exception: return 1                            # a few days were never published
        with open(f, 'wb') as h: h.write(b)
        return 0
    with ThreadPoolExecutor(6) as p: print(len(want), 'files,', sum(p.map(one, want)), 'not available')

def peak(s, p, e): return p if (p - s) % 1440 <= (e - s) % 1440 else 0 if e < s else s            # minutes of start, peak and end; a peak outside the flare is a slip: see above
def flares(folder):
    row = re.compile(r'^\s*(\d{1,2}-[A-Z][a-z]{2}-\d{4}) (\d\d):(\d\d)\s+(\d\d):(\d\d)\s+(\d\d):(\d\d)\s+([ABCMX])\s*([\d.]+)\s*(.*)$'); out = set()
    for f in sorted(glob.glob(os.path.join(folder, 'lists/*.txt'))):
        for line in open(f, encoding='latin-1'):
            m = row.match(line)
            if not m: continue
            d = days(dt.datetime.strptime(m[1], '%d-%b-%Y')); s, p, e = [int(m[i]) * 60 + int(m[i + 1]) for i in (2, 4, 6)]; r = re.search(r'(\d{4,5})\s*$', m[10])
            p = peak(s, p, e); out.add((round(d + p / 1440 + (p < s), 5), SIZE[m[8]] * float(m[9] or 1), int(r[1]) % 10000 if r else -1))
    a = np.array(sorted(out)); ev = {}; row = re.compile(r'^\s*(\d+)\s*\+?\s+[A-Z]?(\d{4}|////)\s+[A-Z]?(\d{4})\s+[A-Z]?(\d{4}|////)\s+\S+\s+\S+\s+(XRA|FLA)\s+(.*)$')
    for f in sorted(glob.glob(os.path.join(folder, 'ev/*.txt'))):
        d = days(dt.datetime.strptime(os.path.basename(f)[:8], '%Y%m%d')); region = {}; seen = []
        for line in open(f, encoding='latin-1'):
            m = row.match(line)
            if not m: continue
            r = re.search(r'\s(\d{4,5})\s*$', m[6]); r = int(r[1]) % 10000 if r else -1; c = re.search(r'\b([ABCMX])\s*([\d.]+)', m[6])
            if m[5] == 'FLA': region.setdefault(m[1], r)          # the optical sighting often knows the region when the X-ray line does not
            elif c: b, p, e = [int(q[:2]) * 60 + int(q[2:]) if q != '////' else None for q in m.group(2, 3, 4)]; p = p if b is None or e is None else peak(b, p, e); b = b or 0; seen.append((d + (p + 1440 * (p < b)) / 1440, SIZE[c[1]] * float(c[2]), r, m[1]))
        for p, v, r, n in seen: ev[round(p, 4)] = (p, v, r if r >= 0 else region.get(n, -1))
    e = np.array([ev[k] for k in sorted(ev)])
    def near(x, y): i = np.clip(np.searchsorted(x, y), 1, len(x) - 1); return np.where(abs(x[i - 1] - y) < abs(x[i] - y), i - 1, i)
    i = near(e[:, 0], a[:, 0]); same = (abs(e[i, 0] - a[:, 0]) < 2.5 / 1440) & (abs(np.log(np.maximum(e[i, 1], 1e-3) / np.maximum(a[:, 1], 1e-3))) < .12) & (a[:, 2] < 0) & (e[i, 2] >= 0); a[same, 2] = e[i[same], 2]
    add = e[(abs(a[near(a[:, 0], e[:, 0]), 0] - e[:, 0]) > 8 / 1440) & (e[:, 1] >= .3)]; a = np.vstack([a, add]); a = a[np.argsort(a[:, 0], kind='stable')]; a[a[:, 0] < RESCALE, 1] /= .7
    print(f'{len(a)} flares, {same.sum()} region numbers and {len(add)} flares filled in from the daily reports'); return a

def glow(folder):
    import h5py; o = {}
    for f in glob.glob(os.path.join(folder, 'bkd/*bkd1d*.nc')):
        h = h5py.File(f); e = days(dt.datetime(1970, 1, 1) if b'1970' in np.bytes_(h['time'].attrs['units']) else dt.datetime(2000, 1, 1, 12)); v = {k: h[k][:] for k in ('time', 'bkd1d_xrsb_flux', 'bkd1d_xrsb_flag', 'avg1d_xrsb_flux', 'avg1d_xrsb_flag', 'avg1d_xrsb_coverage')}
        for t, b, q, m, r, c in zip(*v.values()):
            if q == 0 and b > 0: o.setdefault(int(np.floor(e + float(t) / 86400 + 1e-6)), []).append((float(b), float(m) if r == 0 and m > 0 and c > .8 else np.nan))
    return {k: (np.median([q[0] for q in v]), np.nanmedian([q[1] for q in v]) if any(q[1] == q[1] for q in v) else np.nan) for k, v in o.items()}

def official(folder):
    """NOAA's forecasts for the next day, two and three days ahead, as "or bigger". The whole-Sun C chance is not archived, so it is put together from NOAA's region chances."""
    stamp = lambda s: day(s); O = [{}, {}, {}]; C = {}
    for f in glob.glob(os.path.join(folder, 'board/NOAA_1_REGIONS_*.json')):
        j = json.load(open(f)); n = [q['name'] for q in j['parameters']]
        for r in j['data']: q = dict(zip(n, r)); C.setdefault(round(stamp(q['start_window'])), {})[q['NOAARegionId']] = max(0, float(q['C']))
    for f in glob.glob(os.path.join(folder, 'board/NOAA_1_FULLDISK_*.json')):
        for r in json.load(open(f))['data']:
            t, lead = round(stamp(r[0])), round(stamp(r[0]) - stamp(r[2]) + .4)
            if lead < 3 and min(r[3], r[4]) >= 0: c = 1 - np.prod([1 - v for v in C.get(t, {}).values()]) if lead == 0 and t in C else np.nan; O[lead][t] = [1 - (1 - c) * (1 - r[3]) * (1 - r[4]), 1 - (1 - r[3]) * (1 - r[4]), r[4]]
    return O

def archives(folder):
    a, g = flares(folder), glow(folder); reports = {}
    for f in sorted(glob.glob(os.path.join(folder, 'srs/*.txt'))):
        r = read_report(open(f, encoding='latin-1').read())
        if r is not None: reports[int(days(dt.datetime.strptime(os.path.basename(f)[:8], '%Y%m%d')))] = r
    return a, g, reports
def table(a, g, reports, early=False):
    """One row per region and day, one per day. early: only what NOAA has when it sends its forecast at 22:00 UTC, two hours before the day: no newer flares, yesterday's region report and glow."""
    if early: reports, g = {t + 1: r for t, r in reports.items()}, {t + 1: v for t, v in g.items()}
    ago = early * 2 / 24; own = by_region(a); none = np.zeros((0, 2)); key = [(t, n) for t in sorted(reports) for n in sorted(reports[t])]; at = {k: i for i, k in enumerate(key)}; R = np.array([region_features(t, n, reports, own.get(n, none), t - ago) for t, n in key], float); Y = np.zeros((len(key), 3)); lost = {}
    T = np.arange(min(reports), int(a[-1, 0]) + 1)
    for p, v, n in a[a[:, 0] >= T[0]]:
        i = at.get((int(p), int(n)))
        for j, (_, c) in enumerate(LEVELS):
            if v >= c:
                if i is not None: Y[i, j] = 1
                else: lost.setdefault(int(p), np.zeros(3))[j] += 1
    X = np.c_[flare_features(a, T - ago), [glow_features(t, g) for t in T]]; print(f'{len(reports)} region reports, {len(key)} region-days, {len(T)} days'); return dict(a=a, T=T, tr=np.array([k[0] for k in key]), R=R, Y=Y, lost=np.array([lost.get(k[0], np.zeros(3)) for k in key]), X=X, G=np.array([happened(a, T, c) for _, c in LEVELS]).T, have=np.isin(T, list(reports)))

def fit(x, y, weight=1., C=.03):
    """Logistic regression, by Newton's method. Smaller C holds the weights closer to zero."""
    m, s = x.mean(0), x.std(0); s[s < 1e-9] = 1; z = np.c_[(x - m) / s, np.ones(len(x))]; w = np.zeros(z.shape[1]); hold = np.r_[np.full(len(m), 1 / C), 0]
    for _ in range(40):
        p = 1 / (1 + np.exp(-(z @ w))); step = np.linalg.solve((z * (weight * p * (1 - p))[:, None]).T @ z + np.diag(hold + 1e-9), z.T @ (weight * (p - y)) + hold * w); w -= step * min(1, 4 / abs(step).max())
        if abs(step).max() < 1e-7: break
    return dict(w=w[:-1] / s, b=float(w[-1] - (w[:-1] / s) @ m))
def learn(d, until):
    """The model as it would have been on day `until`."""
    k = d['tr'] < until - 1; t = d['tr'][k] - int(d['T'][0]); region = []
    for j in range(3):
        x, y = d['R'][k], d['Y'][k, j]; lam = -np.log1p(-np.clip(chance([fit(x, y)], x)[:, 0], 0, .995)); s = np.bincount(t, lam)[t]; q = np.maximum(y, 1 - np.exp(-d['lost'][k, j] * lam / np.maximum(s, 1e-6))); f = (q > 0) & (q < 1)      # flares nobody could place are shared out between that day's regions
        region.append(fit(np.r_[x, x[f]], np.r_[q > 0, np.zeros(f.sum(), bool)].astype(int), np.r_[np.where(q > 0, q, 1.), 1 - q[f]]))
    X, T = whole(d, region), d['T']; mean = np.nanmean(d['X'][T < until - 1, -3:], 0); ok = lambda lead: (T >= T[0] + 30) & (T < until - 1 - lead) & d['have']
    return dict(region=region, glow=mean.tolist(), sun=[[fit(X[ok(l)], np.roll(d['G'][:, j], -l)[ok(l)], C=.02) for j in range(3)] for l in range(3)])
def whole(d, region):
    p = chance(region, d['R']); cut = np.searchsorted(d['tr'], np.r_[d['T'], d['T'][-1] + 1]); x = d['X']; return np.c_[np.where(np.isfinite(x), x, np.nanmean(x, 0)), [disk_features(p[a:b]) for a, b in zip(cut, cut[1:])]]

def test(d, O):
    T, G = d['T'], d['G']; P = np.full((3, len(T), 3), np.nan); last = int((E0 + dt.timedelta(float(T[-1]))).year)
    for y in range(2020, last + 1):
        m = learn(d, yr(y)); X = whole(d, m['region']); k = (T >= yr(y)) & (T < yr(y + 1)); P[:, k] = [chance(w, X[k]) for w in m['sun']]
    N = np.array([[O[l].get(int(t) + l, [np.nan] * 3) for t in T] for l in range(3)]); out = {}
    for l in range(3):
        for j, (c, _) in enumerate(LEVELS):
            g = np.r_[G[l:, j], np.full(l, np.nan)]; k = (T >= yr(2020)) & np.isfinite(P[l, :, j] + N[l, :, j] + g)
            if not k.any(): continue
            y, p, n = g[k], P[l, k, j], N[l, k, j]; rank = lambda q: float((np.searchsorted(np.sort(q[y == 0]), q[y == 1]) + np.searchsorted(np.sort(q[y == 0]), q[y == 1], 'right')).mean() / 2 / (y == 0).sum())
            r = dict(days=int(k.sum()), hit=int(y.sum()), ours=round(((p - y) ** 2).mean(), 4), noaa=round(((n - y) ** 2).mean(), 4), rank=[round(rank(p), 3), round(rank(n), 3)]); out[f'{c}{l + 1}'] = r
            if l == 0:                                        # when it said about 30%, how often did it happen?
                for name, q in (('bins', p), ('noaa_bins', n)): b = np.clip((q * 10).astype(int), 0, 9); r[name] = [[round(q[b == i].mean(), 3), round(y[b == i].mean(), 3), int((b == i).sum())] for i in range(10) if (b == i).sum() >= 15]
            print(f'{c} or bigger, {l + 1} day{"s" * (l > 0)} ahead, {k.sum()} days, {int(y.sum())} with one: squared error {r["ours"]} (NOAA {r["noaa"]}, {1 - r["ours"] / r["noaa"]:+.0%}); ranking {r["rank"][0]} (NOAA {r["rank"][1]})')
    i = int(day(REPLAY)) - int(T[0]); return dict(since='2020-01-01', until=date(T[-1]), scores=out, replay=dict(d=REPLAY, ours=[round(float(v), 3) for v in P[0, i]], noaa=[round(float(v), 3) for v in N[0, i]]))

if __name__ == '__main__':
    folder = sys.argv[1]; warnings.filterwarnings('ignore', category=RuntimeWarning)
    if '--fetch' in sys.argv: fetch(folder); sys.exit()
    raw, O = archives(folder), official(folder); d = table(*raw); r = test(d, O); print('\nThe same, knowing only what NOAA knows when it sends its forecast:')
    for k, v in test(table(*raw, early=True), O)['scores'].items(): r['scores'][k]['early'] = v['ours']
    if '--test' not in sys.argv:
        m = learn(d, STOP); short = lambda w: dict(w=[float(f'{q:.6g}') for q in w['w']], b=round(w['b'], 6)); os.makedirs(OUT, exist_ok=True)
        json.dump(dict(trained=f'1996-01-02 to {date(STOP - 1)}', region=[short(w) for w in m['region']], glow=[round(q, 5) for q in m['glow']], sun=[[short(w) for w in s] for s in m['sun']]), open(os.path.join(OUT, 'model.json'), 'w'), separators=(',', ':')); json.dump(r, open(os.path.join(OUT, 'record.json'), 'w'), separators=(',', ':'))

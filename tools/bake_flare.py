#!/usr/bin/env python3
"""Flare chances today (data/flare/): this site's experimental forecast beside NOAA's, and what then happened.

  python tools/bake_flare.py --seed FOLDER   once, by hand, after tools/flare_train.py: start the records from its archives and work out the last 30 days afterwards
  python tools/bake_flare.py                 every hour, from .github/workflows/flare-forecast.yml (needs only numpy); it writes only when there is something new

Both forecasts cover one UTC day. Ours uses only what was known when that day began, however late the job runs; NOAA's is the one it issued about two hours earlier.
A forecast is never changed once it is written. If a feed fails or looks stale nothing is written, and the page says so."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from flare_model import *
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'flare')
KEEP = 400                                                                # days of flares and X-ray glow to remember; large flares are kept longer
WORD = dict(A='Alpha', B='Beta', G='Gamma', D='Delta')
path = lambda f: os.path.join(ROOT, f)
feed = lambda f: json.loads(get(SWPC + 'json/' + f))
load = lambda f: json.load(open(path(f)))
def rows(f, items, head='[\n', tail='\n]\n'):                             # one item per line, so that the daily change is small
    with open(path(f + '.tmp'), 'w') as h: h.write(head + ',\n'.join(json.dumps(r, separators=(',', ':')) for r in items) + tail)
    os.replace(path(f + '.tmp'), path(f))
def merge(old, new): return old if not len(new) else np.array(sorted(set(map(tuple, old[old[:, 0] < new[0, 0] - .01])) | set(map(tuple, new))))

def regions(feed_rows):
    """NOAA's region record of one day is what its next morning's report says. Returns {day: report} and NOAA's own chances {(day, region): [C, M, X]}."""
    R, P = {}, {}
    for q in feed_rows:
        if q['status'] in ('d', ''): continue                             # gone round the edge
        t, n = int(day(q['observed_date'])) + 1, q['region'] % 10000; R.setdefault(t, {})[n] = (q['latitude'], -q['longitude'], q['area'] or 0, q['extent'] or 0, q['number_spots'] or 0, (q['spot_class'] or '').capitalize(), '-'.join(WORD[c] for c in q['mag_class'] or '' if c in WORD))
        P[(t, n)] = [(q[f'{c}_flare_probability'] or 0) / 100 for c in 'cmx']
    return R, P
def written():
    """NOAA's written report of this morning, {day: report}: what the forecast learned from, and the only one that says so when there are no groups at all."""
    s = get(SWPC + 'text/srs.txt').decode('latin-1'); m, r = re.search(r'Issued at \d{4}Z on (\d{1,2} \w{3} \d{4})', s), read_report(s)
    return {int(days(dt.datetime.strptime(m[1], '%d %b %Y'))): r} if m and r is not None else {}
def carried(R, t):
    """No new report yet: the last one, turned to today."""
    k = max((d for d in R if d < t), default=None); return {} if k is None else {n: (r[0], round(r[1] + SPIN * (t - k)), *r[2:]) for n, r in R[k].items() if r[1] + SPIN * (t - k) <= 90}
def sun_glow(old, now):
    g = {int(day(q['time_tag'])): q['background'] for q in feed('goes/primary/xray-background-7-day.json') if q['background'] > 0}; x = {}
    for q in feed('goes/primary/xrays-3-day.json'):
        if q['energy'] == '0.1-0.8nm' and q['flux'] > 0: x.setdefault(int(day(q['time_tag'])), []).append((day(q['time_tag']) % 1, q['flux']))
    for d, v in x.items():
        if len(v) > 1150 and d < int(now):                                # a full day of readings
            v = np.array(v); mid = (v[:, 0] >= 1 / 3) & (v[:, 0] < 2 / 3); b = g.get(d) or (min(v[mid, 1].mean(), v[~mid, 1].mean()) / 1.1 if mid.any() and not mid.all() else None)
            if b: old[d] = (float(f'{b:.4g}'), float(f'{v[:, 1].mean():.4g}'))
    return old
def noaa():
    """{day: whole-Sun chances [[C, M, X] for that day, the next, the one after]} as NOAA published them the evening before."""
    return {int(day(q['date'])) + 1: [[q[f'{c}_class_{k}_day'] / 100 for c in 'cmx'] for k in (1, 2, 3)] for q in feed('solar_probabilities.json')}
def fresh(now, logged):
    """Is NOAA's event list up to date? Either it has something recent, or the X-ray sensor is running and saw nothing worth logging, as in the quiet years."""
    end = max(logged, default=0); x = [(day(q['time_tag']), q['flux']) for q in feed('goes/primary/xrays-3-day.json') if q['energy'] == '0.1-0.8nm']
    return now - end < 2.5 or (bool(x) and now - max(x)[0] < .1 and max((f for t, f in x if t > end), default=0) < 1e-6)
def facts(t, R, P, p, more, official, a, glow):
    """What the page shows about today: every region with both chances, the outlook, and the plain facts behind the number."""
    own = by_region(a[a[:, 0] > t - 14]); b = [glow[d][0] for d in glow if t - 366 < d < t]; k = max(d for d in glow if d < t); r3 = lambda v: [round(q, 3) for q in v]
    spots = [dict(n=n, lat=r[0], lon=r[1], area=r[2], spots=r[4], z=r[5], mag=r[6], ours=r3(p[n]), noaa=P.get((t, n)), made=[int(((f := own.get(n, np.zeros((0, 2))))[:, 1] >= c).sum()) for _, c in LEVELS]) for n, r in sorted(R[t].items(), key=lambda q: -p[q[0]][0])]
    last = {c: [round(float(f[-1, 0]), 3), round(float(f[-1, 1]), 2)] for c, s in LEVELS if len(f := a[(a[:, 1] >= s) & (a[:, 0] < t)])}
    return dict(d=date(t), regions=spots, next=dict(ours=[r3(q) for q in more[1:]], noaa=official.get(t, [None] * 3)[1:]), glow=[glow[k][0], round(float(np.mean([q < glow[k][0] for q in b])), 2)], last={c: [(E0 + dt.timedelta(v[0])).strftime('%Y-%m-%dT%H:%MZ'), v[1]] for c, v in last.items()})
def main():
    now = days(dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)); today = int(now); os.makedirs(ROOT, exist_ok=True)
    events = feed('edited_events.json'); logged = [day(q['begin_datetime']) for q in events if q['begin_datetime']]
    if not fresh(now, logged): sys.exit('NOAA event feed is stale: nothing written')
    model, new, official = load('model.json'), recent(events), noaa(); R, P = regions(feed('solar_regions.json')); R.update(written()); since = min([*logged, now - 7]); seed = '--seed' in sys.argv
    if seed:
        import flare_train as F, glob; folder = sys.argv[sys.argv.index('--seed') + 1]; a = merge(F.flares(folder), new); glow = {k: (float(f'{b:.4g}'), float(f'{m:.4g}')) for k, (b, m) in F.glow(folder).items() if m == m}; log = {}; start = min(official)
        for f in sorted(glob.glob(os.path.join(folder, 'srs/*.txt')))[-45:]: R[int(days(dt.datetime.strptime(os.path.basename(f)[:8], '%Y%m%d')))] = read_report(open(f, encoding='latin-1').read())      # as published that morning
    else: a = merge(np.array(load('events.json')), new); glow = {int(d): (b, m) for d, b, m in load('glow.json')}; log = {r['d']: r for r in load('forecast.json')['log']}; start = int(day(max(log))) + 1
    glow = sun_glow(glow, now); told = None
    for t in range(start, today + 1):                                     # normally just today; also any day the job missed
        if t not in R:
            if t == today and now - t < .35: print('No region report for', date(t), 'yet: a later run will try again'); break
            R[t] = carried(R, t)
        p, all3 = forecast(model, t, R, a, glow); log[date(t)] = dict(d=date(t), ours=[round(q, 4) for q in all3[0]], noaa=None, got=None, **({'after': 1} if now - t > .5 else {})); told = (t, p, all3)      # after: worked out late or once the day was over
    for d, r in log.items():
        t = int(day(d))
        if r['noaa'] is None and t in official: r['noaa'] = official[t][0]
        if since < t < today: r['got'] = [int(happened(a, [t], c)[0]) for _, c in LEVELS]
    page = facts(told[0], R, P, told[1], told[2], official, a, glow) if told else load('forecast.json')['today']; t = int(day(page['d'])); page['next']['noaa'] = official.get(t, [None, *page['next']['noaa']])[1:]
    for q in page['regions']: q['noaa'] = q['noaa'] or P.get((t, q['n']))      # in case NOAA's own chances came later than its report
    old = {} if seed else load('forecast.json')
    if old.get('log') == [log[d] for d in sorted(log)] and old['today'] == page: print('Nothing new since', old['updated']); return
    rows('events.json', [[round(p, 5), round(v, 3), int(g)] for p, v, g in a[(a[:, 0] > now - KEEP) | ((a[:, 1] >= 10) & (a[:, 0] > now - 900))]]); rows('glow.json', [[d, *glow[d]] for d in sorted(glow) if d > now - KEEP])
    rows('forecast.json', [log[d] for d in sorted(log)], '{"updated":"%s","levels":["C","M","X"],"today":%s,"log":[\n' % (dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), json.dumps(page, separators=(',', ':'))), '\n]}\n'); print(log[max(log)])
if __name__ == '__main__': main()

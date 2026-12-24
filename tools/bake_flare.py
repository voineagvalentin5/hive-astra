#!/usr/bin/env python3
"""Flare chances today (data/flare/): this site's experimental forecast beside NOAA's, and what then happened.

  python tools/bake_flare.py --seed LISTS   once, by hand: train on 1976-2009, save the weights and recent flares, and work out the last 30 days afterwards
  python tools/bake_flare.py                daily, from .github/workflows/flare-forecast.yml (needs only numpy)

Both forecasts cover one UTC day. Ours uses only flares that peaked before that day began, however late the job runs; NOAA's is the one-day forecast it issued the
evening before. A forecast is never changed once it is written. If a feed fails or looks stale nothing is written, and the page says so."""
import datetime as dt, json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from flare_forecast import E0, LEVELS, SWPC, days, features, get, happened, recent
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'flare')
KEEP = 400                                                                # days of flares to remember; the last large ones are kept however old
path = lambda f: os.path.join(ROOT, f)
date = lambda t: (E0 + dt.timedelta(float(t))).strftime('%Y-%m-%d')
def write(f, rows, head=''):                                              # one row per line, so that the daily change is small
    body = ',\n'.join(json.dumps(r, separators=(',', ':')) for r in rows); tmp = path(f + '.tmp')
    with open(tmp, 'w') as h: h.write(head + '[\n' + body + '\n]' + ('}' if head else '') + '\n')
    os.replace(tmp, path(f))
def merge(old, new): return np.array(sorted(set(map(tuple, old[old[:, 0] < new[0, 0] - .01])) | set(map(tuple, new))))
def trim(a, now): return a[(a[:, 0] > now - KEEP) | ((a[:, 1] >= 10) & (a[:, 0] > now - 900))]
def chance(m, x):
    z = (np.array(x) - m['mean']) / m['scale']; return [round(float(1 / (1 + np.exp(-(z @ np.array(w['coef']) + w['intercept'])))), 4) for w in m['weights']]
def noaa():
    return {(dt.datetime.fromisoformat(q['date']) + dt.timedelta(1)).strftime('%Y-%m-%d'): [q[f'{c}_class_1_day'] / 100 for c in 'cmx'] for q in json.loads(get(SWPC + 'solar_probabilities.json'))}
def fresh(now):                                                           # NOAA logs events of some kind (radio, optical, X-ray) nearly every day
    e = json.loads(get(SWPC + 'edited_events.json')); return bool(e) and now - max(days(dt.datetime.fromisoformat(q['begin_datetime'])) for q in e if q['begin_datetime']) < 2.5
def main():
    now = days(dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)); today = int(now); os.makedirs(ROOT, exist_ok=True)
    if not fresh(now): sys.exit('NOAA event feed is empty or stale: nothing written')
    new, official = recent(), noaa(); log = {}
    if '--seed' in sys.argv:
        from flare_forecast import load, train
        a = merge(load(sys.argv[sys.argv.index('--seed') + 1]), new); p = train(a, days(dt.datetime(1976, 1, 1)), days(dt.datetime(2010, 1, 1)) - 1); s = p['C1+'][0]
        m = dict(trained='1976-2009', levels=[n for n, _ in LEVELS], mean=s.mean_.tolist(), scale=s.scale_.tolist(), weights=[dict(coef=p[n][-1].coef_[0].tolist(), intercept=float(p[n][-1].intercept_[0])) for n, _ in LEVELS])
        json.dump(m, open(path('model.json'), 'w')); start = min(days(dt.datetime.fromisoformat(d)) for d in official)
    else:
        m = json.load(open(path('model.json'))); a = merge(np.array(json.load(open(path('events.json')))), new)
        log = {r['d']: r for r in json.load(open(path('forecast.json')))['log']}; start = days(dt.datetime.fromisoformat(max(log))) + 1
    for t in np.arange(start, today + 1):                                 # normally just today; also any day the job missed
        d = date(t); log.setdefault(d, dict(d=d, ours=chance(m, features(a, [t])[0]), noaa=None, got=None, **({'after': 1} if now - t > .5 else {})))   # after: worked out late or once the day was over
    for d, r in log.items():
        t = days(dt.datetime.fromisoformat(d))
        if r['noaa'] is None and d in official: r['noaa'] = official[d]
        if new[0, 0] < t < today: r['got'] = [int(happened(a, np.array([t]), c)[0]) for _, c in LEVELS]
    write('events.json', [[round(p, 5), round(v, 3), int(g)] for p, v, g in trim(a, now)])
    write('forecast.json', [log[d] for d in sorted(log)], '{"updated":"%s","levels":["C","M","X"],"log":' % dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')); print(log[date(today)])
if __name__ == '__main__': main()

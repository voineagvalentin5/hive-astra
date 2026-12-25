"""Checks for Flare chances (tools/flare_model.py, tools/bake_flare.py). Needs numpy and the internet (NOAA). Writes only to a temporary folder.
  python tests/flare_check.py"""
import copy, datetime as dt, json, os, shutil, sys, tempfile
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); sys.path.insert(0, os.path.join(ROOT, 'tools'))
import numpy as np, bake_flare as B
from flare_model import *
ok = lambda name, good, note='': (print(('PASS ' if good else 'FAIL ') + name, note), bad.append(name) if not good else None)
bad = []; src = os.path.join(ROOT, 'data', 'flare'); J = json.load(open(os.path.join(src, 'forecast.json')))
# 1. a day worked out from the saved files alone gives the number that was published
tmp = tempfile.mkdtemp(); shutil.copytree(src, tmp, dirs_exist_ok=True); B.ROOT = tmp; before = copy.deepcopy(J); last = before['log'].pop(); json.dump(before, open(os.path.join(tmp, 'forecast.json'), 'w')); B.main(); K = json.load(open(os.path.join(tmp, 'forecast.json'))); again = next(r for r in K['log'] if r['d'] == last['d'])
ok('a daily run repeats the published chances', np.allclose(again['ours'], last['ours'], atol=.02), f"{last['ours']} {again['ours']}")
B.main(); ok('a second run with nothing new writes nothing', json.load(open(os.path.join(tmp, 'forecast.json')))['updated'] == K['updated'])
ok('earlier forecasts are never changed', all(a['ours'] == b['ours'] for a, b in zip(before['log'], K['log'])))
# 2. nothing from the day itself, or later, can leak in
model, a = json.load(open(os.path.join(src, 'model.json'))), np.array(json.load(open(os.path.join(src, 'events.json')))); glow = {int(d): (b, m) for d, b, m in json.load(open(os.path.join(src, 'glow.json')))}; R, _ = B.regions(B.feed('solar_regions.json')); t = max(d for d in R if d - 1 in R) - 3
p, x = forecast(model, t, R, a, glow); late = np.vstack([a[a[:, 0] < t], [[t + .01 + i / 9, 500., n] for i, n in enumerate(list(R[t]) * 2)]]); g2 = {d: v if d < t else (1e-3, 1e-3) for d, v in glow.items()}; R2 = {d: v if d <= t else {1: (0, 0, 5000, 20, 99, 'Fkc', 'Beta-Gamma-Delta')} for d, v in R.items()}; p2, x2 = forecast(model, t, R2, late, g2)
ok('later flares, glow and regions change nothing', np.allclose(x, x2) and p == p2)
# 3. it behaves sensibly
busy = dict(R[t]); busy[9999] = (10, 5, 1200, 16, 60, 'Fkc', 'Beta-Gamma-Delta'); q, y = forecast(model, t, {**R, t: busy}, a, glow); ok('a giant tangled region raises every chance', all(np.array(y[0]) > np.array(x[0])), f'{np.round(x[0], 3)} -> {np.round(y[0], 3)}'); ok('and is the riskiest one', max(q, key=lambda n: q[n][1]) == 9999, f'{np.round(q[9999], 2)}')
f = np.vstack([a[a[:, 0] < t], [[t - .3, 60., -1], [t - .2, 20., -1]]]); _, z = forecast(model, t, R, f, glow); ok('fresh M flares raise every chance', all(np.array(z[0]) > np.array(x[0])))
ok('bigger flares are never likelier than smaller ones', all(c >= m >= s for r in K['log'] for c, m, s in [r['ours']]) and all(c >= m >= s for c, m, s in K['today']['next']['ours']))
ok('no regions at all still works', len(forecast(model, t, {**R, t: {}}, a, glow)[1]) == 3)
gone = {k: v for k, v in R.items() if k < t}; c = B.carried(gone, t); ok('a missing report is carried forward', all(abs(r[1] - gone[max(gone)][n][1] - SPIN * (t - max(gone))) < 1 for n, r in c.items()))
ok('the report reader understands NOAA', read_report(get(SWPC + 'text/srs.txt').decode()) is not None)
# 4. the quiet years: no sunspot group, no event for weeks, only the X-ray sensor saying that nothing happens
now = days(dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)); iso = lambda t: (E0 + dt.timedelta(t)).strftime('%Y-%m-%dT%H:%M:%SZ'); real, flux = (B.feed, B.get), 2e-8; none = f"SRS Number 1 Issued at 0030Z on {(E0 + dt.timedelta(int(now))).strftime('%d %b %Y')}\nI.  Regions with Sunspots.\nNone\nIA. H-alpha Plages without Spots.\nNone\nII. Regions Due to Return\nNone\n"
quiet = {'edited_events.json': [], 'solar_regions.json': [], 'goes/primary/xray-background-7-day.json': [], 'solar_probabilities.json': [{'date': iso(int(now) - 1), **{f'{c}_class_{k}_day': 1 for c in 'cmx' for k in (1, 2, 3)}}]}
B.feed = lambda f: quiet[f] if f in quiet else [dict(time_tag=iso(now - i / 1440), energy='0.1-0.8nm', flux=flux) for i in range(4000)]; B.get = lambda u: none.encode()
old = [[int(now) - 300 - i, .5, -1] for i in range(5)]; json.dump(old, open(os.path.join(tmp, 'events.json'), 'w')); json.dump([[int(now) - i, 1e-8, 2e-8] for i in range(1, 390)], open(os.path.join(tmp, 'glow.json'), 'w')); K['log'] = K['log'][:-2]; json.dump(K, open(os.path.join(tmp, 'forecast.json'), 'w'))
B.main(); Q = json.load(open(os.path.join(tmp, 'forecast.json'))); ok('a spotless, silent Sun still gets a forecast, and a low one', Q['log'][-1]['d'] == iso(now)[:10] and Q['today']['regions'] == [] and max(Q['log'][-1]['ours']) < .05, f"{Q['log'][-1]['ours']}"); ok('and yesterday is scored as quiet', Q['log'][-2]['got'] == [0, 0, 0])
flux = 5e-6
try: B.main(); ok('a flare in the X-rays that the event list lacks stops the job', False)
except SystemExit as e: ok('a flare in the X-rays that the event list lacks stops the job', 'stale' in str(e))
B.feed, B.get = real; shutil.rmtree(tmp); print('FAILED: ' + ', '.join(bad) if bad else 'all passed'); sys.exit(bool(bad))

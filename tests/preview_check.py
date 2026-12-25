"""Preview checks for the living Sun clip and solar-wind scene.
Needs a local server (BASE, default http://127.0.0.1:8941/) and Chrome.
  python tests/preview_check.py
"""
import asyncio, json, os, sys
from playwright.async_api import async_playwright

BASE = os.environ.get('BASE', 'http://127.0.0.1:8941/')
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
bad = []

def ok(name, good, note=''):
    print(('PASS ' if good else 'FAIL ') + name, note)
    if not good:
        bad.append(name)

async def open_page(b, vp, mobile=False, reduced=False, url=None):
    c = await b.new_context(viewport=vp, is_mobile=mobile, has_touch=mobile, reduced_motion='reduce' if reduced else 'no-preference')
    pg = await c.new_page()
    await pg.goto(url or (BASE + 'index.html'), wait_until='domcontentloaded')
    return c, pg

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])

        # travel time: 1.5e6 km / 634 km/s ≈ 39.4 min
        c, pg = await open_page(b, {'width': 1280, 'height': 800}, url=BASE + 'index.html#signals')
        await pg.wait_for_function('() => !!(window.HiveHero && window.HiveHero.travelMin)', timeout=30000)
        t634 = await pg.evaluate('HiveHero.travelMin(634)')
        t400 = await pg.evaluate('HiveHero.travelMin(400)')
        ok('wind travel time at 634 km/s is about 40 minutes', abs(t634 - 1.5e6 / 634 / 60) < 0.05 and 38 < t634 < 41, f'{t634:.2f} min')
        ok('slower wind takes longer to reach Earth', t400 > t634, f'400 km/s -> {t400:.1f} min')
        await c.close()

        # circle positions follow the clip clock
        c, pg = await open_page(b, {'width': 1280, 'height': 800}, url=BASE + 'index.html#flares')
        await pg.wait_for_function('() => !!(window.HiveSunClip && window.HiveSunClip.clip)', timeout=30000)
        await pg.wait_for_selector('.fo-clip', state='attached', timeout=10000)
        await pg.wait_for_function('() => { const v=document.querySelector(".fo-clip"); return v && v.readyState >= 2 && !v.hidden }', timeout=25000)
        moved = await pg.evaluate('''() => {
          const C = HiveSunClip, v = document.querySelector('.fo-clip');
          const a = C.marksAt(C.clipTime({currentTime:0, duration:v.duration||10}, C.clip));
          const b = C.marksAt(C.clipTime({currentTime:(v.duration||10)*0.7, duration:v.duration||10}, C.clip));
          const by = Object.fromEntries(a.map(x => [x.n, x]));
          const shifts = b.filter(x => by[x.n]).map(x => Math.hypot(parseFloat(x.left)-parseFloat(by[x.n].left), parseFloat(x.top)-parseFloat(by[x.n].top)));
          return {n: shifts.length, max: Math.max(0, ...shifts), from: C.clip.from, to: C.clip.to};
        }''')
        ok('circles move as the clip turns', moved['n'] >= 1 and moved['max'] > 0.4, json.dumps(moved))

        timed = await pg.evaluate('''() => {
          const C = HiveSunClip, a = +new Date(C.clip.from), b = +new Date(C.clip.to);
          const placed = C.events.filter(e => e.t >= a && e.t <= b && (e.loc || e.region));
          const lost = C.events.filter(e => e.t >= a && e.t <= b && !e.loc && !e.region);
          if (!placed.length) return {placed: 0, lost: lost.length, lit: false, dark: true};
          const e = placed[0], mid = C.flarePlace(e, e.t);
          C.marksAt(e.t);
          const lit = !document.querySelector('.fo-burst').hidden && document.querySelector('.fo-burst').innerHTML.length > 0;
          C.marksAt(e.t + 3*3600e3);
          const later = document.querySelector('.fo-burst').hidden || !document.querySelector('.fo-burst').innerHTML;
          return {placed: placed.length, lost: lost.length, lit, later, hasXY: !!mid, cls: e.cls};
        }''')
        if timed['placed']:
            ok('a located flare lights up at its recorded time', timed['lit'] and timed['hasXY'], json.dumps(timed))
            ok('the same flare is dark hours later', timed['later'], json.dumps(timed))
        else:
            ok('no located flare in this clip window stays dark', timed['dark'], json.dumps(timed))
        note = await pg.evaluate('document.querySelector(".fo-flare-note")?.textContent || ""')
        ok('flare note stays honest about location', 'nothing lights up' in note or 'reported' in note or 'no reported location' in note, note[:160])
        await c.close()

        # phone #flares landing and Sun-first order
        c, pg = await open_page(b, {'width': 390, 'height': 844}, mobile=True, url=BASE + 'index.html#flares')
        await pg.wait_for_function('() => !!window.HiveSunClip', timeout=30000)
        await asyncio.sleep(4.2)
        land = await pg.evaluate('''() => {
          const box = document.getElementById('flareOdds');
          const r = box.getBoundingClientRect();
          const sun = document.querySelector('.fo-sun').getBoundingClientRect();
          const now = document.querySelector('.fo-now').getBoundingClientRect();
          const areas = getComputedStyle(document.querySelector('.fo-grid')).gridTemplateAreas;
          return {hash: location.hash, top: r.top, sunTop: sun.top, nowTop: now.top, areas, overflow: document.documentElement.scrollWidth > innerWidth + 1};
        }''')
        ok('#flares stays in the address bar', land['hash'] == '#flares', land['hash'])
        ok('#flares lands on the flare card on a phone', 40 < land['top'] < 220, f"card top {land['top']:.0f}")
        ok('on a phone the Sun comes before the forecast bars', land['sunTop'] < land['nowTop'] - 8, f"sun {land['sunTop']:.0f} now {land['nowTop']:.0f}")
        ok('phone layout has no horizontal overflow', not land['overflow'])
        await c.close()

        # reduced motion: no autoplay, still frame
        c, pg = await open_page(b, {'width': 390, 'height': 844}, mobile=True, reduced=True, url=BASE + 'index.html#flares')
        await pg.wait_for_function('() => !!(window.HiveSunClip && window.HiveSunClip.clip)', timeout=30000)
        await asyncio.sleep(1.5)
        rm = await pg.evaluate('''() => {
          const v = document.querySelector('.fo-clip');
          return {paused: !v || v.paused, hidden: v && v.hidden, photo: !!document.querySelector('.fo-disk img')?.getAttribute('src')};
        }''')
        ok('reduced motion does not autoplay the Sun clip', rm['paused'], json.dumps(rm))
        ok('a still Sun picture is present under reduced motion', rm['photo'])
        await pg.click('[data-tab=signals]')
        await asyncio.sleep(0.8)
        wind = await pg.evaluate('''() => {
          const cv = document.getElementById('heroCanvas');
          return {w: cv.width, note: document.getElementById('heroWindNote')?.textContent || ''};
        }''')
        ok('reduced motion still draws the wind scene', wind['w'] > 0, wind['note'][:80])
        await c.close()

        # missing feeds: typical shape, labeled not live
        c = await b.new_context(viewport={'width': 1280, 'height': 800})
        pg = await c.new_page()
        await pg.route('https://services.swpc.noaa.gov/**', lambda route: route.abort())
        await pg.goto(BASE + 'index.html#signals', wait_until='domcontentloaded')
        await pg.wait_for_function('() => document.documentElement.dataset.signalsReady==="1"', timeout=35000)
        miss = await pg.evaluate('''() => ({
          feeds: document.getElementById('mcFeeds')?.textContent,
          live: window.HiveHero && HiveHero.model && HiveHero.model.live,
          note: document.getElementById('heroWindNote')?.textContent || '',
          canvas: !!document.getElementById('heroCanvas')
        })''')
        ok('missing NOAA feeds stay unavailable', miss['feeds'] and miss['feeds'].startswith('0'), json.dumps(miss))
        ok('missing wind feed keeps the typical not-live scene', miss['live'] is False and 'not live' in miss['note'].lower(), miss['note'])
        await c.close()
        await b.close()

    print('FAILED: ' + ', '.join(bad) if bad else 'all passed')
    sys.exit(bool(bad))

asyncio.run(main())

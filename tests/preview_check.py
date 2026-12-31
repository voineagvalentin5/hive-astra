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
        shock = await pg.evaluate('HiveHero.shockTravelMin(500, 15)')
        ok('wind travel time at 634 km/s is about 40 minutes', abs(t634 - 1.5e6 / 634 / 60) < 0.05 and 38 < t634 < 41, f'{t634:.2f} min')
        ok('slower wind takes longer to reach Earth', t400 > t634, f'400 km/s -> {t400:.1f} min')
        t500 = await pg.evaluate('HiveHero.travelMin(500)')
        ok('bow-shock travel time is shorter than the full L1-to-Earth time', shock < t500 and abs(shock - (1.5e6 - 15*6371) / 500 / 60) < 0.05, f'{shock:.2f} min')
        delayed = await pg.evaluate('''() => {
          const now = Date.now();
          const speed = 500;
          const delay = HiveHero.shockTravelMin(speed, HiveHero.model && HiveHero.model.Rbs);
          const when = now - delay * 60000;
          HiveHero.update({
            speed, dens: 5, bz: -6.4, by: 5.2, magAt: now, windAt: now,
            bzHist: [{t: when, v: 3.4}, {t: now, v: -6.4}],
            byHist: [{t: when, v: -4.5}, {t: now, v: 5.2}],
            windHist: [{t: when, v: 480, n: 4}, {t: now, v: speed, n: 5}]
          });
          const A = HiveHero.arrivalState();
          return {delay, bz: A.bz, by: A.by, covered: A.covered, north: HiveHero.northward(), south: HiveHero.southward(), newest: HiveHero.state.bz};
        }''')
        ok('reconnection uses the delayed L1 sample, not the newest reading', delayed['covered'] and abs(delayed['bz'] - 3.4) < 0.01 and delayed['north'] and not delayed['south'] and delayed['newest'] == -6.4, json.dumps(delayed))
        ok('the delayed sample carries By', delayed['by'] is not None and abs(delayed['by'] + 4.5) < 0.01, json.dumps(delayed))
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

        clock = await pg.evaluate('''() => {
          const C = HiveSunClip, m = C.clip.minutes || [], fade = C.clip.fade || 0, rate = C.clip.rate || 10;
          const minuteAt = t => { const x = Math.max(0, (t + fade) * rate), i = Math.min(Math.floor(x), m.length - 1), n = i + 1 < m.length ? m[i + 1] : m[i]; return m[i] + (n - m[i]) * Math.min(x - i, 1); };
          const samples = [0, 0.8, 1.7, 3.2, 4.8, 6.4, 8, 9.6, 10.8].map(v => {
            const s = C.clipSample({currentTime: v, duration: C.clip.duration}, C.clip);
            const want = Date.parse(C.clip.day + 'T00:00Z') + minuteAt(v) * 60000;
            return {v, utc: new Date(s.utc).toISOString(), mapped: s.mapped, cross: s.crossfade, dtMin: Math.abs(s.utc - want) / 60000};
          });
          const old0 = +new Date(C.clip.from);
          const now0 = C.clipTime({currentTime: 0, duration: C.clip.duration}, C.clip);
          return {n: m.length, samples, startsLater: now0 - old0 > 20*60000, gap: C.clip.stillGapMin, fade, rate, day: C.clip.day};
        }''')
        ok('the clip carries a per-still time map', clock['n'] >= 8 and clock['samples'][0]['mapped'] and clock['day'], json.dumps({'n': clock['n'], 'fade': clock['fade'], 'rate': clock['rate']}))
        ok('the opening clock follows the fade trim, not the first still of the day', clock['startsLater'], json.dumps(clock['samples'][0]))
        ok('sampled clock times follow the fireworks minute lookup', all(s['dtMin'] is not None and s['dtMin'] < 0.02 and not s['cross'] for s in clock['samples']), json.dumps(clock['samples']))
        played = await pg.evaluate('''async () => {
          const v = document.querySelector('.fo-clip');
          const rows = [];
          const start = performance.now();
          while (v.currentTime < 0.35 && performance.now() - start < 4000) await new Promise(r => setTimeout(r, 80));
          for (let i = 0; i < 6; i++) {
            await new Promise(r => setTimeout(r, 450));
            const media = await new Promise(res => {
              if (!v.requestVideoFrameCallback) return res(v.currentTime);
              v.requestVideoFrameCallback((now, meta) => res(meta.mediaTime));
            });
            const s = HiveSunClip.clipSample({currentTime: media, duration: v.duration}, HiveSunClip.clip);
            const cap = document.querySelector('.fo-when').textContent;
            const hm = new Date(s.utc).toISOString().slice(11, 16);
            const m = /(\\d{2}):(\\d{2}) UTC/.exec(cap);
            const shownMin = m ? (+m[1]) * 60 + (+m[2]) : null;
            const mapMin = (+hm.slice(0, 2)) * 60 + (+hm.slice(3, 5));
            const lagMin = shownMin == null ? null : Math.abs(shownMin - mapMin);
            rows.push({ct: +v.currentTime.toFixed(2), media: +media.toFixed(3), cap, hm, cross: s.crossfade, lagMin,
                       match: s.crossfade ? /Looping/.test(cap) : lagMin != null && lagMin <= 1});
          }
          return rows;
        }''')
        ok('the caption clock follows the playing frame', all(r['match'] for r in played), json.dumps(played))
        pausedCap = await pg.evaluate('''async () => {
          const v = document.querySelector('.fo-clip');
          document.querySelector('.fo-pause')?.click();
          v.pause();
          const rows = [];
          for (const t of [0.2, 1.1, 2.4, 4.0, 5.6, 7.2, 8.4, 9.1]) {
            await new Promise((res, rej) => {
              const to = setTimeout(() => rej(new Error('seek '+t)), 4000);
              v.addEventListener('seeked', () => { clearTimeout(to); res(); }, {once:true});
              v.currentTime = t;
            });
            await new Promise(r => setTimeout(r, 180));
            HiveSunClip.tickClip();
            // A paused seek can land between frames. The picture, and the caption, belong to the frame at or before currentTime.
            const frameT = Math.floor((v.currentTime + 1e-4) * 24) / 24;
            const s = HiveSunClip.clipSample({currentTime: frameT, duration: v.duration}, HiveSunClip.clip);
            const exact = HiveSunClip.clipSample({currentTime: v.currentTime, duration: v.duration}, HiveSunClip.clip);
            const cap = document.querySelector('.fo-when').textContent;
            const hm = new Date(s.utc).toISOString().slice(11, 16);
            const hmExact = new Date(exact.utc).toISOString().slice(11, 16);
            rows.push({t, ct: +v.currentTime.toFixed(3), frame: +frameT.toFixed(3), cap, hm, hmExact, cross: s.crossfade, match: Math.abs(v.currentTime-t)<0.08 && (s.crossfade ? /Looping/.test(cap) : cap.includes(hm) || cap.includes(hmExact))});
          }
          return rows;
        }''')
        ok('a paused frame shows the mapped clock for that moment', all(r['match'] for r in pausedCap), json.dumps(pausedCap))

        timed = await pg.evaluate('''() => {
          const C = HiveSunClip, a = +new Date(C.clip.from), b = +new Date(C.clip.to);
          const placed = C.events.filter(e => (e.begin || e.t) >= a && (e.begin || e.t) <= b && (e.loc || e.region));
          const lost = C.events.filter(e => e.t >= a && e.t <= b && !e.loc && !e.region);
          if (!placed.length) return {placed: 0, lost: lost.length, lit: false, dark: true, early: true};
          const e = placed.find(q => C.flarePlace(q, q.t)) || placed[0], start = e.begin || e.t, mid = C.flarePlace(e, e.t);
          C.marksAt(start - 60e3);
          const early = !document.querySelector('.fo-burst').hidden && document.querySelector('.fo-burst').innerHTML.length > 0;
          C.marksAt(e.t);
          const lit = !document.querySelector('.fo-burst').hidden && document.querySelector('.fo-burst').innerHTML.length > 0;
          C.marksAt(start + 4*3600e3);
          const later = document.querySelector('.fo-burst').hidden || !document.querySelector('.fo-burst').innerHTML;
          const cross = C.clipSample({currentTime: C.clip.duration - 0.2, duration: C.clip.duration}, C.clip);
          return {placed: placed.length, lost: lost.length, lit, later, early, hasXY: !!mid, cls: e.cls, start: new Date(start).toISOString(), cross: cross.crossfade};
        }''')
        if timed['placed']:
            ok('a located flare lights up at its recorded time', timed['lit'] and timed['hasXY'], json.dumps(timed))
            ok('a flare does not appear before its recorded start', not timed['early'], json.dumps(timed))
            ok('the same flare is dark hours later', timed['later'], json.dumps(timed))
        else:
            ok('no located flare in this clip window stays dark', timed['dark'], json.dumps(timed))
        ok('the loop crossfade is marked on the time map', timed.get('cross') is True, json.dumps(timed))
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
        await pg.wait_for_selector('.fo-mark span', timeout=20000)
        labels = await pg.evaluate('''() => {
          const disk = document.querySelector('.fo-disk').getBoundingClientRect();
          return [...document.querySelectorAll('.fo-mark span')].map(el => {
            const r = el.getBoundingClientRect();
            return {text: el.textContent, left: r.left - disk.left, right: disk.right - r.right, top: r.top - disk.top, bottom: disk.bottom - r.bottom};
          });
        }''')
        clipped = [q for q in labels if q['left'] < -0.5 or q['right'] < -0.5 or q['top'] < -0.5 or q['bottom'] < -0.5]
        ok('percent labels stay inside the Sun disk on a phone', labels and not clipped, json.dumps({'n': len(labels), 'clipped': clipped}))
        await c.close()

        # crowded limb labels stay inside the disk and off their circles
        c, pg = await open_page(b, {'width': 390, 'height': 844}, mobile=True, url=BASE + 'index.html?sunlabels=crowd#flares')
        await pg.wait_for_function('() => !!(window.HiveSunClip && window.HiveSunClip.clip)', timeout=30000)
        await pg.wait_for_selector('.fo-mark span', timeout=20000)
        await asyncio.sleep(1.2)
        crowd = await pg.evaluate('''() => {
          const disk = document.querySelector('.fo-disk').getBoundingClientRect();
          const marks = [...document.querySelectorAll('.fo-mark')].map(el => {
            const i = el.querySelector('i').getBoundingClientRect();
            const s = el.querySelector('span').getBoundingClientRect();
            const overlap = !(s.right < i.left+2 || s.left > i.right-2 || s.bottom < i.top+2 || s.top > i.bottom-2);
            const out = s.left < disk.left-0.5 || s.right > disk.right+0.5 || s.top < disk.top-0.5 || s.bottom > disk.bottom+0.5;
            return {text: el.querySelector('span').textContent, overlap, out};
          });
          const labels = [...document.querySelectorAll('.fo-mark span')].map(el => el.getBoundingClientRect());
          let stacked = 0;
          for (let i=0;i<labels.length;i++) for (let j=i+1;j<labels.length;j++) {
            const a=labels[i], b=labels[j];
            if (!(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom)) stacked++;
          }
          return {marks, stacked, leads: document.querySelectorAll('.fo-leads line').length, clusters: marks.filter(m => /groups/.test(m.text)).length};
        }''')
        ok('a crowded limb merges close groups and keeps labels inside the disk', crowd['clusters'] >= 1 and crowd['marks'] and not any(m['out'] for m in crowd['marks']), json.dumps(crowd))
        ok('crowded labels do not sit on their circles or on each other', crowd['stacked'] == 0 and not any(m['overlap'] for m in crowd['marks']), json.dumps(crowd))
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
          return {w: cv.width, live: !!(window.HiveHero && HiveHero.model)};
        }''')
        ok('reduced motion still draws the wind scene', wind['w'] > 0 and wind['live'], json.dumps(wind))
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
          canvas: !!document.getElementById('heroCanvas')
        })''')
        ok('missing NOAA feeds stay unavailable', miss['feeds'] and miss['feeds'].startswith('0'), json.dumps(miss))
        ok('missing wind feed keeps the typical not-live scene', miss['live'] is False and miss['canvas'], json.dumps(miss))
        missBz = await pg.evaluate('''() => {
          HiveHero.update({bz: null, bzHist: null, speed: null, dens: null});
          const steps = document.getElementById('heroSteps');
          steps.querySelector('[data-k="3"]').click();
          return {south: HiveHero.model && HiveHero.model.south, example: HiveHero.example, text: document.getElementById('heroStepText').textContent, btn: !!document.getElementById('heroExample') && !document.getElementById('heroExample').hidden};
        }''')
        ok('a missing Bz feed shows no live reconnection', missBz['south'] is False and 'unavailable' in missBz['text'].lower() and missBz['example'] is False, json.dumps(missBz))
        await c.close()

        # Bz states and the labeled example
        c, pg = await open_page(b, {'width': 1280, 'height': 800}, url=BASE + 'index.html#signals')
        await pg.wait_for_function('() => !!(window.HiveHero && window.HiveHero.model)', timeout=30000)
        south = await pg.evaluate('''() => {
          const now = Date.now(), speed = 520;
          const delay = HiveHero.shockTravelMin(speed, HiveHero.model && HiveHero.model.Rbs);
          const when = now - delay * 60000;
          HiveHero.update({bz: -6.2, by: -3.1, speed, dens: 6, magAt: now, windAt: now,
            bzHist: [{t: when, v: -6.2}, {t: now, v: 2.2}],
            byHist: [{t: when, v: -3.1}, {t: now, v: 1}],
            windHist: [{t: when, v: speed, n: 6}, {t: now, v: speed, n: 6}]});
          document.querySelector('#heroSteps [data-k="3"]').click();
          return {south: HiveHero.southward(), example: HiveHero.example, text: document.getElementById('heroStepText').textContent, er: HiveHero.couplingER(), by: HiveHero.arrivalState().by};
        }''')
        ok('southward arriving Bz opens the reconnection drawing', south['south'] is True and south['example'] is False and 'southward' in south['text'].lower(), json.dumps(south))
        ok('coupling uses speed times southward Bz', abs(south['er'] - 520*6.2) < 1, str(south['er']))
        ok('southward caption says By is a tilt in this 2D view', 'tilt' in south['text'].lower() and 'by' in south['text'].lower(), south['text'][:220])
        north = await pg.evaluate('''() => {
          const now = Date.now(), speed = 500;
          const delay = HiveHero.shockTravelMin(speed, HiveHero.model && HiveHero.model.Rbs);
          const when = now - delay * 60000;
          HiveHero.update({bz: 3.4, by: 2.4, speed, dens: 5, magAt: now, windAt: now,
            bzHist: [{t: when, v: 3.4}, {t: when-60000, v: 3.1}, {t: now, v: -2}],
            byHist: [{t: when, v: 2.4}],
            windHist: [{t: when, v: speed, n: 5}]});
          document.querySelector('#heroSteps [data-k="3"]').click();
          const btn = document.getElementById('heroExampleNorth');
          return {south: HiveHero.southward(), north: HiveHero.northward(), text: document.getElementById('heroStepText').textContent, offer: !!(btn && !btn.hidden), pace: HiveHero.couplingNorth()};
        }''')
        ok('northward arriving Bz opens lobe reconnection and cites Dungey', north['north'] is True and north['south'] is False and 'dungey' in north['text'].lower() and 'northward' in north['text'].lower(), json.dumps(north))
        ok('northward pace uses speed times northward Bz', abs(north['pace'] - 500*3.4) < 1, str(north['pace']))
        near = await pg.evaluate('''() => {
          const now = Date.now(), speed = 500;
          const delay = HiveHero.shockTravelMin(speed, HiveHero.model && HiveHero.model.Rbs);
          const when = now - delay * 60000;
          HiveHero.update({bz: -0.2, by: 0.4, speed, dens: 5, magAt: now,
            bzHist: [{t: when, v: -0.2}, {t: now, v: -4}],
            byHist: [{t: when, v: 0.4}]});
          return {south: HiveHero.southward(), north: HiveHero.northward(), text: document.getElementById('heroStepText').textContent};
        }''')
        ok('near-zero arriving Bz stays in the quiet draped state', near['south'] is False and near['north'] is False and 'quiet' in near['text'].lower(), json.dumps(near))
        example = await pg.evaluate('''() => {
          document.querySelector('#heroSteps [data-k="3"]').click();
          document.getElementById('heroExample').click();
          const label = document.getElementById('heroStepText').textContent;
          const banner = document.getElementById('heroExampleBanner');
          const shown = banner && !banner.hidden ? banner.textContent : '';
          const on = HiveHero.example;
          document.getElementById('heroExampleStop').click();
          document.getElementById('heroExampleNorth').click();
          const northLabel = document.getElementById('heroStepText').textContent;
          const northBanner = document.getElementById('heroExampleBanner').textContent;
          const northOn = HiveHero.example && HiveHero.exampleKind === 'north';
          document.getElementById('heroExampleStop').click();
          const gone = document.getElementById('heroExampleBanner').hidden;
          return {on, label, shown, northOn, northLabel, northBanner, gone, after: HiveHero.example, live: HiveHero.state.bz};
        }''')
        ok('the southward example is labeled not live and then returns to live Bz', example['on'] and 'EXAMPLE' in example['label'] and 'NOT LIVE' in example['label'] and 'EXAMPLE' in example['shown'] and 'NOT LIVE' in example['shown'] and example['gone'] and example['after'] is False and example['live'] == -0.2, json.dumps(example))
        ok('the northward example is labeled not live', example['northOn'] and 'EXAMPLE' in example['northLabel'] and 'NOT LIVE' in example['northLabel'] and 'EXAMPLE' in example['northBanner'] and 'NOT LIVE' in example['northBanner'], json.dumps(example))
        await c.close()
        await b.close()

    print('FAILED: ' + ', '.join(bad) if bad else 'all passed')
    sys.exit(bool(bad))

asyncio.run(main())

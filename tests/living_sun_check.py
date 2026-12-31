"""Default 3D Sun uses the VR AIA 171 Å footage, with shader and still-frame fallbacks."""
import asyncio, json, os
from playwright.async_api import async_playwright

BASE = os.environ.get('BASE', 'http://127.0.0.1:8765/')
OUT = '/tmp/living-sun-check'
os.makedirs(OUT, exist_ok=True)

async def open_scene(browser, **ctx):
    c = await browser.new_context(viewport={'width': 1280, 'height': 800}, **ctx)
    pg = await c.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    await pg.goto(BASE + 'index.html', wait_until='domcontentloaded')
    await pg.wait_for_function('window.__astra3d && __astra3d.ready', timeout=60000)
    await pg.evaluate("document.getElementById('scenePanel').scrollIntoView()")
    return c, pg, errs

async def main():
    rep = {'fails': []}
    def ok(cond, msg):
        print(('PASS ' if cond else 'FAIL ') + msg)
        if not cond: rep['fails'].append(msg)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])

        c, pg, errs = await open_scene(b)
        await pg.wait_for_function('() => __astra3d.livingSun.state.ready && __astra3d.livingSun.state.playing', timeout=20000)
        st = await pg.evaluate('() => __astra3d.livingSun.state')
        ok(st['mode'] == 'video' and st['playing'] and '0171' in st['src'], 'video texture loads and plays: ' + st['src'])
        ok(st['date'], 'footage date is known: ' + str(st['date']))
        await pg.evaluate("__astra3d.focus('sun', true, true)")
        await pg.wait_for_function('() => __astra3d.livingSun.state.sharp', timeout=15000)
        ok(True, 'close-up switches to the sharper VR clip')
        await pg.evaluate("() => { __astra3d.imm.enter(); HiveAstraApp.selectBody('sun'); }")
        await pg.wait_for_timeout(1500)
        credit = await pg.evaluate("() => document.querySelector('[data-sun-credit]')?.textContent || ''")
        ok('NASA/SDO and the AIA, EVE, and HMI science teams' in credit, 'credit line is in the Sun info panel')
        ok(await pg.evaluate("() => !!document.querySelector('.v4-sun') && document.querySelectorAll('.v4s-chip').length === 12"), 'Sun observatory panel stays in place')
        ok(await pg.evaluate("() => __astra3d.sunDisk.target === 0"), 'observatory does not replace the gold Sun until projection is turned on')
        ok(not errs, 'no page errors on the footage path: ' + '; '.join(errs[:4]))
        await c.close()

        c, pg, errs = await open_scene(b)
        await pg.goto(BASE + 'index.html?sunfilm=shader', wait_until='domcontentloaded')
        await pg.wait_for_function('window.__astra3d && __astra3d.ready', timeout=60000)
        await pg.evaluate("document.getElementById('scenePanel').scrollIntoView()")
        await pg.wait_for_timeout(1500)
        st = await pg.evaluate('() => __astra3d.livingSun.state')
        ok(st['mode'] == 'shader' and not st['ready'], 'shader fallback when footage is turned off')
        ok(not errs, 'no page errors on the shader fallback: ' + '; '.join(errs[:4]))
        await c.close()

        c, pg, errs = await open_scene(b, reduced_motion='reduce')
        await pg.wait_for_function('() => __astra3d.livingSun.state.ready', timeout=20000)
        await pg.wait_for_timeout(800)
        st = await pg.evaluate('() => __astra3d.livingSun.state')
        ok(st['mode'] == 'still' and not st['playing'], 'reduced motion shows a still frame, not video')
        ok(not errs, 'no page errors with reduced motion: ' + '; '.join(errs[:4]))
        await c.close()
        await b.close()
    json.dump(rep, open(OUT + '/report.json', 'w'), indent=1)
    if rep['fails']:
        raise SystemExit(1)

asyncio.run(main())

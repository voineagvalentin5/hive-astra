"""Hive Astra v4 Earth dive round trip (desktop + mobile), plus the not-yet-live and unreachable fallbacks."""
import asyncio, json, os, urllib.parse
from playwright.async_api import async_playwright
BASE = os.environ.get('BASE', 'http://127.0.0.1:8941/')
OUT = '/workspace/hive-astra-work/shots-v4/earth-dive'; os.makedirs(OUT, exist_ok=True)
async def open_earth(pg, mobile):
    await pg.wait_for_function('window.__astra3d && __astra3d.ready', timeout=60000); await asyncio.sleep(3)
    box = await pg.locator('#orrery3d').bounding_box()
    cx, cy = box['x'] + box['width'] * 0.5, box['y'] + box['height'] * (0.62 if mobile else 0.82)
    if mobile: await pg.touchscreen.tap(cx, cy)
    else: await pg.mouse.click(cx, cy)
    await asyncio.sleep(1.2)
    p = await pg.evaluate("""()=>{const r=document.getElementById('orrery3d').getBoundingClientRect();const o=__astra3d.projectedBodies().find(b=>b.id==='earth');return {x:r.left+o.x,y:r.top+o.y}}""")
    if mobile: await pg.touchscreen.tap(p['x'], p['y'])
    else: await pg.mouse.click(p['x'], p['y'])
    await asyncio.sleep(3.6)
async def mk(b, vp, mobile, errs, query=''):
    c = await b.new_context(viewport=vp, is_mobile=mobile, has_touch=mobile, device_scale_factor=2 if mobile else 1)
    await c.add_init_script("localStorage.setItem('astra-observer', JSON.stringify({name:'Detroit, USA',lat:42.3,lon:-83.0,src:'city'}))")
    pg = await c.new_page()
    pg.on('console', lambda m: errs.append(m.type + ': ' + m.text[:200]) if m.type in ('error', 'warning') else None)
    pg.on('pageerror', lambda e: errs.append('pageerror ' + str(e)[:200]))
    await pg.goto(BASE + 'index.html' + query); return c, pg
BTN = "(()=>{const b=document.querySelector('[data-a=learn]');return b?{disabled:b.disabled,text:b.innerText.replace(/\\n/g,' | ')}:null})()"
async def roundtrip(b, name, vp, mobile, rep):
    errs = []; c, pg = await mk(b, vp, mobile, errs); await open_earth(pg, mobile)
    rep['drawer'] = await pg.evaluate("document.querySelector('.v4-drawer h2')?.textContent"); await asyncio.sleep(1); rep['button'] = await pg.evaluate(BTN)
    rep['cam_before'] = await pg.evaluate("(()=>{const c=__astra3d.camera,e=__astra3d.bodies.earth.group.getWorldPosition(new c.position.constructor());return +c.position.distanceTo(e).toFixed(3)})()")
    await pg.screenshot(path=f'{OUT}/{name}_1_earth_drawer_learn_button.png')
    await pg.click('[data-a=learn]'); await asyncio.sleep(1.1); await pg.screenshot(path=f'{OUT}/{name}_2_diving.png')
    await pg.wait_for_function("document.querySelector('.v4-atlas.on')", timeout=20000); await asyncio.sleep(1.6)
    rep['state_atlas'] = await pg.evaluate("__astra3d.imm.dive.state")
    fr = [f for f in pg.frames if '8931' in f.url][0]; rep['frame_url'] = fr.url
    await fr.wait_for_function('window.__earthReady === true', timeout=30000); await asyncio.sleep(1.5)
    rep['atlas_state'] = await fr.evaluate("(()=>{const s=__earth.state();return {view:s.view,time:s.time,layers:s.layers,backVisible:!!document.querySelector('.ea-back')&&getComputedStyle(document.querySelector('.ea-back')).display!=='none',chrome:!!document.querySelector('.pagehead')&&getComputedStyle(document.querySelector('.pagehead')).display!=='none'}})()")
    await pg.screenshot(path=f'{OUT}/{name}_3_atlas_arrived.png')
    topics = {}
    for t in ['geology', 'atmosphere', 'oceans', 'water', 'weather']:
        await fr.evaluate(f"document.querySelector('.ea-chip[data-topic={t}]').click()"); await asyncio.sleep(2.2)
        topics[t] = await fr.evaluate("({layers:__earth.state().layers, pressed:document.querySelector('.ea-topics .ea-chip[aria-pressed=true]')?.textContent, note:document.querySelector('.ea-topics__note').textContent})")
        if t in ('geology', 'oceans'): await pg.screenshot(path=f'{OUT}/{name}_4_topic_{t}.png')
    rep['topics'] = topics
    await fr.evaluate("document.querySelector('.ea-back').click()"); await asyncio.sleep(0.9); await pg.screenshot(path=f'{OUT}/{name}_5_returning.png'); await asyncio.sleep(2.6)
    rep['after_back'] = await pg.evaluate("({state:__astra3d.imm.dive.state, overlay:!!document.querySelector('.v4-atlas'), drawer:document.querySelector('.v4-drawer')?.hidden===false?document.querySelector('.v4-drawer h2')?.textContent:null, active:__astra3d.imm.active, dist:+(__astra3d.camera.position.distanceTo(__astra3d.bodies.earth.group.getWorldPosition(new __astra3d.camera.position.constructor()))).toFixed(3)})")
    await pg.screenshot(path=f'{OUT}/{name}_6_back_in_hive_astra.png')
    rep['errors'] = errs; await c.close()
async def fallbacks(b, rep):
    errs = []
    c, pg = await mk(b, {'width': 1280, 'height': 800}, False, errs, '?atlas=off'); await open_earth(pg, False); await asyncio.sleep(1); rep['soon'] = await pg.evaluate(BTN)
    await pg.screenshot(path=f'{OUT}/fallback_soon_desktop.png'); await c.close()
    c, pg = await mk(b, {'width': 1280, 'height': 800}, False, errs, '?atlas=http://127.0.0.1:9/science/earth/'); await open_earth(pg, False); await asyncio.sleep(1); rep['unreachable'] = await pg.evaluate(BTN); await c.close()
    c, pg = await mk(b, {'width': 1280, 'height': 800}, False, errs, '?atlas=http://127.0.0.1:8941/README.md'); await open_earth(pg, False); await asyncio.sleep(1)
    rep['never_ready_before'] = await pg.evaluate(BTN); await pg.click('[data-a=learn]'); await asyncio.sleep(11.5)
    rep['never_ready_after'] = await pg.evaluate("({state:__astra3d.imm.dive.state, overlay:!!document.querySelector('.v4-atlas'), toast:document.querySelector('.v4-toast').hidden?null:document.querySelector('.v4-toast').textContent, drawer:document.querySelector('.v4-drawer h2')?.textContent})")
    await pg.screenshot(path=f'{OUT}/fallback_atlas_never_ready.png')
    rep['fallback_errors'] = errs; await c.close()
async def main():
    rep = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        for name, vp, mob in [('desktop', {'width': 1280, 'height': 800}, False), ('mobile', {'width': 390, 'height': 844}, True)]:
            rep[name] = {}
            try: await roundtrip(b, name, vp, mob, rep[name])
            except Exception as e: rep[name]['exception'] = repr(e)[:400]
        rep['fallbacks'] = {}
        try: await fallbacks(b, rep['fallbacks'])
        except Exception as e: rep['fallbacks']['exception'] = repr(e)[:400]
        await b.close()
    json.dump(rep, open(OUT + '/report.json', 'w'), indent=1); print(json.dumps(rep, indent=1)[:7000])
asyncio.run(main())

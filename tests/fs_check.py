"""Hive Astra v4 full-screen explorer check (desktop + mobile 390x844 + overlay fallback)."""
import asyncio, json, os, urllib.parse
from playwright.async_api import async_playwright
BASE = os.environ.get('BASE', 'http://127.0.0.1:8941/')
OUT = '/workspace/hive-astra-work/shots-v4/fullscreen'; os.makedirs(OUT, exist_ok=True)
async def body_xy(pg, bid):
    return await pg.evaluate("""(id)=>{const r=document.getElementById('orrery3d').getBoundingClientRect();const o=__astra3d.projectedBodies().find(b=>b.id===id);return {x:r.left+o.x,y:r.top+o.y,vis:o.vis,pr:o.pr}}""", bid)
async def run(b, name, vp, mobile, url, rep):
    errs, hosts = [], {}
    c = await b.new_context(viewport=vp, is_mobile=mobile, has_touch=mobile, device_scale_factor=2 if mobile else 1)
    await c.add_init_script("localStorage.setItem('astra-observer', JSON.stringify({name:'Detroit, USA',lat:42.3,lon:-83.0,src:'city'}))")
    pg = await c.new_page()
    pg.on('console', lambda m: errs.append(m.type + ': ' + m.text) if m.type in ('error', 'warning') else None)
    pg.on('pageerror', lambda e: errs.append('pageerror ' + str(e)))
    pg.on('request', lambda r: hosts.__setitem__(urllib.parse.urlparse(r.url).netloc, hosts.get(urllib.parse.urlparse(r.url).netloc, 0) + 1))
    await pg.goto(BASE + url); await pg.wait_for_function('window.__astra3d && __astra3d.ready', timeout=60000); await asyncio.sleep(4)
    r = {}
    # 1. click the orbit view (centre) -> full screen
    box = await pg.locator('#orrery3d').bounding_box()
    cx, cy = box['x'] + box['width'] * 0.5, box['y'] + box['height'] * (0.62 if mobile else 0.82)   # empty space below the Sun
    if mobile: await pg.touchscreen.tap(cx, cy)
    else: await pg.mouse.click(cx, cy)
    await asyncio.sleep(1.5)
    r['fs_active'] = await pg.evaluate('__astra3d.imm.active'); r['native_fullscreen'] = await pg.evaluate('!!document.fullscreenElement'); r['panel_rect'] = await pg.evaluate("(()=>{const q=document.getElementById('scenePanel').getBoundingClientRect();return [q.width,q.height]})()")
    r['drawer_open_on_empty_click'] = await pg.evaluate("!document.querySelector('.v4-drawer').hidden")
    await pg.screenshot(path=f'{OUT}/{name}_1_fullscreen_overview.png')
    # 2. tap a planet
    p = await body_xy(pg, 'jupiter'); r['jupiter_xy'] = p
    if mobile: await pg.touchscreen.tap(p['x'], p['y'])
    else: await pg.mouse.move(p['x'] - 3, p['y'] + 2); await asyncio.sleep(0.4); r['tooltip'] = await pg.evaluate("(()=>{const t=document.querySelector('.v4-tip');return t.hidden?null:t.textContent})()"); await pg.mouse.click(p['x'], p['y'])
    await asyncio.sleep(3.2)
    r['drawer_title'] = await pg.evaluate("document.querySelector('.v4-drawer h2')?.textContent"); r['drawer_rows'] = await pg.evaluate("[...document.querySelectorAll('.v4-drawer dl div')].map(d=>d.innerText.replace(/\\s+/g,' '))")
    r['buttons'] = await pg.evaluate("[...document.querySelectorAll('.v4-d-actions button')].map(b=>b.textContent)")
    await pg.screenshot(path=f'{OUT}/{name}_2_jupiter_panel.png')
    # 3. next via arrow button / key
    if mobile: await pg.click('.v4-next')
    else: await pg.keyboard.press('ArrowRight')
    await asyncio.sleep(3); r['after_next'] = await pg.evaluate("document.querySelector('.v4-drawer h2')?.textContent")
    if not mobile:
        await pg.keyboard.press('ArrowLeft'); await asyncio.sleep(1.2); r['after_prev'] = await pg.evaluate("document.querySelector('.v4-drawer h2')?.textContent")
    # moon + sun picks
    for bid in ['sun', 'earth']:
        await pg.evaluate(f"HiveAstraApp.selectBody('{bid}')"); await asyncio.sleep(2.8)
    r['sun_focus_dist'] = await pg.evaluate("__astra3d.camera.position.length().toFixed(1)")
    # 4. see in sky, then back
    await pg.evaluate("HiveAstraApp.selectBody('saturn')"); await asyncio.sleep(2.5)
    await pg.click('[data-a=sky]'); await asyncio.sleep(2.5); r['mode_after_sky'] = await pg.evaluate('__astra3d.mode')
    if not mobile: await pg.screenshot(path=f'{OUT}/{name}_3_saturn_in_sky.png')
    await pg.click('.v4-d-actions [data-a=fly]'); await asyncio.sleep(2.5); r['mode_after_back'] = await pg.evaluate('__astra3d.mode')
    # 5. time controls in fullscreen
    await pg.click('.v4-fs-play'); await asyncio.sleep(1.5); r['shift_days_playing'] = await pg.evaluate('HiveAstraApp.state.shiftDays'); await pg.click('.v4-fs-play'); await pg.click('.v4-fs-today'); await asyncio.sleep(.3)
    r['shift_after_today'] = await pg.evaluate('HiveAstraApp.state.shiftDays')
    # 6. close drawer, exit
    await pg.click('.v4-d-actions [data-a=close]'); await asyncio.sleep(.5); r['drawer_closed'] = await pg.evaluate("document.querySelector('.v4-drawer').hidden")
    if mobile: await pg.click('#v4FsExit')
    else:
        if r['native_fullscreen']:
            await pg.evaluate('document.exitFullscreen()')   # headless Chrome ignores a synthetic Esc for real fullscreen; the fullscreenchange handler is what Esc triggers
        else: await pg.keyboard.press('Escape')
    await asyncio.sleep(1.2); r['exited'] = not await pg.evaluate('__astra3d.imm.active'); r['native_after_exit'] = await pg.evaluate('!!document.fullscreenElement')
    r['panel_rect_after'] = await pg.evaluate("(()=>{const q=document.getElementById('scenePanel').getBoundingClientRect();return [q.width,q.height]})()")
    r['errors'] = errs; r['hosts'] = hosts; rep[name] = r; await c.close()
async def main():
    rep = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        await run(b, 'desktop', {'width': 1440, 'height': 900}, False, 'index.html', rep)
        await run(b, 'desktop_overlay', {'width': 1280, 'height': 800}, False, 'index.html?fs=overlay', rep)
        await run(b, 'mobile', {'width': 390, 'height': 844}, True, 'index.html?fs=overlay', rep)
        await b.close()
    json.dump(rep, open(f'{OUT}/report.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
asyncio.run(main())

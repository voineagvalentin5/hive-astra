"""Hive Astra v4 Sun observatory check (desktop + mobile 390x844)."""
import asyncio, json, os, urllib.parse
from playwright.async_api import async_playwright
BASE = os.environ.get('BASE', 'http://127.0.0.1:8941/')
OUT = '/workspace/hive-astra-work/shots-v4/sun'; os.makedirs(OUT, exist_ok=True)
async def run(b, name, vp, mobile, rep):
    errs, hosts = [], {}
    c = await b.new_context(viewport=vp, is_mobile=mobile, has_touch=mobile, device_scale_factor=2 if mobile else 1)
    await c.add_init_script("localStorage.setItem('astra-observer', JSON.stringify({name:'Detroit, USA',lat:42.3,lon:-83.0,src:'city'}))")
    pg = await c.new_page()
    pg.on('console', lambda m: errs.append(m.type + ': ' + m.text) if m.type in ('error', 'warning') else None)
    pg.on('pageerror', lambda e: errs.append('pageerror ' + str(e)))
    pg.on('request', lambda r: hosts.__setitem__(urllib.parse.urlparse(r.url).netloc, hosts.get(urllib.parse.urlparse(r.url).netloc, 0) + 1))
    await pg.goto(BASE + 'index.html'); await pg.wait_for_function('window.__astra3d && __astra3d.ready', timeout=60000); await asyncio.sleep(3)
    box = await pg.locator('#orrery3d').bounding_box()
    cx, cy = box['x'] + box['width'] * 0.5, box['y'] + box['height'] * (0.62 if mobile else 0.82)
    if mobile: await pg.touchscreen.tap(cx, cy)
    else: await pg.mouse.click(cx, cy)
    await asyncio.sleep(1.2)
    # click the Sun itself
    p = await pg.evaluate("""()=>{const r=document.getElementById('orrery3d').getBoundingClientRect();const o=__astra3d.projectedBodies().find(b=>b.id==='sun');return {x:r.left+o.x,y:r.top+o.y}}""")
    if mobile: await pg.touchscreen.tap(p['x'], p['y'])
    else: await pg.mouse.click(p['x'], p['y'])
    await asyncio.sleep(4.5)
    rep['drawer'] = await pg.evaluate("document.querySelector('.v4-drawer h2')?.textContent")
    rep['chips'] = await pg.evaluate("[...document.querySelectorAll('.v4s-chip')].map(b=>b.textContent)")
    rep['info'] = await pg.evaluate("({name:document.querySelector('[data-name]')?.textContent,when:document.querySelector('[data-when]')?.textContent,temp:document.querySelector('[data-temp]')?.textContent,wl:document.querySelector('[data-wl]')?.textContent,kid:document.querySelector('[data-kid]')?.textContent,projnote:document.querySelector('[data-projnote]')?.textContent,data:[...document.querySelectorAll('[data-data] > div')].map(d=>d.innerText.replace(/\\n/g,' | '))})")
    rep['living'] = await pg.evaluate("({mode:__astra3d.livingSun.state.mode,ready:__astra3d.livingSun.state.ready,credit:document.querySelector('[data-sun-credit]')?.textContent})")
    await pg.click('[data-proj]'); await asyncio.sleep(1.2)
    rep['sunDisk'] = await pg.evaluate("({mix:__astra3d.sunDisk.mix,target:__astra3d.sunDisk.target,ready:__astra3d.sunDisk.ready})")
    await asyncio.sleep(1.5); await pg.screenshot(path=f'{OUT}/{name}_1_hmi_intensitygram.png')
    # every filter loads
    res = {}
    for code in ['HMIB', '1700', '1600', '0304', '0171', '0193', '0211', '0335', '0094', '0131', '211193171', 'HMIIC']:
        await pg.evaluate(f"__astra3d.imm.sunObs.setFilter('{code}')"); await asyncio.sleep(0.9)
        res[code] = await pg.evaluate("({when:document.querySelector('[data-when]').textContent, nat:document.querySelector('.v4s-a').naturalWidth, fail:!document.querySelector('.v4s-fail').hidden, mix:__astra3d.sunDisk.target})")
        if code == '0304':
            await asyncio.sleep(2.5); await pg.screenshot(path=f'{OUT}/{name}_2_aia304_on_3d_sun.png')
    rep['filters'] = res
    # chip tap + compare
    chip = pg.locator('.v4s-chip[data-f="0171"]'); await chip.scroll_into_view_if_needed(); await chip.click(); await asyncio.sleep(1)
    await pg.locator('[data-cmp]').scroll_into_view_if_needed(); await pg.click('[data-cmp]'); await asyncio.sleep(1.2)
    await pg.evaluate("document.querySelector('[data-pos]').value=45; document.querySelector('[data-pos]').dispatchEvent(new Event('input'))"); await asyncio.sleep(.4)
    await pg.evaluate("document.querySelector('[data-view]').scrollIntoView({block:'start'})"); await asyncio.sleep(.4)
    rep['compare'] = await pg.evaluate("({b_hidden:document.querySelector('.v4s-b').hidden, clip:document.querySelector('.v4s-b').style.clipPath, cap:document.querySelector('[data-cap]').textContent})")
    await pg.screenshot(path=f'{OUT}/{name}_3_compare_171_vs_304.png')
    await pg.evaluate("document.querySelector('[data-data]').scrollIntoView({block:'center'})"); await asyncio.sleep(.5)
    await pg.screenshot(path=f'{OUT}/{name}_4_solar_data.png')
    # list rendering with a TEST FIXTURE (the sandbox cannot reach NASA DONKI; the real page shows a dash when the feed is down)
    rep['fixture_flares'] = await pg.evaluate("(()=>{const o=HiveAstraApp.obs;const keep=o.donki;o.donki={count:3,latest:null,list:[{cls:'M1.2',time:'2026-12-09T15:41Z'},{cls:'C5.0',time:'2026-12-08T03:10Z'},{cls:'C2.1',time:'2026-12-07T21:00Z'}]};window.dispatchEvent(new Event('astra:obs'));const t=document.querySelector('[data-data] > div').innerText;o.donki=keep;return t})()")
    # toggle 3D off and switch away from the sun: projection clears
    await pg.click('[data-proj]'); await asyncio.sleep(1.5); rep['proj_off_mix'] = await pg.evaluate("__astra3d.sunDisk.mix")
    await pg.evaluate("HiveAstraApp.selectBody('earth')"); await asyncio.sleep(1.5)
    rep['after_leave'] = await pg.evaluate("({title:document.querySelector('.v4-drawer h2')?.textContent, sunObsInDom:!!document.querySelector('.v4-sun'), target:__astra3d.sunDisk.target})")
    rep['errors'] = errs; rep['hosts'] = hosts
    await c.close()
async def main():
    rep = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        for name, vp, mob in [('desktop', {'width': 1280, 'height': 800}, False), ('mobile', {'width': 390, 'height': 844}, True)]:
            rep[name] = {}
            try: await run(b, name, vp, mob, rep[name])
            except Exception as e: rep[name]['exception'] = repr(e)
        await b.close()
    json.dump(rep, open(OUT + '/report.json', 'w'), indent=1); print(json.dumps(rep, indent=1)[:6000])
asyncio.run(main())

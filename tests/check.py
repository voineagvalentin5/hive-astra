"""Hive Astra v4 local check: console errors, request hosts, 3D boot, views, screenshots (Chrome + SwiftShader)."""
import asyncio, json, os, sys, urllib.parse
from playwright.async_api import async_playwright
BASE = os.environ.get('BASE', 'http://127.0.0.1:8941/')
OUT = '/workspace/hive-astra-work/shots-v4'; os.makedirs(OUT, exist_ok=True)
SHOTS = os.environ.get('SHOTS', '1') == '1'
async def main():
    rep = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        for vp_name, vp, mobile in [('desktop', {'width': 1440, 'height': 900}, False), ('mobile', {'width': 390, 'height': 844}, True)]:
            errs, hosts, failed = [], {}, []
            c = await b.new_context(viewport=vp, is_mobile=mobile, has_touch=mobile, device_scale_factor=2 if mobile else 1)
            await c.add_init_script("localStorage.setItem('astra-observer', JSON.stringify({name:'Detroit, USA',lat:42.3,lon:-83.0,src:'city'}))")
            pg = await c.new_page()
            pg.on('console', lambda m: errs.append(m.type + ': ' + m.text) if m.type in ('error', 'warning') else None)
            pg.on('pageerror', lambda e: errs.append('pageerror ' + str(e)))
            def onreq(r):
                h = urllib.parse.urlparse(r.url).netloc; hosts[h] = hosts.get(h, 0) + 1
            pg.on('request', onreq)
            pg.on('response', lambda r: failed.append('HTTP %d %s' % (r.status, r.url[:120])) if r.status >= 400 else None)
            pg.on('requestfailed', lambda r: failed.append(r.url[:120] + ' ' + str(r.failure)))
            await pg.goto(BASE + 'index.html')
            await pg.wait_for_function('window.__astra3d && window.__astra3d.ready', timeout=60000)
            await asyncio.sleep(6)
            r = {'active': await pg.evaluate('__astra3d.active'), 'quality': await pg.evaluate('__astra3d.quality'),
                 'ephem': await pg.evaluate('HiveAstraEphem.available'), 'modelnote': await pg.evaluate("document.getElementById('modelNote').textContent")}
            if vp_name == 'desktop':
                if SHOTS: await pg.screenshot(path=f'{OUT}/01_solar_system_overview.png')
                await pg.evaluate("HiveAstraApp.selectBody('earth')"); await asyncio.sleep(4)
                r['earth_cards'] = await pg.evaluate("[...document.querySelectorAll('.observation-card')].map(x=>x.innerText.replace(/\\s+/g,' ')).slice(0,3)")
                if SHOTS: await pg.locator('#scenePanel').screenshot(path=f'{OUT}/02_earth_day_night_atmosphere.png')
                await pg.evaluate("__astra3d.layers.plates=true;__astra3d.ensurePlates()"); await asyncio.sleep(2)
                if SHOTS: await pg.locator('#scenePanel').screenshot(path=f'{OUT}/03_earth_quakes_plates.png')
                await pg.evaluate("__astra3d.layers.plates=false;__astra3d.applyLayers();HiveAstraApp.selectBody('saturn')"); await asyncio.sleep(4)
                if SHOTS: await pg.locator('#scenePanel').screenshot(path=f'{OUT}/04_saturn_rings.png')
                # sky from Detroit tonight (~9 pm local)
                await pg.evaluate("""(()=>{const now=new Date();const t=new Date(now);t.setHours(21,0,0,0);HiveAstraApp.state.shiftDays=(t-now)/864e5;__astra3d.setMode('sky');__astra3d.sky.lastKey='';__astra3d.sky.yaw=-100*Math.PI/180;__astra3d.sky.pitch=0.4;__astra3d.sky.fov=75})()""")
                await asyncio.sleep(4)
                r['sky_info'] = await pg.evaluate("document.querySelector('.v4-skyinfo').innerText")
                if SHOTS: await pg.locator('#scenePanel').screenshot(path=f'{OUT}/05_sky_from_detroit_night.png')
                await pg.evaluate("""(()=>{const now=new Date();const t=new Date(now);t.setHours(13,0,0,0);HiveAstraApp.state.shiftDays=(t-now)/864e5;__astra3d.sky.lastKey='';__astra3d.sky.yaw=-Math.PI;__astra3d.sky.pitch=0.35})()""")
                await asyncio.sleep(3)
                if SHOTS: await pg.locator('#scenePanel').screenshot(path=f'{OUT}/06_sky_day.png')
                r['perf'] = await pg.evaluate('__astra3d.perf()')
                # other tabs still work
                await pg.click('[data-tab=signals]'); await asyncio.sleep(2); await pg.click('[data-tab=explore]'); await asyncio.sleep(1)
                r['kpis'] = await pg.evaluate("['kpiFlares','kpiKpValue','kpiQuakesValue'].map(i=>document.getElementById(i).textContent)")
            else:
                if SHOTS: await pg.screenshot(path=f'{OUT}/07_mobile.png', full_page=False)
                r['perf'] = await pg.evaluate('__astra3d.perf()')
            r['errors'] = errs; r['hosts'] = hosts; r['failed'] = failed
            rep[vp_name] = r
            await c.close()
        await b.close()
    json.dump(rep, open(f'{OUT}/report.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
asyncio.run(main())

"""Hive Astra v4 WebXR check with an emulated Meta Quest 3 (iwer 2.x, MIT, test-only)."""
import asyncio, json, os
from playwright.async_api import async_playwright
IW = open('/workspace/hive-academy-vr-tools/node_modules/iwer/build/iwer.min.js').read()
INIT = IW + "\n;(function(){const d=new IWER.XRDevice(IWER.metaQuest3);d.installRuntime({forceInstall:true});window.__xrDevice=d;})();"
OUT = '/workspace/hive-astra-work/shots-v4/vr'; os.makedirs(OUT, exist_ok=True)
async def main():
    errs, rep = [], {}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        c = await b.new_context(viewport={'width': 1280, 'height': 720}); await c.add_init_script(INIT)
        pg = await c.new_page()
        pg.on('console', lambda m: errs.append(m.type + ': ' + m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errs.append('pageerror ' + str(e)))
        await pg.goto('http://127.0.0.1:8941/index.html'); await pg.wait_for_function('window.__astra3d && __astra3d.ready', timeout=60000); await asyncio.sleep(3)
        rep['supported'] = await pg.evaluate('__astra3d.xr.supported'); rep['button_visible'] = await pg.evaluate("!document.getElementById('v4VR').hidden")
        await pg.click('#v4VR'); await asyncio.sleep(4)
        rep['presenting'] = await pg.evaluate('__astra3d.renderer.xr.isPresenting'); rep['frames_orrery'] = await pg.evaluate('__astra3d.xr.frames')
        await pg.screenshot(path=f'{OUT}/vr_orrery.png')
        await pg.evaluate("(()=>{const r=__xrDevice.controllers.right; r.updateAxes('thumbstick',0.9,0);})()"); await asyncio.sleep(1)
        await pg.evaluate("__xrDevice.controllers.right.updateAxes('thumbstick',0,0)")
        rep['after_stick'] = await pg.evaluate('__astra3d.xr.lastAction')
        # trigger = switch to the sky view
        await pg.evaluate("(()=>{const r=__xrDevice.controllers.right; r.updateButtonValue('trigger',1);})()"); await asyncio.sleep(0.5)
        await pg.evaluate("__xrDevice.controllers.right.updateButtonValue('trigger',0)"); await asyncio.sleep(2)
        rep['mode_after_trigger'] = await pg.evaluate('__astra3d.mode'); rep['frames_total'] = await pg.evaluate('__astra3d.xr.frames')
        await pg.screenshot(path=f'{OUT}/vr_sky.png')
        await pg.evaluate("__xrDevice.controllers.right.updateButtonValue('squeeze',1)"); await asyncio.sleep(1.5)
        rep['timelapse'] = await pg.evaluate('__astra3d.xr.lastAction'); rep['shift_days'] = await pg.evaluate('HiveAstraApp.state.shiftDays')
        await pg.evaluate("__xrDevice.controllers.right.updateButtonValue('squeeze',0)"); await asyncio.sleep(0.5)
        await pg.evaluate("__astra3d.xr.enter()"); await asyncio.sleep(1.5)
        rep['exited'] = not await pg.evaluate('__astra3d.renderer.xr.isPresenting'); rep['root_scale_restored'] = await pg.evaluate('__astra3d.bodies.earth.group.parent.scale.x')
        rep['perf'] = await pg.evaluate('__astra3d.perf()'); rep['errors'] = errs
        json.dump(rep, open(f'{OUT}/report.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
        await b.close()
asyncio.run(main())

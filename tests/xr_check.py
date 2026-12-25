"""Hive Astra v4 WebXR check with an emulated Meta Quest 3 (iwer 2.x, MIT, test-only)."""
import asyncio, json, os
from playwright.async_api import async_playwright
IW = open(os.environ.get('IWER', '/workspace/hive-academy-vr-tools/node_modules/iwer/build/iwer.min.js')).read()
BASE = os.environ.get('BASE', 'http://127.0.0.1:8941/'); CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
INIT = IW + "\n;(function(){const d=new IWER.XRDevice(IWER.metaQuest3);d.installRuntime({forceInstall:true});window.__xrDevice=d;})();"
OUT = os.environ.get('OUT', '/workspace/hive-astra-work/shots-v4/vr'); os.makedirs(OUT, exist_ok=True)
HELP = '''window.R=()=>{const r=__astra3d.bodies.earth.group.parent;return{p:r.position.toArray(),q:r.quaternion.toArray(),s:r.scale.x}};
window.H=__xrDevice.controllers;window.wait=async(n=3)=>{const f=__astra3d.xr.frames;while(__astra3d.xr.frames<f+n)await new Promise(r=>setTimeout(r,20))};
window.btn=(h,b,v)=>H[h].updateButtonValue(b,v);window.tap=async(h,b)=>{btn(h,b,1);await wait();btn(h,b,0);await wait()};0'''   # ends in 0: Playwright would call a trailing function
def near(a, b, tol, what): assert abs(a - b) < tol, f'{what}: {a} vs {b}'
async def grab(pg):
    """Grip = hold the model: move, turn, resize with two hands, stay on release, stick press resets."""
    r0 = await pg.evaluate("(async()=>{H.right.position.set(.2,1.2,-.4);H.left.position.set(-.2,1.2,-.4);H.right.quaternion.set(0,0,0,1);H.left.quaternion.set(0,0,0,1);await tap('right','thumbstick');return R()})()")
    r1 = await pg.evaluate("(async()=>{btn('right','squeeze',1);await wait();H.right.position.set(.5,1.4,-.2);await wait();return R()})()")
    for i, d in enumerate([.3, .2, .2]): near(r1['p'][i] - r0['p'][i], d, 1e-3, f'one-hand move {i}')
    near(r1['s'], r0['s'], 1e-9, 'one hand keeps the size')
    r2 = await pg.evaluate("(async()=>{H.right.quaternion.set(0,Math.SQRT1_2,0,Math.SQRT1_2);await wait();return R()})()"); near(abs(r2['q'][1]), .5 ** .5, 1e-3, 'one-hand turn')
    r3 = await pg.evaluate("(async()=>{await tap('right','trigger');btn('right','squeeze',0);await wait();H.right.position.set(.2,1.2,-.4);H.right.quaternion.set(0,0,0,1);await wait();return{...R(),mode:__astra3d.mode}})()")
    assert r3['mode'] == 'orrery', 'trigger is ignored while holding'; near(r3['p'][0], r2['p'][0], 1e-4, 'stays where released')
    r4 = await pg.evaluate("(async()=>{btn('right','squeeze',1);btn('left','squeeze',1);await wait();H.right.position.set(.4,1.2,-.4);H.left.position.set(-.4,1.2,-.4);await wait();const o=R();btn('left','squeeze',0);btn('right','squeeze',0);await wait();return o})()"); near(r4['s'] / r0['s'], 2, .02, 'hands twice as far apart doubles the size')
    r5 = await pg.evaluate("(async()=>{await tap('right','thumbstick');return R()})()"); near(r5['s'], r0['s'], 1e-9, 'stick press resets size'); near(r5['p'][1], r0['p'][1], 1e-6, 'stick press resets height')
    return 'passed'
async def stormy_day(pg):
    """The 4 July 2026 look: at the time of the day's biggest flare the clock, the X-ray record and the name on the Sun agree, and the name sits level in your view."""
    s = await pg.evaluate("""(async()=>{const s=__astra3d.xr.stage,m=s.storm,v=s.film();for(let i=0;i<200&&!m.group.visible;i++)await wait(1);v.pause();const at=async t=>{const done=new Promise(r=>v.addEventListener('seeked',r,{once:true}));v.currentTime=t;await done;await wait()};
      await at(11.42);const cam=__astra3d.renderer.xr.getCamera().cameras[0],tilt=m.group.children.filter(q=>q.visible).map(q=>{const P=x=>q.localToWorld(q.position.clone().set(x,0,0)).project(cam),a=P(-.4),b=P(.4),e=cam.projectionMatrix.elements;return Math.atan2((b.y-a.y)/e[5],(b.x-a.x)/e[0])*180/Math.PI});
      const big={now:m.now,min:m.minute,xray:m.xray,strip:m.strip.visible,tilt};await at(6.9);const calm={now:m.now,min:m.minute};v.play();return{big,calm}})()""")
    big = s['big']; assert big['now'] == 'X1.3' and big['strip'], s; near(big['min'], 1251, 12, 'the clock at the biggest flare'); assert big['xray'] > 100, 'the X-ray record is still high just after it'
    assert big['tilt'] and max(abs(t) for t in big['tilt']) < 1.5, f"names sit level: {big['tilt']}"; assert s['calm']['now'] == '', f"no name between flares: {s['calm']}"
async def above_sun(pg):
    """Next trigger press after the sky: a huge Sun ahead and below, with moving footage; grip swings it, stick Y changes the distance, A changes the look."""
    await pg.evaluate("window.G=()=>{const s=__astra3d.xr.stage;return{on:s.on,look:s.look,pitch:s.pitch,az:s.az,far:s.far}}")
    a = await pg.evaluate("(async()=>{await tap('right','trigger');return G()})()"); assert a['on'], 'trigger after the sky goes above the Sun'
    assert .52 < a['pitch'] < .79, 'you look down at it by 30 to 45 degrees'
    await pg.wait_for_function('__astra3d.xr.stage.footage()', timeout=30000)
    b = await pg.evaluate("(async()=>{H.right.position.set(0,1.2,-.5);await wait();btn('right','squeeze',1);await wait();H.right.position.set(.15,1.0,-.5);await wait();btn('right','squeeze',0);await wait();H.right.position.set(0,1.2,-.5);await wait();return G()})()")
    assert b['az'] > a['az'] + .15 and b['pitch'] > a['pitch'] + .15, f'the Sun follows the hand: {a} {b}'
    c = await pg.evaluate("(async()=>{H.right.updateAxes('thumbstick',0,1);await wait(6);H.right.updateAxes('thumbstick',0,0);await wait();return G()})()"); assert c['far'] > b['far'], 'stick back moves you away'
    d = await pg.evaluate("(async()=>{await tap('right','thumbstick');return G()})()"); near(d['pitch'], a['pitch'], 1e-9, 'stick press resets the angle'); near(d['far'], a['far'], 1e-9, 'and the distance')
    seen = []
    for i in range(6):
        await pg.evaluate("tap('right','a-button')"); seen.append((await pg.evaluate('G()'))['look']); await pg.wait_for_function('__astra3d.xr.stage.footage()', timeout=30000)
        if seen[-1] == 2: await stormy_day(pg)
    assert seen == [1, 2, 3, 4, 5, 0], seen
    kept = await pg.evaluate("""(async()=>{const s=__astra3d.xr.stage,u=s.live.u,v=u.uFine.value.image,clip=u.uTex.value;
      const vids=[v,clip.image];vids.forEach(x=>Object.defineProperty(x,'readyState',{get:()=>1,configurable:true}));s.update(false);
      const ok=[v.tagName,clip.image.tagName,u.uFine.value.image===v,u.uConv.value.image===v,u.uTex.value===clip];vids.forEach(x=>delete x.readyState);return ok})()""")
    assert kept == ['VIDEO', 'VIDEO', True, True, True], f'the picture stays while a clip jumps back to its start: {kept}'
    names = await pg.evaluate("__astra3d.xr.stage.LOOKS.map(l => l.name)"); assert names[3:] == ['Boiling layers', 'Living Sun', 'Magnetic map'], names
    return 'passed'
async def main():
    errs, rep = [], {}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        c = await b.new_context(viewport={'width': 1280, 'height': 720}); await c.add_init_script(INIT)
        pg = await c.new_page()
        pg.on('console', lambda m: errs.append(m.type + ': ' + m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errs.append('pageerror ' + str(e)))
        await pg.goto(BASE + 'index.html?quality=mobile'); await pg.wait_for_function('window.__astra3d && __astra3d.ready', timeout=60000); await asyncio.sleep(3)
        rep['supported'] = await pg.evaluate('__astra3d.xr.supported'); rep['button_visible'] = await pg.evaluate("!document.getElementById('v4VR').hidden")
        await pg.evaluate(HELP); desk = await pg.evaluate('R()')
        await pg.click('#v4VR'); await asyncio.sleep(4)
        rep['presenting'] = await pg.evaluate('__astra3d.renderer.xr.isPresenting'); rep['frames_orrery'] = await pg.evaluate('__astra3d.xr.frames')
        await pg.screenshot(path=f'{OUT}/vr_orrery.png')
        rep['grab'] = await grab(pg)
        await pg.evaluate("(()=>{const r=__xrDevice.controllers.right; r.updateAxes('thumbstick',0.9,0);})()"); await asyncio.sleep(1)
        await pg.evaluate("__xrDevice.controllers.right.updateAxes('thumbstick',0,0)")
        rep['after_stick'] = await pg.evaluate('__astra3d.xr.lastAction')
        # trigger = switch to the sky view
        await pg.evaluate("(()=>{const r=__xrDevice.controllers.right; r.updateButtonValue('trigger',1);})()"); await asyncio.sleep(0.5)
        await pg.evaluate("__xrDevice.controllers.right.updateButtonValue('trigger',0)"); await asyncio.sleep(2)
        rep['mode_after_trigger'] = await pg.evaluate('__astra3d.mode'); rep['frames_total'] = await pg.evaluate('__astra3d.xr.frames')
        await pg.screenshot(path=f'{OUT}/vr_sky.png')
        # gripping in the sky view must not move the hidden model; A = time-lapse on/off
        before = await pg.evaluate('R()'); await pg.evaluate("(async()=>{btn('right','squeeze',1);await wait();H.right.position.set(0,1,0);await wait();btn('right','squeeze',0);await wait()})()"); assert before == await pg.evaluate('R()')
        await pg.evaluate("tap('right','a-button')"); await asyncio.sleep(1.5)
        rep['timelapse'] = await pg.evaluate('__astra3d.xr.lastAction'); rep['shift_days'] = await pg.evaluate('HiveAstraApp.state.shiftDays'); assert rep['timelapse'] == 'timelapse:on' and rep['shift_days'] > 0
        await pg.evaluate("tap('right','a-button')"); assert await pg.evaluate('__astra3d.xr.lastAction') == 'timelapse:off'
        rep['sun'] = await above_sun(pg); await pg.screenshot(path=f'{OUT}/vr_sun.png')
        await pg.evaluate("__astra3d.xr.enter()"); await asyncio.sleep(1.5)
        assert await pg.evaluate("!__astra3d.xr.stage.on && !__astra3d.xr.stage.footage() && __astra3d.mode === 'orrery'"), 'leaving VR stops the Sun view'
        rep['exited'] = not await pg.evaluate('__astra3d.renderer.xr.isPresenting'); back = await pg.evaluate('R()'); rep['root_scale_restored'] = back['s']; assert rep['exited'] and back == desk, 'exit restores the desktop view'
        rep['perf'] = await pg.evaluate('__astra3d.perf()'); rep['errors'] = errs
        json.dump(rep, open(f'{OUT}/report.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
        await b.close()
asyncio.run(main())

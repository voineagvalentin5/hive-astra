// Hive Astra v4 · WebXR (immersive-vr). Pattern from Skyborne's src/vr.js and the Earth Atlas core/xr.js:
// the solar system becomes a table-top model in front of you; the sky view surrounds you.
// Controls: grip (middle finger, hold) = grab the model and move, turn or tilt it with the hand; both grips = also resize it by moving the hands apart.
// Trigger = next view (model, sky, above the Sun). Above the Sun: grip = swing the Sun to another angle, A or X = change the footage, stick Y = nearer/farther.
// In the model and sky: A or X = time-lapse on/off, press the thumbstick = put the model back, thumbstick X = turn, thumbstick Y = model size.
import * as THREE from 'three';
import { size } from './storm.js';
export function setupXR({ renderer, button, scene, skyScene, root, bodies, RAD, getMode, setMode, getDate, togglePlay, skyRoot, camera, DATA, stage, startAtSun, reduced }) {
  const view = () => (stage.on ? 'sun' : getMode()), eyeHeight = () => renderer.xr.getCamera().position.y;
  const out = { stage, supported: false, presenting: false, frames: 0, update() {}, enter: null, lastAction: '' };
  if (!navigator.xr || !button) return out;
  renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local-floor');
  let session = null; const saved = {};
  navigator.xr.isSessionSupported('immersive-vr').then((ok) => { out.supported = ok; button.hidden = !ok; }).catch(() => {});
  async function enter() {
    if (session) { await session.end(); return; }
    try { session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'hand-tracking'] }); }
    catch (e) { console.warn('Hive Astra: VR session refused', e); session = null; return; }
    session.addEventListener('end', onEnd); await renderer.xr.setSession(session); onStart();
  }
  out.enter = enter; button.onclick = enter;
  // in-headset panel
  const flareOdds = () => { const f = window.HiveFlares; return f && f.d === new Date().toISOString().slice(0, 10) && f.noaa ? [f.pct(f.ours[1]), f.pct(f.noaa[1])] : null; };   // from flare-odds.js
  const pc = document.createElement('canvas'); pc.width = 1024; pc.height = 360; const pctx = pc.getContext('2d'); const ptex = new THREE.CanvasTexture(pc); ptex.colorSpace = THREE.SRGBColorSpace;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.225), new THREE.MeshBasicMaterial({ map: ptex, transparent: true, depthTest: false })); panel.renderOrder = 50; panel.visible = false; panel.add(stage.storm.strip);
  let lastPanel = 0;
  function drawPanel(date) {
    const z = pctx; z.clearRect(0, 0, 1024, 360); z.fillStyle = 'rgba(14,16,20,0.86)'; roundRect(z, 4, 4, 1016, 352, 28); z.fill(); z.strokeStyle = 'rgba(224,165,38,0.7)'; z.lineWidth = 4; z.stroke();
    z.fillStyle = '#e0a526'; z.font = '700 34px system-ui, sans-serif'; z.fillText('HIVE ASTRA', 40, 66);
    z.fillStyle = '#f3f0ea'; z.font = '600 40px system-ui, sans-serif'; z.fillText(stage.on ? 'Above the Sun · ' + stage.LOOKS[stage.look].name : getMode() === 'sky' ? 'Sky from here' : 'Solar system · real positions', 40, 128);
    z.fillStyle = '#c9c3b7'; z.font = '400 30px system-ui, sans-serif'; const lk = stage.LOOKS[stage.look], cl = stage.clips && stage.clips[lk.code]; z.fillText(stage.on ? lk.info : date.toUTCString().slice(0, 22) + ' UTC', 40, 182);
    z.fillStyle = '#9aa6b2'; z.font = '400 26px system-ui, sans-serif'; const sky = getMode() === 'sky';
    if (stage.on) { z.fillText('Hold grip: swing the Sun   ·   Stick ↑↓: nearer, farther', 40, 238); z.fillText('A or X: change the view   ·   Trigger: solar system', 40, 282); const st = stage.storm; z.fillText(st.group.visible ? `NASA/SDO at ${st.clock(st.minute)} UTC   ·   X-rays at class ${size(st.xray)}` : cl ? `NASA/SDO, ${new Date(cl.from).toUTCString().slice(5, 16)}: one day, sped up and stretched to fit` : lk.live && flareOdds() ? `Chance of an M flare today: Astra ${flareOdds()[0]}, NOAA ${flareOdds()[1]}` : 'Press stick: put it back', 40, 326); ptex.needsUpdate = true; return; }
    z.fillText(sky ? 'Trigger: back to the model   ·   A or X: time-lapse' : 'Hold grip: grab and move   ·   Both grips: resize', 40, 238);
    z.fillText(sky ? 'Stick ←→: turn the sky' : 'Trigger: sky view   ·   A or X: time-lapse', 40, 282); if (!sky) z.fillText('Press stick: put the model back', 40, 326);
    ptex.needsUpdate = true;
  }
  // controllers with pointer rays
  const pressed = new WeakMap();
  const ctrls = [0, 1].map((i) => { const c = renderer.xr.getController(i); const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]); const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xe0a526, transparent: true, opacity: 0.6 })); l.scale.z = 0.6; c.add(l); return c; });
  for (const c of ctrls) {
    c.addEventListener('select', () => { if (ctrls.some((k) => k.userData.grab)) return; go({ orrery: 'sky', sky: 'sun', sun: 'orrery' }[view()]); });
    c.add(c.userData.knob = new THREE.Mesh(new THREE.SphereGeometry(0.012, 20, 12), new THREE.MeshBasicMaterial({ color: 0xe0a526 }))); c.userData.knob.visible = false;
    c.addEventListener('connected', (e) => { c.userData.src = e.data; });
    c.addEventListener('disconnected', () => { release(c); c.userData.src = null; });
    c.addEventListener('squeezestart', () => { if (view() === 'sky') return; c.userData.grab = true; c.userData.knob.visible = true; restart(); buzz(c); out.lastAction = 'grab'; });
    c.addEventListener('squeezeend', () => release(c));
  }
  // Grabbing: every frame the model gets the same movement as the hand since the last frame, so it stays put in the hand and stays where it is let go.
  const MIN = 0.006, MAX = 0.3, was = [new THREE.Matrix4(), new THREE.Matrix4()], step = new THREE.Matrix4(), full = new THREE.Matrix4(), turn = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  const at = [0, 1, 2, 3].map(() => new THREE.Vector3()), one = new THREE.Vector3(1, 1, 1); let held = [], playing = false;
  function restart() { held = []; }
  function release(c) { if (!c.userData.grab) return; c.userData.grab = false; c.userData.knob.visible = false; restart(); out.lastAction = 'release'; }
  function buzz(c) { try { c.userData.src?.gamepad?.hapticActuators?.[0]?.pulse(0.5, 40); } catch (e) { /* no haptics */ } }
  function moveModel() {
    const now = ctrls.filter((c) => c.userData.grab && c.visible);
    if (now.length === held.length && now.every((c, i) => c === held[i]) && now.length) {
      if (now.length === 1) { step.copy(was[0]).invert().premultiply(now[0].matrix); full.copy(root.matrix).premultiply(step); full.decompose(root.position, root.quaternion, at[0]); }
      else {
        const [a0, b0, a1, b1] = at; a0.setFromMatrixPosition(was[0]); b0.setFromMatrixPosition(was[1]); a1.setFromMatrixPosition(now[0].matrix); b1.setFromMatrixPosition(now[1].matrix);
        const d0 = a0.distanceTo(b0), d1 = a1.distanceTo(b1);
        if (d0 > 0.02 && d1 > 0.02) {
          const size = THREE.MathUtils.clamp(root.scale.x * d1 / d0, MIN, MAX), k = size / root.scale.x;
          b0.sub(a0); const mid0 = a0.addScaledVector(b0, 0.5); b1.sub(a1); const mid1 = a1.addScaledVector(b1, 0.5);
          turn.setFromUnitVectors(b0.normalize(), b1.normalize()); root.position.sub(mid0).multiplyScalar(k).applyQuaternion(turn).add(mid1); root.quaternion.premultiply(turn); root.scale.setScalar(size);
        }
      }
      root.quaternion.normalize(); root.updateMatrix();
    }
    held = now; now.forEach((c, i) => was[i].copy(c.matrix));
  }
  // Above the Sun, the hand swings it around you: it keeps its distance and follows the hand's direction.
  const swing = new THREE.Vector2(), hand = new THREE.Vector2(); let swinging = null;
  function aim(c, v) { const p = at[0].setFromMatrixPosition(c.matrix); p.y -= stage.eye; return v.set(Math.atan2(p.x, -p.z), Math.atan2(-p.y, Math.hypot(p.x, p.z))); }
  function moveSun() {
    const c = ctrls.find((k) => k.userData.grab && k.visible) || null; if (c) { aim(c, hand); if (c === swinging) { const d = hand.x - swing.x; stage.az += Math.atan2(Math.sin(d), Math.cos(d)); stage.pitch += hand.y - swing.y; } swing.copy(hand); } swinging = c;
  }
  function go(to) {
    stage.leave(); if (to === 'sun') { if (getMode() !== 'orrery') setMode('orrery'); if (playing) { playing = false; togglePlay(false); } stage.enter(eyeHeight()); } else setMode(to);
    out.lastAction = 'switch:' + to; reparent(); lastPanel = 0;
  }
  out.go = go;
  function place() { root.scale.setScalar(XR_SCALE); root.position.set(0, 1.05, -1.1); root.quaternion.identity(); root.updateMatrix(); restart(); }
  const labels = []; let waitSun = 0;
  // Labels live inside the scaled solar-system group (scale ~0.024), so they are sized in model units: width 6 -> ~15 cm in the headset.
  function makeLabel(text) { const c = document.createElement('canvas'); c.width = 512; c.height = 128; const z = c.getContext('2d'); z.font = '700 84px system-ui, sans-serif'; z.textAlign = 'center'; z.lineJoin = 'round'; z.lineWidth = 14; z.strokeStyle = 'rgba(0,0,0,0.85)'; z.strokeText(text, 256, 92); z.fillStyle = '#ffe1a9'; z.fillText(text, 256, 92); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, depthTest: false, transparent: true })); s.scale.set(6.4, 1.6, 1); s.renderOrder = 60; return s; }
  function reparent() { const tgt = stage.on ? stage.scene : getMode() === 'sky' ? skyScene : scene; for (const c of ctrls) tgt.add(c); tgt.add(panel); ctrls.forEach(release);
    if (stage.on) { panel.position.set(-0.98, 1.2, -0.4); panel.rotation.set(0, 1.18, 0); } else { panel.position.set(0, 0.78, -0.75); panel.rotation.set(-0.5, 0, 0); } }
  const XR_SCALE = 0.024, BODY_BOOST = 2.6;
  function onStart() {
    out.presenting = true; saved.scale = root.scale.x; saved.pos = root.position.clone(); saved.rot = root.quaternion.clone(); place(); playing = false;
    for (const id in bodies) bodies[id].mesh.scale.setScalar(RAD[id] * BODY_BOOST);
    for (const id in bodies) { if (bodies[id].shell) bodies[id].shell.scale.setScalar(bodies[id].mesh.scale.x * (bodies[id].shell.userData.ra || 1.06)); }
    if (!labels.length) for (const id in bodies) { const nm = DATA.find((d) => d.id === id); if (!nm || id === 'moon') continue; const s = makeLabel(nm.short.toUpperCase()); const k = ['mercury', 'venus', 'earth', 'mars'].includes(id) ? 0.5 : 1; s.scale.multiplyScalar(k); s.position.set(0, RAD[id] * BODY_BOOST + 1.6 * k, 0); bodies[id].group.add(s); labels.push(s); }
    labels.forEach((s) => s.visible = true);
    panel.visible = true; stage.preload(); reparent(); lastPanel = 0; waitSun = startAtSun() ? 3 : 0;   // the headset height is known after the first frames
  }
  function onEnd() {
    stage.leave(); out.presenting = false; session = null; root.scale.setScalar(saved.scale || 1); root.position.copy(saved.pos || new THREE.Vector3()); if (saved.rot) root.quaternion.copy(saved.rot); ctrls.forEach(release); skyRoot.rotation.y = 0;
    for (const id in bodies) { bodies[id].mesh.scale.setScalar(RAD[id]); if (bodies[id].shell) bodies[id].shell.scale.setScalar(RAD[id] * (bodies[id].shell.userData.ra || 1.06)); }
    labels.forEach((s) => s.visible = false); panel.visible = false; togglePlay(false);
  }
  out.update = (dt, date) => {
    if (!renderer.xr.isPresenting) return; out.frames++;
    if (waitSun && !--waitSun) go('sun');
    if (stage.on) { moveSun(); stage.update(reduced(), renderer.xr.getCamera()); } else if (getMode() === 'sky') ctrls.forEach(release); else moveModel();
    const s = renderer.xr.getSession(); if (s) for (const src of s.inputSources) {
      const gp = src.gamepad; if (!gp || gp.axes.length < 2) continue;
      const now = [3, 4].map((i) => !!gp.buttons[i]?.pressed), old = pressed.get(src) || []; pressed.set(src, now);
      if (now[0] && !old[0] && stage.on) { stage.reset(); out.lastAction = 'reset'; } else if (now[0] && !old[0] && getMode() !== 'sky') { place(); out.lastAction = 'reset'; }
      if (now[1] && !old[1] && stage.on) { stage.next(); lastPanel = 0; out.lastAction = 'look:' + stage.look; } else if (now[1] && !old[1]) { playing = !playing; togglePlay(playing); out.lastAction = 'timelapse:' + (playing ? 'on' : 'off'); } const ax = gp.axes.length >= 4 ? gp.axes[2] : gp.axes[0], ay = gp.axes.length >= 4 ? gp.axes[3] : gp.axes[1];
      if (stage.on) { if (Math.abs(ax) > 0.2) { stage.az += ax * dt * 0.8; out.lastAction = 'turn'; } if (Math.abs(ay) > 0.2) { stage.far *= 1 + ay * dt * 0.6; out.lastAction = 'distance'; } continue; }
      if (Math.abs(ax) > 0.2) { if (getMode() === 'sky') skyRoot.rotation.y -= ax * dt * 1.2; else root.quaternion.premultiply(turn.setFromAxisAngle(UP, ax * dt * 1.2)); out.lastAction = 'turn'; }
      if (Math.abs(ay) > 0.2 && getMode() !== 'sky' && !held.length) { const k = THREE.MathUtils.clamp(root.scale.x * (1 - ay * dt * 0.8), MIN, MAX); root.scale.setScalar(k); out.lastAction = 'scale'; }
    }
    if (performance.now() - lastPanel > 500) { lastPanel = performance.now(); drawPanel(date); }
  };
  return out;
}
function roundRect(z, x, y, w, h, r) { z.beginPath(); z.moveTo(x + r, y); z.arcTo(x + w, y, x + w, y + h, r); z.arcTo(x + w, y + h, x, y + h, r); z.arcTo(x, y + h, x, y, r); z.arcTo(x, y, x + w, y, r); z.closePath(); }

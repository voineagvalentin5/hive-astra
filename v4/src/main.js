// Hive Astra v4 · WebGL scene (Codex Hive Labs). Replaces the 2D orrery canvas when WebGL is available.
// Orrery: real heliocentric directions (Astronomy Engine), compressed distances, IAU body orientations, NASA Blue/Black
// Marble Earth with Skyborne-style atmosphere scattering, Saturn's rings, real BSC5 stars and a procedural Milky Way.
// Sky: the real sky from the observer's location and time (stars, Sun, Moon with its true phase, planets), under a
// physically based Rayleigh/Mie sky. WebXR: both views in a headset. Live Earth layers use only real feed values.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { A, PLANETS, DISP, helio, geoMoon, orientation, orbitPath, horizon, altAzToVec, skyMatrix, loadStars, M_EQJ_SCENE } from './ephem.js';
import { ATMO, makeAtmoShell, makeEarthMaterial, makePlanetMaterial, makeRingMaterial, makeSunMaterial, makeStarMaterial, makeMilkyWayMaterial, makeSkyMaterial } from './shaders.js';
import { createSunStage } from './sunstage.js'; import { setupXR } from './xr.js';
import { createOrrerySun } from './orrsun.js';
import { setupImmersive } from './immersive.js';

const P = new URLSearchParams(location.search);
const app = window.HiveAstraApp;
const $ = (id) => document.getElementById(id);
const BASE = 'v4/';
const TEX = 'assets/textures/';
function boot() {
  if (!app || !A || P.has('astra2d')) return null;
  const panel = $('scenePanel'), canvas2d = $('orrery'); if (!panel || !canvas2d) return null;
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); } catch (e) { console.warn('Hive Astra: WebGL unavailable, keeping the 2D orrery', e); return null; }
  const small = Math.min(innerWidth, innerHeight) < 600 || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
  const Q = P.get('quality') || (small ? 'mobile' : 'desktop');
  const q = Q === 'mobile' ? { dpr: 1.5, segs: 48, steps: 6, lsteps: 3, skySteps: 8, skyL: 3, tex: '1k', mag: 6.0 } : { dpr: 2, segs: 96, steps: 10, lsteps: 4, skySteps: 12, skyL: 4, tex: '2k', mag: 6.8 };
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, q.dpr));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0; renderer.outputColorSpace = THREE.SRGBColorSpace;
  const cv = renderer.domElement; cv.id = 'orrery3d'; cv.setAttribute('role', 'img');
  cv.setAttribute('aria-label', 'Interactive 3D solar system with planet positions computed for the selected date. Drag to orbit, scroll or pinch to zoom, click a planet to fly to it.');
  panel.insertBefore(cv, canvas2d.nextSibling); canvas2d.style.display = 'none';
  const oldLabels = $('sceneLabels'); if (oldLabels) oldLabels.style.display = 'none';
  const labelLayer = document.createElement('div'); labelLayer.id = 'sceneLabels3d'; labelLayer.setAttribute('aria-hidden', 'true'); panel.insertBefore(labelLayer, cv.nextSibling);
  document.body.classList.add('astra-v4-3d');

  // ---------- shared ----------
  const loader = new THREE.TextureLoader();
  const tex = (url, srgb = true) => { const t = loader.load(url, undefined, undefined, () => console.warn('Hive Astra: texture failed', url)); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const sphereGeo = new THREE.SphereGeometry(1, q.segs, q.segs / 2);
  const state = app.state; const DATA = app.DATA;
  const now = () => new Date(Date.now() + (state.shiftDays || 0) * 864e5);

  // ---------- orrery scene ----------
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x03050a);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.01, 4000); camera.position.set(0, 24, 50);
  const root = new THREE.Group(); scene.add(root);
  const celestial = new THREE.Group(); celestial.quaternion.setFromRotationMatrix(new THREE.Matrix4().setFromMatrix3(M_EQJ_SCENE)); scene.add(celestial);
  const starMat = makeStarMaterial(); starMat.uniforms.uMagLimit.value = q.mag; starMat.uniforms.uStarI.value = 9.0; starMat.uniforms.uGamma.value = 0.72;
  const starGeo = new THREE.BufferGeometry(); const stars = new THREE.Points(starGeo, starMat); stars.frustumCulled = false; stars.renderOrder = -10; celestial.add(stars);
  const mwMat = makeMilkyWayMaterial(); const mw = new THREE.Mesh(new THREE.SphereGeometry(950, 48, 24), mwMat); mw.renderOrder = -11; mw.frustumCulled = false; celestial.add(mw);
  let starData = null, starNames = null;
  const starsReady = Promise.all([loadStars(BASE + 'stars/bsc5.bin'), fetch(BASE + 'stars/bsc5_names.json').then((r) => r.ok ? r.json() : {}).catch(() => ({}))]).then(([d, names]) => {
    starData = d; starNames = names;
    for (const g of [starGeo, skyStarGeo]) {
      g.setAttribute('position', new THREE.BufferAttribute(d.dir, 3)); g.setAttribute('aMag', new THREE.BufferAttribute(d.mag, 1));
      g.setAttribute('aColor', new THREE.BufferAttribute(d.col, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(d.seed, 1));
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1000);
    }
    buildAsterisms();
  }).catch((e) => console.warn('Hive Astra: star catalogue unavailable', e));

  // Sun
  const RAD = { sun: 1.5, mercury: 0.17, venus: 0.3, earth: 0.34, moon: 0.095, mars: 0.22, jupiter: 0.9, saturn: 0.75, uranus: 0.5, neptune: 0.48 };
  const MOON_DISP = 1.5;
  const glowTex = radialTexture([[0, 'rgba(255,236,190,1)'], [0.08, 'rgba(255,214,140,0.85)'], [0.25, 'rgba(255,170,80,0.28)'], [0.6, 'rgba(255,140,50,0.06)'], [1, 'rgba(255,120,40,0)']]);
  const coronaTex = coronaTexture();
  const sunMat = makeSunMaterial(Q === 'mobile' ? 3 : 4);
  const sun = new THREE.Mesh(new THREE.SphereGeometry(1, 160, 80), sunMat); sun.scale.setScalar(RAD.sun); root.add(sun);
  // Sun observatory: a live SDO disk image can be projected onto the Earth-facing side of the model (orthographic, as seen from Earth, solar north up)
  sunMat.uniforms.uDisk.value.needsUpdate = true;
  const tmpQ2 = new THREE.Quaternion();
  const sunDisk = { lock: true, mix: 0, target: 0, ready: false, loaded: '',
    load(url, radius, cb) { if (url === this.loaded) { cb && cb(true); return; } loader.load(url, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const old = sunMat.uniforms.uDisk.value; sunMat.uniforms.uDisk.value = t; if (old && old.dispose) old.dispose(); sunMat.uniforms.uDiskR.value = radius; this.ready = true; this.loaded = url; cb && cb(true); }, undefined, () => { this.ready = false; cb && cb(false); }); },
    grain(on) { sunMat.uniforms.uGrain.value = on ? 1 : 0; },
    setOn(on) { this.target = on && this.ready ? 1 : 0; }, clear() { this.target = 0; this.ready = false; this.loaded = ''; } };
  const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.4 }));
  sunGlow.scale.setScalar(RAD.sun * 10); root.add(sunGlow);
  const sunGlare = new THREE.Sprite(new THREE.SpriteMaterial({ map: coronaTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9 }));
  sunGlare.scale.setScalar(RAD.sun * 9); root.add(sunGlare);
  // Default 3D Sun: the VR "Above the Sun" 171 Å footage, mapped onto the Earth-facing side. The drawn shader stays underneath as the far side and the fallback.
  const living = createOrrerySun({ base: BASE, radius: RAD.sun, reduced: () => !!state.lowMotion, panelVisible: () => visible && state.activeTab === 'explore' && !document.hidden });
  root.add(living.group); scene.add(living.skirtRig);

  // Planets + Moon
  const bodies = {};
  const ringTex = tex(TEX + 'saturn-ring.webp');
  const earthDay = tex(`${BASE}textures/day_${q.tex}.webp`), earthNight = tex(`${BASE}textures/night_${q.tex}.webp`);
  for (const id of [...PLANETS, 'moon']) {
    const group = new THREE.Group(); group.name = id; root.add(group);
    let mat;
    if (id === 'earth') mat = makeEarthMaterial(earthDay, earthNight);
    else mat = makePlanetMaterial(tex(TEX + id + '.webp'), { wrap: id === 'venus' ? 0.25 : ['jupiter', 'saturn', 'uranus', 'neptune'].includes(id) ? 0.08 : 0, limb: ['jupiter', 'saturn', 'uranus', 'neptune', 'venus'].includes(id) ? 1 : 0.15, ring: id === 'saturn', ringTex, amb: id === 'moon' ? 0.02 : 0.015, tone: { jupiter: 1.9, saturn: 1.6, uranus: 2.4, venus: 1.35, neptune: 1.2 }[id] || 1.1, gain: { uranus: 0.5, jupiter: 0.85, saturn: 0.9, venus: 0.85, neptune: 0.85 }[id] || 1 });
    const mesh = new THREE.Mesh(sphereGeo, mat); mesh.scale.setScalar(RAD[id]); group.add(mesh);
    const b = { id, group, mesh, mat, R: RAD[id], pos: new THREE.Vector3() };
    if (ATMO[id]) {
      const sm = makeAtmoShell(ATMO[id], q.steps, q.lsteps); const shell = new THREE.Mesh(sphereGeo, sm);
      shell.scale.setScalar(RAD[id] * ATMO[id].ra); shell.userData.ra = ATMO[id].ra; shell.renderOrder = 2; group.add(shell); b.shell = shell;
    }
    if (id === 'saturn') {
      const rm = makeRingMaterial(ringTex); const ring = new THREE.Mesh(new THREE.RingGeometry(1.24, 2.27, 128, 1), rm);
      ring.rotation.x = -Math.PI / 2; mesh.add(ring); ring.renderOrder = 3; b.ring = ring;
    }
    bodies[id] = b;
  }
  // orbit paths from the ephemeris (one sidereal period from today), plus the Moon's path around Earth
  const orbitGroup = new THREE.Group(); root.add(orbitGroup);
  const orbitLines = {};
  function buildOrbits() {
    const t0 = new Date();
    for (const id of PLANETS) {
      const per = DATA.find((x) => x.id === id).period; const pts = orbitPath(id, per, t0, id === 'mercury' ? 160 : 256);
      const inner = ['mercury', 'venus', 'earth', 'mars'].includes(id);
      const m = new THREE.LineBasicMaterial({ color: inner ? 0xc1a174 : 0x6485af, transparent: true, opacity: inner ? 0.34 : 0.3, depthWrite: false });
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), m); orbitGroup.add(l); orbitLines[id] = l;
    }
    const mp = []; const v = new THREE.Vector3(); for (let i = 0; i <= 128; i++) { geoMoon(new Date(t0.getTime() + i / 128 * 27.3217 * 864e5), v); mp.push(v.clone().normalize().multiplyScalar(MOON_DISP)); }
    const ml = new THREE.Line(new THREE.BufferGeometry().setFromPoints(mp), new THREE.LineBasicMaterial({ color: 0x9aa4ad, transparent: true, opacity: 0.25, depthWrite: false }));
    bodies.earth.group.add(ml); orbitLines.moon = ml;
  }
  buildOrbits();

  // ---------- Earth layers (live, real values only) ----------
  const layerKey = 'astra-v4-layers';
  const layers = Object.assign({ orbits: true, labels: true, milkyway: true, quakes: true, iss: true, plates: false, patterns: true }, (() => { try { return JSON.parse(localStorage.getItem(layerKey) || '{}'); } catch (e) { return {}; } })());
  const earthMesh = bodies.earth.mesh;
  const llv = (lat, lon, r = 1) => { const la = lat * Math.PI / 180, lo = lon * Math.PI / 180, c = Math.cos(la); return new THREE.Vector3(r * c * Math.cos(lo), r * Math.sin(la), -r * c * Math.sin(lo)); };
  const quakeMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPx: { value: renderer.getPixelRatio() } },
    vertexShader: `attribute float aMag; attribute vec3 aColor; uniform float uPx; varying vec3 vC; void main(){ vC = aColor; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; float seen = length(modelMatrix[0].xyz) * projectionMatrix[1][1] / max(-mv.z, 1e-4); gl_PointSize = (2.5 + max(aMag - 2.5, 0.0) * 2.2) * uPx * clamp(seen * 3.0, 0.12, 1.0); }`,
    fragmentShader: `varying vec3 vC; void main(){ vec2 p = gl_PointCoord * 2.0 - 1.0; float r = dot(p, p); if (r > 1.0) discard; float a = exp(-r * 2.5) + 0.35 * smoothstep(0.75, 0.9, r) * (1.0 - smoothstep(0.9, 1.0, r)); gl_FragColor = vec4(vC * a, 1.0); }`,
  });
  const quakes = new THREE.Points(new THREE.BufferGeometry(), quakeMat); quakes.renderOrder = 4; earthMesh.add(quakes);
  const issMat = new THREE.SpriteMaterial({ map: diamondTexture(), depthWrite: false, transparent: true, sizeAttenuation: false });
  const iss = new THREE.Sprite(issMat); iss.scale.setScalar(0.035); iss.visible = false; earthMesh.add(iss);
  let plates = null, platesLoading = false;
  function updateLiveLayers() {
    const o = app.obs || {}; const pts = o.usgs && Array.isArray(o.usgs.points) ? o.usgs.points : [];
    const pos = new Float32Array(pts.length * 3), mag = new Float32Array(pts.length), col = new Float32Array(pts.length * 3);
    pts.forEach((p, i) => { llv(p.lat, p.lon, 1.004).toArray(pos, i * 3); mag[i] = p.mag; const d = Math.min(p.depth / 300, 1); col.set([1.0 - 0.4 * d, 0.55 - 0.35 * d, 0.15 + 0.75 * d], i * 3); });
    quakes.geometry.dispose(); quakes.geometry = new THREE.BufferGeometry(); quakes.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    quakes.geometry.setAttribute('aMag', new THREE.BufferAttribute(mag, 1)); quakes.geometry.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    const s = o.iss; if (s && Number.isFinite(+s.latitude) && Number.isFinite(+s.longitude)) { iss.position.copy(llv(+s.latitude, +s.longitude, 1 + (+s.altitude || 420) / 6371)); iss.userData.ok = true; } else iss.userData.ok = false;
    renderLayerPanel();
  }
  async function ensurePlates() {
    if (plates || platesLoading) return; platesLoading = true;
    try {
      const d = await (await fetch(BASE + 'data/plates_pb2002.json')).json();
      const cols = [0xff7a59, 0x5ad1ff, 0xffd166, 0xb388ff, 0x9be564, 0xff6fb5, 0xff9f43].map((c) => new THREE.Color(c));
      const pos = [], col = [];
      for (const [cls, flat] of d.b) for (let i = 0; i + 3 < flat.length; i += 2) { const a = llv(flat[i], flat[i + 1], 1.003), b = llv(flat[i + 2], flat[i + 3], 1.003); pos.push(a.x, a.y, a.z, b.x, b.y, b.z); const c = cols[cls] || cols[0]; col.push(c.r, c.g, c.b, c.r, c.g, c.b); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      plates = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.75, depthWrite: false })); plates.renderOrder = 4; earthMesh.add(plates);
      plates.userData.classes = d.classes;
    } catch (e) { console.warn('Hive Astra: plate boundaries unavailable', e); }
    platesLoading = false; applyLayers(); renderLayerPanel();
  }
  window.addEventListener('astra:obs', updateLiveLayers);

  // ---------- sky-from-here scene ----------
  const skyScene = new THREE.Scene();
  const skyCam = new THREE.PerspectiveCamera(70, 1, 0.1, 4000);
  const skyRoot = new THREE.Group(); skyScene.add(skyRoot);
  const skyMat = makeSkyMaterial(q.skySteps, q.skyL); const dome = new THREE.Mesh(new THREE.SphereGeometry(980, 64, 32), skyMat); dome.renderOrder = -20; dome.frustumCulled = false; skyRoot.add(dome);
  const skyCel = new THREE.Group(); skyRoot.add(skyCel);
  const skyStarMat = makeStarMaterial(); skyStarMat.uniforms.uCut.value = 1; skyStarMat.uniforms.uMagLimit.value = Math.min(q.mag, 6.3); skyStarMat.uniforms.uPixelScale.value = 1.1; skyStarMat.uniforms.uSunWash.value = 1; skyStarMat.uniforms.uGamma.value = 0.8; skyStarMat.uniforms.uStarI.value = 14;
  const skyStarGeo = new THREE.BufferGeometry(); const skyStars = new THREE.Points(skyStarGeo, skyStarMat); skyStars.frustumCulled = false; skyStars.renderOrder = -9; skyCel.add(skyStars);
  const skyMwMat = makeMilkyWayMaterial(); skyMwMat.uniforms.uCut.value = 1; const skyMw = new THREE.Mesh(new THREE.SphereGeometry(950, 48, 24), skyMwMat); skyMw.renderOrder = -10; skyMw.frustumCulled = false; skyCel.add(skyMw);
  const asterisms = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x8fb4e6, transparent: true, opacity: 0.28, depthWrite: false })); asterisms.frustumCulled = false; skyCel.add(asterisms);
  const ASTERISMS = [['Dubhe', 'Merak'], ['Merak', 'Phecda'], ['Phecda', 'Megrez'], ['Megrez', 'Dubhe'], ['Megrez', 'Alioth'], ['Alioth', 'Mizar'], ['Mizar', 'Alkaid'],
    ['Betelgeuse', 'Bellatrix'], ['Betelgeuse', 'Alnitak'], ['Bellatrix', 'Mintaka'], ['Alnitak', 'Alnilam'], ['Alnilam', 'Mintaka'], ['Alnitak', 'Saiph'], ['Mintaka', 'Rigel'],
    ['Caph', 'Schedar'], ['Schedar', 'Gamma Cas'], ['Gamma Cas', 'Ruchbah'], ['Ruchbah', 'Segin'], ['Vega', 'Deneb'], ['Deneb', 'Altair'], ['Altair', 'Vega'], ['Acrux', 'Mimosa']];
  function buildAsterisms() {
    if (!starData || !starNames) return; const p = [];
    for (const [a, b] of ASTERISMS) { const i = starNames[a], j = starNames[b]; if (i == null || j == null) continue; for (const k of [i, j]) p.push(starData.dir[k * 3] * 940, starData.dir[k * 3 + 1] * 940, starData.dir[k * 3 + 2] * 940); }
    asterisms.geometry.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  }
  const horizonLine = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 180 }, (_, i) => new THREE.Vector3(Math.sin(i / 180 * Math.PI * 2) * 900, 0, -Math.cos(i / 180 * Math.PI * 2) * 900))), new THREE.LineBasicMaterial({ color: 0xc69757, transparent: true, opacity: 0.45, depthWrite: false }));
  skyRoot.add(horizonLine);
  const skySun = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); skySun.scale.setScalar(60); skyRoot.add(skySun);
  const skySunDisk = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTexture([[0, 'rgba(255,255,250,1)'], [0.42, 'rgba(255,250,235,1)'], [0.5, 'rgba(255,240,210,0.0)'], [1, 'rgba(0,0,0,0)']]), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); skySunDisk.scale.setScalar(900 * Math.tan(0.53 * 3 * Math.PI / 180) * 2); skyRoot.add(skySunDisk);
  const skyMoonMat = makePlanetMaterial(tex(TEX + 'moon.webp'), { amb: 0.0, litAlpha: true }); skyMoonMat.uniforms.uLitAlpha.value = 1; const skyMoon = new THREE.Mesh(sphereGeo, skyMoonMat); skyMoon.scale.setScalar(880 * Math.tan(0.26 * 3 * Math.PI / 180)); skyRoot.add(skyMoon);
  const PCOL = { mercury: '#cfc6b8', venus: '#fff4d6', mars: '#ff9a6b', jupiter: '#ffe9c4', saturn: '#f2dca0', uranus: '#bff1f2', neptune: '#9cc0ff' };
  const skyPlanets = {};
  for (const id of PLANETS.filter((x) => x !== 'earth')) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTexture([[0, '#fff'], [0.18, PCOL[id]], [0.4, 'rgba(255,255,255,0.18)'], [1, 'rgba(255,255,255,0)']]), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); skyRoot.add(s); skyPlanets[id] = s; }
  const sky = { yaw: Math.PI, pitch: 0.42, fov: 70, info: null, lastCalc: 0, lastKey: '' };

  // ---------- state, camera flight ----------
  let mode = P.get('view') === 'sky' ? 'sky' : 'orrery';
  const controls = new OrbitControls(camera, cv); controls.enableDamping = true; controls.dampingFactor = 0.08; controls.rotateSpeed = 0.6; controls.zoomSpeed = 0.9; controls.maxDistance = 160; controls.minDistance = 0.4; controls.enablePan = false;
  controls.autoRotateSpeed = 0.18;
  let focusId = null; const prevFocus = new THREE.Vector3(); let fly = null;
  function bodyPos(id, out) { return id === 'sun' ? out.set(0, 0, 0).applyMatrix4(root.matrixWorld) : bodies[id].group.getWorldPosition(out); }
  // While an SDO photo is on the Sun, keep the camera where only the photographed (Earth-facing) side can be seen.
  // From distance d the visible cap ends asin(R/d) short of the half-way line, which is the room there is to turn.
  const LOCK_MAX = 4.4;   // stay on the Sun's side of Earth (about 5.2 units out)
  let lockHeld = false; const lkO = new THREE.Vector3(), lkE = new THREE.Vector3(), lkX = new THREE.Vector3();
  function sunLocked() { return sunDisk.lock && sunDisk.target > 0 && focusId === 'sun'; }
  function lockSunView(dt) {
    if (!sunLocked()) { lockHeld = false; return; }
    lkO.copy(camera.position).sub(controls.target); const d0 = lkO.length(); lkE.copy(sunMat.uniforms.uDiskE.value);
    const ease = lockHeld ? 0 : Math.exp(-dt * 5); let d = d0; if (d > LOCK_MAX) d = LOCK_MAX + (d - LOCK_MAX) * ease;
    const room = Math.max(0.01, Math.asin(Math.min(1, RAD.sun / d)) - 0.08), a = lkO.angleTo(lkE); let na = a; if (a > room) na = room + (a - room) * ease;
    if (na - room < 0.002 && d - LOCK_MAX < 0.01) lockHeld = true;
    if (na === a && d === d0) return;
    lkX.crossVectors(lkE, lkO); if (lkX.lengthSq() < 1e-10) lkX.set(0, 1, 0);
    camera.position.copy(controls.target).addScaledVector(lkE.applyAxisAngle(lkX.normalize(), na), d); camera.lookAt(controls.target); camera.updateMatrixWorld();
  }
  function focusDistance(id) { return id === 'sun' ? 54 : id === 'moon' ? 0.75 : Math.max(RAD[id] * 4.6, 1.0) * (id === 'saturn' ? 1.6 : 1); }
  function focus(id, instant = false, near = false, view = '') {
    focusId = id === 'sun' && !near ? null : id;
    const target = new THREE.Vector3(); if (focusId) bodyPos(focusId, target);
    let dist = id === 'sun' && near ? 7.5 : focusDistance(id || 'sun'); { const asp = panel.clientWidth / Math.max(1, panel.clientHeight); if (asp < 1) dist *= Math.min(2.4, 0.95 / asp); }   // portrait phones: fit the body's width and leave room for the bottom sheet
    const asp0 = panel.clientWidth / Math.max(1, panel.clientHeight); if (view === 'earth' && id === 'sun') dist = LOCK_MAX;   // Earth is ~5.2 units out: stay inside its orbit so it is not in the shot
    const dir = camera.position.clone().sub(controls.target).normalize();
    if (focusId && focusId !== 'sun') { const toSun = target.clone().negate().setY(0).normalize(); dir.copy(toSun).applyAxisAngle(new THREE.Vector3(0, 1, 0), 1.05); dir.y = 0.32; dir.normalize(); }   // three-quarter sunlit view: day side, terminator and night lights
    else if (focusId === 'sun') { if (view === 'earth') { bodyPos('earth', dir).sub(target); dir.y += 0.04 * dir.length(); dir.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), asp0 < 1 ? 0.25 : 0.2); } else dir.set(0.35, 0.25, 0.9).normalize(); }
    else dir.set(0, 0.43, 0.9).normalize();
    const endPos = target.clone().addScaledVector(dir, dist);
    controls.minDistance = focusId ? RAD[focusId] * (ATMO[focusId] ? ATMO[focusId].ra * 1.2 : 1.6) : 3;
    if (instant || state.lowMotion) { controls.target.copy(target); camera.position.copy(endPos); prevFocus.copy(target); fly = null; return; }
    fly = { t: 0, dur: 1.6, fromT: controls.target.clone(), fromP: camera.position.clone(), toT: target, offset: endPos.clone().sub(target), id: focusId };
  }
  // ----- Earth dive helpers (camera only; the frame overlay is in earthdive.js) -----
  let hold = false; const q3 = new THREE.Quaternion();
  function saveView() { const t = bodyPos('earth', new THREE.Vector3()); return { offset: camera.position.clone().sub(t), focusId, mode }; }
  function dive(atlasD, ms) {
    if (mode !== 'orrery') setMode('orrery'); const target = bodyPos('earth', new THREE.Vector3()); focusId = 'earth';
    const dir = camera.position.clone().sub(target).normalize();
    const asp = panel.clientWidth / Math.max(1, panel.clientHeight), fa = camera.fov * Math.PI / 180, fb = (asp >= 1 ? 40 : Math.min(75, 2 * Math.atan(Math.tan(20 * Math.PI / 180) / asp) * 180 / Math.PI)) * Math.PI / 180;
    const aa = Math.atan(Math.tan(Math.asin(1 / atlasD)) * Math.tan(fa / 2) / Math.tan(fb / 2)), dist = RAD.earth / Math.sin(aa);   // same apparent Earth size as the Atlas
    controls.minDistance = Math.min(controls.minDistance, dist * 0.9);
    fly = { t: 0, dur: ms / 1000, fromT: controls.target.clone(), fromP: camera.position.clone(), toT: target, offset: dir.clone().multiplyScalar(dist), id: 'earth' };
    bodies.earth.mesh.getWorldQuaternion(q3); const l = dir.clone().applyQuaternion(q3.invert());      // sub-camera point in the Earth-fixed frame (+Y north, +X lon 0, -Z lon 90E)
    return { lat: Math.asin(Math.max(-1, Math.min(1, l.y))) * 180 / Math.PI, lon: Math.atan2(-l.z, l.x) * 180 / Math.PI, dist };
  }
  function undive(sv) { if (!sv) return; const target = bodyPos('earth', new THREE.Vector3()); focusId = sv.focusId || 'earth'; controls.minDistance = RAD.earth * (ATMO.earth ? ATMO.earth.ra * 1.2 : 1.6);
    fly = { t: 0, dur: 1.8, fromT: controls.target.clone(), fromP: camera.position.clone(), toT: target, offset: sv.offset.clone(), id: 'earth' }; }
  window.addEventListener('astra:select', (e) => {
    const id = e.detail.id;
    if (mode === 'orrery') focus(id, false, imm.active); else aimSkyAt(id);
    if (imm.active) imm.openDrawer(id);
  });

  // pointer picking: nearest body within a generous radius (bigger for touch); score = distance / allowed radius
  function pickAt(x, y, touch) {
    const pad = touch ? 30 : 18, minR = touch ? 34 : 20; let best = null, bs = 1;
    for (const o of projectedBodies()) { if (!o.vis) continue; const sc = Math.hypot(o.x - x, o.y - y) / Math.max(o.pr + pad, minR); if (sc < bs) { bs = sc; best = o; } }
    return best;
  }
  let down = null;
  cv.addEventListener('pointerdown', (e) => { imm.hover(null); down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  cv.addEventListener('pointerup', (e) => {
    if (!down) return; const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y); down = null; if (moved > 8 || mode !== 'orrery') return;
    const r = cv.getBoundingClientRect(); const hit = pickAt(e.clientX - r.left, e.clientY - r.top, e.pointerType !== 'mouse');
    if (!imm.active) imm.enter();                       // click anywhere on the orbit view opens the full-screen explorer
    if (hit) app.selectBody(hit.id);
  });
  cv.addEventListener('pointermove', (e) => {
    if (mode !== 'orrery' || e.pointerType !== 'mouse' || e.buttons) { imm.hover(null); return; }
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; const hit = pickAt(x, y, false);
    cv.style.cursor = hit ? 'pointer' : ''; imm.hover(hit ? { name: DATA.find((d) => d.id === hit.id).name } : null, x, y);
  });
  cv.addEventListener('pointerleave', () => imm.hover(null));
  // sky view: drag to look, wheel / pinch for field of view
  const ptrs = new Map(); let pinch0 = 0, fov0 = 70;
  cv.addEventListener('pointerdown', (e) => { if (mode !== 'sky') return; cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); fov0 = sky.fov; } });
  cv.addEventListener('pointermove', (e) => {
    if (mode !== 'sky' || !ptrs.has(e.pointerId)) return; const p = ptrs.get(e.pointerId);
    if (ptrs.size === 2) { p.x = e.clientX; p.y = e.clientY; const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch0) sky.fov = THREE.MathUtils.clamp(fov0 * pinch0 / d, 12, 100); return; }
    const k = sky.fov / 70 * 0.0042; sky.yaw += (e.clientX - p.x) * k; sky.pitch = THREE.MathUtils.clamp(sky.pitch + (e.clientY - p.y) * k, -0.3, 1.5); p.x = e.clientX; p.y = e.clientY;
  });
  const endPtr = (e) => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch0 = 0; };
  cv.addEventListener('pointerup', endPtr); cv.addEventListener('pointercancel', endPtr);
  cv.addEventListener('wheel', (e) => { if (mode !== 'sky') return; e.preventDefault(); sky.fov = THREE.MathUtils.clamp(sky.fov * (e.deltaY > 0 ? 1.08 : 0.93), 12, 100); }, { passive: false });

  // take over the existing scene buttons
  $('zoomIn').onclick = () => { if (mode === 'sky') sky.fov = Math.max(12, sky.fov / 1.25); else dolly(0.78); };
  $('zoomOut').onclick = () => { if (mode === 'sky') sky.fov = Math.min(100, sky.fov * 1.25); else dolly(1.28); };
  $('resetView').onclick = () => { if (mode === 'sky') { sky.fov = 70; aimSkyDefault(); } else focus('sun'); };
  function dolly(k) { const off = camera.position.clone().sub(controls.target); const d = THREE.MathUtils.clamp(off.length() * k, controls.minDistance, controls.maxDistance); camera.position.copy(controls.target).addScaledVector(off.normalize(), d); }

  // ---------- UI: view switch, layers, time-lapse, VR ----------
  const bar = document.createElement('div'); bar.className = 'v4-bar';
  bar.innerHTML = `<div class="v4-seg" role="group" aria-label="View"><button type="button" data-mode="orrery">☉ Solar system</button><button type="button" data-mode="sky">✦ Sky from here</button></div>
    <button type="button" class="v4-btn" id="v4Expand" aria-pressed="false" title="Open the full-screen explorer">⛶ Full screen</button>
    <button type="button" class="v4-btn" id="v4LayersBtn" aria-expanded="false" aria-controls="v4Layers">Layers ▾</button>
    <button type="button" class="v4-btn v4-vr" id="v4VR" hidden>VR</button>`;
  panel.appendChild(bar);
  const layerPanel = document.createElement('div'); layerPanel.className = 'v4-layers'; layerPanel.id = 'v4Layers'; layerPanel.hidden = true; panel.appendChild(layerPanel);
  const skyInfo = document.createElement('div'); skyInfo.className = 'v4-skyinfo'; skyInfo.hidden = true; skyInfo.setAttribute('aria-live', 'polite'); panel.appendChild(skyInfo);
  bar.querySelectorAll('[data-mode]').forEach((b) => b.onclick = () => setMode(b.dataset.mode));
  $('v4Expand').onclick = () => { if (imm.active) imm.exit(); else imm.enter(); };
  $('v4LayersBtn').onclick = () => { layerPanel.hidden = !layerPanel.hidden; $('v4LayersBtn').setAttribute('aria-expanded', String(!layerPanel.hidden)); renderLayerPanel(); };
  function renderLayerPanel() {
    if (layerPanel.hidden) return; const o = app.obs || {}; const st = o.status || {};
    const qn = o.usgs && Array.isArray(o.usgs.points) ? o.usgs.points.length : null;
    const quakeNote = qn != null ? `${qn} live events · USGS M2.5+ · past 24 h` : st.usgs && st.usgs.ok === false ? 'USGS feed unavailable · nothing drawn' : 'Waiting for USGS…';
    const issNote = iss.userData.ok ? `Reported ${o.iss && o.iss.timestamp ? new Date(o.iss.timestamp * 1000).toISOString().slice(11, 16) + ' UTC' : ''} · wheretheiss.at` : st.iss && st.iss.ok === false ? 'ISS feed unavailable · not drawn' : 'Waiting for ISS position…';
    const rows = [['orbits', 'Orbit paths', 'From the ephemeris, one orbit from today'], ['labels', 'Labels', ''], ['milkyway', 'Milky Way glow', 'Procedural, on the real galactic plane'],
      ['quakes', 'Earthquakes on Earth', quakeNote], ['iss', 'ISS on Earth', issNote], ['plates', 'Plate boundaries', 'PB2002 (Bird 2003), ODC-BY · Earth Atlas'], ['patterns', 'Star patterns (sky view)', 'Big Dipper, Orion, Cassiopeia, Summer Triangle']];
    layerPanel.innerHTML = `<div class="eyebrow gold">LAYERS</div>` + rows.map(([k, t, n]) => `<label class="v4-row"><input type="checkbox" data-layer="${k}" ${layers[k] ? 'checked' : ''}/><span><b>${t}</b>${n ? `<small>${n}</small>` : ''}</span></label>`).join('');
    layerPanel.querySelectorAll('[data-layer]').forEach((c) => c.onchange = () => { layers[c.dataset.layer] = c.checked; try { localStorage.setItem(layerKey, JSON.stringify(layers)); } catch (e) {} if (c.dataset.layer === 'plates' && c.checked) ensurePlates(); applyLayers(); });
  }
  function applyLayers() {
    orbitGroup.visible = layers.orbits; if (orbitLines.moon) orbitLines.moon.visible = layers.orbits; mw.visible = layers.milkyway; skyMw.visible = layers.milkyway;
    quakes.visible = layers.quakes; iss.visible = layers.iss && !!iss.userData.ok; if (plates) plates.visible = layers.plates; asterisms.visible = layers.patterns;
    labelLayer.style.display = layers.labels ? '' : 'none';
  }
  if (layers.plates) ensurePlates();
  // time-lapse
  const tb = document.querySelector('.time-bar'); const playBtn = document.createElement('button'); playBtn.type = 'button'; playBtn.className = 'today-button v4-play'; playBtn.id = 'v4Play'; playBtn.textContent = 'PLAY ▶'; playBtn.setAttribute('aria-pressed', 'false');
  if (tb) tb.insertBefore(playBtn, $('todayButton'));
  let playing = false, lastInspector = 0; playBtn.onclick = () => { playing = !playing; playBtn.textContent = playing ? 'PAUSE Ⅱ' : 'PLAY ▶'; playBtn.setAttribute('aria-pressed', String(playing)); };
  function stepTime(dt) {
    if (!playing || state.paused) return; const range = $('timeRange'); const rate = mode === 'sky' ? 15 / 1440 : 6; // sky: 15 min per second; orrery: 6 days per second
    let s = (state.shiftDays || 0) + dt * rate; if (s > 365) { s = 365; playing = false; playBtn.textContent = 'PLAY ▶'; }
    state.shiftDays = s; range.value = String(Math.round(s)); $('displayDate').textContent = app.dateLabel();
    const t = performance.now(); if (t - lastInspector > 600 && app.renderInspector) { lastInspector = t; app.renderInspector(); }
  }
  const tm = document.querySelector('.timemeta'); if (tm) tm.textContent = 'computed planetary positions';

  function setMode(m) {
    mode = m === 'sky' ? 'sky' : 'orrery'; bar.querySelectorAll('[data-mode]').forEach((b) => { b.classList.toggle('active', b.dataset.mode === mode); b.setAttribute('aria-pressed', String(b.dataset.mode === mode)); });
    controls.enabled = mode === 'orrery'; skyInfo.hidden = mode !== 'sky'; panel.classList.toggle('v4-skymode', mode === 'sky');
    cv.style.cursor = mode === 'sky' ? 'grab' : '';
    if (mode === 'sky') { sky.lastKey = ''; aimSkyDefault(true); }
    labelEls.clear(); labelLayer.innerHTML = '';
    try { if (imm.active && imm.drawerId) imm.openDrawer(imm.drawerId); } catch (e) {}
    try { history.replaceState(null, '', mode === 'sky' ? updateQuery('view', 'sky') : updateQuery('view', null)); } catch (e) {}
  }
  function updateQuery(k, v) { const u = new URL(location.href); if (v == null) u.searchParams.delete(k); else u.searchParams.set(k, v); return u.pathname + u.search + u.hash; }

  // ---------- labels ----------
  const labelEls = new Map();
  function labelEl(key, text, cls = '') { let el = labelEls.get(key); if (!el) { el = document.createElement('div'); el.className = 'scene-label ' + cls; labelLayer.appendChild(el); labelEls.set(key, el); } if (el.textContent !== text) el.textContent = text; return el; }
  const _v = new THREE.Vector3(), _w = new THREE.Vector3();
  function projectedBodies() {
    const r = cv.getBoundingClientRect(), out = [];
    for (const id of ['sun', ...PLANETS, 'moon']) {
      bodyPos(id, _w); _v.copy(_w).project(camera); const dist = _w.distanceTo(camera.position);
      const pr = (RAD[id] * root.scale.x) / (dist * Math.tan(camera.fov * Math.PI / 360)) * r.height / 2;
      out.push({ id, x: (_v.x + 1) / 2 * r.width, y: (1 - _v.y) / 2 * r.height, z: dist, pr, vis: _v.z < 1 && _v.z > -1 });
    }
    return out;
  }
  function updateOrreryLabels() {
    if (!layers.labels) return; const r = cv.getBoundingClientRect(); const items = projectedBodies(); const placed = [];
    const order = items.slice().sort((a, b) => (b.id === state.selected) - (a.id === state.selected) || a.z - b.z);
    const earthItem = items.find((o) => o.id === 'earth');
    for (const o of order) {
      const name = o.id === 'sun' ? 'SOL' : DATA.find((d) => d.id === o.id).short.toUpperCase();
      const el = labelEl(o.id, name, o.id === state.selected ? 'selected' : ''); el.classList.toggle('selected', o.id === state.selected);
      const x = o.x, y = o.y + Math.max(o.pr, 3) + 12; const w = el.offsetWidth || 40;
      let ok = o.vis && x > 10 && x < r.width - 10 && y > 70 && y < r.height - 30;
      if (o.id === 'moon' && earthItem && Math.hypot(o.x - earthItem.x, o.y - earthItem.y) < 22) ok = false;
      if (ok && items.some((p) => p !== o && p.vis && p.z < o.z && p.pr > 12 && Math.hypot(p.x - o.x, p.y - o.y) < p.pr)) ok = false;   // hidden behind a nearer body
      if (ok && placed.some((p) => Math.abs(x - p.x) < (w + p.w) / 2 + 6 && Math.abs(y - p.y) < 14)) ok = false;
      el.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`; el.style.left = '0'; el.style.top = '0'; el.style.opacity = ok ? '1' : '0'; if (ok) placed.push({ x, y, w });
    }
    // ISS tag when looking at Earth
    const issEl = labelEl('iss', 'ISS · REPORTED POSITION', 'v4-iss');
    let show = false; if (iss.visible && focusId === 'earth') { iss.getWorldPosition(_w); const e = bodyPos('earth', new THREE.Vector3()); const facing = _w.clone().sub(e).dot(camera.position.clone().sub(e)) > 0; _v.copy(_w).project(camera); if (facing && _v.z < 1) { show = true; issEl.style.transform = `translate(${(_v.x + 1) / 2 * r.width + 10}px,${(1 - _v.y) / 2 * r.height - 10}px)`; issEl.style.left = '0'; issEl.style.top = '0'; } }
    issEl.style.opacity = show ? '1' : '0';
  }

  // ---------- per-frame updates ----------
  let lastEph = 0, lastDateMs = 0; const sunWorld = new THREE.Vector3();
  function updateOrrery(date, force) {
    const ms = date.getTime();
    if (force || Math.abs(ms - lastDateMs) > 30000 || performance.now() - lastEph > 1000) {
      lastEph = performance.now(); lastDateMs = ms; const v = new THREE.Vector3();
      for (const id of PLANETS) { helio(id, date, v); const r = v.length(); bodies[id].group.position.copy(v).multiplyScalar(DISP(r) / r); orientation(id, date, bodies[id].mesh.quaternion); }
      geoMoon(date, v); bodies.moon.group.position.copy(bodies.earth.group.position).addScaledVector(v.normalize(), MOON_DISP); orientation('moon', date, bodies.moon.mesh.quaternion);
      orientation('sun', date, sun.quaternion);
    }
  }
  function updateUniforms(cam) {
    root.updateMatrixWorld(true); sunWorld.setFromMatrixPosition(root.matrixWorld); const camPos = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld); const s = root.scale.x;
    sunMat.uniforms.uCamPos.value.copy(camPos);
    { const du = sunMat.uniforms, e = du.uDiskE.value, up = du.uDiskUp.value; bodies.earth.group.getWorldPosition(e).sub(sunWorld).normalize();
      up.set(0, 1, 0).applyQuaternion(sun.getWorldQuaternion(tmpQ2)); up.addScaledVector(e, -up.dot(e)).normalize(); du.uDiskRt.value.crossVectors(up, e);
      const dist = camPos.distanceTo(sunWorld); const px = (RAD.sun * s) / Math.max(dist, 0.001) * (H / (2 * Math.tan(camera.fov * Math.PI / 360)));
      living.update({ earth: e, up, right: du.uDiskRt.value, camPos, sunPos: sunWorld, onScreen: dist > RAD.sun * s * 0.2, px, observatoryMix: sunDisk.mix, hidden: mode !== 'orrery' });
      const filmed = living.state.ready && living.state.mode !== 'shader' && sunDisk.mix < 0.5;
      sunGlow.material.opacity = filmed ? 0.04 : 0.4; sunGlare.material.opacity = filmed ? 0.12 : 0.9; }
    for (const id of [...PLANETS, 'moon']) {
      const b = bodies[id], c = b.group.getWorldPosition(new THREE.Vector3()), u = b.mat.uniforms;
      u.uCenter.value.copy(c); u.uCamPos.value.copy(camPos); u.uSunPos.value.copy(sunWorld); if (u.uRadius) u.uRadius.value = b.mesh.scale.x * s;
      if (b.shell) { const su = b.shell.material.uniforms; su.uCam.value.copy(camPos); su.uCenter.value.copy(c); su.uRadius.value = b.mesh.scale.x * s; su.uSunDir.value.copy(sunWorld).sub(c).normalize(); }
      if (b.ring) { const ru = b.ring.material.uniforms; ru.uCenter.value.copy(c); ru.uSunPos.value.copy(sunWorld); ru.uRadius.value = b.mesh.scale.x * s; u.uRingN.value.set(0, 1, 0).applyQuaternion(b.mesh.getWorldQuaternion(new THREE.Quaternion())); }
    }
  }
  function updateSky(date, force) {
    const obs = window.HiveAstraObserver ? window.HiveAstraObserver.get() : { name: 'Your sky', lat: 40, lon: -100 };
    const key = obs.lat + ',' + obs.lon;
    if (!force && key === sky.lastKey && Math.abs(date.getTime() - sky.lastCalc) < 20000) return;
    sky.lastKey = key; sky.lastCalc = date.getTime();
    const m = skyMatrix(date, obs); skyCel.quaternion.setFromRotationMatrix(new THREE.Matrix4().setFromMatrix3(m));
    const sunH = horizon('sun', date, obs), moonH = horizon('moon', date, obs);
    const sd = altAzToVec(sunH.alt, sunH.az); skyMat.uniforms.uSunDir.value.copy(sd); skyStarMat.uniforms.uSunDir.value.copy(sd);
    skySun.position.copy(sd).multiplyScalar(900); skySunDisk.position.copy(skySun.position); skySun.visible = skySunDisk.visible = sunH.alt > -1.5;
    const vis = THREE.MathUtils.clamp((-sunH.alt - 1) / 11, 0, 1); skyStarMat.uniforms.uVis.value = vis; skyMwMat.uniforms.uVis.value = Math.pow(THREE.MathUtils.clamp((-sunH.alt - 10) / 8, 0, 1), 2);
    skyMat.uniforms.uNight.value = vis; asterisms.material.opacity = 0.28 * vis;
    const md = altAzToVec(moonH.alt, moonH.az); skyMoon.position.copy(md).multiplyScalar(880); skyMoon.visible = moonH.alt > -1;
    // true phase: light the Moon from the real Sun-Moon geometry
    const sunVec = sd.clone().multiplyScalar(sunH.dist), moonVec = md.clone().multiplyScalar(moonH.dist); const L = sunVec.sub(moonVec).normalize();
    const mu = skyMoonMat.uniforms; mu.uCenter.value.copy(skyMoon.position); mu.uSunPos.value.copy(skyMoon.position).addScaledVector(L, 1e4); mu.uCamPos.value.set(0, 0, 0);
    const X = md.clone().negate(), Yup = new THREE.Vector3(0, 1, 0); const Y = Yup.sub(X.clone().multiplyScalar(Yup.dot(X))).normalize(); const Z = new THREE.Vector3().crossVectors(X, Y);
    skyMoon.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
    const rows = [];
    for (const id of Object.keys(skyPlanets)) {
      const h = horizon(id, date, obs); const s = skyPlanets[id]; let mag = 1; try { mag = A.Illumination(window.HiveAstraEphemName(id), date).mag; } catch (e) {}
      altAzToVec(h.alt, h.az, s.position).multiplyScalar(900); s.visible = h.alt > -0.5; s.scale.setScalar(THREE.MathUtils.clamp(42 - mag * 7, 16, 70)); s.material.opacity = THREE.MathUtils.clamp(0.55 + vis, 0, 1) * (sunH.alt > 0 && mag > -3 ? 0.25 : 1);
      rows.push({ id, alt: h.alt, az: h.az, mag });
    }
    let phase = null; try { phase = A.Illumination('Moon', date).phase_fraction; } catch (e) {}
    sky.info = { obs, sun: sunH, moon: moonH, phase, rows, date, vis };
    renderSkyInfo();
  }
  window.HiveAstraEphemName = (id) => ({ mercury: 'Mercury', venus: 'Venus', mars: 'Mars', jupiter: 'Jupiter', saturn: 'Saturn', uranus: 'Uranus', neptune: 'Neptune' }[id]);
  const compass = (az) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((az % 360) + 360) % 360 / 45) % 8];
  function renderSkyInfo() {
    const i = sky.info; if (!i || skyInfo.hidden) return;
    const loc = window.HiveAstraObserver ? window.HiveAstraObserver.short(i.obs) : 'Your sky';
    const t = i.date.toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });
    const up = i.rows.filter((r) => r.alt > 0).sort((a, b) => b.alt - a.alt).map((r) => `${cap(r.id)} ${Math.round(r.alt)}° ${compass(r.az)}`);
    const sunTxt = i.sun.alt > 0 ? `Sun up, ${Math.round(i.sun.alt)}°` : i.sun.alt > -6 ? 'Civil twilight' : i.sun.alt > -12 ? 'Nautical twilight' : i.sun.alt > -18 ? 'Astronomical twilight' : 'Dark sky';
    skyInfo.innerHTML = `<div class="eyebrow gold">SKY FROM ${esc(String(loc).toUpperCase())}</div><b>${esc(t)}</b>
      <div>${sunTxt} · Moon ${i.moon.alt > 0 ? Math.round(i.moon.alt) + '° up' : 'below horizon'}${i.phase != null ? `, ${Math.round(i.phase * 100)}% lit` : ''}</div>
      <div>${up.length ? 'Planets up: ' + up.join(' · ') : 'No bright planets above the horizon'}</div>
      <small>Computed with Astronomy Engine for this place and time · Sun and Moon drawn 3× larger · change place with “Observing from”</small>`;
  }
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  window.addEventListener('astra:observer', () => { sky.lastKey = ''; });
  function aimSkyAt(id) {
    const obs = window.HiveAstraObserver ? window.HiveAstraObserver.get() : { lat: 40, lon: -100 };
    if (id === 'earth' || !id) return aimSkyDefault();
    const h = horizon(id, now(), obs); if (h.alt < -2) return aimSkyDefault();
    sky.yaw = -h.az * Math.PI / 180; sky.pitch = THREE.MathUtils.clamp(h.alt * Math.PI / 180, -0.1, 1.4);
  }
  function aimSkyDefault(useSel) {
    if (useSel && state.selected && state.selected !== 'earth') { const obs = window.HiveAstraObserver ? window.HiveAstraObserver.get() : { lat: 40, lon: -100 }; const h = horizon(state.selected, now(), obs); if (h.alt > 3) { sky.yaw = -h.az * Math.PI / 180; sky.pitch = THREE.MathUtils.clamp(h.alt * Math.PI / 180, -0.1, 1.4); return; } }
    const obs = window.HiveAstraObserver ? window.HiveAstraObserver.get() : { lat: 40 }; sky.yaw = obs.lat >= 0 ? -Math.PI : 0; sky.pitch = 0.42;
  }
  function updateSkyLabels() {
    const r = cv.getBoundingClientRect(); const items = [];
    const cardinal = [['N', 0], ['E', 90], ['S', 180], ['W', 270]]; for (const [n, az] of cardinal) items.push({ key: 'c' + n, text: n, pos: altAzToVec(0.6, az).multiplyScalar(900), cls: 'v4-cardinal' });
    if (sky.info) {
      if (skySun.visible) items.push({ key: 'sun', text: 'SUN', pos: skySun.position, cls: state.selected === 'sun' ? 'selected' : '' });
      if (skyMoon.visible) items.push({ key: 'moon', text: 'MOON', pos: skyMoon.position, cls: state.selected === 'moon' ? 'selected' : '' });
      for (const id of Object.keys(skyPlanets)) if (skyPlanets[id].visible) items.push({ key: id, text: id.toUpperCase(), pos: skyPlanets[id].position, cls: state.selected === id ? 'selected' : '' });
      if (starData && starNames && sky.info.vis > 0.3) { skyCel.updateMatrixWorld(); for (const [nm, idx] of Object.entries(starNames)) { if (starData.mag[idx] > 1.6 && !['Polaris'].includes(nm)) continue; const p = new THREE.Vector3(starData.dir[idx * 3], starData.dir[idx * 3 + 1], starData.dir[idx * 3 + 2]).multiplyScalar(940).applyMatrix4(skyCel.matrixWorld); if (p.y < 0) continue; items.push({ key: 's' + nm, text: nm, pos: p, cls: 'v4-star' }); } }
    }
    const seen = new Set();
    for (const it of items) {
      seen.add(it.key); const el = labelEl(it.key, it.text, it.cls); _v.copy(it.pos).project(skyCam);
      const ok = _v.z < 1 && Math.abs(_v.x) < 1.05 && Math.abs(_v.y) < 1.05 && layers.labels; const off = it.cls === 'v4-cardinal' ? 0 : 14;
      el.style.left = '0'; el.style.top = '0'; el.style.transform = `translate(${(_v.x + 1) / 2 * r.width}px,${(1 - _v.y) / 2 * r.height + off}px) translate(-50%,-50%)`; el.style.opacity = ok ? '1' : '0';
    }
    for (const [k, el] of labelEls) if (!seen.has(k)) el.style.opacity = '0';
  }

  // ---------- resize / visibility ----------
  let W = 1, H = 1; function resize() { const r = panel.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height); renderer.setSize(W, H, false); cv.style.width = '100%'; cv.style.height = '100%'; camera.aspect = skyCam.aspect = W / H; camera.updateProjectionMatrix(); skyCam.updateProjectionMatrix(); starMat.uniforms.uPixelScale.value = renderer.getPixelRatio(); skyStarMat.uniforms.uPixelScale.value = renderer.getPixelRatio() * 1.1; quakeMat.uniforms.uPx.value = renderer.getPixelRatio(); }
  new ResizeObserver(resize).observe(panel); resize();
  let visible = true; try { new IntersectionObserver((e) => { visible = e[0].isIntersecting; }).observe(panel); } catch (e) {}

  // ---------- immersive full-screen explorer ----------
  const imm = setupImmersive({ onEnter: () => { if (!focusId && mode === 'orrery') dolly(1.22); }, panel, DATA, state, app, playBtn, sunDisk, dive, undive, saveView, setHold: (v) => { hold = !!v; }, now, resize, getMode: () => mode, setMode, focus: (id, inst, near, view) => focus(id, inst, near, view), aimSkyAt, horizon,
    observer: () => (window.HiveAstraObserver ? window.HiveAstraObserver.get() : { name: 'Your sky', lat: 40, lon: -100 }) });
  // ---------- XR ----------
  const stage = createSunStage({ base: BASE, celestial, home: scene });
  const xr = setupXR({ stage, startAtSun: () => imm.active && state.selected === 'sun', reduced: () => !!state.lowMotion, renderer, button: $('v4VR'), scene, skyScene, root, bodies, RAD, getMode: () => mode, setMode, getDate: now, togglePlay: (on) => { playing = on; playBtn.textContent = playing ? 'PAUSE Ⅱ' : 'PLAY ▶'; }, skyRoot, camera, skyCam, DATA });

  // ---------- loop ----------
  let tPrev = performance.now(); let frames = 0; const ft = []; let lastT = performance.now();
  const tmpQ = new THREE.Quaternion();
  function loop() {
    const tNow = performance.now(); const dt = Math.min((tNow - tPrev) / 1000, 0.1); tPrev = tNow; const t0 = performance.now(); ft.push(t0 - lastT); if (ft.length > 120) ft.shift(); lastT = t0;
    const presenting = renderer.xr.isPresenting;
    if (!presenting && (state.activeTab !== 'explore' || !visible || document.hidden || hold)) { living.pause(); return; }
    stepTime(dt); imm.update(dt, W, H, camera, presenting);
    const date = now();
    sunMat.uniforms.uTime.value += state.lowMotion ? 0 : dt;
    { const k = 1 - Math.exp(-dt * 4); sunDisk.mix += (sunDisk.target - sunDisk.mix) * k; if (Math.abs(sunDisk.target - sunDisk.mix) < 0.004) sunDisk.mix = sunDisk.target; sunMat.uniforms.uDiskMix.value = sunDisk.mix * 0.96; }
    if (presenting && stage.on) { celestial.position.set(0, 0, 0); xr.update(dt, date); updateUniforms(renderer.xr.getCamera()); renderer.render(stage.scene, camera); }
    else if (mode === 'orrery') {
      updateOrrery(date);
      if (fly) {
        fly.t = Math.min(1, fly.t + dt / fly.dur); const e = fly.t < 0.5 ? 4 * fly.t ** 3 : 1 - Math.pow(-2 * fly.t + 2, 3) / 2;
        const tgt = new THREE.Vector3(); if (fly.id) bodyPos(fly.id, tgt); fly.toT = tgt;
        controls.target.lerpVectors(fly.fromT, tgt, e); camera.position.lerpVectors(fly.fromP, tgt.clone().add(fly.offset), e);
        if (fly.t >= 1) { prevFocus.copy(tgt); fly = null; }
      } else if (focusId) { const p = bodyPos(focusId, new THREE.Vector3()); const d = p.clone().sub(prevFocus); camera.position.add(d); controls.target.add(d); prevFocus.copy(p); }
      controls.autoRotate = !state.paused && !state.lowMotion && !fly && !presenting && !sunLocked(); controls.autoRotateSpeed = focusId ? 0.35 : 0.18;
      if (!presenting) { controls.update(); if (!fly) lockSunView(dt); }
      celestial.position.copy(presenting ? new THREE.Vector3() : camera.position);
      xr.update(dt, date);   // first, so that the light and air follow a model that is being moved
      const cam = presenting ? renderer.xr.getCamera() : camera;
      updateUniforms(cam);
      // glare grows a little when the Sun is near the view centre
      if (!state.lowMotion) sunGlare.material.rotation += dt * 0.004;
      renderer.render(scene, camera);
      if (!presenting) updateOrreryLabels();
    } else {
      updateSky(date);
      skyStarMat.uniforms.uTime.value += dt; skyStarMat.uniforms.uTwinkle.value = state.lowMotion ? 0 : 1;
      if (!presenting) { skyCam.fov = sky.fov; skyCam.updateProjectionMatrix(); skyCam.quaternion.setFromEuler(new THREE.Euler(sky.pitch, sky.yaw, 0, 'YXZ')); skyCam.position.set(0, 0, 0); }
      xr.update(dt, date);
      renderer.render(skyScene, presenting ? camera : skyCam);
      if (!presenting) updateSkyLabels();
    }
    frames++;
  }
  // initial view: overview, then fly to the remembered body (if any)
  updateOrrery(now(), true); focus('sun', true);
  setMode(mode); applyLayers(); updateLiveLayers();
  if (state.selected && state.selected !== 'sun' && mode === 'orrery') setTimeout(() => focus(state.selected), 700);
  renderer.setAnimationLoop(loop);
  // honest labels on the scene now that positions are computed
  const badge = document.querySelector('.scene-badge'); if (badge) badge.innerHTML = '<i></i> REAL POSITIONS · WEBGL';
  const hint = document.querySelector('.scene-mousehint'); if (hint) hint.innerHTML = '<span>✥</span> DRAG TO ORBIT <span class="sep">/</span> SCROLL OR PINCH TO ZOOM <span class="sep">/</span> CLICK TO OPEN FULL SCREEN';

  const api = {
    active: true, version: 'v4', quality: Q, get mode() { return mode; }, setMode, focus, layers, applyLayers, ensurePlates,
    get ready() { return !!starData; }, starsReady, renderer, xr, imm, sunDisk, livingSun: living, pickAt, projectedBodies,
    perf: () => { const s = ft.slice().sort((a, b) => a - b); return { frames, medianMs: s[s.length >> 1] || 0, p95Ms: s[Math.floor(s.length * 0.95)] || 0, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, textures: renderer.info.memory.textures }; },
    sky, bodies, camera, controls, setPlaying: (on) => { if (playing !== !!on) playBtn.click(); },
  };
  return api;
}

function radialTexture(stops, size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size; const z = c.getContext('2d'); const g = z.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) g.addColorStop(o, col); z.fillStyle = g; z.fillRect(0, 0, size, size); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** The corona: soft streamers of uneven length that fade outward. An illustration, computed once. The disk fills the inner 2/9. */
function coronaTexture(size = 512) {
  const c = document.createElement('canvas'); c.width = c.height = size; const z = c.getContext('2d'), im = z.createImageData(size, size), R = size / 9;
  const waves = [[3, 0.4, 0.30], [5, 2.1, 0.26], [8, 4.4, 0.20], [13, 1.2, 0.13], [21, 5.3, 0.08], [34, 3.7, 0.05]];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = x + 0.5 - size / 2, dy = y + 0.5 - size / 2, r = Math.hypot(dx, dy) / R, a = Math.atan2(dy, dx), h = Math.max(r - 1, 0);
    let w = 0; for (const [n, ph, k] of waves) w += k * Math.sin(n * a + ph + 0.35 * Math.sin(2 * a + ph) + h * 0.12 * (n % 2 ? 1 : -1));
    const reach = 0.55 + 0.5 * Math.max(0, 0.45 + w), edge = Math.max(0, 1 - Math.max(0, r - 2.4) / 2.1);
    const v = (0.42 * Math.exp(-h / 0.1) + 0.3 * Math.exp(-h / reach)) * edge * edge + (((x * 7 + y * 13) % 5) - 2) / 1400, i = (y * size + x) * 4;
    im.data[i] = 255; im.data[i + 1] = 150 + 70 * Math.exp(-h / 0.25); im.data[i + 2] = 62 + 90 * Math.exp(-h / 0.2); im.data[i + 3] = r > 4.45 ? 0 : 255 * Math.min(1, Math.max(0, v));
  }
  z.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function diamondTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const z = c.getContext('2d'); z.translate(32, 32); z.rotate(Math.PI / 4);
  z.fillStyle = 'rgba(255,214,120,0.95)'; z.fillRect(-9, -9, 18, 18); z.strokeStyle = 'rgba(20,16,8,0.9)'; z.lineWidth = 3; z.strokeRect(-9, -9, 18, 18);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

try { const api = boot(); if (api) { window.HiveAstra3D = api; window.__astra3d = api; } } catch (e) { console.warn('Hive Astra: 3D scene failed, keeping the 2D orrery', e); const c = document.getElementById('orrery'); if (c) c.style.display = ''; const l = document.getElementById('sceneLabels'); if (l) l.style.display = ''; window.HiveAstra3D = { active: false, error: String(e) }; }

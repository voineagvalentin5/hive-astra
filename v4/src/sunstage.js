// Hive Astra v4 · "Above the Sun" (VR only): you stand on a small glass deck and look down on a huge Sun that hangs in front of and below you.
// The surface is a day of real NASA/SDO footage, sped up (built by tools/bake_sunvideo.py; one of them a day with 17 strong flares, each named as it goes off, see storm.js), or a surface made from a 3D simulation of layered convection (tools/bake_convection.py).
// From this close you can see only the near cap of a ball, so the photographed half is stretched to fill that cap: its edge lands on the edge you see,
// and the flames photographed off the edge stand up along it. It is footage on a model, not a simulation of the Sun.
import * as THREE from 'three';
import { createLiveSun } from './livesun.js';
import { createStorm } from './storm.js';
const TILE = 512, PAD = 16;   // as in tools/bake_convection.py
const R = 12, SEE = Math.PI / 180;                       // metres; big enough to feel huge, near enough for depth
const LOOKS = [
  { code: '0304', name: 'Fire · 304 Å', info: 'Real NASA footage. Helium gas near 50,000 °C.', glow: [0.85, 0.13, 0.02] },
  { code: '0171', name: 'Loops · 171 Å', info: 'Real NASA footage. Magnetic loops near 600,000 °C.', glow: [0.75, 0.47, 0.06] },
  { code: 'storm', rate: 0.5, grain: 0.3, name: 'Fireworks · 4 July 2026', info: 'Real NASA footage: 16 medium flares and a large one.', glow: [0.80, 0.40, 0.12] },
  { code: '', name: 'Boiling layers', info: 'Simulated: hot gas rises, spreads and sinks.', glow: [0.95, 0.36, 0.07] },
  { code: '', live: true, name: 'Living Sun', info: 'Simulated surface, calculated magnetic field.', glow: [0.95, 0.36, 0.07] },
  { code: '0171', map: true, name: 'Magnetic map', info: 'Real footage; field lines worked out from a NASA map.', glow: [0.75, 0.47, 0.06] },
];
export function createSunStage({ base, celestial, home }) {
  const scene = new THREE.Scene(), sun = new THREE.Group(); scene.add(sun);
  const out = { on: false, scene, look: 0, pitch: 38 * SEE, az: 0, far: 1.62, eye: 1.6, clips: null, LOOKS, footage: () => ready() };
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true;
  const grey = new THREE.DataTexture(new Uint8Array([165, 165, 165, 255]), 1, 1); grey.needsUpdate = true;
  const uni = { uTex: { value: blank }, uRad: { value: 0.427 }, uCap: { value: 1 }, uConv: { value: null }, uOn: { value: 0 }, uGrain: { value: 1 }, uGlow: { value: new THREE.Color() } };
  const ballVS = `varying vec3 vP; varying vec3 vE; void main(){ vP = position; vec3 c = modelMatrix[3].xyz; mat3 m = mat3(modelMatrix); vE = (cameraPosition - c) * m / dot(m[0], m[0]) - position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  // Convection tiles (tools/bake_convection.py): the same 3D simulation near its top (layer 0) and half-way down (layer 1), repeating without a seam.
  const cellsGLSL = `float cells(vec2 p, float layer){ p = fract(p) * ${TILE}.0 + ${PAD}.0; return texture2D(uConv, vec2((p.x + layer * ${TILE + 2 * PAD}.0) / ${2 * (TILE + 2 * PAD)}.0, p.y / ${TILE + 2 * PAD}.0)).r; }`;
  const surface = new THREE.ShaderMaterial({ uniforms: uni, toneMapped: false,
    vertexShader: ballVS,
    fragmentShader: `uniform sampler2D uTex, uConv; uniform float uRad, uCap, uOn, uGrain; uniform vec3 uGlow; varying vec3 vP; varying vec3 vE;
      ${cellsGLSL}
      const mat2 T1 = mat2(0.788, 0.616, -0.616, 0.788);
      void main(){
        vec3 n = normalize(vP); float a = acos(clamp(n.z, -1.0, 1.0)); vec2 dir = n.xy / max(length(n.xy), 1e-5);
        vec3 V = normalize(vE); float mu = max(dot(n, V), 0.0); vec2 lean = (V.xy - n.xy * mu) / max(mu, 0.35);   // for depth: which way deeper things shift
        vec2 p = dir * 2.0 * sin(a * 0.5);
        float wide = cells(T1 * p * 0.62 - lean * 0.004, 0.0), wide2 = cells(p * 0.23 + 0.31, 0.0);               // large, slow cells
        vec2 q = p * 4.6 + (wide - 0.5) * 0.05; q -= lean * (cells(q, 0.0) - 0.75) * 0.016;                         // small cells, with the lanes set lower
        float top = cells(q, 0.0), deep = cells(p * 1.35 - lean * 0.05 + 0.17, 1.0);
        vec3 c;
        if (uOn > 0.5) {
          float r = sin(min(a / uCap, 1.0) * 1.5707963) * 0.997; c = texture2D(uTex, 0.5 + dir * r * uRad).rgb; float l = max(c.r, max(c.g, c.b));
          c *= mix(1.0, 0.72 + 0.42 * top, uGrain); c += uGlow * l * l * l * 0.35;                                                    // simulated grain, finer than the camera could see
        } else {
          float t = clamp((0.2 + 0.8 * top) * (0.66 + 0.42 * wide) * (0.84 + 0.3 * wide2), 0.0, 1.0);
          c = mix(vec3(0.42, 0.05, 0.0), vec3(0.92, 0.30, 0.02), smoothstep(0.05, 0.45, t)); c = mix(c, vec3(1.0, 0.62, 0.15), smoothstep(0.36, 0.68, t)); c = mix(c, vec3(1.0, 0.90, 0.58), smoothstep(0.64, 0.95, t));
          c += vec3(0.75, 0.16, 0.01) * smoothstep(0.55, 1.0, deep) * (1.0 - smoothstep(0.1, 0.65, top)) * 0.9;     // the hot layer below glows through the lanes
          c *= mix(vec3(0.62, 0.36, 0.26), vec3(1.0), pow(mu, 0.55));
        }
        gl_FragColor = vec4(c, 1.0);
      }` });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 192, 96), surface); ball.scale.setScalar(R); ball.frustumCulled = false; sun.add(ball);
  // the flames and glow around the edge: a skirt standing on the edge you see, square to your line of sight
  const N = 256, M = 24, H = 0.75, pos = [], idx = [];
  for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) pos.push(i / N * Math.PI * 2, -0.012 + (H + 0.012) * Math.pow(j / M, 1.7), 0);
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const k = j * (N + 1) + i; idx.push(k, k + 1, k + N + 1, k + 1, k + N + 2, k + N + 1); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sg.setIndex(idx);
  const skirt = new THREE.Mesh(sg, new THREE.ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: `uniform float uCap; varying float vH; varying vec2 vD; void main(){ vH = position.y; vD = vec2(cos(position.x), sin(position.x)); vec3 p = (1.0 + vH) * vec3(vD * sin(uCap), cos(uCap)); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform sampler2D uTex; uniform float uRad, uOn; uniform vec3 uGlow; varying float vH; varying vec2 vD;
      void main(){ float h = max(vH, 0.0), edge = 0.5 / uRad - 1.0; vec3 c = max(texture2D(uTex, 0.5 + vD * (1.0 + h) * uRad).rgb - 0.035, 0.0) * uOn * 1.15 * (1.0 - smoothstep(edge * 0.55, edge * 0.97, h));
        c += uGlow * (0.34 * exp(-h * 16.0) + 0.13 * exp(-h * 5.0)) * (1.0 - smoothstep(0.45, ${H.toFixed(2)}, h)); gl_FragColor = vec4(c, 1.0); }` }));
  skirt.scale.setScalar(R); skirt.frustumCulled = false; skirt.renderOrder = 2; sun.add(skirt);
  const live = createLiveSun({ base, uni, R, TILE, PAD, vertexShader: ballVS }); sun.add(live.group);
  const storm = createStorm({ base, R }); sun.add(storm.group);
  // the deck: a glass hexagon under your feet
  const deck = new THREE.Group(); scene.add(deck);
  deck.add(new THREE.Mesh(new THREE.CircleGeometry(0.62, 6), new THREE.MeshBasicMaterial({ color: 0x2a1a0c, transparent: true, opacity: 0.55, side: THREE.DoubleSide })), new THREE.Mesh(new THREE.RingGeometry(0.6, 0.625, 6), new THREE.MeshBasicMaterial({ color: 0xe0a526, side: THREE.DoubleSide })));
  deck.rotation.x = -Math.PI / 2; deck.children.forEach((m, i) => { m.renderOrder = 5 + i; });

  const vids = {};
  const movie = (name) => { const v = document.createElement('video'); v.muted = v.loop = v.playsInline = true; v.preload = 'auto'; v.src = `${base}video/${name}.mp4`; const t = new THREE.VideoTexture(v); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return { v, t }; };
  let conv = null; const run = (v) => v.play().catch(() => { /* the still picture stays */ });
  const shown = (c) => (c.seen = c.seen || c.v.readyState >= 2);   // once a clip has shown a frame, keep it: when it jumps back to its start it is briefly "not ready"
  function clip(code) {
    if (vids[code]) return vids[code];
    const { v, t } = movie('sun_' + code);
    const still = new THREE.TextureLoader().load(`${base}video/sun_${code}.webp`); still.colorSpace = THREE.NoColorSpace;
    return (vids[code] = { v, t, still });
  }
  const ready = () => { const l = LOOKS[out.look], c = l.code && vids[l.code]; return (l.code ? !!c && c.v.readyState >= 2 && !c.v.paused : true) && !!conv && conv.v.readyState >= 2 && !conv.v.paused; };
  function apply() {
    const l = LOOKS[out.look]; uni.uGlow.value.setRGB(...l.glow, THREE.LinearSRGBColorSpace); uni.uOn.value = l.code ? 1 : 0; uni.uGrain.value = l.grain ?? 1; ball.material = l.live ? live.surface : surface; live.show(!!l.live, !!l.map); skirt.visible = !l.live;
    for (const k in vids) if (k !== l.code) vids[k].v.pause();
    if (l.code) { const c = clip(l.code); const m = out.clips && out.clips[l.code]; if (m) uni.uRad.value = m.radius; c.v.playbackRate = l.rate || 1; if (l.code === 'storm') storm.load(); run(c.v); }
    run(conv.v);
  }
  out.next = () => { out.look = (out.look + 1) % LOOKS.length; apply(); };
  out.preload = () => { if (!conv) { conv = movie('convection'); conv.fine = new THREE.VideoTexture(conv.v); conv.fine.colorSpace = THREE.NoColorSpace; conv.fine.generateMipmaps = true; conv.fine.minFilter = THREE.LinearMipmapLinearFilter; } clip('0304'); live.load(); if (!out.clips) fetch(`${base}video/sun.json`).then((r) => r.json()).then((j) => { out.clips = j.clips; if (out.on) apply(); }).catch(() => {}); };
  out.reset = () => { out.pitch = 38 * SEE; out.az = 0; out.far = 1.62; };
  out.enter = (eye) => { out.on = true; out.eye = THREE.MathUtils.clamp(eye || 1.6, 0.8, 2.1); out.reset(); scene.add(celestial); out.preload(); apply(); };
  out.leave = () => { if (!out.on) return; out.on = false; home.add(celestial); storm.update(null); for (const k in vids) vids[k].v.pause(); conv.v.pause(); };
  const eye = new THREE.Vector3(), dir = new THREE.Vector3(), up = new THREE.Vector3(), right = new THREE.Vector3(), m = new THREE.Matrix4();
  out.update = (still, viewer) => {
    out.pitch = THREE.MathUtils.clamp(out.pitch, 5 * SEE, 85 * SEE); out.far = THREE.MathUtils.clamp(out.far, 1.25, 5);
    eye.set(0, out.eye, 0); dir.set(Math.sin(out.az) * Math.cos(out.pitch), -Math.sin(out.pitch), -Math.cos(out.az) * Math.cos(out.pitch));
    sun.position.copy(eye).addScaledVector(dir, R * out.far); right.set(Math.cos(out.az), 0, Math.sin(out.az)); dir.negate(); up.crossVectors(dir, right); sun.quaternion.setFromRotationMatrix(m.makeBasis(right, up, dir));
    uni.uCap.value = Math.acos(1 / out.far);
    if (still && !conv.v.paused && conv.v.readyState >= 2) conv.v.pause(); uni.uConv.value = shown(conv) ? conv.t : grey; live.u.uFine.value = shown(conv) ? conv.fine : grey;
    const l = LOOKS[out.look]; if (l.live || l.map) live.update(still); if (l.code) { const c = clip(l.code); if (still && !c.v.paused && c.v.readyState >= 2) c.v.pause(); uni.uTex.value = shown(c) ? c.t : (c.still.image ? c.still : blank);
      if (l.map) { const x = (c.v.currentTime + 1) / ((c.v.duration || 13) + 1); live.u.uSpin.value = (x - 0.5) * 13.2 * SEE; } }                     // the Sun turns 13.2 degrees in the day of footage; the map is from its noon
    storm.update(l.code === 'storm' ? vids.storm.v : null, uni.uCap.value, viewer);
  };
  out.live = live; out.storm = storm; out.film = () => { const c = vids[LOOKS[out.look].code]; return c ? c.v : null; }; return out;
}

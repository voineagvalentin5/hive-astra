// Hive Astra v4 · the default 3D Sun in the solar-system model.
// Reuses the VR "Above the Sun" footage path from sunstage.js: the same AIA video texture, the same disk
// mapping (photographed half stretched onto the visible cap), the same convection grain, and the same
// limb skirt glow. The headset scene itself is not changed.
// SDO photographs the disk from Earth. The solar-system camera usually looks at the Sun from the other side,
// so the footage stays on the hemisphere facing the camera and is labelled as the Earth-facing view.
// The VR mapping is reused: the photographed disk is stretched onto the cap the camera can see.
import * as THREE from 'three';

const TILE = 512, PAD = 16;   // as in tools/bake_convection.py and sunstage.js
const GLOW_171 = [0.75, 0.47, 0.06];
const HALF = Math.PI / 2;

function lowPower() {
  const save = navigator.connection && navigator.connection.saveData;
  const mem = navigator.deviceMemory;
  const cores = navigator.hardwareConcurrency;
  return !!(save || (mem && mem <= 2) || (cores && cores <= 2));
}

export function createOrrerySun({ base, radius, reduced, panelVisible }) {
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true;
  const grey = new THREE.DataTexture(new Uint8Array([165, 165, 165, 255]), 1, 1); grey.needsUpdate = true;
  const uni = {
    uTex: { value: blank }, uRad: { value: 0.427 }, uCap: { value: HALF }, uConv: { value: grey },
    uOn: { value: 0 }, uGrain: { value: 0 }, uGlow: { value: new THREE.Color().setRGB(...GLOW_171, THREE.LinearSRGBColorSpace) },
    uEarth: { value: new THREE.Vector3(1, 0, 0) }, uUp: { value: new THREE.Vector3(0, 1, 0) }, uRt: { value: new THREE.Vector3(0, 0, 1) },
    uMix: { value: 0 }, uTime: { value: 0 }, uCalm: { value: 0 },
  };
  const cellsGLSL = `float cells(vec2 p, float layer){ p = fract(p) * ${TILE}.0 + ${PAD}.0; return texture2D(uConv, vec2((p.x + layer * ${TILE + 2 * PAD}.0) / ${2 * (TILE + 2 * PAD)}.0, p.y / ${TILE + 2 * PAD}.0)).r; }`;
  // Same surface shading as sunstage.js. The photographed axis faces the camera, as it does in the headset.
  const surface = new THREE.ShaderMaterial({
    uniforms: uni, toneMapped: false, transparent: true, depthWrite: false,
    vertexShader: `varying vec3 vN; varying vec3 vW; void main(){ vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform sampler2D uTex, uConv; uniform float uRad, uCap, uOn, uGrain, uMix; uniform vec3 uGlow, uEarth, uUp, uRt; varying vec3 vN; varying vec3 vW;
      ${cellsGLSL}
      const mat2 T1 = mat2(0.788, 0.616, -0.616, 0.788);
      void main(){
        vec3 n = normalize(vN); float fe = dot(n, uEarth);
        if (uOn < 0.5 || uMix < 0.01 || fe < 0.004) discard;
        float a = acos(clamp(fe, -1.0, 1.0));
        vec2 dir = vec2(dot(n, uRt), dot(n, uUp)); float dl = length(dir); dir = dl > 1e-5 ? dir / dl : vec2(0.0);
        float r = sin(min(a / uCap, 1.0) * 1.5707963) * 0.997;
        vec2 uv = 0.5 + dir * r * uRad;
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
        vec3 c = texture2D(uTex, uv).rgb; float l = max(c.r, max(c.g, c.b));
        c += uGlow * l * l * l * 0.35;
        float edge = smoothstep(0.0, 0.018, fe);
        gl_FragColor = vec4(c, uMix * edge);
      }`,
  });
  const film = new THREE.Mesh(new THREE.SphereGeometry(1, 160, 80), surface);
  film.scale.setScalar(radius * 1.002); film.frustumCulled = false; film.renderOrder = 1; film.visible = false;

  // Limb corona: AIA off-limb loops near the photo, then helmet streamers and polar plumes that fade with a long power-law falloff.
  const N = 288, M = 36, H = 2.55, pos = [], idx = [];
  for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) pos.push(i / N * Math.PI * 2, -0.022 + (H + 0.022) * Math.pow(j / M, 1.35), 0);
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const k = j * (N + 1) + i; idx.push(k, k + 1, k + N + 1, k + 1, k + N + 2, k + N + 1); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sg.setIndex(idx);
  const NOISE = `float h3(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
    float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
    float angDiff(float a, float b){ float d = a - b; return atan(sin(d), cos(d)); }`;
  const skirt = new THREE.Mesh(sg, new THREE.ShaderMaterial({
    uniforms: uni, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending, toneMapped: false,
    vertexShader: `uniform float uCap; varying float vH; varying vec2 vD; void main(){ vH = position.y; vD = vec2(cos(position.x), sin(position.x)); vec3 p = (1.0 + vH) * vec3(vD * sin(uCap), cos(uCap)); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform sampler2D uTex; uniform float uRad, uOn, uMix, uTime, uCalm; uniform vec3 uGlow; varying float vH; varying vec2 vD; ${NOISE}
      void main(){
        if (uOn < 0.5 || uMix < 0.01) discard;
        float h = max(vH, 0.0), rad = 1.0 + h, lat = abs(vD.y), t = uTime * (1.0 - uCalm);
        float ang = atan(vD.y, vD.x);
        vec2 uv = 0.5 + vD * rad * uRad;
        float uvFade = smoothstep(0.0, 0.055, uv.x) * smoothstep(1.0, 0.945, uv.x) * smoothstep(0.0, 0.055, uv.y) * smoothstep(0.94, 0.875, uv.y);
        vec3 film = max(texture2D(uTex, clamp(uv, 0.0, 1.0)).rgb - 0.008, 0.0) * uvFade;
        float filmL = max(film.r, max(film.g, film.b));
        vec3 limb = texture2D(uTex, 0.5 + vD * uRad * 0.97).rgb; float limbL = max(limb.r, max(limb.g, limb.b));
        float margin = max(0.5 / max(uRad, 0.05) - 1.0, 0.04);
        float bend = (vn(vec3(ang * 1.2, 0.2, 1.4)) - 0.5) * 0.16 * smoothstep(0.0, 1.3, h);
        float aang = ang + bend;
        float haze = vn(vec3(aang * 2.4, h * 0.35 - t * 0.008, 0.4));
        float strands = 0.52 + 0.48 * vn(vec3(aang * 7.5, h * 0.55 - t * 0.012, 1.5));
        float hairs = 0.64 + 0.36 * vn(vec3(aang * 18.0, h * 0.8 - t * 0.016, 2.2));
        float helmets = 0.0;
        for (int i = 0; i < 5; i++) {
          float fi = float(i);
          float ang0 = 0.28 + fi * 1.2566 + 0.38 * sin(fi * 2.7 + 0.4);
          float len = 1.15 + 1.05 * (0.5 + 0.5 * sin(fi * 1.9 + 0.8));
          float baseW = 0.30 + 0.10 * (0.5 + 0.5 * cos(fi * 1.6 + 0.2));
          float eq = 1.0 - 0.62 * abs(sin(ang0));
          float d = angDiff(aang, ang0);
          float w = baseW * mix(1.2, 0.38, smoothstep(0.06, len * 0.9, h));
          float lobe = exp(-0.5 * d * d / max(w * w, 1e-4));
          float reach = exp(-h / max(len * 0.95, 0.35));
          float bulb = 1.0 + 0.4 * exp(-pow((h - 0.16) / 0.2, 2.0));
          helmets += lobe * reach * bulb * eq;
        }
        helmets *= strands * hairs;
        float pole = smoothstep(0.52, 0.9, lat);
        float plumeHair = 0.35 + 0.65 * vn(vec3(aang * 16.0, h * 0.85 - t * 0.012, 2.6));
        float plumes = pole * plumeHair * exp(-h * 0.78) * (0.45 + 0.55 * haze);
        float diffuse = 0.038 * pow(rad, -2.45) * (0.80 + 0.20 * haze);
        float rim = 1.15 * exp(-h * 16.0) * (0.55 + 0.45 * limbL);
        float body = helmets * 2.55 * pow(rad, -0.78) + plumes * 1.05 + diffuse + rim;
        float photo = uvFade * smoothstep(0.006, 0.045, filmL) * (1.0 - smoothstep(margin * 0.12, margin * 1.35, h));
        float edge = 1.0 - smoothstep(${(H * 0.84).toFixed(2)}, ${(H * 0.998).toFixed(2)}, h);
        // Match the AIA 171 disk: deep gold, G/R near 0.66, almost no blue.
        // Brightness rides in alpha so the corona fades into space and never bleaches toward white.
        vec3 limbHue = limb / max(limbL, 0.001);
        limbHue = mix(vec3(1.0, 0.66, 0.02), limbHue, smoothstep(0.04, 0.18, limbL));
        limbHue.g = clamp(limbHue.g, 0.60, 0.70);
        limbHue.b = min(limbHue.b, 0.03);
        vec3 amber = vec3(limbHue.r, limbHue.g * 0.90, limbHue.b);
        vec3 gold = mix(limbHue, amber, smoothstep(0.08, 1.85, h));
        vec3 hue = gold;
        float drawn = body * (0.74 + 0.30 * limbL);
        float strength = drawn + photo * filmL * 0.78;
        strength *= edge * smoothstep(-0.02, 0.0, vH);
        float a = uMix * clamp(1.0 - exp(-strength * 1.25), 0.0, 0.88);
        if (a < 0.010) discard;
        float fade = mix(0.98, 0.48, smoothstep(0.06, 1.95, h));
        vec3 c = hue * fade;
        c += (h3(vec3(gl_FragCoord.xy, 1.0)) - 0.5) * 0.004 * a;
        gl_FragColor = vec4(max(c, 0.0), a);
      }`,
  }));
  skirt.scale.setScalar(radius); skirt.frustumCulled = false; skirt.renderOrder = 2; skirt.visible = false;

  const group = new THREE.Group(); group.add(film);
  const skirtRig = new THREE.Group(); skirtRig.add(skirt);

  const state = { mode: 'pending', src: '', still: '', date: '', radius: 0.427, sharp: false, playing: false, ready: false, failed: false, lowPower: lowPower() };
  let video = null, texture = null, stillTex = null, conv = null, wantSharp = false, loading = false, started = false;
  const videos = [];

  const movie = (src) => {
    const v = document.createElement('video'); v.muted = v.loop = v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous'; v.src = src;
    const t = new THREE.VideoTexture(v); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
    videos.push(v); return { v, t };
  };
  const run = (v) => { if (!v || reduced()) return; v.play().catch(() => {}); };

  async function readJson(url) {
    const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) throw new Error(String(r.status)); return r.json();
  }
  async function pickSmall() {
    const local = await readJson('data/sunclip/sun.json').then((man) => ({ man, src: 'data/sunclip/sun_0171.mp4', still: 'data/sunclip/sun_0171.webp' })).catch(() => null);
    const published = location.hostname === 'astra.codex-hive.com' || location.hostname === 'voineagvalentin5.github.io';
    const dayKey = new Date().toISOString().slice(0, 10);
    const remote = published ? await readJson('https://cdn.jsdelivr.net/gh/voineagvalentin5/hive-astra@footage/data/sunclip/sun.json?d=' + dayKey).then((man) => ({ man, src: 'https://cdn.jsdelivr.net/gh/voineagvalentin5/hive-astra@footage/data/sunclip/sun_0171.mp4?d=' + dayKey, still: 'https://cdn.jsdelivr.net/gh/voineagvalentin5/hive-astra@footage/data/sunclip/sun_0171.webp?d=' + dayKey })).catch(() => null) : null;
    const pick = [remote, local].filter((x) => x && x.man && x.man.from).sort((a, b) => +new Date(b.man.to || b.man.from) - +new Date(a.man.to || a.man.from))[0];
    if (!pick) throw new Error('no daily clip');
    return { src: pick.src, still: pick.still, radius: pick.man.radius || 0.397, date: (pick.man.from || pick.man.day || '').slice(0, 10), sharp: false };
  }
  async function pickSharp() {
    const man = await readJson(base + 'video/sun.json');
    const clip = man.clips && man.clips['0171'];
    if (!clip) throw new Error('no vr clip');
    return { src: base + 'video/sun_0171.mp4', still: base + 'video/sun_0171.webp', radius: clip.radius || 0.427, date: (clip.from || '').slice(0, 10), sharp: true };
  }

  function showStill(url) {
    new THREE.TextureLoader().load(url, (t) => {
      t.colorSpace = THREE.NoColorSpace; stillTex = t;
      if (!texture || !video || video.readyState < 2) uni.uTex.value = t;
      state.ready = true; uni.uOn.value = 1;
    }, undefined, () => { if (!state.ready) fail(); });
  }
  function fail() {
    state.failed = true; state.mode = 'shader'; state.ready = false; uni.uOn.value = 0; uni.uMix.value = 0;
    film.visible = skirt.visible = false; pause();
  }
  function pause() { for (const v of videos) if (!v.paused) v.pause(); state.playing = false; }
  function attach(clip) {
    if (video) { video.pause(); video.removeAttribute('src'); video.load(); }
    const made = movie(clip.src); video = made.v; texture = made.t;
    video.addEventListener('error', () => { if (!state.ready) fail(); }, { once: true });
    state.src = clip.src; state.still = clip.still; state.date = clip.date; state.radius = clip.radius; state.sharp = clip.sharp;
    uni.uRad.value = clip.radius; state.mode = reduced() ? 'still' : 'video';
    showStill(clip.still);
    if (reduced()) { uni.uTex.value = stillTex || blank; return; }
    const use = () => { if (video && video.readyState >= 2) { uni.uTex.value = texture; state.ready = true; uni.uOn.value = 1; } };
    video.addEventListener('loadeddata', use); video.addEventListener('canplay', use);
  }
  async function load(sharp) {
    if (loading) return; loading = true;
    try {
      const clip = sharp ? await pickSharp().catch(() => pickSmall()) : await pickSmall().catch(() => pickSharp());
      attach(clip);
      // The headset lays simulated convection grain on the footage. The orrery keeps the same footage and glow,
      // and leaves that second video off so a phone is not decoding two clips for a Sun that is often small.
    } catch (e) { fail(); }
    loading = false;
  }

  const api = {
    group, skirtRig, state,
    start() {
      if (started || state.lowPower || new URLSearchParams(location.search).get('sunfilm') === 'shader') { if (state.lowPower || new URLSearchParams(location.search).get('sunfilm') === 'shader') state.mode = 'shader'; return; }
      started = true; load(false);
    },
    update({ earth, up, right, camPos, sunPos, onScreen, px, observatoryMix, hidden }) {
      const view = camPos.clone().sub(sunPos); const dist = Math.max(view.length(), 0.001); view.multiplyScalar(1 / dist);
      const vUp = up.clone().addScaledVector(view, -up.dot(view)); if (vUp.lengthSq() < 1e-8) vUp.set(0, 1, 0); vUp.normalize();
      const vRt = new THREE.Vector3().crossVectors(vUp, view).normalize();
      uni.uEarth.value.copy(view); uni.uUp.value.copy(vUp); uni.uRt.value.copy(vRt);
      uni.uCap.value = Math.acos(Math.min(0.999, radius / dist));
      const want = !state.failed && state.mode !== 'shader' && observatoryMix < 0.5;
      if (!want && state.mode === 'pending' && (state.lowPower || new URLSearchParams(location.search).get('sunfilm') === 'shader')) state.mode = 'shader';
      if (want && !started) api.start();
      if (want && px > 100 && !state.sharp && !loading && started) load(true);
      const live = want && state.ready && uni.uOn.value > 0.5;
      const fade = live ? 1 : 0;
      uni.uMix.value += (fade - uni.uMix.value) * 0.18;
      film.visible = uni.uMix.value > 0.02;
      skirt.visible = film.visible;
      skirtRig.position.copy(sunPos);
      skirtRig.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(vRt, vUp, view));
      uni.uCalm.value = reduced() ? 1 : 0;
      if (!reduced()) uni.uTime.value = performance.now() * 0.001;
      const allow = live && onScreen && !hidden && !document.hidden && panelVisible();
      if (!allow) pause();
      else if (!reduced()) {
        if (video && video.paused) run(video);
        if (conv && conv.v.paused) run(conv.v);
        if (video && video.readyState >= 2) { uni.uTex.value = texture; state.playing = !video.paused; }
        else if (stillTex) uni.uTex.value = stillTex;
        if (conv && conv.v.readyState >= 2) uni.uConv.value = conv.t;
      } else if (stillTex) { uni.uTex.value = stillTex; pause(); state.mode = 'still'; }
      if (reduced() && state.mode === 'video') state.mode = 'still';
    },
    pause,
  };
  return api;
}

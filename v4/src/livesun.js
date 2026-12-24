// Hive Astra v4 · "Living Sun": a second Sun on the same simulated convection, with a calculated magnetic field.
// Calculated: the field lines, from a real NASA/SDO magnetic map (tools/bake_magnetic.py). In the flare, the lines of the region with the most tightly packed field
// go from a twisted shape to the calmest one, low lines first, and light up as they do; dark spots and bright patches sit where that map is strong.
// Drawn in: the corona's rays, spicules, the flame arches and the one that lifts off with the flare, and all timing and brightness (a real flare takes minutes to
// hours, and the real corona is about a million times fainter than the surface). "Boiling layers" in sunstage.js stays as it was.
import * as THREE from 'three';
const NOISE = `float h3(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
export function createLiveSun({ base, uni, R, TILE, PAD, vertexShader }) {
  const W = TILE + 2 * PAD;
  // like cells() in sunstage.js, but filtered, so that very small cells do not sparkle in the headset
  const cellsGLSL = `float cells(vec2 p, float layer){ vec2 k = vec2(${TILE}.0 / ${2 * W}.0, ${TILE}.0 / ${W}.0), f = fract(p) * ${TILE}.0 + ${PAD}.0; return textureGrad(uFine, vec2((f.x + layer * ${W}.0) / ${2 * W}.0, f.y / ${W}.0), dFdx(p) * k, dFdy(p) * k).r; }
    float fbm(vec3 p){ return 0.52 * vn(p) + 0.27 * vn(p * 2.1 + 3.0) + 0.14 * vn(p * 4.3 + 7.0) + 0.07 * vn(p * 8.9 + 1.0); }`;
  const u = { ...uni, uFine: { value: null }, uT: { value: 0 }, uFlare: { value: 0 }, uRise: { value: 0 }, uGrow: { value: 1 }, uClock: { value: 0 }, uMap: { value: 0 }, uSpin: { value: 0 }, uReg: { value: new THREE.Vector3(0.65, -0.25, 0.72) }, uMag: { value: null } };
  const none = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); none.needsUpdate = true; u.uMag.value = none;
  const surface = new THREE.ShaderMaterial({ uniforms: u, toneMapped: false, vertexShader,
    fragmentShader: `uniform sampler2D uFine; uniform sampler2D uMag; uniform float uT, uFlare, uCap; uniform vec3 uReg; varying vec3 vP; varying vec3 vE; ${NOISE} ${cellsGLSL}
      const mat2 T1 = mat2(0.788, 0.616, -0.616, 0.788);
      void main(){
        vec3 n = normalize(vP); float a = acos(clamp(n.z, -1.0, 1.0)); vec2 dir = n.xy / max(length(n.xy), 1e-5);
        vec3 V = normalize(vE); float mu = max(dot(n, V), 0.0); vec2 lean = (V.xy - n.xy * mu) / max(mu, 0.35), p = dir * 2.0 * sin(a * 0.5);
        float psi = min(a / uCap, 1.0) * 1.5707963; vec2 at = dir * sin(psi); vec2 mg = 0.5 + at * 0.427;          // the photographed half fills the side you see, as in the footage
        float e = 0.0022, b0 = abs(texture2D(uMag, mg).r - 0.502) * 2.0, b1 = (abs(texture2D(uMag, mg + vec2(e, 0.0)).r - 0.502) + abs(texture2D(uMag, mg - vec2(e, 0.0)).r - 0.502) + abs(texture2D(uMag, mg + vec2(0.0, e)).r - 0.502) + abs(texture2D(uMag, mg - vec2(0.0, e)).r - 0.502)) * 0.5;
        float field = mix(b0, b1, 0.5) * smoothstep(1.0, 0.94, length(at)), umbra = smoothstep(0.80, 0.93, field), pen = smoothstep(0.62, 0.78, field), plage = smoothstep(0.10, 0.50, field), fil = vn(vec3(at * 190.0, uT * 0.06));
        float wide = cells(T1 * p * 0.62 - lean * 0.004, 0.0), wide2 = cells(p * 0.23 + 0.31, 0.0), mid = cells(T1 * p * 1.9 + 0.4, 0.0);
        float plasma = fbm(vec3(p * 9.0, uT * 0.03)), churn = fbm(vec3(p * 34.0 + plasma * 2.5, uT * 0.12));
        vec2 q = p * 11.0 + (vec2(plasma, wide) - 0.5) * 0.28;
        float top = mix(0.74, cells(q, 0.0), smoothstep(0.08, 0.5, mu)), fine = vn(vec3(p * 150.0, uT * 0.35));
        float t = (0.56 + 0.36 * top) * (0.80 + 0.24 * wide) * (0.86 + 0.20 * wide2) * (0.90 + 0.12 * mid) + (plasma - 0.5) * 0.42 + (churn - 0.5) * 0.46 + (fine - 0.5) * 0.07;
        float net = smoothstep(0.62, 0.30, mid) * 0.6 + smoothstep(0.55, 0.25, wide) * 0.7;                          // bright magnetic network along the big cells' edges
        t += min(plage, 1.0) * (0.10 + 0.30 * net + 0.14 * fine) + net * 0.22 * pow(1.0 - mu, 1.5);                   // faculae: strongest near spots and near the edge
        t = mix(t, 0.34 + 0.24 * fil + 0.10 * churn, pen); t = mix(t, 0.05 + 0.07 * fine, umbra);
        t = (t - 0.5) * 1.18 + 0.44; t *= mix(0.60, 1.0, pow(mu, 0.45));                                            // the edge is dimmer and redder
        vec3 c = mix(vec3(0.10, 0.012, 0.0), vec3(0.74, 0.17, 0.008), smoothstep(0.05, 0.40, t)); c = mix(c, vec3(1.0, 0.50, 0.07), smoothstep(0.36, 0.66, t)); c = mix(c, vec3(1.0, 0.77, 0.30), smoothstep(0.62, 0.95, t)); c = mix(c, vec3(1.0, 0.95, 0.74), smoothstep(0.92, 1.25, t));
        c *= mix(vec3(0.92, 0.62, 0.40), vec3(1.0), pow(mu, 0.5));
        vec3 nn = vec3(at, cos(psi)); float near = distance(nn, uReg);
        c += uFlare * (vec3(0.70, 0.52, 0.28) * plage * smoothstep(0.16, 0.03, near) * (0.3 + 0.6 * fine) + vec3(0.40, 0.13, 0.02) * exp(-near * near * 80.0) * 0.4);   // the ground under the flare lights up where its lines come down
        gl_FragColor = vec4(c, 1.0);
      }` });
  const group = new THREE.Group(); group.visible = false;
  const glow = { uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false };
  // Corona and spicules: a wide ring on the edge you see, square to your line of sight.
  const N = 256, M = 30, H = 2.1, pos = [], idx = [];
  for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) pos.push(i / N * Math.PI * 2, -0.012 + (H + 0.012) * Math.pow(j / M, 2.2), 0);
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const k = j * (N + 1) + i; idx.push(k, k + 1, k + N + 1, k + 1, k + N + 2, k + N + 1); }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); cg.setIndex(idx);
  const corona = new THREE.Mesh(cg, new THREE.ShaderMaterial({ ...glow,
    vertexShader: `uniform float uCap; varying float vH; varying vec2 vD; void main(){ vH = position.y; vD = vec2(cos(position.x), sin(position.x)); gl_Position = projectionMatrix * modelViewMatrix * vec4((1.0 + vH) * vec3(vD * sin(uCap), cos(uCap)), 1.0); }`,
    fragmentShader: `uniform float uT, uFlare; varying float vH; varying vec2 vD; ${NOISE}
      void main(){
        float h = max(vH, 0.0), lat = abs(vD.y), t = uT;
        vec2 w = vD + vec2(-vD.y, vD.x) * (vn(vec3(vD * 3.0, h * 1.6 - t * 0.02)) - 0.5) * 0.22 * h;                 // rays bend a little on the way out
        float big = vn(vec3(w * 2.3 + 4.0, t * 0.012)), ray = vn(vec3(w * 13.0, h * 0.5 - t * 0.05)), thin = vn(vec3(w * 46.0, h * 1.1 - t * 0.09));
        float stream = smoothstep(0.34, 0.80, big) * (1.0 - 0.55 * lat), plume = smoothstep(0.62, 0.98, lat);
        float rays = 0.45 + 0.55 * ray * (0.55 + 0.9 * thin);
        float inner = 0.50 * exp(-h * 9.0), body = (0.16 + 0.55 * stream) * exp(-h * mix(3.6, 1.5, stream)) * rays + plume * 0.20 * smoothstep(0.35, 0.8, thin) * exp(-h * 3.2);
        float fade = 1.0 - smoothstep(${(H * 0.45).toFixed(2)}, ${(H * 0.98).toFixed(2)}, h);
        vec3 c = mix(vec3(1.0, 0.50, 0.17), vec3(0.95, 0.83, 0.70), smoothstep(0.02, 0.55, h)) * (inner * (0.7 + 0.5 * ray) + body * 0.62) * fade;
        float jets = vn(vec3(vD * 150.0, h * 26.0 - t * 0.8)), tall = 0.004 + 0.013 * vn(vec3(vD * 70.0, t * 0.25)) * (0.4 + 1.2 * vn(vec3(vD * 260.0, t * 0.5)));
        c += vec3(1.0, 0.14, 0.03) * pow(1.0 - smoothstep(0.0, tall * 1.25, h), 1.5) * (0.25 + 0.85 * jets) * 0.8;           // spicules: the thin red, grassy rim
        c *= 1.0 + 0.25 * uFlare; c += (h3(vec3(gl_FragCoord.xy, 1.0)) - 0.5) * 0.006 * fade;                        // a trace of grain hides banding in the dark
        gl_FragColor = vec4(max(c, 0.0), 1.0);
      }` }));
  corona.renderOrder = 2;
  // Loops and flame arches: thin glowing ribbons that stand up from the surface in real depth. All in one mesh.
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646, sym = () => rnd() * 2 - 1;
  const SEG = 36, P = [], A = [], B = [], C = [], I = [];
  // o: a (angle from the middle), rim (1: a is a share of the visible edge), az, turn; s half-width, h height, lean sideways, w ribbon width; kind 1 flame arch, 2 the arch that lifts off; gain
  function strand(o) {
    const k0 = P.length / 3, ph = rnd() * 40;
    for (let i = 0; i <= SEG; i++) for (const side of [-1, 1]) { P.push(i / SEG, side, ph); A.push(o.a, o.az, o.turn, o.rim ? 1 : 0); B.push(o.s, o.h, o.lean, o.skew); C.push(o.w, o.kind, o.gain, o.off); }
    for (let i = 0; i < SEG; i++) { const k = k0 + i * 2; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const arch = (az, s, h, count, kind, gain) => { for (let n = 0; n < count; n++) { const g = 0.45 + 0.60 * Math.sqrt(rnd()); strand({ a: 0.985 + 0.02 * sym(), rim: 1, az: az + sym() * 0.012, turn: Math.PI / 2 + sym() * 0.10, s: s * (0.8 + 0.32 * g) * (1 + 0.08 * sym()), h: h * g, lean: sym() * h * 0.35, skew: sym() * 0.9, w: rnd() < 0.3 ? 0.016 + 0.016 * rnd() : 0.0022 + 0.0062 * rnd() * rnd(), kind, gain: gain * (0.25 + 0.75 * rnd()), off: sym() * 0.018 }); } };
  arch(2.52, 0.105, 0.150, 40, 1, 0.9); arch(0.62, 0.070, 0.085, 28, 1, 0.8); arch(1.28, 0.045, 0.060, 20, 1, 0.7); arch(3.42, 0.060, 0.070, 22, 1, 0.75); arch(5.75, 0.085, 0.060, 24, 1, 0.7); const RG = [Math.acos(0.72), Math.atan2(-0.25, 0.65)];
  for (let n = 0; n < 44; n++) { const g = 0.5 + 0.5 * rnd(); strand({ a: RG[0] / (Math.PI / 2), rim: 1, az: RG[1], turn: 1.1 + sym() * 0.16, s: 0.055 * (0.8 + 0.3 * g), h: 0.060 * g, lean: sym() * 0.018, skew: sym() * 0.7, w: rnd() < 0.3 ? 0.010 : 0.0025 + 0.004 * rnd(), kind: 2, gain: 0.10 + 0.26 * rnd(), off: sym() * 0.008 }); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); lg.setAttribute('aA', new THREE.Float32BufferAttribute(A, 4)); lg.setAttribute('aB', new THREE.Float32BufferAttribute(B, 4)); lg.setAttribute('aC', new THREE.Float32BufferAttribute(C, 4)); lg.setIndex(I);
  const arches = new THREE.Mesh(lg, new THREE.ShaderMaterial({ ...glow,
    vertexShader: `uniform float uCap, uT, uRise; attribute vec4 aA, aB, aC; varying vec3 vS; varying vec3 vK; ${NOISE}
      vec3 at(float s){
        float a = aA.x * mix(1.0, uCap, aA.w), arc = sin(3.14159265 * s), up = step(1.5, aC.y) * uRise;
        vec3 n = vec3(sin(a) * cos(aA.y), sin(a) * sin(aA.y), cos(a)), e1 = vec3(cos(a) * cos(aA.y), cos(a) * sin(aA.y), -sin(a)), e2 = vec3(-sin(aA.y), cos(aA.y), 0.0);
        vec3 T = e1 * cos(aA.z) + e2 * sin(aA.z), S = cross(n, T);
        float x = -aB.x * cos(3.14159265 * s) * (1.0 + 0.35 * arc * step(0.5, aC.y) + up * arc * 0.7) + aB.w * aB.x * arc, h = aB.y * pow(arc, 0.8) * (1.0 + up * 2.8);
        float wav = (vn(vec3(s * 4.0 + position.z, position.z * 3.0, uT * 0.12)) - 0.5) * arc * aB.y * mix(0.06, 0.62, step(0.5, aC.y));
        x += (vn(vec3(s * 3.0 + 9.0, position.z * 5.0, uT * 0.09)) - 0.5) * arc * aB.x * 0.8 * step(0.5, aC.y);
        return normalize(n + T * x + S * (aB.z * arc + aC.w)) * (1.0 + h + wav) + S * wav * 0.8; }
      void main(){
        float s = position.x; vec3 p = at(s), q = at(min(s + 0.02, 1.0)) - at(max(s - 0.02, 0.0));
        vec3 c = modelMatrix[3].xyz; mat3 m = mat3(modelMatrix); vec3 e = (cameraPosition - c) * m / dot(m[0], m[0]) - p;
        p += normalize(cross(q, e)) * position.y * aC.x * (1.0 + step(1.5, aC.y) * uRise * 2.5); vS = vec3(s, position.y, position.z); vK = aC.yzx; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform float uT, uFlare, uRise, uGrow; varying vec3 vS; varying vec3 vK; ${NOISE}
      void main(){
        float s = vS.x, x = 1.0 - vS.y * vS.y, foot = min(s, 1.0 - s), flame = step(0.5, vK.x), up = step(1.5, vK.x) * uRise;
        float run = vn(vec3(s * mix(7.0, 13.0, flame) - uT * mix(0.55, 0.28, flame), vS.z * 9.0, uT * 0.05)), live = 0.55 + 0.45 * sin(uT * 0.21 + vS.z * 6.0);
        float b = x * x * vK.y * mix((0.30 + 0.75 * run) * live * (0.75 + 0.5 * smoothstep(0.25, 0.0, foot)), (0.10 + 0.9 * smoothstep(0.25, 0.8, run) * (0.4 + 0.9 * vn(vec3(s * 40.0 - uT * 0.7, vS.z * 3.0, vS.y * 1.5)))) * (0.7 + 0.3 * live), flame);
        vec3 c = mix(mix(vec3(1.0, 0.62, 0.22), vec3(1.0, 0.90, 0.66), run), mix(vec3(0.95, 0.10, 0.02), vec3(1.0, 0.44, 0.14), run), flame);
        b *= mix(0.42 + 0.9 * uFlare * step(0.1, vK.x), 0.52, flame) * (1.0 - smoothstep(0.45, 1.0, up)) * mix(1.0, uGrow, step(1.5, vK.x)) * smoothstep(0.0, 0.02, foot + 0.004);
        gl_FragColor = vec4(c * b, 1.0);
      }` }));
  arches.renderOrder = 3;
  // The calculated field lines. Each is a ribbon with two shapes: before the flare and after it (the same for lines that do not flare).
  const field = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ ...glow,
    vertexShader: `uniform float uCap, uT, uClock, uMap, uSpin; attribute vec3 p0, p1, t0, t1; attribute vec4 aL; varying vec4 vL; varying vec3 vX;
      vec3 warp(vec3 p){ float c = cos(uSpin), s = sin(uSpin); p = vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); float r = length(p), k = uCap / 1.5707963, a = acos(clamp(p.z / r, -1.0, 1.0)) * k; vec2 d = p.xy / max(length(p.xy), 1e-5); return vec3(d * sin(a), cos(a)) * (1.0 + (r - 1.0) * k + 0.0015); }
      void main(){
        float s = position.x, flares = step(0.5, aL.x) * step(aL.x, 1.5), when = 2.5 + aL.y * 8.0, snap = smoothstep(0.0, 1.4, uClock - when), again = smoothstep(27.0, 41.0, uClock);
        float m = mix(1.0, snap * (1.0 - again), flares * (1.0 - uMap)), hot = flares * snap * exp(-max(uClock - when - 1.4, 0.0) * 0.20) * (1.0 - uMap);
        vec3 p = mix(p0, p1, m), t = mix(t0, t1, m) * 0.01, q = warp(p + t) - warp(p - t), w = warp(p), c = modelMatrix[3].xyz; mat3 mm = mat3(modelMatrix); vec3 e = (cameraPosition - c) * mm / dot(mm[0], mm[0]) - w;
        float foot = min(s, 1.0 - s), wide = mix(mix(0.0021, 0.0085, step(1.5, aL.x)), mix(0.0014, 0.0020, step(1.5, aL.x)), uMap) * (1.0 + hot * (0.15 + 0.7 * smoothstep(0.10, 0.0, foot)));
        w += normalize(cross(q, e)) * position.y * wide; vL = aL; vX = vec3(s, position.y, hot); vL.y = smoothstep(0.12, 0.40, length(e)); gl_Position = projectionMatrix * modelViewMatrix * vec4(w, 1.0); }`,
    fragmentShader: `uniform float uT, uMap; varying vec4 vL; varying vec3 vX; ${NOISE}
      void main(){
        float s = vX.x, x = 1.0 - vX.y * vX.y, foot = min(s, 1.0 - s), big = step(1.5, vL.x), fl = step(0.5, vL.x) * (1.0 - big), run = vn(vec3(s * 7.0 - uT * 0.5, vL.w * 91.0, uT * 0.05)), live = 0.6 + 0.4 * sin(uT * 0.2 + vL.w * 40.0);
        vec3 c = mix(vec3(1.0, 0.60, 0.20), vec3(1.0, 0.88, 0.62), run); float b = x * x * (0.30 + 0.75 * run) * live * mix(mix(0.42, 0.24, fl), 0.05, big) * (0.7 + 0.6 * smoothstep(0.25, 0.0, foot));
        c = mix(c, vec3(1.0, 0.80, 0.52), min(vX.z, 1.0)); b += x * vX.z * (0.20 + 0.34 * smoothstep(0.10, 0.0, foot));
        vec3 out_ = vec3(1.0, 0.45, 0.30), in_ = vec3(0.30, 0.62, 1.0), half_ = mix(in_, out_, step(0.0, vL.z) * (1.0 - step(0.5, s)) + step(vL.z, 0.0) * step(0.5, s));   // map view: red where the field leaves the Sun, blue where it returns
        half_ = mix(half_, vec3(0.92), smoothstep(0.30, 0.0, abs(s - 0.5)) * 0.75); c = mix(c, half_, uMap); b = mix(b, x * (0.62 + 0.38 * smoothstep(0.45, 0.6, vn(vec3(s * 26.0 - uT * 1.2 * sign(vL.z), vL.w * 77.0, 0.0)))), uMap);
        gl_FragColor = vec4(c * b * vL.y, 1.0);
      }` }));
  field.renderOrder = 4; for (const m of [corona, arches, field]) { m.scale.setScalar(R); m.frustumCulled = false; group.add(m); }
  function build(j, buf) {
    const raw = new Int16Array(buf), n = j.points, k = j.scale / 32767, at = (l, i, o) => { i = Math.min(Math.max(i, 0), n - 1); const q = (l * n + i) * 6 + o; return [raw[q] * k, raw[q + 1] * k, raw[q + 2] * k]; };
    const a = { position: [[], 3], p0: [[], 3], p1: [[], 3], t0: [[], 3], t1: [[], 3], aL: [[], 4] }, ix = [], tan = (l, i, o) => { const x = at(l, i - 1, o), y = at(l, i + 1, o), d = [y[0] - x[0], y[1] - x[1], y[2] - x[2]], h = Math.hypot(...d) || 1; return d.map((v) => v / h); };
    for (let l = 0; l < j.lines; l++) { const v0 = a.position[0].length / 3;
      for (let i = 0; i < n; i++) for (const side of [-1, 1]) { a.position[0].push(i / (n - 1), side, 0); a.p0[0].push(...at(l, i, 0)); a.p1[0].push(...at(l, i, 3)); a.t0[0].push(...tan(l, i, 0)); a.t1[0].push(...tan(l, i, 3)); a.aL[0].push(j.kind[l], j.order[l], j.sign[l] || 1, (l * 0.618) % 1); }
      for (let i = 0; i < n - 1; i++) { const q = v0 + i * 2; ix.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } }
    for (const q in a) field.geometry.setAttribute(q, new THREE.Float32BufferAttribute(a[q][0], a[q][1])); field.geometry.setIndex(ix); u.uReg.value.set(...j.region); live.field = j;
  }
  let asked = false;
  const live = { surface, group, u, FLARE: 42, field: null, forecast: null };
  live.show = (living, map) => { group.visible = living || map; corona.visible = arches.visible = living; u.uMap.value = map ? 1 : 0; u.uSpin.value = 0; };
  live.load = () => {
    if (asked) return; asked = true; const get = (f) => fetch(`${base}video/${f}`).then((r) => { if (!r.ok) throw new Error(f); return r; });
    Promise.all([get('sun_field.json').then((r) => r.json()), get('sun_field.bin').then((r) => r.arrayBuffer())]).then(([j, b]) => build(j, b)).catch(() => { asked = false; });
    new THREE.TextureLoader().load(`${base}video/sun_field.webp`, (t) => { t.colorSpace = THREE.NoColorSpace; u.uMag.value = t; });
    fetch('https://services.swpc.noaa.gov/json/solar_probabilities.json').then((r) => r.json()).then((d) => { const f = d.reduce((x, y) => (y.date > x.date ? y : x)); if (Date.now() - Date.parse(f.date + 'Z') < 3 * 864e5) live.forecast = { date: f.date.slice(0, 10), c: f.c_class_1_day, m: f.m_class_1_day, x: f.x_class_1_day }; }).catch(() => { /* no forecast line on the panel */ });
  }; let last = 0;
  const smooth = (a, b, x) => { const k = Math.min(Math.max((x - a) / (b - a), 0), 1); return k * k * (3 - 2 * k); };
  live.update = (still) => {
    const now = performance.now(), dt = last ? Math.min((now - last) / 1000, 0.1) : 0; last = now; if (!still) u.uT.value += dt;
    const f = (u.uT.value + 34) % live.FLARE; u.uClock.value = f;                                                // lines snap from 2.5 s on, one after another; from 27 s they wind up again
    u.uFlare.value = smooth(2.5, 6, f) * (1 - smooth(9, 24, f)); u.uRise.value = smooth(1.5, 13, f) * (f < 30 ? 1 : 0); u.uGrow.value = f < 30 ? 1 : smooth(30, 41, f);
  };
  return live;
}

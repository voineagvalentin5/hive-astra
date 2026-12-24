// Hive Astra v4 · "Living Sun": a second Sun on the same simulated convection, with the parts around it drawn in: sunspots, bright faculae, spicules,
// magnetic loops, flame arches (prominences), a slow flare, one arch that lifts off, and the corona.
// The convection is simulated (tools/bake_convection.py); everything else here is an illustration. Sizes, speeds and the corona's brightness are chosen
// so that they can be seen: the real corona is about a million times fainter than the surface. "Boiling layers" in sunstage.js stays as it was.
import * as THREE from 'three';
const NOISE = `float h3(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
// spots on the flat map p (2 sin(a/2) from the middle of the side you see): x, y, size. Pairs, as real ones are; the first pair is the one that flares.
const SPOTS = [[0.33, 0.20, 0.040], [0.19, 0.245, 0.028], [-0.40, -0.06, 0.031], [-0.285, -0.025, 0.020], [0.08, -0.36, 0.016], [0.265, 0.165, 0.011]];
const polar = ([x, y]) => [2 * Math.asin(Math.hypot(x, y) / 2), Math.atan2(y, x)];
export function createLiveSun({ uni, R, TILE, PAD, vertexShader }) {
  const W = TILE + 2 * PAD;
  // like cells() in sunstage.js, but filtered, so that very small cells do not sparkle in the headset
  const cellsGLSL = `float cells(vec2 p, float layer){ vec2 k = vec2(${TILE}.0 / ${2 * W}.0, ${TILE}.0 / ${W}.0), f = fract(p) * ${TILE}.0 + ${PAD}.0; return textureGrad(uFine, vec2((f.x + layer * ${W}.0) / ${2 * W}.0, f.y / ${W}.0), dFdx(p) * k, dFdy(p) * k).r; }
    float fbm(vec3 p){ return 0.52 * vn(p) + 0.27 * vn(p * 2.1 + 3.0) + 0.14 * vn(p * 4.3 + 7.0) + 0.07 * vn(p * 8.9 + 1.0); }`;
  const u = { ...uni, uFine: { value: null }, uT: { value: 0 }, uFlare: { value: 0 }, uRise: { value: 0 }, uGrow: { value: 1 }, uSpot: { value: SPOTS.map((s) => new THREE.Vector3(...s)) } };
  const surface = new THREE.ShaderMaterial({ uniforms: u, toneMapped: false, vertexShader,
    fragmentShader: `uniform sampler2D uFine; uniform float uT, uFlare; uniform vec3 uSpot[${SPOTS.length}]; varying vec3 vP; varying vec3 vE; ${NOISE} ${cellsGLSL}
      const mat2 T1 = mat2(0.788, 0.616, -0.616, 0.788);
      void main(){
        vec3 n = normalize(vP); float a = acos(clamp(n.z, -1.0, 1.0)); vec2 dir = n.xy / max(length(n.xy), 1e-5);
        vec3 V = normalize(vE); float mu = max(dot(n, V), 0.0); vec2 lean = (V.xy - n.xy * mu) / max(mu, 0.35), p = dir * 2.0 * sin(a * 0.5);
        float umbra = 0.0, pen = 0.0, plage = 0.0, fil = 0.5;
        for (int i = 0; i < ${SPOTS.length}; i++) {
          vec2 d = p - uSpot[i].xy; float s = uSpot[i].z, r = length(d) / s; if (r > 6.0) continue;
          float an = atan(d.y, d.x), wob = 1.0 + 0.75 * (vn(vec3(d / s * 1.5, float(i) * 7.0)) - 0.5) + 0.35 * (vn(vec3(d / s * 5.0, float(i))) - 0.5); r /= wob;
          umbra = max(umbra, 1.0 - smoothstep(0.38, 0.56, r)); float k = 1.0 - smoothstep(0.86, 1.10, r);
          if (k > pen) { pen = k; fil = vn(vec3(cos(an) * 19.0, sin(an) * 19.0, r * 2.2 - uT * 0.10 + float(i) * 5.0)); }
          plage += exp(-r * r * 0.16) * 0.8;
        }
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
        vec2 fa = p - vec2(0.262, 0.226); fa = mat2(0.951, -0.309, 0.309, 0.951) * fa; float bend = 0.010 * sin(fa.x * 46.0) + (fine - 0.5) * 0.006;
        float rib = exp(-pow((abs(fa.y + bend) - 0.012 - 0.014 * uFlare) / 0.0065, 2.0)) * smoothstep(0.095, 0.05, abs(fa.x));  // a flare's two ribbons, moving apart
        c += uFlare * (vec3(1.0, 0.86, 0.62) * rib * 0.9 + vec3(0.55, 0.22, 0.05) * exp(-dot(fa, fa) * 90.0) * 0.45);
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
  // o: a (angle from the middle), rim (1: a is a share of the visible edge), az, turn; s half-width, h height, lean sideways, w ribbon width; kind 0 loop, 0.25 loop that flares, 1 flame arch, 2 the arch that lifts off; gain
  function strand(o) {
    const k0 = P.length / 3, ph = rnd() * 40;
    for (let i = 0; i <= SEG; i++) for (const side of [-1, 1]) { P.push(i / SEG, side, ph); A.push(o.a, o.az, o.turn, o.rim ? 1 : 0); B.push(o.s, o.h, o.lean, o.skew); C.push(o.w, o.kind, o.gain, o.off); }
    for (let i = 0; i < SEG; i++) { const k = k0 + i * 2; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const pair = (i, j, count, gain, kind) => { const a = SPOTS[i], b = SPOTS[j], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], [an, az] = polar(mid), s = Math.hypot(a[0] - b[0], a[1] - b[1]) / 2, turn = Math.atan2(a[1] - b[1], a[0] - b[0]) - az;
    for (let n = 0; n < count; n++) { const g = 0.45 + 1.15 * rnd(); strand({ a: an, az, turn: turn + sym() * 0.22, s: s * (0.62 + 0.55 * g), h: s * (0.5 + 1.25 * g), lean: sym() * s * 1.15, skew: sym() * 0.25, w: 0.0016 + 0.0022 * rnd(), kind, gain: gain * (0.45 + 0.75 * rnd()), off: sym() * s * 0.30 }); } };
  pair(0, 1, 44, 1, 0.25); pair(2, 3, 30, 0.85, 0);
  const arch = (az, s, h, count, kind, gain) => { for (let n = 0; n < count; n++) { const g = 0.45 + 0.60 * Math.sqrt(rnd()); strand({ a: 0.985 + 0.02 * sym(), rim: 1, az: az + sym() * 0.012, turn: Math.PI / 2 + sym() * 0.10, s: s * (0.8 + 0.32 * g) * (1 + 0.08 * sym()), h: h * g, lean: sym() * h * 0.35, skew: sym() * 0.9, w: rnd() < 0.3 ? 0.016 + 0.016 * rnd() : 0.0022 + 0.0062 * rnd() * rnd(), kind, gain: gain * (0.25 + 0.75 * rnd()), off: sym() * 0.018 }); } };
  arch(2.52, 0.105, 0.150, 40, 1, 0.9); arch(0.62, 0.070, 0.085, 28, 1, 0.8); arch(1.28, 0.045, 0.060, 20, 1, 0.7); arch(3.42, 0.060, 0.070, 22, 1, 0.75); arch(5.75, 0.085, 0.060, 24, 1, 0.7); arch(0.10, 0.085, 0.120, 40, 2, 0.95);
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
  arches.renderOrder = 3; for (const m of [corona, arches]) { m.scale.setScalar(R); m.frustumCulled = false; group.add(m); }
  const live = { surface, group, u, FLARE: 42, LIFT: 55 }; let last = 0;
  const smooth = (a, b, x) => { const k = Math.min(Math.max((x - a) / (b - a), 0), 1); return k * k * (3 - 2 * k); };
  live.update = (still) => {
    const now = performance.now(), dt = last ? Math.min((now - last) / 1000, 0.1) : 0; last = now; if (!still) u.uT.value += dt;
    const t = u.uT.value, f = (t + 30) % live.FLARE, l = (t + 25) % live.LIFT;                                     // a slow swell (about 3 s) and a long fade: no flashing
    u.uFlare.value = smooth(0, 3, f) * (1 - smooth(4, 16, f));
    u.uRise.value = smooth(12, 42, l); u.uGrow.value = smooth(0, 9, l);                                            // it grows back, waits, lifts off and fades
  };
  return live;
}

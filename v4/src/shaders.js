// Hive Astra v4 shaders. The atmosphere is the Rayleigh + Mie single-scattering model from Codex Hive Labs'
// Skyborne web build (src/atmosphere.js), re-written as a compact sphere ray-march that works both from space
// (planet shells in the orrery) and from the ground (the sky-from-here dome). Optical depths are physical
// (Earth: Rayleigh tau ~0.05/0.11/0.27 at 680/550/440 nm, Mie ~0.02); the shell geometry is stretched in the
// orrery so the air stays visible on a small globe.
import * as THREE from 'three';

export const SCATTER_GLSL = /* glsl */`
uniform vec3 uSunDir; uniform float uRa; uniform vec3 uBetaR; uniform float uBetaM; uniform float uHr; uniform float uHm;
uniform float uSunI; uniform float uG; uniform vec3 uTint;
vec2 rs(vec3 ro, vec3 rd, float r){ float b = dot(ro, rd); float c = dot(ro, ro) - r * r; float d = b * b - c; if (d < 0.0) return vec2(1e9, -1e9); d = sqrt(d); return vec2(-b - d, -b + d); }
vec3 scatter(vec3 ro, vec3 rd, out vec3 trans){
  trans = vec3(1.0);
  vec2 ta = rs(ro, rd, uRa); if (ta.x > ta.y || ta.y < 0.0) return vec3(0.0);
  vec2 tp = rs(ro, rd, 1.0);
  float t0 = max(ta.x, 0.0), t1 = ta.y; if (tp.x < tp.y && tp.x > 0.0) t1 = tp.x;
  float ds = (t1 - t0) / float(STEPS);
  vec3 sR = vec3(0.0), sM = vec3(0.0); float oR = 0.0, oM = 0.0;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = ro + rd * (t0 + (float(i) + 0.5) * ds); float h = max(length(p) - 1.0, 0.0);
    float dR = exp(-h / uHr) * ds, dM = exp(-h / uHm) * ds; oR += dR; oM += dM;
    vec2 tl = rs(p, uSunDir, 1.0); if (tl.x > 0.0 && tl.x < tl.y) continue;           // in the planet's shadow
    vec2 tla = rs(p, uSunDir, uRa); float dl = max(tla.y, 0.0) / float(LSTEPS); float lR = 0.0, lM = 0.0;
    for (int j = 0; j < LSTEPS; j++) { vec3 q = p + uSunDir * (float(j) + 0.5) * dl; float hh = max(length(q) - 1.0, 0.0); lR += exp(-hh / uHr) * dl; lM += exp(-hh / uHm) * dl; }
    vec3 att = exp(-(uBetaR * (oR + lR) + uBetaM * 1.1 * (oM + lM)));
    sR += att * dR; sM += att * dM;
  }
  float mu = dot(rd, uSunDir);
  float pR = 0.0596831 * (1.0 + mu * mu);
  float g2 = uG * uG; float pM = 0.0795775 * (1.0 - g2) / pow(max(1.0 + g2 - 2.0 * uG * mu, 1e-4), 1.5);
  trans = exp(-(uBetaR * oR + uBetaM * 1.1 * oM));
  return uSunI * (sR * uBetaR * pR + sM * uBetaM * pM) * uTint;
}`;

/** Atmosphere presets: tau = vertical optical depth (rgb Rayleigh, Mie), heights relative to the shell thickness. */
export const ATMO = {
  earth:  { ra: 1.065, tauR: [0.046, 0.108, 0.265], tauM: 0.021, hr: 0.16, hm: 0.05, g: 0.76, tint: [1, 1, 1], sunI: 8 },
  venus:  { ra: 1.07,  tauR: [0.5, 0.42, 0.3],      tauM: 0.6,  hr: 0.25, hm: 0.2, g: 0.6, tint: [1.0, 0.86, 0.6], sunI: 6 },
  mars:   { ra: 1.04,  tauR: [0.012, 0.02, 0.04],   tauM: 0.25, hr: 0.2, hm: 0.15, g: 0.65, tint: [1.0, 0.72, 0.5], sunI: 14 },
  jupiter:{ ra: 1.025, tauR: [0.05, 0.07, 0.1],     tauM: 0.1,  hr: 0.25, hm: 0.15, g: 0.6, tint: [1.0, 0.9, 0.78], sunI: 10 },
  saturn: { ra: 1.025, tauR: [0.05, 0.065, 0.08],   tauM: 0.1,  hr: 0.25, hm: 0.15, g: 0.6, tint: [1.0, 0.93, 0.75], sunI: 10 },
  uranus: { ra: 1.035, tauR: [0.04, 0.12, 0.2],     tauM: 0.04, hr: 0.25, hm: 0.1, g: 0.6, tint: [0.8, 1.0, 1.0], sunI: 14 },
  neptune:{ ra: 1.035, tauR: [0.03, 0.09, 0.26],    tauM: 0.04, hr: 0.25, hm: 0.1, g: 0.6, tint: [0.75, 0.9, 1.0], sunI: 14 },
};
export function atmoUniforms(p, scaleHeights = true) {
  const th = p.ra - 1, Hr = p.hr * th, Hm = p.hm * th;
  return {
    uSunDir: { value: new THREE.Vector3(1, 0, 0) }, uRa: { value: p.ra }, uHr: { value: Hr }, uHm: { value: Hm },
    uBetaR: { value: new THREE.Vector3(p.tauR[0] / Hr, p.tauR[1] / Hr, p.tauR[2] / Hr) }, uBetaM: { value: p.tauM / Hm },
    uSunI: { value: p.sunI }, uG: { value: p.g }, uTint: { value: new THREE.Vector3(...p.tint) }, uCam: { value: new THREE.Vector3() },
    uCenter: { value: new THREE.Vector3() }, uRadius: { value: 1 },
  };
}
/** Shell around a planet in the orrery: premultiplied in-scatter, alpha = mean extinction of whatever is behind. */
export function makeAtmoShell(preset, steps = 10, lsteps = 4) {
  const u = atmoUniforms(preset);
  const mat = new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, side: THREE.FrontSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    defines: { STEPS: steps, LSTEPS: lsteps },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 uCam; uniform vec3 uCenter; uniform float uRadius; varying vec3 vW;
      ${SCATTER_GLSL}
      void main(){
        vec3 ro = (uCam - uCenter) / uRadius; vec3 rd = normalize(vW - uCam);
        vec3 tr; vec3 c = scatter(ro, rd, tr);
        float a = 1.0 - dot(tr, vec3(0.3333));
        gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return mat;
}

const PLANET_VS = `varying vec3 vN; varying vec3 vW; varying vec2 vUv;
  void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

/** Earth: Blue Marble day, Black Marble night lights, soft terminator, ocean sun-glint, air tint toward the limb. */
export function makeEarthMaterial(day, night) {
  return new THREE.ShaderMaterial({
    uniforms: { uDay: { value: day }, uNight: { value: night }, uSunPos: { value: new THREE.Vector3() }, uCamPos: { value: new THREE.Vector3() }, uCenter: { value: new THREE.Vector3() } },
    vertexShader: PLANET_VS,
    fragmentShader: `uniform sampler2D uDay; uniform sampler2D uNight; uniform vec3 uCamPos; uniform vec3 uCenter; uniform vec3 uSunPos; varying vec3 vN; varying vec3 vW; varying vec2 vUv;
      void main(){
        vec3 N = normalize(vN); vec3 L = normalize(uSunPos - uCenter); vec3 V = normalize(uCamPos - vW);
        vec3 day = texture2D(uDay, vUv).rgb; vec3 night = texture2D(uNight, vUv).rgb;
        float ndl = dot(N, L);
        float lit = smoothstep(-0.08, 0.22, ndl);
        float lum = dot(day, vec3(0.299, 0.587, 0.114));
        float water = clamp((day.b - day.r) * 5.0 - 0.15, 0.0, 1.0) * (1.0 - smoothstep(0.35, 0.6, lum));
        vec3 H = normalize(L + V); float ndh = max(dot(N, H), 0.0);
        float fres = pow(1.0 - max(dot(N, V), 0.0), 5.0);
        vec3 glint = vec3(1.0, 0.93, 0.8) * water * (pow(ndh, 260.0) * 2.4 + pow(ndh, 28.0) * 0.12 + fres * 0.08) * smoothstep(0.0, 0.1, ndl);
        day = pow(day, vec3(1.25)); vec3 col = day * (max(ndl, 0.0) * 1.05 + 0.006) + glint;
        float nightW = 1.0 - smoothstep(-0.18, 0.05, ndl);
        col += pow(night, vec3(1.4)) * vec3(1.0, 0.78, 0.5) * 1.6 * nightW;
        // twilight reddening along the terminator and blue air toward the limb (the shell adds the bright rim)
        float tw = exp(-pow(ndl / 0.12, 2.0)); col *= mix(vec3(1.0), vec3(1.05, 0.72, 0.5), tw * 0.5 * lit);
        float rim = pow(1.0 - max(dot(N, V), 0.0), 2.5); col = mix(col, vec3(0.32, 0.55, 1.0) * max(ndl + 0.15, 0.0), rim * 0.3);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
/** Other planets and moons: textured, sunlit from the origin, mild wrap for thick atmospheres, limb darkening. */
export function makePlanetMaterial(map, opts = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { uMap: { value: map }, uSunPos: { value: new THREE.Vector3() }, uCenter: { value: new THREE.Vector3() }, uCamPos: { value: new THREE.Vector3() }, uWrap: { value: opts.wrap || 0 }, uAmb: { value: opts.amb ?? 0.015 }, uLimb: { value: opts.limb || 0 },
      uRing: { value: opts.ring ? 1 : 0 }, uRingN: { value: new THREE.Vector3(0, 1, 0) }, uRingIO: { value: new THREE.Vector2(1.24, 2.27) }, uRingTex: { value: opts.ringTex || null }, uRadius: { value: 1 }, uLitAlpha: { value: 0 }, uTone: { value: opts.tone || 1 }, uGain: { value: opts.gain || 1 } },
    transparent: !!opts.litAlpha,
    vertexShader: PLANET_VS,
    fragmentShader: `uniform float uTone; uniform float uGain; uniform float uLitAlpha; uniform sampler2D uMap; uniform vec3 uSunPos; uniform vec3 uCenter; uniform vec3 uCamPos; uniform float uWrap; uniform float uAmb; uniform float uLimb;
      uniform float uRing; uniform vec3 uRingN; uniform vec2 uRingIO; uniform sampler2D uRingTex; uniform float uRadius; varying vec3 vN; varying vec3 vW; varying vec2 vUv;
      void main(){
        vec3 N = normalize(vN); vec3 L = normalize(uSunPos - uCenter); vec3 V = normalize(uCamPos - vW);
        vec3 c = pow(texture2D(uMap, vUv).rgb, vec3(uTone)) * uGain;   // the pale maps need more contrast to keep their bands
        float d = (dot(N, L) + uWrap) / (1.0 + uWrap);
        float sh = 1.0;
        if (uRing > 0.5) { // ring shadow on the planet
          float t = -dot(vW - uCenter, uRingN) / dot(L, uRingN);
          if (t > 0.0) { vec3 p = vW + L * t - uCenter; float r = length(p) / uRadius; if (r > uRingIO.x && r < uRingIO.y) { float a = texture2D(uRingTex, vec2((r - uRingIO.x) / (uRingIO.y - uRingIO.x), 0.5)).a; sh = 1.0 - 0.75 * a; } }
        }
        float mu = max(dot(N, V), 0.0);
        float limb = mix(1.0, 0.45 + 0.55 * pow(mu, 0.6), uLimb);
        vec3 col = c * (max(d, 0.0) * 1.1 * sh * limb + uAmb);
        float al = uLitAlpha > 0.5 ? clamp(max(d, 0.0) * 4.0, 0.0, 1.0) : 1.0;
        gl_FragColor = vec4(col, al);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
/** Saturn's rings: radial texture strip, lit from both faces, darkened inside the planet's shadow. */
export function makeRingMaterial(tex) {
  return new THREE.ShaderMaterial({
    uniforms: { uTex: { value: tex }, uSunPos: { value: new THREE.Vector3() }, uCenter: { value: new THREE.Vector3() }, uRadius: { value: 1 }, uIO: { value: new THREE.Vector2(1.24, 2.27) } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform sampler2D uTex; uniform vec3 uSunPos; uniform vec3 uCenter; uniform float uRadius; uniform vec2 uIO; varying vec3 vW;
      void main(){
        vec3 p = vW - uCenter; float r = length(p) / uRadius; if (r < uIO.x || r > uIO.y) discard;
        vec4 t = texture2D(uTex, vec2((r - uIO.x) / (uIO.y - uIO.x), 0.5));
        vec3 L = normalize(uSunPos - uCenter);
        float b = dot(p, L); float c = dot(p, p) - uRadius * uRadius; float disc = b * b - c;
        float shadow = (b < 0.0 && disc > 0.0) ? 0.08 : 1.0;   // ray toward the Sun hits the planet
        gl_FragColor = vec4(t.rgb * 1.05 * shadow, t.a * 0.95);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
/** The Sun: a surface computed from its 3D position, so it has no map edges, seams or pinched poles. Fine cells drift and change slowly, the limb is
 *  darker and redder, as in photographs. It is an illustration: no sunspots are drawn, because real ones come from the SDO images laid over it. */
export function makeSunMaterial(octaves = 4) {
  return new THREE.ShaderMaterial({
    defines: { OCT: octaves },
    uniforms: { uTime: { value: 0 }, uCamPos: { value: new THREE.Vector3() },
      // live SDO disk image projected (orthographically, from Earth) onto the Earth-facing side: texture, mix 0..1, unit vectors toward Earth / solar north / image right, limb radius as a fraction of image width
      uDisk: { value: new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1) }, uDiskMix: { value: 0 }, uDiskE: { value: new THREE.Vector3(1, 0, 0) }, uDiskUp: { value: new THREE.Vector3(0, 1, 0) }, uDiskRt: { value: new THREE.Vector3(0, 0, 1) }, uDiskR: { value: 0.39 }, uGrain: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vW; varying vec3 vP;
      void main(){ vP = position; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uTime; uniform vec3 uCamPos; uniform sampler2D uDisk; uniform float uDiskMix; uniform vec3 uDiskE; uniform vec3 uDiskUp; uniform vec3 uDiskRt; uniform float uDiskR; uniform float uGrain; varying vec3 vN; varying vec3 vW; varying vec3 vP;
      float hash(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
      float noise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
      float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < OCT; i++) { s += a * noise(p); p = p.yzx * 2.03 + 17.1; a *= 0.5; } return s / (1.0 - a * 2.0); }
      void main(){
        vec3 N = normalize(vN); vec3 V = normalize(uCamPos - vW); float mu = max(dot(N, V), 0.0);
        vec3 p = normalize(vP) + 3.0; float t = uTime * 0.02;
        vec3 warp = vec3(noise(p * 5.0 + t), noise(p * 5.0 + 9.2 - t), noise(p * 5.0 + 21.7)) - 0.5;
        float big = fbm(p * 3.2 + warp * 0.5);                                    // slow, wide brightness
        float net = 1.0 - abs(2.0 * fbm(p * 24.0 + warp * 3.0 + t) - 1.0);        // bright winding threads
        float px = length(fwidth(vP));                                            // fine cells fade out before they are smaller than a pixel
        float cell = mix(0.5, noise(p * 85.0 + warp * 5.0 - t * 4.0), 1.0 - smoothstep(0.005, 0.016, px));
        float h = 0.34 * smoothstep(0.2, 0.8, big) + 0.36 * smoothstep(0.55, 1.0, net) + 0.3 * cell;
        vec3 col = mix(vec3(0.5, 0.085, 0.004), vec3(0.86, 0.25, 0.018), smoothstep(0.12, 0.55, h));
        col = mix(col, vec3(1.25, 0.6, 0.12), smoothstep(0.5, 0.95, h));
        float dark = 1.0 - pow(mu, 0.6);
        col *= mix(vec3(1.3), vec3(0.42, 0.2, 0.1), dark);                      // limb darkening, stronger in blue than in red
        col += vec3(0.9, 0.26, 0.03) * pow(1.0 - mu, 5.0) * 0.7;                  // thin warm rim that joins the glow
        if (uDiskMix > 0.0) {
          float fe = dot(N, uDiskE); vec2 duv = vec2(0.5 + dot(N, uDiskRt) * uDiskR, 0.5 + dot(N, uDiskUp) * uDiskR);
          vec3 dk = texture2D(uDisk, duv).rgb;
          dk = uGrain > 0.5 ? dk * vec3(1.05, 0.62, 0.35) * (0.62 + 0.85 * h) : dk * 1.15;   // visible light: the photo sets the spots and shading, the drawn grain keeps it from looking flat
          col = mix(col, dk, uDiskMix * smoothstep(0.0, 0.07, fe));
        }
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** Star sprites (adapted from Skyborne src/starfield.js): photographic magnitude curve, B-V colour, optional twinkle. */
export function makeStarMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uGamma: { value: 0.62 }, uCut: { value: 0 }, uRadius: { value: 900 }, uPixelScale: { value: 1 }, uStarI: { value: 9.0 }, uVis: { value: 1 }, uTwinkle: { value: 0 }, uTime: { value: 0 }, uMagLimit: { value: 6.5 }, uSunDir: { value: new THREE.Vector3(0, -1, 0) }, uSunWash: { value: 0 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float aMag; attribute vec3 aColor; attribute float aSeed;
      uniform float uGamma; uniform float uRadius; uniform float uPixelScale; uniform float uStarI; uniform float uTwinkle; uniform float uTime; uniform float uMagLimit; uniform float uVis;
      varying vec3 vColor; varying float vI; varying float vHalo; varying vec3 vDir;
      void main(){
        float flux = pow(10.0, -0.4 * aMag);
        float I = uStarI * pow(flux, uGamma);
        float size = clamp(2.4 + 2.2 * log2(1.0 + flux * 6.0), 2.4, 11.0) * uPixelScale;
        float tw = 1.0 + uTwinkle * (0.18 * sin(uTime * 7.3 + aSeed * 3.0) + 0.1 * sin(uTime * 13.1 + aSeed * 7.0));
        float vis = clamp(uVis * (1.0 + 0.6 * clamp(-aMag + 1.0, 0.0, 3.0)), 0.0, 1.0);   // bright stars show first at dusk
        vI = I * tw * vis * (1.0 - smoothstep(uMagLimit - 0.6, uMagLimit, aMag));
        vHalo = smoothstep(0.25, 2.5, flux); vColor = aColor; vDir = (modelMatrix * vec4(position, 0.0)).xyz;
        vec4 mv = modelViewMatrix * vec4(position * uRadius, 1.0);
        gl_Position = projectionMatrix * mv; gl_PointSize = size;
      }`,
    fragmentShader: `uniform vec3 uSunDir; uniform float uSunWash; uniform float uCut; varying vec3 vColor; varying float vI; varying float vHalo; varying vec3 vDir;
      void main(){
        vec2 p = gl_PointCoord * 2.0 - 1.0; float r2 = dot(p, p); if (r2 > 1.0) discard;
        float a = (exp(-r2 * 3.2) + exp(-r2 * 1.1) * 0.07 * vHalo) * vI;
        if (uCut > 0.5 && normalize(vDir).y < 0.0) discard;
        float mu = dot(normalize(vDir), uSunDir); a *= 1.0 - uSunWash * pow(max(mu, 0.0), 6.0);
        gl_FragColor = vec4(vColor * a, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
/** Procedural Milky Way glow on the real galactic plane (written for Hive Astra; no survey imagery). Works in J2000 equatorial. */
export function makeMilkyWayMaterial() {
  const ngp = eq(192.85948, 27.12825), gc = eq(266.405, -28.936);
  return new THREE.ShaderMaterial({
    uniforms: { uNGP: { value: ngp }, uGC: { value: gc }, uI: { value: 0.11 }, uVis: { value: 1 }, uCut: { value: 0 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide,
    vertexShader: `varying vec3 vP; varying vec3 vWd; void main(){ vP = position; vWd = (modelMatrix * vec4(position, 0.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uNGP; uniform vec3 uGC; uniform float uI; uniform float uVis; uniform float uCut; varying vec3 vP; varying vec3 vWd;
      float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
      void main(){
        if (uCut > 0.5 && normalize(vWd).y < 0.0) discard;
        vec3 d = normalize(vP); float b = asin(clamp(dot(d, uNGP), -1.0, 1.0));
        float cg = dot(normalize(d - uNGP * dot(d, uNGP)), uGC);
        float n = n3(d * 6.0) * 0.5 + n3(d * 13.0) * 0.3 + n3(d * 29.0) * 0.2;
        float band = exp(-pow(b / (0.16 + 0.08 * (1.0 - cg)), 2.0));
        float dust = smoothstep(0.35, 0.75, n3(d * 9.0 + 3.0)) * exp(-pow(b / 0.05, 2.0));
        float I = band * (0.55 + 0.9 * n) * (0.6 + 0.6 * smoothstep(-0.3, 1.0, cg)) * (1.0 - 0.6 * dust);
        vec3 col = mix(vec3(0.55, 0.62, 0.8), vec3(0.95, 0.85, 0.7), smoothstep(0.2, 1.0, cg)) * I * uI * uVis;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
function eq(raDeg, decDeg) { const a = raDeg * Math.PI / 180, d = decDeg * Math.PI / 180; return new THREE.Vector3(Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)); }

/** Ground-based sky dome (real Earth scale) for the sky-from-here view. */
export function makeSkyMaterial(steps = 12, lsteps = 4) {
  const p = { ra: 1 + 100 / 6371, tauR: [0.046, 0.108, 0.265], tauM: 0.012, hr: 0, hm: 0, g: 0.8, tint: [1, 1, 1], sunI: 13 };
  const u = atmoUniforms({ ...p, hr: 0.08, hm: 0.012 });
  u.uH0 = { value: 1 + 0.3 / 6371 }; u.uGround = { value: new THREE.Color(0.05, 0.06, 0.05) }; u.uNight = { value: 1 };
  return new THREE.ShaderMaterial({
    uniforms: u, side: THREE.BackSide, depthWrite: false, defines: { STEPS: steps, LSTEPS: lsteps },
    vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uH0; uniform vec3 uGround; uniform float uNight; varying vec3 vD;
      ${SCATTER_GLSL}
      void main(){
        vec3 rd = normalize(vD); vec3 ro = vec3(0.0, uH0, 0.0);
        vec3 rdu = rd; rdu.y = max(rd.y, 0.025);  rdu = normalize(rdu);
        vec3 tr; vec3 sky = scatter(ro, rdu, tr);
        // faint natural night-sky airglow so the horizon never goes perfectly black
        sky += vec3(0.004, 0.006, 0.012) * (1.0 - 0.6 * rdu.y) * uNight;
        // horizon haze: the thick low-air path is shifted toward a pale desaturated blue-white instead of a saturated gold band
        float hz = exp(-max(rd.y, 0.0) * 16.0); float lu = dot(sky, vec3(0.299, 0.587, 0.114));
        sky = mix(sky, vec3(lu) * vec3(0.92, 1.0, 1.1), 0.55 * hz);
        vec3 col = sky;
        if (rd.y < 0.0) { float sunUp = clamp(uSunDir.y * 4.0 + 0.3, 0.0, 1.0); vec3 hzc = sky * 0.55; vec3 g = mix(hzc, uGround * (0.03 + sunUp), smoothstep(0.0, 0.3, -rd.y)); col = g; }
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

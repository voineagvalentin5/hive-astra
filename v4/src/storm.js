// Hive Astra v4 · the stormy-day footage in "Above the Sun": every flare gets a mark and a name as it goes off, and that day's real X-ray record runs above the panel.
// Times, places and X-rays: v4/video/sun_storm.json (tools/bake_sunvideo.py --flares). The footage and the record are NASA's and NOAA's; the marks are added here.
import * as THREE from 'three';
const DEG = Math.PI / 180, FADE = 1, HOLD = 1.05;      // the clip starts one second into the day's footage, because its end fades into its start; a name stays for HOLD seconds of footage
const roundRect = (z, x, y, w, h, r) => { z.beginPath(); z.roundRect ? z.roundRect(x, y, w, h, r) : z.rect(x, y, w, h); };
export const size = (v) => (v == null ? '—' : v >= 200 ? 'X' + (10 ** ((v - 200) / 100)).toFixed(1) : v >= 100 ? 'M' + (10 ** ((v - 100) / 100)).toFixed(1) : v >= 0 ? 'C' + (10 ** (v / 100)).toFixed(1) : 'B' + (10 ** ((v + 100) / 100)).toFixed(1));
export function createStorm({ base, R }) {
  const group = new THREE.Group(), marks = [], eye = new THREE.Vector3(); group.visible = false; let J = null, tilt = 0, asked = false;
  const card = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return { c, z: c.getContext('2d'), t }; };
  const flat = (map, w, h, order) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); m.renderOrder = order; m.frustumCulled = false; return m; };
  const out = { group, now: '', minute: 0, load, update };

  // ---- the X-ray strip: a picture drawn once; the shader dims what is still to come and draws the line that moves ----
  const PX = [70, 1000], PY = [84, 300], W = 1024, H = 352, strip = card(W, H), su = { uMap: { value: strip.t }, uX: { value: 0 } };
  out.strip = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.22), new THREE.ShaderMaterial({ uniforms: su, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D uMap; uniform float uX; varying vec2 vU; void main(){ vec4 c = texture2D(uMap, vU); float in1 = step(${(1 - PY[1] / H).toFixed(4)}, vU.y) * step(vU.y, ${(1 - PY[0] / H).toFixed(4)}) * step(${(PX[0] / W).toFixed(4)}, vU.x) * step(vU.x, ${(PX[1] / W).toFixed(4)});
      c.rgb *= mix(1.0, 0.42, in1 * step(uX, vU.x)); c.rgb = mix(c.rgb, vec3(1.0, 0.86, 0.5), in1 * (1.0 - smoothstep(0.0012, 0.0026, abs(vU.x - uX)))); gl_FragColor = c;
      #include <colorspace_fragment>
      }` }));
  out.strip.position.set(0, 0.2305, 0); out.strip.renderOrder = 50; out.strip.visible = false;
  function drawStrip() {
    const z = strip.z, x = (m) => PX[0] + (PX[1] - PX[0]) * m / 1440, y = (v) => PY[1] - (PY[1] - PY[0]) * Math.min(Math.max(v, 0), 240) / 240;
    z.clearRect(0, 0, W, H); z.fillStyle = 'rgba(14,16,20,0.86)'; roundRect(z, 4, 4, W - 8, H - 8, 28); z.fill(); z.strokeStyle = 'rgba(224,165,38,0.7)'; z.lineWidth = 4; z.stroke();
    z.fillStyle = '#c9c3b7'; z.font = '400 28px system-ui, sans-serif'; z.textAlign = 'left'; z.fillText(`X-rays from the Sun that day, measured by ${J.sat}`, 40, 56);
    z.font = '700 28px system-ui, sans-serif'; ['C', 'M', 'X'].forEach((k, i) => { z.fillStyle = '#f3f0ea'; z.fillText(k, 34, y(i * 100 + (i < 2 ? 50 : 20)) + 10); if (i) { z.strokeStyle = 'rgba(255,255,255,0.22)'; z.lineWidth = 2; z.beginPath(); z.moveTo(PX[0], y(i * 100)); z.lineTo(PX[1], y(i * 100)); z.stroke(); } });
    z.beginPath(); z.moveTo(x(0), PY[1]); J.xray.forEach((v, i) => v != null && z.lineTo(x(i * 2 + 1), y(v))); z.lineTo(x(1440), PY[1]); z.closePath(); z.fillStyle = 'rgba(240,150,40,0.30)'; z.fill();
    z.beginPath(); let on = false; J.xray.forEach((v, i) => { if (v == null) { on = false; return; } z[on ? 'lineTo' : 'moveTo'](x(i * 2 + 1), y(v)); on = true; }); z.strokeStyle = '#ffb347'; z.lineWidth = 4; z.lineJoin = 'round'; z.stroke();
    z.fillStyle = '#9aa6b2'; z.font = '400 24px system-ui, sans-serif'; [0, 6, 12, 18, 24].forEach((h) => { z.textAlign = h === 0 ? 'left' : h === 24 ? 'right' : 'center'; z.fillText(h === 24 ? '24 h UTC' : String(h).padStart(2, '0'), x(h * 60), 330); }); strip.t.needsUpdate = true;
  }

  // ---- marks on the Sun ----
  const hex = card(256, 256); { const z = hex.z; z.translate(128, 128); for (const [w, s] of [[22, 'rgba(0,0,0,0.45)'], [11, '#ffd76a']]) { z.beginPath(); for (let i = 0; i < 6; i++) z.lineTo(104 * Math.cos((i + 0.5) * Math.PI / 3), 104 * Math.sin((i + 0.5) * Math.PI / 3)); z.closePath(); z.lineWidth = w; z.strokeStyle = s; z.lineJoin = 'round'; z.stroke(); } hex.t.needsUpdate = true; }
  function name(m, f) {
    const z = m.tag.z, big = f.k[0] === 'X'; z.clearRect(0, 0, 512, 208); z.fillStyle = 'rgba(14,12,9,0.84)'; roundRect(z, 6, 6, 500, 196, 40); z.fill(); z.lineWidth = 6; z.strokeStyle = big ? '#ffffff' : '#e0a526'; z.stroke();
    z.textAlign = 'center'; z.fillStyle = big ? '#ffffff' : '#ffe2a0'; z.font = '700 104px system-ui, sans-serif'; z.fillText(f.k, 256, 112); z.fillStyle = '#e6dfd2'; z.font = '500 50px system-ui, sans-serif'; z.fillText(clock(f.m) + ' UTC', 256, 174); m.tag.t.needsUpdate = true;
  }
  const clock = (m) => { const q = Math.min(Math.max(Math.round(m), 0), 1439); return String(Math.floor(q / 60)).padStart(2, '0') + ':' + String(q % 60).padStart(2, '0'); }; out.clock = clock;
  const minuteAt = (t) => { const m = J.minutes, x = (t + FADE) * 10, i = Math.min(Math.floor(x), m.length - 1), n = i + 1 < m.length ? m[i + 1] : 1440; return m[i] + (n - m[i]) * Math.min(x - i, 1); };
  const timeOf = (min) => { const m = J.minutes; let i = m.findIndex((v) => v > min); i = i < 0 ? m.length : i; const a = i ? m[i - 1] : 0, b = i < m.length ? m[i] : 1440; return (i - 1 + (min - a) / (b - a)) / 10 - FADE; };
  function load() {
    if (asked) return; asked = true;
    fetch(`${base}video/sun_storm.json`).then((r) => { if (!r.ok) throw 0; return r.json(); }).then((j) => {
      J = j; const n = (Date.parse(j.day + 'T12:00Z') / 864e5) - 10957.5, g = (357.528 + 0.9856003 * n) * DEG, l = 280.46 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g), node = 73.6667 + 1.3958333 * (n + 54787) / 36525; tilt = Math.asin(Math.sin((l - node) * DEG) * Math.sin(7.25 * DEG));
      const by = new Map(); for (const [m, k, reg, lat, lon] of j.flares) { const t = timeOf(m); if (t < 0 || lat == null) continue; if (!by.has(reg)) by.set(reg, { lat, lon, list: [] }); by.get(reg).list.push({ m, k, t }); }
      for (const q of by.values()) { const tag = card(512, 208), ring = flat(hex.t, 1.5, 1.5, 8), label = flat(tag.t, 1.75, 0.71, 9); label.position.y = -1.18; const node3 = new THREE.Group(); node3.add(ring, label); node3.visible = false; group.add(node3); marks.push({ ...q, tag, ring, label, node: node3, shown: null }); }
      drawStrip();
    }).catch(() => { asked = false; });
  }
  // where a place on the photographed half lands on the stretched one (the same rule as the surface in sunstage.js)
  function put(v, lat, lon, cap) { const la = lat * DEG, lo = lon * DEG, x = Math.cos(la) * Math.sin(lo), y = Math.sin(la) * Math.cos(tilt) - Math.cos(la) * Math.sin(tilt) * Math.cos(lo), behind = Math.sin(la) * Math.sin(tilt) + Math.cos(la) * Math.cos(tilt) * Math.cos(lo) < 0, r = Math.hypot(x, y) || 1e-6, a = (behind ? 1 : Math.asin(Math.min(r / 0.997, 1)) / (Math.PI / 2)) * cap; return v.set(x / r * Math.sin(a), y / r * Math.sin(a), Math.cos(a)).multiplyScalar(R * 1.004); }
  // names face you and sit level in your view, wherever you look and however the Sun is turned
  const level = new THREE.Vector3(), own = new THREE.Vector3(), ax = new THREE.Vector3(), ay = new THREE.Vector3(), az = new THREE.Vector3(), turn = new THREE.Quaternion(), back = new THREE.Quaternion(), face = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
  function lookFrom(viewer) {
    group.updateWorldMatrix(true, false); group.getWorldQuaternion(back); own.set(1, 0, 0).applyQuaternion(back); back.invert();
    level.set(0, 0, -1).applyQuaternion(viewer.quaternion).cross(UP); const k = level.length(), w = THREE.MathUtils.smoothstep(k, 0.12, 0.45); level.multiplyScalar(w / Math.max(k, 1e-4)).addScaledVector(own, 1 - w);       // looking straight down there is no level, so the Sun's own is used
  }
  function turnTo(node, viewer) { az.copy(node.position).applyMatrix4(group.matrixWorld).sub(viewer.position).negate().normalize(); ax.copy(level).addScaledVector(az, -level.dot(az)).normalize(); ay.crossVectors(az, ax); node.quaternion.copy(back).multiply(turn.setFromRotationMatrix(face.makeBasis(ax, ay, az))); }
  function update(video, cap, viewer) {
    group.visible = out.strip.visible = !!(video && J); out.now = ''; if (!group.visible) return;
    const t = video.currentTime; out.minute = minuteAt(t); out.xray = J.xray[Math.min(Math.floor(out.minute / 2), 719)]; su.uX.value = (PX[0] + (PX[1] - PX[0]) * out.minute / 1440) / W;
    if (viewer) lookFrom(viewer);
    for (const m of marks) {
      let f = null; for (const q of m.list) if (t >= q.t - 0.06 && t < q.t + HOLD) f = q;
      m.node.visible = !!f; if (!f) continue; if (m.shown !== f) { m.shown = f; name(m, f); }
      const age = t - f.t; put(m.node.position, m.lat, m.lon + (13.39 - 1.95 * Math.sin(m.lat * DEG) ** 2) * out.minute / 1440, cap);       // the Sun turns under the clock
      if (viewer) turnTo(m.node, viewer);
      m.node.scale.setScalar(m.node.position.distanceTo(eye.set(0, 0, R / Math.cos(cap))) / 9 * (f.k[0] === 'X' ? 1.3 : 1)); m.ring.scale.setScalar(1 + 0.55 * Math.exp(-Math.max(age + 0.06, 0) * 9)); const o = 1 - THREE.MathUtils.smoothstep(age, HOLD * 0.72, HOLD); m.ring.material.opacity = m.label.material.opacity = o; if (!out.now || f.k[0] === 'X') out.now = f.k;
    }
  }
  return out;
}

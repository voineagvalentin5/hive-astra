// Hive Astra v4 ephemeris layer over Astronomy Engine (MIT, Don Cross), loaded as window.Astronomy from
// vendor/astronomy-engine-2.1.19/. Frames:
//   EQJ  = J2000 mean equator (Astronomy Engine), ECL = J2000 ecliptic.
//   scene ("three") = ecliptic with +Y = ecliptic north: three = (ecl.x, ecl.z, -ecl.y).
//   body mesh local frame = Earth Atlas convention: +Y north pole, +X lon 0, -Z lon 90°E (equirectangular maps fit with no rotation).
import * as THREE from 'three';
export const A = window.Astronomy;
export const NAME = { sun: 'Sun', mercury: 'Mercury', venus: 'Venus', earth: 'Earth', moon: 'Moon', mars: 'Mars', jupiter: 'Jupiter', saturn: 'Saturn', uranus: 'Uranus', neptune: 'Neptune' };
export const PLANETS = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];
const ECL = A.Rotation_EQJ_ECL();
const rm3 = (r) => new THREE.Matrix3().set(r.rot[0][0], r.rot[1][0], r.rot[2][0], r.rot[0][1], r.rot[1][1], r.rot[2][1], r.rot[0][2], r.rot[1][2], r.rot[2][2]);
export const T_ECL = new THREE.Matrix3().set(1, 0, 0, 0, 0, 1, 0, -1, 0);           // ecliptic -> scene
export const M_EQJ_SCENE = T_ECL.clone().multiply(rm3(ECL));                      // EQJ -> scene
export const T_HOR = new THREE.Matrix3().set(0, -1, 0, 0, 0, 1, -1, 0, 0);          // HOR (x north, y west, z up) -> sky scene (x east, y up, -z north)
export function eqjToScene(v, out = new THREE.Vector3()) { return out.set(v.x, v.y, v.z).applyMatrix3(M_EQJ_SCENE); }
/** Heliocentric position in AU, scene frame. */
export function helio(id, date, out = new THREE.Vector3()) { if (id === 'sun') return out.set(0, 0, 0); return eqjToScene(A.HelioVector(NAME[id], date), out); }
export function geoMoon(date, out = new THREE.Vector3()) { return eqjToScene(A.GeoMoon(date), out); }
/** Compressed display distance (scene units) for a heliocentric distance in AU. Directions stay true. */
export const DISP = (au) => 5.2 * Math.pow(au, 0.55);
const _n = new THREE.Vector3(), _node = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4();
/** IAU orientation (pole + prime meridian) as a quaternion mapping the mesh local frame into the scene. */
export function orientation(id, date, q = new THREE.Quaternion()) {
  let ax; try { ax = A.RotationAxis(NAME[id], date); } catch (e) { return q.identity(); }
  _n.set(ax.north.x, ax.north.y, ax.north.z).normalize();
  _node.set(-_n.y, _n.x, 0); if (_node.lengthSq() < 1e-9) _node.set(1, 0, 0); _node.normalize();
  const W = ax.spin * Math.PI / 180;
  const nxnode = new THREE.Vector3().crossVectors(_n, _node);
  _x.copy(_node).multiplyScalar(Math.cos(W)).addScaledVector(nxnode, Math.sin(W));       // prime meridian (lon 0)
  _y.crossVectors(_n, _x);                                                                // lon 90°E
  const X = _x.clone().applyMatrix3(M_EQJ_SCENE), Y = _n.clone().applyMatrix3(M_EQJ_SCENE), Z = _y.clone().applyMatrix3(M_EQJ_SCENE).negate();
  _m.makeBasis(X, Y, Z); return q.setFromRotationMatrix(_m);
}
/** Mean orbit path (scene units) sampled over one sidereal period from the ephemeris itself. */
export function orbitPath(id, periodDays, start = new Date(), n = 256) {
  const pts = []; const v = new THREE.Vector3();
  for (let i = 0; i <= n; i++) { helio(id, new Date(start.getTime() + i / n * periodDays * 864e5), v); const r = v.length(); pts.push(v.clone().multiplyScalar(DISP(r) / r)); }
  return pts;
}
/** Topocentric sky: alt/az (deg) of a body for an observer, refraction included. */
export function horizon(id, date, obs) {
  const o = new A.Observer(obs.lat, obs.lon, 0); const eqd = A.Equator(NAME[id], date, o, true, true);
  const h = A.Horizon(date, o, eqd.ra, eqd.dec, 'normal'); return { alt: h.altitude, az: h.azimuth, dist: eqd.dist };
}
export function altAzToVec(alt, az, out = new THREE.Vector3()) { const a = alt * Math.PI / 180, z = az * Math.PI / 180; return out.set(Math.cos(a) * Math.sin(z), Math.sin(a), -Math.cos(a) * Math.cos(z)); }
/** EQJ -> sky-scene rotation for observer + time (precession, nutation and Earth rotation from Astronomy Engine). */
export function skyMatrix(date, obs) { const r = A.Rotation_EQJ_HOR(date, new A.Observer(obs.lat, obs.lon, 0)); return T_HOR.clone().multiply(rm3(r)); }

/** Compact BSC5 catalogue (see tools/build_stars.py): returns EQJ unit vectors, magnitudes and B-V colours. */
export async function loadStars(url) {
  const r = await fetch(url); if (!r.ok) throw new Error('star catalogue ' + r.status); const buf = await r.arrayBuffer();
  const dv = new DataView(buf); if (String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3)) !== 'HAS1') throw new Error('bad star catalogue');
  const n = dv.getUint32(4, true); const dir = new Float32Array(n * 3), mag = new Float32Array(n), col = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = 8 + i * 6; const ra = dv.getUint16(o, true) / 65535 * 2 * Math.PI, dec = dv.getInt16(o + 2, true) / 32767 * Math.PI / 2;
    const m = dv.getUint8(o + 4) / 20 - 2, bv = dv.getInt8(o + 5) / 50;
    dir[i * 3] = Math.cos(dec) * Math.cos(ra); dir[i * 3 + 1] = Math.cos(dec) * Math.sin(ra); dir[i * 3 + 2] = Math.sin(dec); mag[i] = m;
    const c = bvToRgb(bv); col.set(c, i * 3); seed[i] = ((i * 2654435761) % 1000) / 1000 * 6.2832;
  }
  return { n, dir, mag, col, seed };
}
/** B-V -> linear sRGB (Ballesteros 2012 temperature, Planckian locus), same as Skyborne's tools/starcat/build_stars.py. */
export function bvToRgb(bv) {
  const t = Math.min(Math.max(4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62)), 1500), 40000);
  const x = t <= 4000 ? -0.2661239e9 / t ** 3 - 0.2343589e6 / t ** 2 + 0.8776956e3 / t + 0.179910 : -3.0258469e9 / t ** 3 + 2.1070379e6 / t ** 2 + 0.2226347e3 / t + 0.240390;
  const y = t <= 2222 ? -1.1063814 * x ** 3 - 1.34811020 * x ** 2 + 2.18555832 * x - 0.20219683 : t <= 4000 ? -0.9549476 * x ** 3 - 1.37418593 * x ** 2 + 2.09137015 * x - 0.16748867 : 3.0817580 * x ** 3 - 5.87338670 * x ** 2 + 3.75112997 * x - 0.37001483;
  const X = x / y, Z = (1 - x - y) / y;
  const r = Math.max(3.2406 * X - 1.5372 - 0.4986 * Z, 0), g = Math.max(-0.9689 * X + 1.8758 + 0.0415 * Z, 0), b = Math.max(0.0557 * X - 0.2040 + 1.0570 * Z, 0);
  const m = Math.max(r, g, b) || 1; return [r / m, g / m, b / m];
}

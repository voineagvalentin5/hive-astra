// Frame sanity: matrix path == Astronomy Engine RotateVector; Earth orientation puts the subsolar point where the Sun is.
import * as THREE from 'three'; import * as A from 'astronomy-engine'; globalThis.window = { Astronomy: A };
const E = await import('../v4/src/ephem.js');
const d = new Date('2026-12-10T18:00:00Z'); let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const v = A.HelioVector('Mars', d), e = A.RotateVector(A.Rotation_EQJ_ECL(), v); const s = E.eqjToScene(v);
ok(Math.abs(s.x - e.x) < 1e-9 && Math.abs(s.y - e.z) < 1e-9 && Math.abs(s.z + e.y) < 1e-9, 'EQJ->scene matches RotateVector (Mars)');
// Earth: subsolar longitude. At 18:00 UTC on Dec 10 the Sun is over ~ -91.8° lon (equation of time +7 min), -23° lat.
const q = E.orientation('earth', d); const earthPos = E.helio('earth', d); const toSun = earthPos.clone().negate().normalize();
const local = toSun.clone().applyQuaternion(q.clone().invert()); const lat = Math.asin(local.y) * 180 / Math.PI, lon = Math.atan2(-local.z, local.x) * 180 / Math.PI;
ok(Math.abs(lat + 22.9) < 0.6 && Math.abs(lon + 91.8) < 1.0, `Earth subsolar point lat ${lat.toFixed(2)} lon ${lon.toFixed(2)}`);
// Sky: Polaris altitude ~ observer latitude
const M = E.skyMatrix(d, { lat: 42.3, lon: -83 }); const ra = (2 + 31 / 60 + 49 / 3600) * 15 * Math.PI / 180, dec = (89 + 15 / 60 + 51 / 3600) * Math.PI / 180;
const p = new THREE.Vector3(Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)).applyMatrix3(M); const alt = Math.asin(p.y) * 180 / Math.PI, az = Math.atan2(p.x, -p.z) * 180 / Math.PI;
ok(Math.abs(alt - 42.3) < 1.2 && (Math.abs(az) < 2 || Math.abs(az - 360) < 2), `Polaris from Detroit alt ${alt.toFixed(2)} az ${az.toFixed(2)}`);
const h = E.horizon('sun', d, { lat: 42.3, lon: -83 }); const sv = E.altAzToVec(h.alt, h.az); ok(Math.abs(Math.asin(sv.y) * 180 / Math.PI - h.alt) < 1e-6, `Sun alt ${h.alt.toFixed(2)} az ${h.az.toFixed(2)} round-trips`);
process.exit(fails ? 1 : 0);

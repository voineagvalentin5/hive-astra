// Hive Astra v4 · Sun observatory (inside the full-screen Sun drawer).
// Images: NASA/SDO (AIA, EVE and HMI science teams), public domain. A same-origin copy (data/sdo, baked by tools/bake_sdo.py) gives an exact
// observation time and lets the 3D Sun use the image as a texture; if it is older than 12 h the live NASA image is shown instead.
// Solar data: NASA DONKI (via app.obs), NOAA SWPC Kp (app.obs), solar wind speed and 10.7 cm flux (fetched here). A failed feed shows a dash.
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LIVE = (c) => `https://sdo.gsfc.nasa.gov/assets/img/latest/latest_512_${c}.jpg`;
const MAX_AGE = 12 * 3600e3;
const SWPC = 'https://services.swpc.noaa.gov/products/summary/';
// wavelengths and temperatures: NASA SDO instrument pages (AIA) and the HMI team; "about" values, flare temperatures noted where they matter
export const FILTERS = [
  { code: 'HMIIC', tag: 'Visible', name: 'HMI Intensitygram', wl: '6173 Å · visible light', temp: 'about 5,800 K (5,500 °C)', shows: 'The visible surface (photosphere) and sunspots', kid: 'The Sun as your eyes would see it, with dark sunspots.', sw: '#ff9b3f' },
  { code: 'HMIB', tag: 'Magnetic', name: 'HMI Magnetogram', wl: '6173 Å · magnetic field', temp: 'about 5,800 K (surface)', shows: 'Magnetic field on the surface: white and black are opposite poles', kid: 'The Sun\'s magnets: white and black patches are opposite poles.', sw: 'linear-gradient(90deg,#0a0a0a 50%,#f1f1f1 50%)' },
  { code: '1700', tag: '1700 Å', name: 'AIA 1700', wl: '1700 Å · ultraviolet', temp: 'about 4,500 K', shows: 'The Sun\'s surface, one of its coolest layers', kid: 'An ultraviolet look at the Sun\'s surface, its coolest layer we can see.', sw: '#e9b8c9' },
  { code: '1600', tag: '1600 Å', name: 'AIA 1600', wl: '1600 Å · ultraviolet', temp: 'about 10,000 K', shows: 'Just above the surface: the upper photosphere and lower chromosphere', kid: 'Ultraviolet light from just above the surface; bright patches are busy spots.', sw: '#d3d94a' },
  { code: '0304', tag: '304 Å', name: 'AIA 304', wl: '304 Å · extreme ultraviolet', temp: 'about 50,000 K', shows: 'Chromosphere and prominences', kid: 'Glowing helium gas: look for fiery loops and fountains called prominences.', sw: '#e5412b' },
  { code: '0171', tag: '171 Å', name: 'AIA 171', wl: '171 Å · extreme ultraviolet', temp: 'about 630,000 K', shows: 'Coronal loops in the quiet corona', kid: 'Gas flowing along magnetic loops in the Sun\'s quiet outer atmosphere.', sw: '#f2b638' },
  { code: '0193', tag: '193 Å', name: 'AIA 193', wl: '193 Å · extreme ultraviolet', temp: 'about 1.2 million K', shows: 'The hot corona and coronal holes (dark patches)', kid: 'The hot outer layer, with dark holes where the solar wind rushes out.', sw: '#c98a3b' },
  { code: '0211', tag: '211 Å', name: 'AIA 211', wl: '211 Å · extreme ultraviolet', temp: 'about 2 million K', shows: 'Hot gas above active regions', kid: 'Very hot gas above busy spots, where flares can start.', sw: '#8f55d2' },
  { code: '0335', tag: '335 Å', name: 'AIA 335', wl: '335 Å · extreme ultraviolet', temp: 'about 2.5 million K', shows: 'Very hot gas in active regions', kid: 'Super-hot gas in busy regions, glowing brighter before big flares.', sw: '#3b78e0' },
  { code: '0094', tag: '94 Å', name: 'AIA 94', wl: '94 Å · extreme ultraviolet', temp: 'about 6 million K (flares)', shows: 'The hottest gas, especially in flares', kid: 'The hottest gas of all, lit up by solar flares.', sw: '#2dbb7e' },
  { code: '0131', tag: '131 Å', name: 'AIA 131', wl: '131 Å · extreme ultraviolet', temp: 'about 400,000 K and 10 million K (flares)', shows: 'Flaring regions', kid: 'Flare-hot gas: this one lights up when a flare erupts.', sw: '#1fc6c2' },
  { code: '211193171', tag: 'Composite', name: 'AIA 211 · 193 · 171 composite', wl: '211, 193 and 171 Å mixed as red, green and blue', temp: 'about 0.6 to 2 million K', shows: 'The corona in one colour picture', kid: 'Three hot-gas colours mixed into one picture of the Sun\'s outer layer.', sw: 'linear-gradient(90deg,#8f55d2,#c98a3b,#f2b638)' },
];
const BYCODE = Object.fromEntries(FILTERS.map((f) => [f.code, f]));
const fmtWhen = (iso) => { const d = new Date(iso); if (isNaN(d)) return '—'; const loc = d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }); return `${loc} (${iso.slice(11, 16)} UTC)`; };
const ago = (iso) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); if (!(m >= 0)) return ''; return m < 90 ? `${m} min ago` : `${(m / 60).toFixed(1)} h ago`; };
const fetchJson = async (url, ms = 6500) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); try { const r = await fetch(url, { signal: c.signal, cache: 'no-store' }); if (!r.ok) throw new Error(r.status); return await r.json(); } finally { clearTimeout(t); } };

export function createSunObservatory({ sunDisk, app, viewFromEarth }) {
  const el = document.createElement('section'); el.className = 'v4-sun'; el.setAttribute('aria-label', 'Sun observatory');
  const S = { filter: 'HMIIC', cmp: false, other: '0304', pos: 50, proj: false, shown: false, man: null, manState: 'idle', wind: null, flux: null, swState: 'idle', swAt: 0 };
  let timer = 0, built = false; const q = (s) => el.querySelector(s);
  const srcFor = (code) => { const m = S.man && S.man.filters && S.man.filters[code]; const fresh = !!(m && Date.now() - Date.parse(m.obs) < MAX_AGE); return { cached: fresh ? 'data/sdo/' + m.file : null, obs: fresh ? m.obs : null, radius: m && m.radius, live: LIVE(code) }; };
  function loadInto(img, code, tok, cb) {
    const s = srcFor(code); const done = (r) => { if (tok() === code) cb(Object.assign({ code }, r)); };
    const tryLive = () => { img.onload = () => done({ ok: true, live: true }); img.onerror = () => { img.removeAttribute('src'); done({ ok: false }); }; img.src = s.live; };
    if (s.cached) { img.onload = () => done({ ok: true, cached: true, obs: s.obs }); img.onerror = tryLive; img.src = s.cached; } else tryLive();
  }
  function build() {
    built = true;
    el.innerHTML = `<div class="v4-d-sec">Sun observatory <small>live from NASA SDO · public domain</small></div>
      <div class="v4s-view" data-view><img class="v4s-a" alt="" draggable="false"/><img class="v4s-b" alt="" draggable="false" hidden/><span class="v4s-cap" data-cap></span><span class="v4s-line" hidden></span><span class="v4s-fail" hidden>Image unavailable</span></div>
      <label class="v4s-cmp" hidden><span>Swipe to compare</span><input type="range" min="0" max="100" value="50" data-pos aria-label="Swipe between the two filters"/></label>
      <div class="v4s-chips" role="tablist" aria-label="Sun filters">${FILTERS.map((f) => `<button type="button" class="v4s-chip" role="tab" data-f="${f.code}" aria-selected="false" title="${esc(f.name)}"><i style="background:${f.sw}"></i>${esc(f.tag)}</button>`).join('')}</div>
      <div class="v4s-info" aria-live="polite"><h3 data-name></h3><p class="v4s-kid" data-kid></p><dl class="v4-d-grid"><div><dt>Light</dt><dd data-wl></dd></div><div><dt>Temperature</dt><dd data-temp></dd></div><div><dt>Shows</dt><dd data-shows></dd></div><div><dt>Image taken</dt><dd data-when></dd></div></dl></div>
      <div class="v4s-tools"><button type="button" class="v4s-tg" data-cmp aria-pressed="false">Compare two filters</button><label class="v4s-vs" hidden>with <select data-other aria-label="Second filter">${FILTERS.map((f) => `<option value="${f.code}">${esc(f.name)}</option>`).join('')}</select></label>
        <button type="button" class="v4s-tg" data-proj aria-pressed="false">Show on the 3D Sun</button><button type="button" class="v4s-tg" data-earthview>View from Earth</button><button type="button" class="v4s-tg" data-lock aria-pressed="true">Keep the photo in view</button></div>
      <p class="v4-d-note v4s-projnote" data-projnote></p>
      <div class="v4-d-sec">Solar activity <small>NASA DONKI · NOAA SWPC</small></div>
      <dl class="v4-d-grid" data-data></dl>
      <p class="v4-d-note">Images: NASA/SDO and the AIA, EVE and HMI science teams (public domain). Cached copies are refreshed every 6 h; if one is older than 12 h the live NASA image is shown. The images are always the latest, not the date set on the time bar. <a href="https://sdo.gsfc.nasa.gov/" target="_blank" rel="noopener noreferrer">sdo.gsfc.nasa.gov ↗</a></p>`;
    q('.v4s-chips').addEventListener('click', (e) => { const b = e.target.closest('[data-f]'); if (b) setFilter(b.dataset.f); });
    q('[data-cmp]').onclick = () => { S.cmp = !S.cmp; applyCompare(); };
    q('[data-other]').onchange = (e) => { S.other = e.target.value; applyCompare(); };
    q('[data-pos]').oninput = (e) => { S.pos = +e.target.value; layoutCompare(); };
    q('[data-earthview]').onclick = () => viewFromEarth && viewFromEarth();
    q('[data-lock]').onclick = () => { sunDisk.lock = !sunDisk.lock; q('[data-lock]').setAttribute('aria-pressed', String(sunDisk.lock)); };
    q('[data-proj]').onclick = () => { S.proj = !S.proj; q('[data-proj]').setAttribute('aria-pressed', String(S.proj)); apply3D(); };
    const view = q('[data-view]'); const drag = (e) => { if (!S.cmp) return; const r = view.getBoundingClientRect(); S.pos = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)); q('[data-pos]').value = S.pos; layoutCompare(); };
    view.addEventListener('pointerdown', (e) => { if (!S.cmp) return; view.setPointerCapture(e.pointerId); drag(e); view.onpointermove = drag; });
    view.addEventListener('pointerup', () => { view.onpointermove = null; });
  }
  function layoutCompare() { const b = q('.v4s-b'), ln = q('.v4s-line'); if (!S.cmp) return; b.style.clipPath = `inset(0 0 0 ${S.pos}%)`; ln.style.left = S.pos + '%'; }
  function applyCompare() {
    q('[data-cmp]').setAttribute('aria-pressed', String(S.cmp)); q('.v4s-vs').hidden = !S.cmp; q('.v4s-cmp').hidden = !S.cmp; q('.v4s-b').hidden = !S.cmp; q('.v4s-line').hidden = !S.cmp;
    q('[data-other]').value = S.other; if (S.cmp) { layoutCompare(); loadInto(q('.v4s-b'), S.other, () => S.other, (r) => { if (!r.ok) q('.v4s-b').hidden = true; setCaption(); }); }
    setCaption();
  }
  function setCaption() { const f = BYCODE[S.filter]; q('[data-cap]').textContent = S.cmp ? `${f.tag}  ◀  ▶  ${BYCODE[S.other].tag}` : f.name; }
  function setFilter(code) {
    S.filter = code; const f = BYCODE[code];
    el.querySelectorAll('.v4s-chip').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.f === code)));
    const on = q(`.v4s-chip[data-f="${code}"]`); if (on && on.scrollIntoView) { const row = q('.v4s-chips'); const l = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2; row.scrollTo ? row.scrollTo({ left: l, behavior: 'smooth' }) : (row.scrollLeft = l); }
    q('[data-name]').textContent = f.name; q('[data-kid]').textContent = f.kid; q('[data-wl]').textContent = f.wl; q('[data-temp]').textContent = f.temp; q('[data-shows]').textContent = f.shows;
    q('[data-when]').textContent = 'Loading…'; q('.v4s-fail').hidden = true; setCaption();
    const img = q('.v4s-a'); loadInto(img, code, () => S.filter, (r) => {
      q('.v4s-fail').hidden = r.ok; if (!r.ok) { img.removeAttribute('src'); img.alt = ''; q('[data-when]').textContent = '— image unavailable (NASA SDO did not answer)'; apply3D(); return; }
      img.alt = `${f.name} image of the Sun from NASA SDO`;
      q('[data-when]').textContent = r.cached ? `${fmtWhen(r.obs)} · ${ago(r.obs)}` : 'Live NASA image: the capture time is printed in its corner (exact time not readable from this page)';
      apply3D();
    });
  }
  function apply3D() {
    const note = q('[data-projnote]'), s = srcFor(S.filter);
    if (!S.proj) { sunDisk.setOn(false); note.textContent = '3D projection is off. The 3D Sun keeps the gold AIA 171 Å footage.'; return; }
    if (!s.cached) { sunDisk.setOn(false); note.textContent = 'The 3D Sun keeps the gold AIA 171 Å footage: no fresh cached copy of this filter is available to project (the live NASA image cannot be used as a texture).'; return; }
    const visible = S.filter === 'HMIIC';
    sunDisk.load(s.cached, s.radius || 0.39, (ok) => { sunDisk.grain(visible); sunDisk.setOn(ok && S.proj && S.shown); note.textContent = ok ? `The 3D Sun now shows the live ${BYCODE[S.filter].name} image from ${fmtWhen(s.obs).split(' (')[0]}, projected onto the side facing Earth (SDO cannot see the far side, so that side keeps the drawn surface). The view is held on the photographed side; turn off “Keep the photo in view” to look all the way around. A real image placed on a model, not a simulation.${visible ? ' The fine grain is drawn on top by Hive Astra; the shading and any sunspots come from the photo.' : ''}` : 'The 3D Sun keeps its normal drawn surface: the image could not be loaded as a texture.'; });
  }
  function dataRows() {
    const o = (app && app.obs) || {}, st = o.status || {}; const rows = [];
    const d = o.donki;
    if (d && Array.isArray(d.list) && d.list.length) rows.push(['Flares, last 7 days', d.list.slice(0, 6).map((f) => `${esc(f.cls || '?')} · ${f.time ? esc(new Date(f.time).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })) : '—'}`).join('<br>') + (d.count > 6 ? `<br><small>${d.count} in total (NASA DONKI)</small>` : '<br><small>NASA DONKI</small>')]);
    else if (d && d.count === 0) rows.push(['Flares, last 7 days', 'None reported <small>(NASA DONKI)</small>']);
    else rows.push(['Flares, last 7 days', st.donki && st.donki.ok === false ? '— <small>NASA DONKI unavailable right now</small>' : '— <small>waiting for NASA DONKI…</small>']);
    const fo = window.HiveFlares; if (fo && fo.d === new Date().toISOString().slice(0, 10)) rows.push(['Chance of a medium (M) flare today', `Astra ${esc(fo.pct(fo.ours[1]))}${fo.noaa ? ` · NOAA ${esc(fo.pct(fo.noaa[1]))}` : ''} <small>an experiment beside the official forecast · <a href="#flares">see it all</a></small>`]);   // from flare-odds.js
    const k = o.noaa;
    if (k && k.kp != null) { const n = Math.round(+k.kp); rows.push(['Kp index (Earth\'s magnetic field)', `${esc(k.kp)} · ${n >= 5 ? 'geomagnetic storm (G' + (n - 4) + ')' : n === 4 ? 'active' : 'quiet'}${k.time ? ` <small>${esc(new Date(k.time).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))} · NOAA SWPC</small>` : ''}`]); }
    else rows.push(['Kp index', st.noaa && st.noaa.ok === false ? '— <small>NOAA SWPC unavailable right now</small>' : '— <small>waiting for NOAA SWPC…</small>']);
    const w = S.wind, fl = S.flux, bad = S.swState === 'fail';
    rows.push(['Solar wind speed', w ? `${esc(w.v)} km/s <small>${esc(fmtWhen(w.t.endsWith('Z') ? w.t : w.t + 'Z').split(' (')[0])} · NOAA SWPC</small>` : bad ? '— <small>NOAA SWPC unavailable right now</small>' : '— <small>loading…</small>']);
    rows.push(['Solar radio flux, 10.7 cm', fl ? `${esc(fl.v)} sfu <small>a measure of solar activity · NOAA SWPC</small>` : bad ? '— <small>NOAA SWPC unavailable right now</small>' : '— <small>loading…</small>']);
    return rows;
  }
  function renderData() { if (!built) return; q('[data-data]').innerHTML = dataRows().map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join(''); }
  async function loadSwpc() {
    if (Date.now() - S.swAt < 300e3) return; S.swAt = Date.now();
    try {
      const [w, f] = await Promise.all([fetchJson(SWPC + 'solar-wind-speed.json'), fetchJson(SWPC + '10cm-flux.json')]);
      const a = Array.isArray(w) && w[0], b = Array.isArray(f) && f[0];
      S.wind = a && Number.isFinite(+a.proton_speed) ? { v: Math.round(+a.proton_speed), t: String(a.time_tag || '') } : null; S.flux = b && Number.isFinite(+b.flux) ? { v: Math.round(+b.flux), t: String(b.time_tag || '') } : null; S.swState = S.wind || S.flux ? 'ok' : 'fail';
    } catch (e) { S.swState = 'fail'; S.swAt = Date.now() - 240e3; }
    renderData();
  }
  async function loadManifest() {
    if (S.manState === 'loading' || S.manState === 'ok') return; S.manState = 'loading';
    try { S.man = await fetchJson('data/sdo/manifest.json', 5000); S.manState = 'ok'; } catch (e) { S.man = null; S.manState = 'fail'; }
  }
  const onObs = () => { if (S.shown) renderData(); };
  async function show() {
    if (S.shown) return; S.shown = true; if (!built) build();
    viewFromEarth && viewFromEarth();
    await loadManifest(); if (!S.shown) return;
    setFilter(S.filter); applyCompare(); renderData(); loadSwpc();
    window.addEventListener('astra:obs', onObs); timer = setInterval(() => { renderData(); loadSwpc(); }, 15000);
  }
  function hide() { if (!S.shown) return; S.shown = false; sunDisk.setOn(false); clearInterval(timer); window.removeEventListener('astra:obs', onObs); }
  return { el, show, hide, setFilter, state: S, FILTERS };
}

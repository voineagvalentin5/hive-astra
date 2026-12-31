// Hive Astra v4 · immersive full-screen explorer. Fullscreen API with a fixed-overlay fallback (iOS Safari),
// body drawer (right on desktop, bottom sheet on mobile), prev/next arrows, hover tooltip, compact time bar.
import { A, NAME } from './ephem.js';
import { FACTS, FACTS_SOURCE } from './facts.js';
import { createSunObservatory } from './sun.js';
import { createEarthDive } from './earthdive.js';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const AU_KM = 149597870.7;
const fmtN = (n, d = 0) => Number(n).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
function lightTime(au) { const s = au * AU_KM / 299792.458; return s < 60 ? `${fmtN(s, 1)} s` : s < 5400 ? `${fmtN(s / 60, 1)} min` : `${fmtN(s / 3600, 1)} h`; }
const compass = (az) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((az % 360) + 360) % 360 / 45) % 8];

export function setupImmersive(h) {
  const { panel, DATA, state, app } = h; const $ = (id) => document.getElementById(id);
  const order = DATA.map((d) => d.id);
  const out = { active: false, drawerId: null, native: false, enter, exit, openDrawer, closeDrawer, update, offset: { x: 0, y: 0 }, step };
  const isMobile = () => panel.clientWidth < 720;
  const sunObs = createSunObservatory({ sunDisk: h.sunDisk, app, viewFromEarth: () => { if (h.getMode() === 'orrery') h.focus('sun', false, true, 'earth'); } }); out.sunObs = sunObs;
  const dive = createEarthDive({ panel, now: h.now, dive: h.dive, undive: h.undive, saveView: h.saveView, setHold: h.setHold, closeDrawer: () => closeDrawer(), openDrawer: (id) => { if (out.active) openDrawer(id); } }); out.dive = dive;

  // ----- chrome -----
  const top = document.createElement('div'); top.className = 'v4-fs-top';
  top.innerHTML = `<div class="v4-fs-brand"><span class="eyebrow gold">HIVE ASTRA · FULL SCREEN</span><small>Real directions · distances compressed · sizes exaggerated</small><small class="v4-fs-hint"></small></div>
    <button type="button" class="v4-fs-exit" id="v4FsExit" aria-label="Exit full screen">✕<span> Exit</span></button>`;
  panel.appendChild(top);
  const prev = btn('v4-fs-nav v4-prev', '‹', 'Previous body'), next = btn('v4-fs-nav v4-next', '›', 'Next body'); panel.append(prev, next);
  const tip = document.createElement('div'); tip.className = 'v4-tip'; tip.hidden = true; panel.appendChild(tip);
  const tb = document.createElement('div'); tb.className = 'v4-fs-time';
  tb.innerHTML = `<button type="button" class="v4-fs-play" aria-pressed="false">PLAY ▶</button><input type="range" min="-365" max="365" step="1" value="0" aria-label="Move the date backward or forward one year"/><span class="v4-fs-date" aria-live="off"></span><button type="button" class="v4-fs-today">TODAY ↺</button>`;
  panel.appendChild(tb);
  const fsPlay = tb.querySelector('.v4-fs-play'), fsRange = tb.querySelector('input'), fsDate = tb.querySelector('.v4-fs-date');
  fsPlay.onclick = () => h.playBtn.click(); tb.querySelector('.v4-fs-today').onclick = () => $('todayButton').click();
  fsRange.oninput = () => { const r = $('timeRange'); r.value = fsRange.value; r.dispatchEvent(new Event('input')); };
  function btn(cls, txt, label) { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = txt; b.setAttribute('aria-label', label); return b; }
  const drawer = document.createElement('aside'); drawer.className = 'v4-drawer'; drawer.setAttribute('aria-label', 'Selected body details'); drawer.hidden = true; panel.appendChild(drawer);
  prev.onclick = () => step(-1); next.onclick = () => step(1); $('v4FsExit').onclick = exit;
  // click on the empty scene is not a close action; the drawer has its own Close button.

  // ----- fullscreen enter / exit -----
  const rfs = panel.requestFullscreen || panel.webkitRequestFullscreen;
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  const forceOverlay = new URLSearchParams(location.search).get('fs') === 'overlay';
  function setActive(on) {
    out.active = on; panel.classList.toggle('v4-fs', on); document.documentElement.classList.toggle('v4-noscroll', on && !out.native);
    panel.classList.toggle('v4-fs-fixed', on && !out.native); document.body.classList.toggle('v4-fs-on', on);
    top.querySelector('.v4-fs-hint').textContent = isMobile() ? 'Tap a planet · swipe to orbit · pinch to zoom' : 'Click a planet · ← → switch · Esc exits';
    if (!on) closeDrawer(); h.onModeChange && h.onModeChange(); if (h.resize) setTimeout(h.resize, 50);
    const eb = $('v4Expand'); if (eb) { eb.setAttribute('aria-pressed', String(on)); }
  }
  function enter() {
    if (out.active) return; out.native = !!rfs && !forceOverlay; setActive(true); h.onEnter && h.onEnter();
    if (out.native) { try { const p = rfs.call(panel); if (p && p.catch) p.catch(() => { out.native = false; setActive(true); }); } catch (e) { out.native = false; setActive(true); } }
  }
  function exit() {
    if (!out.active) return;
    if (fsEl()) { try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (e) {} }
    out.native = false; setActive(false);
  }
  const onFsChange = () => { const on = fsEl() === panel; if (on) { out.native = true; if (!out.active) setActive(true); } else if (out.active && out.native) { out.native = false; setActive(false); } };
  document.addEventListener('fullscreenchange', onFsChange); document.addEventListener('webkitfullscreenchange', onFsChange);
  window.addEventListener('keydown', (e) => {
    if (!out.active) return;
    if (e.key === 'Escape' && !out.native) { exit(); return; }
    if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { e.preventDefault(); step(e.key === 'ArrowRight' ? 1 : -1); }
  });
  window.addEventListener('resize', () => { if (out.active) setActive(true); });

  // ----- navigation -----
  function step(d) { const cur = Math.max(0, order.indexOf(out.drawerId || state.selected)); app.selectBody(order[(cur + d + order.length) % order.length]); }

  // ----- drawer -----
  let lastRender = 0, lastKey = '', lastRise = '', lastId = '';
  function openDrawer(id) { out.drawerId = id; drawer.hidden = false; panel.classList.add('v4-drawer-open'); lastKey = ''; render(true); h.onModeChange && h.onModeChange(); }
  function closeDrawer() { out.drawerId = null; sunObs.hide(); panel.classList.remove('v4-sun-open'); drawer.hidden = true; panel.classList.remove('v4-drawer-open'); h.onModeChange && h.onModeChange(); }
  function riseSet(id, date, obs) {
    if (id === 'earth') return null; const o = new A.Observer(obs.lat, obs.lon, 0); const b = NAME[id];
    const r = A.SearchRiseSet(b, o, +1, date, 1), s = A.SearchRiseSet(b, o, -1, date, 1);
    const f = (t) => t ? t.date.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '—';
    return { rise: f(r), set: f(s), none: !r && !s };
  }
  function live(id, date, obs) {
    const rows = [], b = NAME[id];
    if (id === 'earth') rows.push(['From Earth', 'You are here']);
    else if (id === 'moon') { const g = A.GeoMoon(date), km = Math.hypot(g.x, g.y, g.z) * AU_KM; rows.push(['From Earth', `${fmtN(km)} km · light takes ${fmtN(km / 299792.458, 1)} s`]); }
    else { const g = A.GeoVector(b, date, true), au = Math.hypot(g.x, g.y, g.z); rows.push(['From Earth', id === 'sun' ? `${fmtN(au, 4)} AU · ${fmtN(au * AU_KM / 1e6, 1)} million km · light takes ${lightTime(au)}` : `${fmtN(au, 3)} AU · ${fmtN(au * AU_KM / 1e6, 1)} million km · light takes ${lightTime(au)}`]); }
    if (id === 'sun') rows.push(['From the Sun', 'It is the Sun']);
    else { const v = A.HelioVector(b === 'Moon' ? 'Earth' : b, date), au = Math.hypot(v.x, v.y, v.z); rows.push(['From the Sun', `${fmtN(au, 3)} AU · ${fmtN(au * AU_KM / 1e6, 1)} million km`]); }
    if (id !== 'earth') {
      try { const q = A.Equator(b, date, new A.Observer(obs.lat, obs.lon, 0), false, true); rows.push(['In the constellation', A.Constellation(q.ra, q.dec).name]); } catch (e) {}
      try {
        const hz = h.horizon(id, date, obs); rows.push(['In your sky now', hz.alt > 0 ? `${Math.round(hz.alt)}° above the ${compass(hz.az)} horizon` : 'Below the horizon']);
        const rs = riseSet(id, date, obs); if (rs) rows.push([rs.none ? 'Rise / set' : 'Next rise / set', rs.none ? 'Does not rise or set in the next 24 h' : `Rises ${rs.rise} · Sets ${rs.set}`]);
      } catch (e) {}
    }
    return rows;
  }
  function render(force) {
    const id = out.drawerId; if (!id) return; const f = FACTS[id]; if (!f) return;
    const date = h.now(), obs = h.observer(); const key = id + '|' + Math.floor(date.getTime() / 60000) + '|' + obs.lat + obs.lon + '|' + h.getMode();
    if (!force && key === lastKey) return; lastKey = key;
    const d = DATA.find((x) => x.id === id); let rows = [];
    try { rows = live(id, date, obs); } catch (e) { rows = [['Computed values', 'Unavailable right now']]; }
    const inSky = h.getMode() === 'sky';
    const when = state.shiftDays ? app.dateLabel() : 'right now';
    const facts = [['Diameter', f.diameter], ['Mass', `${f.mass} · ${f.massX}`], ['Gravity', `${f.gravity} · ${f.gravityX}`], ['Day length', f.day], ['Year length', f.year], ['Moons', f.moons], ['Average temperature', f.temp]];
    const idx = order.indexOf(id); const isSun = id === 'sun'; const oldBody = drawer.querySelector('.v4-d-body'), keepScroll = oldBody && lastId === id ? oldBody.scrollTop : 0; lastId = id;
    if (sunObs.el.parentNode) sunObs.el.remove(); panel.classList.toggle('v4-sun-open', isSun);
    drawer.innerHTML = `<div class="v4-d-head"><span class="planet-thumb ${id} v4-d-thumb"></span><div class="v4-d-title"><div class="eyebrow gold">${esc(f.type.toUpperCase())}</div><h2>${esc(d.name)}</h2></div>
        <div class="v4-d-nav"><button type="button" data-a="prev" aria-label="Previous body">‹</button><span>${idx + 1}/${order.length}</span><button type="button" data-a="next" aria-label="Next body">›</button><button type="button" data-a="close" class="v4-d-x" aria-label="Close details">✕</button></div></div>
      <div class="v4-d-body"><p class="v4-d-blurb">${esc(f.blurb)}</p>
        ${isSun ? `<p class="v4-d-note" data-sun-credit>Sun: NASA/SDO and the AIA, EVE, and HMI science teams.${(() => { const s = window.__astra3d && __astra3d.livingSun && __astra3d.livingSun.state; return s && s.date ? ` Footage ${esc(s.date)}.` : ''; })()} The gold surface is the Earth-facing AIA 171 Å view, shown on the side facing the camera.</p><div data-sun-slot></div>` : ''}${id === 'earth' ? '<div class="v4-learn"><button type="button" class="v4-learn-btn" data-a="learn" disabled><span class="v4-learn-t">Learn more about Earth</span><span class="v4-learn-s">Checking the Earth Atlas…</span></button></div>' : ''}
        <div class="v4-d-sec">Live · ${esc(when)} <small>computed with Astronomy Engine</small></div>
        <dl class="v4-d-grid">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
        <div class="v4-d-sec">Key facts <small>NASA Planetary Fact Sheets</small></div>
        <dl class="v4-d-grid">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
        <p class="v4-d-note">Rise and set times use your device's time zone. <a href="${esc(FACTS_SOURCE.url)}" target="_blank" rel="noopener noreferrer">Source ↗</a></p></div>
      <div class="v4-d-actions"><button type="button" class="gold-button" data-a="fly">${inSky ? 'Back to solar system' : 'Fly to'}</button><button type="button" class="v4-d-sec-btn" data-a="sky">${inSky ? 'Point at it' : 'See in sky'}</button><button type="button" class="v4-d-sec-btn" data-a="close">Close</button></div>`;
    if (isSun) { const slot = drawer.querySelector('[data-sun-slot]'); if (slot) slot.replaceWith(sunObs.el); sunObs.show(); } else sunObs.hide();
    const nb = drawer.querySelector('.v4-d-body'); if (nb && keepScroll) nb.scrollTop = keepScroll;
    if (id === 'earth') { const lb = drawer.querySelector('[data-a="learn"]'); const paint = (s) => { if (!lb || !lb.isConnected) return; const t = lb.querySelector('.v4-learn-s'); lb.disabled = !s.ok;
        t.textContent = s.ok ? 'Geology, atmosphere, oceans, water and weather, from the Hive Academy Earth Atlas' : s.reason === 'soon' ? 'The Hive Academy Earth Atlas is coming soon' : 'The Earth Atlas is not reachable right now'; };
      const cur = dive.status(); if (Date.now() - cur.at < 45000) paint(cur); dive.check().then(paint); }
    drawer.querySelectorAll('[data-a]').forEach((b) => b.onclick = () => {
      const a = b.dataset.a; if (a === 'learn') { dive.start(); return; }
      if (a === 'prev') step(-1); else if (a === 'next') step(1); else if (a === 'close') closeDrawer();
      else if (a === 'fly') { if (h.getMode() === 'sky') h.setMode('orrery'); h.focus(id, false, true); lastKey = ''; }
      else if (a === 'sky') { if (h.getMode() !== 'sky') h.setMode('sky'); h.aimSkyAt(id); lastKey = ''; }
    });
  }

  // ----- per-frame -----
  function update(dt, W, H, camera, presenting) {
    if (presenting) { if (camera.view && camera.view.enabled) { camera.clearViewOffset(); } return; }
    if (out.active && out.drawerId) { if (performance.now() - lastRender > 500) { lastRender = performance.now(); render(false); } }
    if (out.active) {
      const v = Math.round(state.shiftDays || 0); if (fsRange.value !== String(v)) fsRange.value = String(v);
      const dl = app.dateLabel(); if (fsDate.textContent !== dl) fsDate.textContent = dl;
      const pt = h.playBtn.textContent; if (fsPlay.textContent !== pt) { fsPlay.textContent = pt; fsPlay.setAttribute('aria-pressed', String(pt.startsWith('PAUSE'))); }
    }
    // keep the selected body clear of the drawer: shift the projection centre
    let tx = 0, ty = 0; if (out.active && out.drawerId && h.getMode() === 'orrery') { if (isMobile()) ty = out.drawerId === 'sun' ? Math.min(H * 0.34, 260) : Math.min(H * 0.26, 190); else tx = (drawer.offsetWidth || Math.min(W * 0.3, 380)) / 2; }
    const k = 1 - Math.exp(-dt * 7); out.offset.x += (tx - out.offset.x) * k; out.offset.y += (ty - out.offset.y) * k;
    if (Math.abs(out.offset.x) < 0.3 && Math.abs(out.offset.y) < 0.3 && tx === 0 && ty === 0) { if (camera.view && camera.view.enabled) camera.clearViewOffset(); }
    else camera.setViewOffset(W, H, out.offset.x, out.offset.y, W, H);
  }
  // tooltip
  out.hover = (hit, x, y) => { if (!hit) { tip.hidden = true; panel.style.cursor = ''; return; } tip.hidden = false; tip.textContent = hit.name; tip.style.transform = `translate(${Math.round(x + 14)}px,${Math.round(y - 30)}px)`; };
  return out;
}

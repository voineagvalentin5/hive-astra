// Hive Astra v4 · "Learn more about Earth": the camera dives into Earth and crossfades into the Hive Academy Earth Atlas
// (science/earth/, shown in a frame), then returns to the solar system when the Atlas sends Back. No network unless the Atlas URL is configured.
// Atlas URL, in order: ?atlas=<url> (localhost or *.codex-hive.com only) · window.HiveAstraConfig.earthAtlasUrl (v4/config.js) · on localhost, port 8931.
// While no URL is configured (production, Atlas not deployed) the button is disabled with "coming soon": it never links to a 404.
const ATLAS_D = 2.4;           // Atlas camera distance in Earth radii at the end of the dive (its default is 3.2)
const READY_MS = 9000;         // give up if the Atlas has not said hive-astra:atlas-ready by then
const okHost = (h) => h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === 'codex-hive.com' || h.endsWith('.codex-hive.com');

export function atlasUrl() {
  const P = new URLSearchParams(location.search), cfg = (window.HiveAstraConfig && window.HiveAstraConfig.earthAtlasUrl) || '';
  let raw = P.get('atlas') || ''; if (raw === 'off') return '';   // ?atlas=off simulates production before the Atlas is deployed
  try { if (raw) { const u = new URL(raw, location.href); if (/^https?:$/.test(u.protocol) && okHost(u.hostname)) return u.href; } } catch (e) {}
  try { if (cfg) { const u = new URL(cfg, location.href); if (/^https?:$/.test(u.protocol)) return u.href; } } catch (e) {}
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return `http://${location.hostname}:8931/science/earth/`;
  return '';
}

export function createEarthDive(h) {
  const { panel } = h; let state = 'idle', frame = null, overlay = null, saved = null, timer = 0, msgOrigin = '', readyAt = 0, diveEnd = 0, status = { at: 0, ok: false, reason: 'soon', url: '' };
  const out = { get state() { return state; }, check, start, status: () => status, back, atlasUrl };
  const toastEl = document.createElement('div'); toastEl.className = 'v4-toast'; toastEl.hidden = true; toastEl.setAttribute('role', 'status'); panel.appendChild(toastEl);
  function toast(msg) { toastEl.textContent = msg; toastEl.hidden = false; clearTimeout(toastEl._t); toastEl._t = setTimeout(() => { toastEl.hidden = true; }, 6000); }

  async function check(force) {
    if (!force && Date.now() - status.at < 45000) return status;
    const url = atlasUrl(); if (!url) return (status = { at: Date.now(), ok: false, reason: 'soon', url: '' });
    const c = new AbortController(), t = setTimeout(() => c.abort(), 3000);
    try { await fetch(url, { mode: 'no-cors', cache: 'no-store', signal: c.signal }); status = { at: Date.now(), ok: true, reason: '', url }; }   // opaque answer: proves the server is up; "ready" proves the page itself
    catch (e) { status = { at: Date.now(), ok: false, reason: 'down', url }; } finally { clearTimeout(t); }
    return status;
  }

  async function start() {
    if (state !== 'idle') return; const s = await check(true);
    if (!s.ok) { toast(s.reason === 'soon' ? 'The Earth Atlas is not online yet. It is coming to Hive Academy soon.' : 'The Earth Atlas is not reachable right now. Try again in a moment.'); return; }
    state = 'diving'; saved = h.saveView(); const date = h.now(); h.closeDrawer();
    const dv = h.dive(ATLAS_D, 2.2); diveEnd = performance.now() + 2200; readyAt = 0;
    const u = new URL(s.url, location.href); msgOrigin = u.origin;
    const here = new URL(location.href); here.hash = ''; here.searchParams.delete('fromAtlas'); here.searchParams.delete('atlasTime');
    u.searchParams.set('embed', 'astra'); u.searchParams.set('from', here.href); u.searchParams.set('view', `${dv.lat.toFixed(2)},${dv.lon.toFixed(2)},${ATLAS_D}`); u.searchParams.set('time', date.toISOString().slice(0, 19) + 'Z');
    overlay = document.createElement('div'); overlay.className = 'v4-atlas';
    frame = document.createElement('iframe'); frame.title = 'Earth Atlas, Hive Academy'; frame.setAttribute('allow', 'fullscreen; xr-spatial-tracking; accelerometer; gyroscope'); frame.referrerPolicy = 'strict-origin-when-cross-origin'; frame.src = u.href;
    overlay.appendChild(frame); panel.appendChild(overlay);
    window.addEventListener('message', onMsg);
    timer = setTimeout(() => { if (state === 'diving') fail('The Earth Atlas did not answer in time, so you are back in the solar system.'); }, READY_MS);
  }
  function onMsg(e) {
    if (!frame || e.source !== frame.contentWindow || e.origin !== msgOrigin || !e.data || typeof e.data !== 'object') return;
    if (e.data.type === 'hive-astra:atlas-ready' && state === 'diving') { readyAt = performance.now(); clearTimeout(timer); setTimeout(reveal, Math.max(0, diveEnd - readyAt - 250)); }
    else if (e.data.type === 'hive-astra:back' && (state === 'atlas' || state === 'diving')) back(e.data.state);
  }
  function reveal() {
    if (state !== 'diving' || !overlay) return; state = 'atlas'; overlay.classList.add('on');            // crossfade
    setTimeout(() => { if (state === 'atlas') { h.setHold(true); try { frame.focus(); } catch (e) {} } }, 800);
  }
  function fail(msg) { cleanup(); h.setHold(false); h.undive(saved); setTimeout(() => h.openDrawer('earth'), 900); status.at = 0; toast(msg); state = 'returning'; setTimeout(() => { state = 'idle'; }, 1900); }
  function cleanup() { clearTimeout(timer); window.removeEventListener('message', onMsg); if (overlay) { const o = overlay; o.classList.remove('on'); setTimeout(() => o.remove(), 700); } overlay = null; frame = null; }
  function back() {
    if (state !== 'atlas' && state !== 'diving') return; state = 'returning'; h.setHold(false); cleanup(); h.undive(saved);
    setTimeout(() => { h.openDrawer('earth'); state = 'idle'; }, 1900);
  }
  return out;
}

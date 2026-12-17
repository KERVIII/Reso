/* Reso WebUI. Talks to the root backend (bin/reso.sh) through the KernelSU-style `ksu.exec` bridge.
   Nothing here simulates results: if the bridge or backend is missing, the UI says so. */
(function () {
'use strict';

var BIN = '/data/adb/modules/reso/bin/reso.sh';
var LINKS = [
  ['Telegram channel', 'Releases and support', 'https://t.me/Korie_Andriod_sf'],
  ['Reso on GitHub', 'KERVIII/Reso', 'https://github.com/KERVIII/Reso'],
  ['Original repository', 'Custom Game Resolutions', 'https://github.com/sazwinters/Custom-Game-Resolutions-Android'],
  ['Original developer', 'sazwinters', 'https://github.com/sazwinters'],
  ['Current maintainer', 'KERVIII', 'https://github.com/KERVIII']
];
var RELEASES_API = 'https://api.github.com/repos/KERVIII/Reso/releases/latest';
var DOWN = [0.90, 0.80, 0.70, 0.60, 0.50, 0.45, 0.40, 0.35, 0.30];
var UP = [1.11, 1.25, 1.43, 1.67, 2.00];
var ACCENTS = [['gray', 'Gray', '#a3a9b3'], ['black', 'Black', '#000000'], ['red', 'Red', '#e03545'],
               ['ice', 'Ice', '#9cb0ff'], ['mint', 'Mint', '#7be0b4'], ['amber', 'Amber', '#f2c46d'], ['rose', 'Rose', '#ff9db8']];
var WPS = [['w1', 'Orbits'], ['w2', 'Eucalyptus'], ['w3', 'Totem'], ['w4', 'Red bloom'], ['w5', 'Eclipse'], ['w6', 'Offline'], ['w7', 'Singularity'], ['w8', 'No internet'], ['w9', 'Moonrise']];
var DEFAULT_PREFS = { accent: 'ice', wp: 'none', fit: 'cover', pos: 'center', bri: 100, ov: 40, lite: 0 };
var MAX_IMPORT = 25 * 1048576, IMPORT_LONG_SIDE = 1600;

var $ = function (s, r) { return (r || document).querySelector(s); };
var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
function isUp(f) { return +f > 1; }
function fx(f) { return Number(f).toFixed(2) + '×'; }
function pretty(p) { var s = p.split('.').pop().replace(/[_-]+/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); }

/* ---------------------------------------------------------- errors ---- */
var errLog = [], lastErrToast = 0;
function report(e, where) {
  var m = (e && e.message) ? e.message : String(e);
  errLog.push((where || 'error') + ': ' + m); if (errLog.length > 20) errLog.shift();
  if (window.console) console.error(where || 'Reso', e);
  if (Date.now() - lastErrToast > 4000) { lastErrToast = Date.now(); toast('Something went wrong: ' + m); }
}
window.addEventListener('error', function (ev) { report(ev.error || ev.message, 'uncaught'); });
window.addEventListener('unhandledrejection', function (ev) { report(ev.reason, 'promise'); });

/* ----------------------------------------------------------- bridge ---- */
var seq = 0;
function hasBridge() { return !!(window.ksu && typeof window.ksu.exec === 'function'); }

function exec(cmd, ms) {
  return new Promise(function (res) {
    if (!hasBridge()) return res({ errno: -1, stdout: '', stderr: 'no-bridge' });
    var cb = '_reso' + (++seq) + '_' + Date.now(), done = false, t;
    function fin(r) { if (done) return; done = true; clearTimeout(t); try { delete window[cb]; } catch (x) { window[cb] = undefined; } res(r); }
    window[cb] = function (e, o, er) { fin({ errno: e, stdout: o || '', stderr: er || '' }); };
    t = setTimeout(function () { fin({ errno: -2, stdout: '', stderr: 'timeout' }); }, ms || 30000);
    try { window.ksu.exec(cmd, '{}', cb); } catch (x) { fin({ errno: -1, stdout: '', stderr: String(x) }); }
  });
}

function q(a, extra) { // every argument is whitelisted before it reaches a shell
  a = String(a);
  if (!(extra ? /^[A-Za-z0-9._,=-]+$/ : /^[A-Za-z0-9._-]+$/).test(a)) throw new Error('Rejected unsafe argument');
  return "'" + a + "'";
}

function call(ms, args, extra) {
  var cmd;
  try { cmd = 'sh ' + BIN + ' ' + args.map(function (a, i) { return q(a, extra && i === 1); }).join(' '); }
  catch (e) { return Promise.resolve({ ok: false, code: 'invalid', message: 'Invalid input.' }); }
  return exec(cmd, ms).then(function (r) {
    var line = (r.stdout || '').trim().split('\n').pop();
    try { return JSON.parse(line); } catch (e) {
      if (r.stderr === 'no-bridge') return { ok: false, code: 'nobridge', message: 'No root bridge available.' };
      if (r.stderr === 'timeout') return { ok: false, code: 'timeout', message: 'Timed out waiting for root. The operation may still finish; refresh to check.' };
      return { ok: false, code: 'bridge', message: 'Backend did not respond (exit ' + r.errno + '). Is Reso installed and the device rebooted?' };
    }
  });
}
function reso() { return call(30000, [].slice.call(arguments)); }
function resoLong() { return call(120000, [].slice.call(arguments)); }

/* All writes go through one queue so two operations can never interleave. */
var chain = Promise.resolve();
function serial(fn) { var p = chain.then(fn); chain = p.then(null, function () {}); return p; }

function openUrl(u) {
  if (!/^https:\/\/[A-Za-z0-9._\/-]+$/.test(u)) return;
  if (hasBridge()) exec("am start -a android.intent.action.VIEW -d '" + u + "' >/dev/null 2>&1").then(function (r) { if (r.errno !== 0) window.open(u, '_blank'); });
  else window.open(u, '_blank');
}

/* ------------------------------------------------------------- toast ---- */
var toastT;
function toast(msg) {
  var t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, 2800);
}
function busy(btn, on) { btn.classList.toggle('busy', on); if (btn.closest('.uvb')) btn.classList.toggle('start', on); btn.disabled = on; }
function pill(cls, txt) { var p = el('span', 'pill ' + cls); p.appendChild(el('i')); p.appendChild(document.createTextNode(txt)); return p; }

/* ------------------------------------------------- appearance system ---- */
var P = {}; for (var k in DEFAULT_PREFS) P[k] = DEFAULT_PREFS[k];
var prefsDirty = false, storeWarned = false, saveT, customUrl = null, bgTok = 0;

function serializePrefs() { return Object.keys(DEFAULT_PREFS).map(function (k) { return k + '=' + P[k]; }).join(','); }
function parsePrefs(s) {
  var o = {}; (s || '').split(',').forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) o[kv.slice(0, i)] = kv.slice(i + 1); });
  var out = {}; for (var k in DEFAULT_PREFS) out[k] = DEFAULT_PREFS[k];
  if (o.accent && ACCENTS.some(function (a) { return a[0] === o.accent; })) out.accent = o.accent;
  if (o.wp === 'none' || o.wp === 'custom' || WPS.some(function (w) { return w[0] === o.wp; })) out.wp = o.wp;
  if (o.fit === 'cover' || o.fit === 'contain') out.fit = o.fit;
  if (o.pos === 'top' || o.pos === 'center' || o.pos === 'bottom') out.pos = o.pos;
  var n = parseInt(o.bri, 10); if (n >= 40 && n <= 120) out.bri = n;
  n = parseInt(o.ov, 10); if (n >= 0 && n <= 90) out.ov = n;
  out.lite = o.lite === '1' ? 1 : 0;
  return out;
}

function wpUrl(id) { return (window.RESO_WP && window.RESO_WP[id]) || 'wp/' + id + '.jpg'; }
function thumbUrl(id) { return (window.RESO_WPT && window.RESO_WPT[id]) || 'wp/t' + id.slice(1) + '.jpg'; }

function applyPrefs() {
  var root = document.documentElement, st = root.style;
  root.dataset.accent = P.accent;
  document.body.classList.toggle('lite', !!P.lite);
  st.setProperty('--wp-brightness', P.bri / 100);
  st.setProperty('--overlay-opacity', P.ov / 100);
  var bg = $('#bgimg');
  bg.style.backgroundSize = P.fit; bg.style.backgroundPosition = 'center ' + P.pos;
  var url = P.wp === 'custom' ? customUrl : (P.wp !== 'none' ? wpUrl(P.wp) : null), tok = ++bgTok;
  if (!url) { bg.style.opacity = 0; bg.dataset.url = ''; }
  else if (bg.dataset.url !== url) {
    var im = new Image();
    im.onload = function () { if (tok !== bgTok) return; bg.dataset.url = url; bg.style.backgroundImage = 'url("' + url + '")'; bg.style.opacity = 1; };
    im.onerror = function () { if (tok !== bgTok) return; report('Wallpaper failed to load', 'wallpaper'); P.wp = 'none'; savePrefs(); applyPrefs(); renderAppearance(); };
    im.src = url;
  } else bg.style.opacity = 1;
}

function savePrefs() {
  prefsDirty = true;
  var s = serializePrefs();
  try { localStorage.setItem('reso.prefs', s); }
  catch (e) { if (!storeWarned) { storeWarned = true; toast('This WebView can’t store preferences locally. Using the module instead.'); } }
  clearTimeout(saveT);
  saveT = setTimeout(function () {
    if (!hasBridge()) return;
    serial(function () { return call(15000, ['ui-set', s], true); }).then(function (r) { if (!r.ok) toast('Couldn’t save appearance to the module: ' + r.message); });
  }, 450);
}

function setPref(k, v) { P[k] = v; savePrefs(); applyPrefs(); renderAppearance(); }

/* ---- custom wallpaper (IndexedDB, never leaves the device) ---- */
function idb() { return new Promise(function (res, rej) { if (!window.indexedDB) return rej(new Error('IndexedDB unavailable')); var r = indexedDB.open('reso', 1); r.onupgradeneeded = function () { r.result.createObjectStore('kv'); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
function idbOp(mode, fn) { return idb().then(function (db) { return new Promise(function (res, rej) { var tx = db.transaction('kv', mode), rq = fn(tx.objectStore('kv')); tx.oncomplete = function () { db.close(); res(rq && rq.result); }; tx.onerror = tx.onabort = function () { db.close(); rej(tx.error); }; }); }); }
function setCustomBlob(b) { if (customUrl) URL.revokeObjectURL(customUrl); customUrl = b ? URL.createObjectURL(b) : null; }

function loadCustom() {
  return idbOp('readonly', function (s) { return s.get('custom'); }).then(function (b) { setCustomBlob(b || null); }, function () { setCustomBlob(null); })
    .then(function () {
      if (P.wp === 'custom' && !customUrl) { P.wp = 'none'; savePrefs(); toast('Your custom wallpaper is no longer stored. Using the default.'); }
      applyPrefs(); renderAppearance();
    });
}

function decodeImage(file) {
  if (window.createImageBitmap) return createImageBitmap(file);
  return new Promise(function (res, rej) { var u = URL.createObjectURL(file), im = new Image(); im.onload = function () { URL.revokeObjectURL(u); res(im); }; im.onerror = function () { URL.revokeObjectURL(u); rej(new Error('decode')); }; im.src = u; });
}

function importWallpaper(file) {
  if (!file) return;
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { toast('Unsupported file. Use JPG, PNG or WEBP.'); return; }
  if (file.size > MAX_IMPORT) { toast('That image is too large (max 25 MB).'); return; }
  toast('Importing…');
  decodeImage(file).then(function (img) {
    var w = img.width, h = img.height, s = Math.min(1, IMPORT_LONG_SIDE / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    if (img.close) img.close();
    return new Promise(function (res, rej) { c.toBlob(function (b) { b ? res(b) : rej(new Error('encode')); }, 'image/jpeg', 0.86); });
  }).then(function (blob) {
    setCustomBlob(blob); P.wp = 'custom'; savePrefs(); applyPrefs(); renderAppearance();
    return idbOp('readwrite', function (s) { return s.put(blob, 'custom'); }).then(function () { toast('Wallpaper added'); }, function () { toast('Added for this session only. This WebView can’t store it.'); });
  }).catch(function () { toast('That file isn’t a readable image.'); });
}

function removeCustom() {
  setCustomBlob(null);
  idbOp('readwrite', function (s) { return s.delete('custom'); }).then(null, function (e) { report(e, 'wallpaper'); });
  if (P.wp === 'custom') P.wp = 'none';
  savePrefs(); applyPrefs(); renderAppearance();
}

function renderAppearance() {
  $$('#accents .accsw').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.a === P.accent ? 'true' : 'false'); });
  $$('#gallery .tile').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.w === P.wp ? 'true' : 'false'); });
  var nm = P.wp === 'none' ? 'Default (pure black)' : P.wp === 'custom' ? 'Custom wallpaper' : (WPS.filter(function (w) { return w[0] === P.wp; })[0] || ['', ''])[1];
  $('#wpname').textContent = 'Background: ' + nm;
  var ct = $('#gallery .tile[data-w=custom]'); if (ct) { ct.hidden = !customUrl; var im = $('img', ct); if (customUrl && im) im.src = customUrl; }
  ['fit', 'pos'].forEach(function (k) {
    var seg = $('#seg-' + k), bs = $$('button', seg), i = 0;
    bs.forEach(function (b, n) { var on = b.dataset.v === P[k]; b.setAttribute('aria-selected', on ? 'true' : 'false'); if (on) i = n; });
    seg.style.setProperty('--i', i);
  });
  [['bri', 40, 120, '%'], ['ov', 0, 90, '%']].forEach(function (c) {
    var r = $('#r-' + c[0]); r.value = P[c[0]]; r.style.setProperty('--p', ((P[c[0]] - c[1]) / (c[2] - c[1]) * 100) + '%'); $('#o-' + c[0]).textContent = P[c[0]] + c[3];
  });
  $$('.sw[data-ui=lite]').forEach(function (b) { b.setAttribute('aria-checked', P.lite ? 'true' : 'false'); });
}

function buildAppearance() {
  var ac = $('#accents');
  ACCENTS.forEach(function (a) {
    var b = el('button', 'accsw'); b.type = 'button'; b.dataset.a = a[0]; b.setAttribute('aria-label', a[1] + ' accent');
    var i = el('i'); i.style.background = a[2]; b.appendChild(i); b.appendChild(el('span', '', a[1])); ac.appendChild(b);
  });
  var g = $('#gallery');
  var tile = function (w, label, img) { var b = el('button', 'tile'); b.type = 'button'; b.dataset.w = w; b.setAttribute('aria-label', label);
    if (img) { var im = new Image(); im.alt = ''; im.loading = 'lazy'; im.decoding = 'async'; im.src = img; b.appendChild(im); } else b.appendChild(el('span', '', label));
    b.insertAdjacentHTML('beforeend', '<span class="ck"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg></span>'); return b; };
  g.appendChild(tile('none', 'Default'));
  WPS.forEach(function (w) { g.appendChild(tile(w[0], w[1], thumbUrl(w[0]))); });
  var c = tile('custom', 'Custom', null); c.hidden = true; c.insertBefore(new Image(), c.firstChild); $('img', c).alt = ''; g.appendChild(c);
  var add = el('button', 'tile'); add.type = 'button'; add.id = 'wp-add'; add.setAttribute('aria-label', 'Add custom wallpaper'); add.textContent = '+ Add'; g.appendChild(add);
}

/* ---------------------------------------------------------- state ---- */
var info = null, connErr = '', loaded = false, cfgs = [], owned = [], S = loadSettingsMirror();
var pkgsAll = [], pkgsUser = [], labels = {}, games = [], filter = 'all', query = '';
var cur = null, selF = 0.70, selMode = 'downscale', sheetFor = null;
function loadSettingsMirror() {
  var d = { recommended: 1, boot: 1, all_apps: 0, logging: 1 }, m = null;
  try { m = JSON.parse(localStorage.getItem('reso.settings') || 'null'); } catch (e) { m = null; }
  if (m) Object.keys(d).forEach(function (k) { if (m[k] === 0 || m[k] === 1) d[k] = m[k]; });
  return d;
}
var DB = window.RESO_DB || [], DBM = {}; DB.forEach(function (g) { DBM[g.p] = g; });

function nativeDims() {
  var m = info && /^(\d+)x(\d+)$/.exec(info.native || '');
  return m ? { l: Math.max(+m[1], +m[2]), s: Math.min(+m[1], +m[2]) } : null;
}

function buildGames() {
  var inst = {}; pkgsAll.forEach(function (p) { inst[p] = 1; });
  var cm = {}; cfgs.forEach(function (c) { cm[c.p] = c; });
  var om = {}; owned.forEach(function (o) { om[o.p] = o.f; });
  var ids = DB.filter(function (g) { return inst[g.p]; }).map(function (g) { return g.p; }), seen = {};
  ids.forEach(function (p) { seen[p] = 1; });
  if (S.all_apps) pkgsAll.forEach(function (p) { if (!seen[p]) { seen[p] = 1; ids.push(p); } });
  cfgs.forEach(function (c) { if (inst[c.p] && !seen[c.p]) { seen[c.p] = 1; ids.push(c.p); } });
  games = ids.map(function (p) {
    var db = DBM[p], c = cm[p], o = om[p], st = 'orig', f = null;
    if (c) { f = c.f; st = c.e === 1 ? (o === c.f ? 'on' : 'pending') : 'off'; }
    else if (db && S.recommended && o != null) { st = 'rec'; f = o; }
    return { p: p, name: labels[p] || (db && db.n) || pretty(p), db: db, c: c, f: f, st: st };
  }).sort(function (a, b) {
    var w = function (g) { return (g.st === 'on' || g.st === 'rec') ? 0 : 1; };
    return w(a) - w(b) || a.name.localeCompare(b.name);
  });
}

function fetchLabels() {
  var k = window.ksu; if (!k || typeof k.getPackagesInfo !== 'function') return;
  try {
    var r = k.getPackagesInfo(JSON.stringify(games.map(function (g) { return g.p; })));
    (typeof r === 'string' ? JSON.parse(r) : r || []).forEach(function (i) { if (i && i.packageName && i.appLabel) labels[i.packageName] = i.appLabel; });
  } catch (e) { report(e, 'labels'); }
}

var perf = {}, scanning = false, scanErr = '', scanPartial = false, scanAttempts = null, metaFail = 0, prog = null, doneT, vcs = {}, labelRun = 0, probing = false;
var cache = readJSON('reso.cache2'), labelCache = readJSON('reso.labels') || {};
function readJSON(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { if (!storeWarned) { storeWarned = true; toast('This WebView can’t cache locally; scans will be slower.'); } } }
function scanSig(list) { return list.map(function (x) { return x[0] + ':' + x[1] + ':' + x[2]; }).sort().join('|'); }
function applyScan(list) {
  pkgsAll = list.map(function (x) { return x[0]; }); pkgsUser = list.filter(function (x) { return x[2] === 1; }).map(function (x) { return x[0]; });
  vcs = {}; list.forEach(function (x) { vcs[x[0]] = x[1]; var c = labelCache[x[0]]; if (c && c[0] === x[1]) labels[x[0]] = c[1]; else delete labels[x[0]]; });
}

var pending = {}, refreshP = null, bundleSeq = 0, appliedSeq = 0, stateGen = 0, lastScanAt = 0, scanStats = null;

/* Applies a `bundle` reply unless a newer reply or a newer settings write already superseded it. */
function applyBundle(b, seq, gen) {
  if (!b || !b.info || !b.state) { if (seq > appliedSeq) { appliedSeq = seq; info = null; connErr = (b && b.message) || 'Backend unavailable.'; } return false; }
  if (seq < appliedSeq) return false;
  appliedSeq = seq; info = b.info; connErr = ''; cfgs = b.state.configs; owned = b.state.owned;
  if (gen === stateGen) { S = b.state.settings; for (var pk in pending) S[pk] = pending[pk]; writeJSON('reso.settings', S); }   /* a settings write finished meanwhile: keep its newer values */
  return true;
}

function refresh() {
  if (refreshP) return refreshP;          /* one scan at a time: extra taps and pulls are ignored */
  scanning = true; labelRun++; clearTimeout(doneT); prog = { text: 'Reading installed packages' }; renderGames(); renderScanState();
  var t0 = performance.now();
  refreshP = doRefresh().then(null, function (e) { report(e, 'refresh'); scanErr = 'Scan stopped unexpectedly.'; }).then(function () {
    refreshP = null; scanning = false; loaded = true; perf.total = Math.round(performance.now() - t0);
    if (!scanErr && info) finishProgress(); else prog = null;
    renderHome(); renderGames(); renderScanState();
    if (!scanErr) startLabels();          /* names and icons never block the list */
  });
  return refreshP;
}
function finishProgress() {
  prog = { text: 'Scan completed', n: 1, of: 1 }; renderScanState(); clearTimeout(doneT);
  doneT = setTimeout(function () { prog = null; renderScanState(); }, 1200);
}

/* State-only refresh (one root call, no package query): used after apply/restore/settings, so those never rescan apps. */
function refreshState() {
  var seq = ++bundleSeq, gen = stateGen;
  return reso('bundle').then(function (b) {
    if (applyBundle(b, seq, gen)) { buildGames(); renderAll(); }
  }).then(null, function (e) { report(e, 'state'); });
}

/* Full refresh: `bundle` (info + state + prefs, cached facts) and `scan` (packages) start together.
   The list paints from the local cache as soon as the bundle arrives, then is only redrawn if packages changed. */
function doRefresh() {
  var tb = performance.now(), seq = ++bundleSeq, gen = stateGen;
  var scanP = call(90000, ['scan']).then(function (r) { perf.scan = Math.round(performance.now() - tb); return r; });
  return reso('bundle').then(function (b) {
    perf.bundle = Math.round(performance.now() - tb);
    if (!applyBundle(b, seq, gen)) { loaded = true; renderAll(); return scanP; }
    if (!pkgsAll.length && cache && cache.p) applyScan(cache.p);
    buildGames(); loaded = true; renderAll();
    syncPrefs(b.prefs);
    if (info.caps.upscale === null) runProbe();
    return scanP.then(function (r) {
      scanAttempts = (r && r.attempts) || null;
      if (!r || !r.ok || !r.pkgs) { scanErr = (r && r.message) || 'Could not read installed apps.'; return; }
      scanErr = ''; scanStats = r.stats || null; scanPartial = !!r.partial; lastScanAt = Date.now();
      prog = { text: 'Preparing game list' }; renderScanState();
      var list = r.pkgs;
      if (scanPartial && cache && cache.p) {   /* never let a partial scan drop known apps */
        var have = {}; list.forEach(function (x) { have[x[0]] = 1; });
        list = list.concat(cache.p.filter(function (x) { return !have[x[0]]; }));
      }
      applyScan(list);
      if (!scanPartial) { cache = { p: list }; writeJSON('reso.cache2', cache); }
      buildGames(); renderHome(); renderGames();
    });
  });
}

function runProbe() {
  if (probing) return; probing = true;
  reso('probe').then(function (r) {
    probing = false;
    if (r && typeof r.upscale === 'boolean' && info) { info.caps.upscale = r.upscale; info.caps.upscaleReason = r.reason; renderHome(); if (sheetFor) syncSheet(); }
  });
}

/* App labels: cached per package + versionCode, fetched in small chunks. One bad package can't fail the rest. */
function startLabels() {
  var k = window.ksu, run = ++labelRun, t0 = performance.now(), alive = {};
  pkgsAll.forEach(function (p) { alive[p] = 1; });
  Object.keys(labelCache).forEach(function (p) { if (!alive[p]) delete labelCache[p]; });
  var need = games.filter(function (g) { return !labels[g.p]; }).map(function (g) { return g.p; });
  metaFail = 0;
  if (!need.length || !k || typeof k.getPackagesInfo !== 'function') return;
  var i = 0, CH = 8;
  function get(part) {
    var r = k.getPackagesInfo(JSON.stringify(part));
    (typeof r === 'string' ? JSON.parse(r) : r || []).forEach(function (x) {
      if (!x || !x.packageName || !x.appLabel) return;
      labels[x.packageName] = x.appLabel; labelCache[x.packageName] = [vcs[x.packageName] || 0, x.appLabel];
      var row = $('.game[data-p="' + x.packageName + '"] .nm'); if (row) row.textContent = x.appLabel;
    });
  }
  clearTimeout(doneT);
  (function step() {
    if (run !== labelRun) return;
    var part = need.slice(i, i + CH); i += part.length;
    try { get(part); }
    catch (e) { part.forEach(function (p) { try { get([p]); } catch (x) { metaFail++; } }); }
    prog = { text: 'Loading application details', n: i, of: need.length }; renderScanState();
    if (i < need.length) return setTimeout(step, 0);
    perf.labels = Math.round(performance.now() - t0); writeJSON('reso.labels', labelCache);
    buildGames(); renderGames(); finishProgress();
  })();
}

function syncPrefs(s) {
  if (s && !prefsDirty) { P = parsePrefs(s); try { localStorage.setItem('reso.prefs', serializePrefs()); } catch (e) { /* cache only */ } applyPrefs(); renderAppearance(); }
  else if (!s && prefsDirty) savePrefs();
}

/* --------------------------------------------------------- render ---- */
function renderAll() { renderHome(); renderGames(); renderSettings(); }

function renderHome() {
  var conn = $('#conn'); conn.className = 'pill ' + (info ? 'ok' : loaded ? 'err' : ''); conn.lastChild.textContent = info ? 'Root connected' : loaded ? 'Not connected' : 'Connecting';
  var eb = $('#h-err');
  if (loaded && !info) { eb.hidden = false; eb.textContent = hasBridge() ? connErr : 'Reso can’t reach root from this page. Open it from KernelSU, APatch, or a Magisk WebUI host such as WebUI X.'; } else eb.hidden = true;
  $('#h-ver').textContent = info ? info.version : '';
  var detected = games.filter(function (g) { return g.db; }).length, active = games.filter(function (g) { return g.st === 'on' || g.st === 'rec'; });
  $('#h-active').textContent = info ? active.length : '–';
  $('#h-hero-sub').textContent = info ? 'of ' + detected + ' detected · ' + cfgs.length + ' configured' : (loaded ? 'No connection to the module' : 'Reading games…');
  var m = $('#h-meter'); m.textContent = '';
  if (info && detected) { var on = Math.round(active.length / detected * 20); for (var i = 0; i < 20; i++) m.appendChild(el('span', i < on ? 'on' : '')); }
  $('#s-mod').textContent = info ? 'Installed ' + info.version : 'Not reachable';
  var rk = info && info.root, rv = rk && rk.version ? rk.version.replace(/^\S+\s+/, '').split(' ')[0].slice(0, 14) : '';
  $('#s-root').textContent = !rk ? 'Not detected' : info.uid === 0 ? (rk.kind === 'Unknown' ? 'Root (manager unknown)' : rk.kind + (rv ? ' ' + rv : '')) : 'Not running as root';
  $('#s-and').textContent = info ? info.android.release + ' · API ' + info.android.sdk : 'Unavailable';
  $('#s-gs').textContent = info ? (info.gameService ? 'Available' : (info.caps.downscale ? 'Missing · using compat' : 'Needs Android 12+')) : 'Unavailable';
  $('#s-scr').textContent = info && info.native ? info.native.replace('x', '×') + ' native' : 'Unavailable';
  $('#s-up').textContent = info ? (info.caps.upscale === null ? 'Checking…' : info.caps.upscale ? 'Experimental' : 'Unavailable on this ROM') : 'Unavailable';
  var chips = $('#h-chips'); chips.textContent = ''; $('#h-activecard').hidden = !active.length;
  active.slice(0, 6).forEach(function (g) { var b = el('button', 'pill acc'); b.type = 'button'; b.dataset.p = g.p; b.appendChild(el('i')); b.appendChild(document.createTextNode(g.name + ' · ' + fx(g.f))); chips.appendChild(b); });
  if (active.length > 6) chips.appendChild(el('span', 'pill', '+' + (active.length - 6)));
}

function statusPill(g) {
  switch (g.st) {
    case 'on': return pill('acc', (isUp(g.f) ? '↑ ' : '') + fx(g.f));
    case 'rec': return pill('acc', 'Rec ' + fx(g.f));
    case 'off': return pill('', 'Off');
    case 'pending': return pill('warn', 'Not applied');
    default: return pill('', 'Original');
  }
}

var iconIO = null;
function lazyIcon(d, g) {
  var letter = (g.name.match(/[A-Za-z0-9]/) || ['?'])[0].toUpperCase(); d.textContent = letter;
  if (!hasBridge()) return;
  function load() { var im = new Image(); im.decoding = 'async'; im.alt = ''; im.onload = function () { d.textContent = ''; d.appendChild(im); }; im.src = 'ksu://icon/' + g.p; }
  if (!window.IntersectionObserver) return load();
  if (!iconIO) iconIO = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { iconIO.unobserve(e.target); e.target._load(); } }); }, { rootMargin: '200px' });
  d._load = load; iconIO.observe(d);
}

function emptyState(msg, label, fn) { var d = el('div', 'empty'); d.appendChild(el('div', '', msg)); if (label) { var b = el('button', 'btn', label); b.type = 'button'; b.onclick = fn; d.appendChild(b); } return d; }

var lastGamesKey = '', renderRun = 0;
function skeleton() {
  var d = el('div', 'skrow'); d.setAttribute('aria-hidden', 'true');
  d.innerHTML = '<div class="sk ic"></div><div class="meta"><div class="sk l1"></div><div class="sk l2"></div></div><div class="sk pl"></div>';
  return d;
}
function renderGames(force) {
  var have = pkgsAll.length > 0, initial = !loaded || (scanning && !have);
  /* skip the rebuild when nothing visible changed, so rescans never flicker or reset scrolling */
  var key = [initial, scanErr, scanPartial, !!info, S.all_apps, filter, query, games.map(function (g) { return g.p + g.st + g.f + g.name; }).join()].join('|');
  if (!force && key === lastGamesKey) { renderScanState(); return; }
  lastGamesKey = key;
  var list = $('#list'), note = $('#g-banner'), run = ++renderRun; if (iconIO) iconIO.disconnect(); list.textContent = ''; note.hidden = true;
  list.setAttribute('aria-busy', initial ? 'true' : 'false');
  if (initial) { for (var i = 0; i < 5; i++) list.appendChild(skeleton()); renderScanState(0); return; }
  var retry = function () { refresh(); };
  if (!info) { list.appendChild(emptyState(hasBridge() ? connErr : 'Connect to root to list your games.', hasBridge() ? 'Retry' : null, function () { loaded = false; renderAll(); refresh(); })); renderScanState(0); return; }
  if (scanErr && !have) { list.appendChild(emptyState('Couldn’t read installed apps. ' + scanErr, 'Retry', retry)); renderScanState(0); return; }
  if (scanErr || scanPartial) {
    note.hidden = false; note.textContent = '';
    note.appendChild(el('span', '', scanErr ? 'Refresh failed. Showing your last successful scan.' : 'Partial scan: some apps may be missing.'));
    var rb = el('button', 'btn', 'Retry'); rb.type = 'button'; rb.onclick = retry; note.appendChild(rb);
  }
  var qq = query.trim().toLowerCase();
  var shown = games.filter(function (g) {
    if (filter === 'active' && !(g.st === 'on' || g.st === 'rec')) return false;
    if (filter === 'off' && g.st !== 'off') return false;
    return !qq || g.name.toLowerCase().indexOf(qq) >= 0 || g.p.toLowerCase().indexOf(qq) >= 0;
  });
  renderScanState(shown.length);
  if (!shown.length) {
    list.appendChild(games.length ? emptyState('No games match.', qq ? 'Clear search' : null, function () { $('#q').value = ''; query = ''; $('#q-x').hidden = true; renderGames(true); })
      : S.all_apps ? emptyState('The scan returned no apps.', 'Rescan', retry)
      : emptyState('No supported games found.', 'Show all apps', function () { setSetting('all_apps', 1); }));
    return;
  }
  var at = 0;
  (function paint(size) {          /* first screen now, the rest in slices so hundreds of apps don't stall the UI */
    if (run !== renderRun) return;
    var frag = document.createDocumentFragment();
    shown.slice(at, at + size).forEach(function (g) {
      var b = el('button', 'game'); b.type = 'button'; b.dataset.p = g.p;
      var ic = el('div', 'ico'); lazyIcon(ic, g); b.appendChild(ic);
      var m = el('div', 'meta'); m.appendChild(el('div', 'nm', g.name)); m.appendChild(el('div', 'pk', g.p)); b.appendChild(m); b.appendChild(statusPill(g));
      frag.appendChild(b);
    });
    list.appendChild(frag); at += size;
    if (at < shown.length) setTimeout(function () { paint(60); }, 16);
  })(30);
}

function renderScanState(n) {
  if (typeof n === 'number') renderScanState.n = n; n = renderScanState.n;
  var c = $('#g-count'); if (!c) return;
  var t = games.length ? (n === games.length || n == null ? games.length + ' apps' : n + ' of ' + games.length) : '';
  c.textContent = t + (!prog && metaFail ? ' · ' + metaFail + ' unnamed' : '');
  var box = $('#g-load'), bar = $('#g-bar2'), known = !!(prog && prog.of);
  box.classList.toggle('on', !!prog); $('#b-rescan').disabled = scanning;
  if (!prog) return;
  $('#g-phase').textContent = prog.text;
  $('#g-num').textContent = known && prog.of > 1 ? prog.n + ' / ' + prog.of + ' applications' : '';
  box.classList.toggle('indet', !known); bar.style.width = known ? (prog.n / prog.of * 100) + '%' : '';
  if (known) box.setAttribute('aria-valuenow', Math.round(prog.n / prog.of * 100)); else box.removeAttribute('aria-valuenow');
}

/* pull down from the very top of the games list to rescan */
function bindPull() {
  var page = $('#p-games'), ind = $('#g-pull'), y0 = null, x0 = 0, d = 0, TRIG = 64;
  function reset() { y0 = null; d = 0; ind.style.height = '0px'; ind.classList.remove('ready', 'drag'); }
  page.addEventListener('touchstart', function (e) { reset(); if (e.touches.length === 1 && page.scrollTop <= 0 && !scanning && info) { y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; } }, { passive: true });
  page.addEventListener('touchmove', function (e) {
    if (y0 === null) return;
    var dy = e.touches[0].clientY - y0, dx = Math.abs(e.touches[0].clientX - x0);
    if (e.touches.length > 1 || page.scrollTop > 0 || (!d && (dy < 8 || dx > dy))) { if (d) reset(); return; }
    e.preventDefault(); d = Math.max(1, Math.min(96, dy * 0.45));
    ind.classList.add('drag'); ind.style.height = d + 'px'; ind.classList.toggle('ready', d >= TRIG);
  }, { passive: false });
  page.addEventListener('touchend', function () { var pulled = d >= TRIG; reset(); if (pulled) refresh(); });
  page.addEventListener('touchcancel', reset);
}

function renderSettings() { $$('.sw[data-k]').forEach(function (b) { b.setAttribute('aria-checked', S[b.dataset.k] ? 'true' : 'false'); b.disabled = !info; }); renderAppearance(); }

/* ----------------------------------------------------- navigation ---- */
function go(name) {
  $$('.page').forEach(function (p) { var on = p.id === 'p-' + name; p.classList.toggle('on', on); if (on) p.removeAttribute('inert'); else p.setAttribute('inert', ''); });
  $$('nav button').forEach(function (b) { if (b.dataset.go === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
}

/* ------------------------------------------------- sheets/dialogs ---- */
var layerPushed = false;
function openLayer(id) {
  if (!layerPushed) { try { history.pushState({ reso: 1 }, ''); layerPushed = true; } catch (e) { /* no history API */ } }
  $('#scrim').classList.add('on'); var s = $(id); s.classList.add('on'); var sc = $('.sh-scroll', s); (sc || s).scrollTop = 0;
}
function closeLayers(fromPop) {
  $('#scrim').classList.remove('on'); $$('.sheet').forEach(function (s) { s.classList.remove('on'); s.style.transform = ''; }); sheetFor = null;
  if (layerPushed && !fromPop) { layerPushed = false; try { history.back(); } catch (e) { /* ignore */ } } else layerPushed = false;
}
function closeTop() {
  if ($('#msheet').classList.contains('on') && $('#sheet').classList.contains('on')) { $('#msheet').classList.remove('on'); $('#msheet').style.transform = ''; return; }
  closeLayers();
}
window.addEventListener('popstate', function () {
  if (!layerPushed) return;
  if ($('#msheet').classList.contains('on') && $('#sheet').classList.contains('on')) { $('#msheet').classList.remove('on'); try { history.pushState({ reso: 1 }, ''); } catch (e) { layerPushed = false; } return; }
  closeLayers(true);
});
function enableSwipeClose() {
  $$('.grab').forEach(function (g) {
    var st = null, sh = g.closest('.sheet');
    g.addEventListener('pointerdown', function (e) { st = { id: e.pointerId, y: e.clientY, dy: 0 }; try { g.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } sh.style.transition = 'none'; });
    g.addEventListener('pointermove', function (e) { if (!st || st.id !== e.pointerId) return; st.dy = Math.max(0, e.clientY - st.y); sh.style.transform = 'translateY(' + st.dy + 'px)'; });
    var end = function (e) { if (!st || st.id !== e.pointerId) return; var dy = st.dy; st = null; sh.style.transition = ''; if (dy > 90) { closeTop(); } sh.style.transform = ''; };
    g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
  });
}

function showDetails(title, text) { $('#m-title').textContent = title; $('#m-body').textContent = text; openLayer('#msheet'); }

var dlgRes = null;
function confirmDialog(title, msg, label, danger) {
  return new Promise(function (res) {
    $('#d-title').textContent = title; $('#d-msg').textContent = msg; $('#d-yes').textContent = label || 'Confirm';
    $('#d-yes').classList.toggle('danger', !!danger); $('#d-yes').classList.toggle('primary', !danger);
    $('#dscrim').classList.add('on'); $('#dlg').classList.add('on'); dlgRes = res; $('#d-no').focus();
  });
}
function closeDialog(v) { $('#dscrim').classList.remove('on'); $('#dlg').classList.remove('on'); var r = dlgRes; dlgRes = null; if (r) r(v); }

function setStatus(kind, msg, diag) { var s = $('#g-status'); s.className = 'status ' + (kind || ''); $('span', s).textContent = msg || ''; $('#g-diag').hidden = !diag; }

function openSheet(pkg) {
  var g = games.filter(function (x) { return x.p === pkg; })[0]; if (!g || !info) return;
  sheetFor = pkg; cur = g;
  selMode = (g.c && g.c.m === 'upscale') || (g.f != null && isUp(g.f)) ? 'upscale' : 'downscale';
  selF = g.f != null ? +g.f : (selMode === 'upscale' ? 1.25 : (g.db ? g.db.r : 0.70));
  var ic = el('div', 'ico'); ic.id = 'g-ico'; lazyIcon(ic, g); $('#g-ico').replaceWith(ic);
  $('#g-name').textContent = g.name; $('#g-pkg').textContent = g.p;
  setStatus('', g.st === 'rec' ? 'Using the recommended tier. Apply to set your own.' : g.st === 'pending' ? 'Saved but not applied on this system.' : '');
  buildSteps(); syncSheet(); openLayer('#sheet');
}

/* ---- scale picker: vertical slider (top = highest, bottom = lowest) + quick chips, one shared value ---- */
var VS_PAD = 18, VS_H = 216;
function curList() { return ((selMode === 'upscale') ? (info.caps.upFactors || UP) : (info.caps.factors || DOWN)).map(Number); }
function descList() { return curList().slice().sort(function (a, b) { return b - a; }); }
function idxOf(list, f) { for (var i = 0; i < list.length; i++) if (Math.abs(list[i] - f) < 1e-6) return i; return -1; }

function buildSteps() {
  var list = curList(), steps = $('#g-steps'); steps.textContent = '';
  if (idxOf(list, selF) < 0) selF = list[selMode === 'upscale' ? 1 : 2] || list[0];
  list.forEach(function (f) { var b = el('button', 'step num', f.toFixed(2)); b.type = 'button'; b.dataset.f = f.toFixed(2); steps.appendChild(b); });
  var tk = $('#vs-ticks'); tk.textContent = ''; var d = descList(), n = d.length;
  d.forEach(function (f, i) { var t = el('span', '', f.toFixed(2)); t.style.top = (VS_PAD + (VS_H - 2 * VS_PAD) * (n > 1 ? i / (n - 1) : 0)) + 'px'; t.dataset.f = f.toFixed(2); tk.appendChild(t); });
}

function choose(f) { if (Math.abs(f - selF) < 1e-6) return; selF = f; updateSel(); updateRes(); }

function updateSel() { // cheap: runs on every drag move
  var d = descList(), n = d.length, i = idxOf(d, selF); if (i < 0) return;
  var y = VS_PAD + (VS_H - 2 * VS_PAD) * (n > 1 ? i / (n - 1) : 0);
  $('#vs-thumb').style.transform = 'translateY(' + y + 'px)'; $('#vs-val').style.transform = 'translateY(' + y + 'px)';
  $('#vs-fill').style.height = (VS_H - VS_PAD - y) + 'px'; $('#vs-val').textContent = fx(selF);
  var vs = $('#vs'); vs.setAttribute('aria-valuemin', d[n - 1]); vs.setAttribute('aria-valuemax', d[0]); vs.setAttribute('aria-valuenow', selF); vs.setAttribute('aria-valuetext', fx(selF));
  $$('#vs-ticks span').forEach(function (t) { t.classList.toggle('on', Math.abs(+t.dataset.f - selF) < 1e-6); });
  $$('#g-steps .step').forEach(function (b) { b.setAttribute('aria-pressed', Math.abs(+b.dataset.f - selF) < 1e-6 ? 'true' : 'false'); });
}

function updateRes() {
  var n = nativeDims(), fh = n ? n.s / n.l : 9 / 16, scale = 1 / Math.max(1, selF);
  var fr = $('#g-frame'); fr.style.aspectRatio = (1 / fh) + ''; fr.style.height = 'auto';
  $('#g-nat').style.width = (scale * 100) + '%'; $('#g-nat').style.height = (scale * 100) + '%';
  $('#g-ren').style.width = (scale * selF * 100) + '%'; $('#g-ren').style.height = (scale * selF * 100) + '%';
  var cut = Math.round((1 - selF * selF) * 100), r = $('#g-res'); r.textContent = '';
  var ev = function (v) { return Math.round(v / 2) * 2; }, pct = cut >= 0 ? cut + '% fewer pixels' : Math.round((selF * selF - 1) * 100) + '% more pixels';
  if (n) { r.appendChild(document.createTextNode(ev(n.l * selF) + '×' + ev(n.s * selF) + ' ')); r.appendChild(el('em', '', '· ' + pct)); r.appendChild(document.createElement('br')); r.appendChild(el('em', '', 'native ' + n.l + '×' + n.s)); }
  else r.textContent = fx(selF) + ' · ' + pct + ' (screen size unavailable)';
}

function syncSheet() {
  var g = cur; if (!g || !info) return;
  var up = selMode === 'upscale', caps = info.caps, upOk = caps.upscale === true;
  $('#seg').style.setProperty('--i', up ? 1 : 0);
  $$('#seg button').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.m === selMode ? 'true' : 'false'); });
  $('#up-tag').textContent = caps.upscale === null ? 'checking…' : upOk ? 'experimental' : 'unavailable';
  $('#g-body').hidden = up && !upOk;
  var note = $('#g-note'); note.hidden = !up; note.className = 'note' + (up && upOk ? ' warn' : '');
  if (up) note.textContent = caps.upscaleReason + (upOk ? ' Heavier on the GPU. Restart the game after applying.' : '');
  updateSel(); updateRes();
  var can = (up ? upOk : caps.downscale) && hasBridge(), ap = $('#g-apply');
  ap.disabled = !can || ap.classList.contains('busy');
  $('#g-restore').disabled = g.st === 'orig' || $('#g-restore').classList.contains('busy');
  var hasCfg = !!g.c; $('#g-enrow').hidden = !hasCfg; $('#g-en').setAttribute('aria-checked', hasCfg && g.c.e === 1 ? 'true' : 'false');
  if (!can && !up) setStatus('err', !hasBridge() ? 'No root bridge available.' : 'Game Mode interventions need Android 12 or newer.');
}

function bindSlider() {
  var vs = $('#vs'), drag = null;
  function fromY(y) {
    var r = vs.getBoundingClientRect(), d = descList(), n = d.length; if (n < 2) return;
    var frac = (y - r.top - VS_PAD) / (r.height - 2 * VS_PAD); frac = Math.min(1, Math.max(0, frac));
    choose(d[Math.round(frac * (n - 1))]);
  }
  if (window.PointerEvent) {
    vs.addEventListener('pointerdown', function (e) { if (e.pointerType === 'mouse' && e.button !== 0) return; drag = e.pointerId; try { vs.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } vs.classList.add('drag'); fromY(e.clientY); e.preventDefault(); });
    vs.addEventListener('pointermove', function (e) { if (drag === e.pointerId) { fromY(e.clientY); e.preventDefault(); } });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (t) { vs.addEventListener(t, function (e) { if (drag === e.pointerId) { drag = null; vs.classList.remove('drag'); } }); });
  } else { // very old WebView
    vs.addEventListener('touchstart', function (e) { vs.classList.add('drag'); fromY(e.touches[0].clientY); e.preventDefault(); }, { passive: false });
    vs.addEventListener('touchmove', function (e) { fromY(e.touches[0].clientY); e.preventDefault(); }, { passive: false });
    vs.addEventListener('touchend', function () { vs.classList.remove('drag'); });
  }
  vs.addEventListener('keydown', function (e) {
    var d = descList(), i = idxOf(d, selF), k = e.key;
    if (k === 'ArrowUp' || k === 'ArrowRight') i--; else if (k === 'ArrowDown' || k === 'ArrowLeft') i++; else if (k === 'Home') i = 0; else if (k === 'End') i = d.length - 1; else return;
    e.preventDefault(); choose(d[Math.min(d.length - 1, Math.max(0, i))]);
  });
}

function afterChange(res) {
  return refreshState().then(function () { var g = games.filter(function (x) { return x.p === sheetFor; })[0]; if (g) { cur = g; syncSheet(); } return res; });
}
function showResult(res) {
  if (!res.ok) setStatus('err', res.message || 'Something went wrong.', res.code === 'failed');
  else setStatus(res.verified ? 'ok' : 'warn', res.message, !res.verified);
}
function sheetOp(btn, pendingMsg, fn) {
  var pkg = sheetFor; busy(btn, true); $('#g-bar').classList.add('on'); setStatus('', pendingMsg);
  return serial(function () { return fn(); }).then(function (res) { showResult(res); return afterChange(res); })
    .then(null, function (e) { report(e, 'sheet'); setStatus('err', 'Unexpected error: ' + e.message); })
    .then(function () { busy(btn, false); $('#g-bar').classList.remove('on'); if (pkg === sheetFor) syncSheet(); });
}
function doApply() { var p = cur.p, m = selMode, f = selF.toFixed(2); sheetOp($('#g-apply'), 'Applying…', function () { return reso('apply', p, m, f); }); }
function doRestore() { var p = cur.p; sheetOp($('#g-restore'), 'Restoring…', function () { return reso('restore', p); }); }
function doToggle() {
  if (!cur || !cur.c) return; var p = cur.p, want = cur.c.e === 1 ? '0' : '1';
  sheetOp($('#g-restore'), want === '1' ? 'Enabling…' : 'Disabling…', function () { return reso('toggle', p, want); });
}
function showDiag() {
  var p = sheetFor; if (!p) return;
  reso('diag', p).then(function (r) {
    if (!r || !r.ok) return showDetails('System response', (r && r.message) || 'No response.');
    var f = function (t) { return (t || '').replace(/\\n/g, '\n').trim() || '(empty)'; };
    showDetails('System response', 'cmd game list-configs\n' + f(r.listConfigs) + '\n\ncmd game list-modes\n' + f(r.listModes) + '\n\ndevice_config game_overlay\n' + f(r.overlay) + '\n\nplatform_compat\n' + f(r.compat));
  });
}

/* ------------------------------------------------------ settings ---- */
/* Sets a setting to an explicit value (never "toggles"), so a stale view can't flip it the wrong way.
   The UI updates at once; the backend reply (the value actually stored) is what finally counts. */
function setSetting(k, v) {
  if (!info) { toast('Not connected to the module, so settings can’t be saved.'); return Promise.resolve(); }
  if (S[k] === v) return Promise.resolve();
  var prev = S[k]; stateGen++; pending[k] = v; S[k] = v; writeJSON('reso.settings', S); renderSettings(); if (k === 'all_apps') { buildGames(); renderGames(); renderHome(); if (!scanning) startLabels(); }
  var sw = $('.sw[data-k="' + k + '"]'); if (sw) sw.disabled = true;
  if (k === 'recommended') toast('Updating games…');
  return serial(function () { return (k === 'recommended' ? resoLong : reso)('set', k, String(v)); }).then(function (res) {
    if (res && res.ok && res.settings && res.settings[k] === v) {
      stateGen++; delete pending[k]; S = res.settings; for (var pk in pending) S[pk] = pending[pk]; writeJSON('reso.settings', S); if (k !== 'recommended') toast('Saved');
      buildGames(); renderAll();
      return k === 'recommended' ? refreshState() : null;
    }
    delete pending[k]; S[k] = prev; writeJSON('reso.settings', S); buildGames(); renderAll(); toast((res && res.message) || 'Could not save that setting.'); return refreshState();   /* resync with what the module really stored */
  }).then(null, function (e) { delete pending[k]; S[k] = prev; writeJSON('reso.settings', S); buildGames(); renderAll(); report(e, 'settings'); return refreshState(); }).then(function () { renderSettings(); });
}

function onSwitch(b) {
  if (!b) return;
  if (b.dataset.ui === 'lite') { setPref('lite', P.lite ? 0 : 1); return; }
  setSetting(b.dataset.k, b.getAttribute('aria-checked') === 'true' ? 0 : 1);
}

function showLog() { reso('log', '120').then(function (r) { showDetails('Log', (r && r.log) ? r.log.replace(/\\n/g, '\n') : (r && r.message) || 'The log is empty.'); }); }
function copyText(t) {
  var done = function () { toast('Copied'); };
  var fb = function () { var a = el('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(a); a.select(); try { document.execCommand('copy') ? done() : toast('Copy failed'); } catch (e) { toast('Copy failed'); } a.remove(); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, fb); else fb();
}
function diagnostics() {
  var base = info ? ['Reso ' + info.version, 'Device: ' + info.device, 'Android ' + info.android.release + ' (API ' + info.android.sdk + ')', 'Root: ' + info.root.kind + ' ' + info.root.version + ' uid=' + info.uid,
    'Game service: ' + info.gameService, 'Upscale probe: ' + info.caps.upscale, 'Native: ' + (info.native || 'n/a'), 'Configured: ' + cfgs.length + ', active: ' + owned.length, 'Settings: ' + JSON.stringify(S)] : ['Reso: module not reachable', connErr];
  return base.concat(['Timing (ms): ' + JSON.stringify(perf), 'Apps: ' + pkgsAll.length + ' (user: ' + pkgsUser.length + ', listed: ' + games.length + ', unnamed: ' + metaFail + ')', 'Last scan error: ' + (scanErr || 'none'), 'Scan attempts: ' + JSON.stringify(scanAttempts), 'Scan stats: ' + JSON.stringify(scanStats), 'Appearance: ' + serializePrefs(), 'UI errors: ' + (errLog.length ? errLog.join(' | ') : 'none')]).join('\n');
}

/* --------------------------------------------------------- about ---- */
var relUrl = null;
function cmpVer(a, b) { var x = a.replace(/^v/i, '').split('.'), y = b.replace(/^v/i, '').split('.'); for (var i = 0; i < Math.max(x.length, y.length); i++) { var d = (parseInt(x[i], 10) || 0) - (parseInt(y[i], 10) || 0); if (d) return d; } return 0; }
function checkUpdate() {
  var b = $('#b-update'), out = $('#u-res'); if (relUrl) { openUrl(relUrl); return; }
  busy(b, true); out.textContent = 'Checking…';
  var ctl = window.AbortController ? new AbortController() : null, t = setTimeout(function () { if (ctl) ctl.abort(); }, 8000);
  fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' }, signal: ctl ? ctl.signal : undefined })
    .then(function (r) { if (r.status === 404) return { none: true }; if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function (j) {
      if (j.none || !j.tag_name) { out.textContent = 'No releases published yet'; return; }
      if ((info ? cmpVer(j.tag_name, info.version) : 1) > 0) { out.textContent = j.tag_name + ' available'; var u = String(j.html_url || ''); if (/^https:\/\/github\.com\//.test(u)) { relUrl = u; $('#b-update .lbl').textContent = 'View release'; } }
      else out.textContent = 'Up to date (' + (info ? info.version : j.tag_name) + ')';
    })
    .then(null, function () { out.textContent = 'Couldn’t reach GitHub. Check your connection.'; })
    .then(function () { clearTimeout(t); busy(b, false); });
}

/* ---------------------------------------------------------- init ---- */
function init() {
  try { var s = localStorage.getItem('reso.prefs'); if (s) P = parsePrefs(s); } catch (e) { /* module copy is used instead */ }
  buildAppearance(); applyPrefs(); renderAppearance();

  var L = $('#links');
  LINKS.forEach(function (v) {
    var b = el('button', 'link'); b.type = 'button'; b.dataset.u = v[2]; var t = el('span', 't', v[0]); t.appendChild(el('div', 'd', v[1])); b.appendChild(t);
    b.insertAdjacentHTML('beforeend', '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 17 17 7M9 7h8v8"/></svg>'); L.appendChild(b);
  });
  $$('.page:not(.on)').forEach(function (p) { p.setAttribute('inert', ''); });

  /* one delegated listener per area (no per-row closures, no duplicates) */
  $('nav').addEventListener('click', function (e) { var b = e.target.closest('button[data-go]'); if (b) go(b.dataset.go); });
  $('#h-hero').addEventListener('click', function () { go('games'); });
  $('#h-hero').addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go('games'); } });
  $('#h-chips').addEventListener('click', function (e) { var b = e.target.closest('[data-p]'); if (b) openSheet(b.dataset.p); });
  $('#list').addEventListener('click', function (e) { var b = e.target.closest('.game'); if (b) openSheet(b.dataset.p); });
  $('#links').addEventListener('click', function (e) { var b = e.target.closest('[data-u]'); if (b) openUrl(b.dataset.u); });
  $('#tabs').addEventListener('click', function (e) { var b = e.target.closest('.tab'); if (!b) return; filter = b.dataset.f; $$('#tabs .tab').forEach(function (x) { x.classList.toggle('on', x === b); }); renderGames(); });
  var t; $('#q').addEventListener('input', function (e) { var v = e.target.value; $('#q-x').hidden = !v; clearTimeout(t); t = setTimeout(function () { query = v; renderGames(); }, 80); });
  $('#q-x').addEventListener('click', function () { $('#q').value = ''; query = ''; $('#q-x').hidden = true; renderGames(); $('#q').focus(); });

  $('#seg').addEventListener('click', function (e) { var b = e.target.closest('button[data-m]'); if (!b || b.dataset.m === selMode) return; selMode = b.dataset.m; selF = selMode === 'upscale' ? 1.25 : (cur && cur.db ? cur.db.r : 0.70); buildSteps(); setStatus('', ''); syncSheet(); });
  $('#g-steps').addEventListener('click', function (e) { var b = e.target.closest('.step'); if (b) choose(+b.dataset.f); }); bindSlider(); bindPull();
  $('#b-rescan').addEventListener('click', function () { refresh(); });
  $('#g-apply').addEventListener('click', doApply); $('#g-restore').addEventListener('click', doRestore); $('#g-en').addEventListener('click', doToggle); $('#g-diag').addEventListener('click', showDiag);
  $('#scrim').addEventListener('click', closeTop); enableSwipeClose();
  $('#dscrim').addEventListener('click', function () { closeDialog(false); });
  $('#d-no').addEventListener('click', function () { closeDialog(false); }); $('#d-yes').addEventListener('click', function () { closeDialog(true); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { if (dlgRes) closeDialog(false); else closeTop(); } });

  $$('.sw[data-k], .sw[data-ui]').forEach(function (b) { b.addEventListener('click', function () { onSwitch(b); }); });
  $('#accents').addEventListener('click', function (e) { var b = e.target.closest('.accsw'); if (b) setPref('accent', b.dataset.a); });
  $('#gallery').addEventListener('click', function (e) {
    var b = e.target.closest('.tile'); if (!b) return;
    if (b.id === 'wp-add') { $('#wpfile').click(); return; }
    if (b.dataset.w === 'custom' && P.wp === 'custom') { confirmDialog('Remove custom wallpaper?', 'It will be deleted from this device and the default background restored.', 'Remove', true).then(function (y) { if (y) removeCustom(); }); return; }
    setPref('wp', b.dataset.w);
  });
  $('#wpfile').addEventListener('change', function (e) { var f = e.target.files && e.target.files[0]; e.target.value = ''; importWallpaper(f); });
  $$('.seg[data-pref]').forEach(function (seg) { seg.addEventListener('click', function (e) { var b = e.target.closest('button[data-v]'); if (b) setPref(seg.dataset.pref, b.dataset.v); }); });
  [['bri', 'bri'], ['ov', 'ov']].forEach(function (c) { $('#r-' + c[0]).addEventListener('input', function (e) { P[c[1]] = +e.target.value; applyPrefs(); renderAppearance(); }); $('#r-' + c[0]).addEventListener('change', savePrefs); });
  $('#b-bgreset').addEventListener('click', function () { P.wp = 'none'; P.fit = 'cover'; P.pos = 'center'; P.bri = 100; P.ov = 40; savePrefs(); applyPrefs(); renderAppearance(); toast('Background reset'); });

  $('#b-log').addEventListener('click', showLog);
  $('#b-copy').addEventListener('click', function () { copyText(diagnostics()); });
  $('#b-clear').addEventListener('click', function () { serial(function () { return reso('clearlog'); }).then(function (r) { toast(r.message || 'Done'); }); });
  $('#b-restoreall').addEventListener('click', function () {
    var b = $('#b-restoreall');
    confirmDialog('Restore everything?', 'Every game Reso changed goes back to its original behavior and recommended tiers are turned off. Your saved scales are cleared.', 'Restore', true).then(function (y) {
      if (!y) return; busy(b, true);
      serial(function () { return resoLong('restore-all'); }).then(function (r) { toast(r.message || 'Done'); return refreshState(); }).then(null, function (e) { report(e, 'restore-all'); }).then(function () { busy(b, false); });
    });
  });
  $('#b-update').addEventListener('click', checkUpdate);

  renderAll(); loadCustom().then(null, function (e) { report(e, 'wallpaper'); });
  if (cache && cache.p) { applyScan(cache.p); }
  refresh();
  var last = 0;
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && Date.now() - last > 2000 && !$('#sheet').classList.contains('on')) { last = Date.now(); if (Date.now() - lastScanAt > 30000) refresh(); else refreshState(); }
  });
}

init();
})();

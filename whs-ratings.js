/* "WhS rating" panel in the Reader's left filter column (page world, top frame only).
   Averages the workshop-support star rating (rating.wsRating, hidden or not) per case opener (list field
   `creator`) across every case in your team list, with a team ranking.

   Storage (XENTRY site localStorage, this browser only; same keys as the standalone "TIPS Reader – Ratings"
   extension, so its saved log carries over)
     trr.log.v1    Rating log, rated cases only: id -> { r, d, n, m }
                     r = stars 1-5, d = date bucket (exitDate || modificationDate), n = opener as written,
                     m = case modificationDate when logged.
     trr.meta.v1   { hwm }: newest case modificationDate already checked (high-water mark).
     trr.prefs.v1  Panel view, selected person and team period.

   Sync
     First run: walk the whole team list once, read every case, log the rated ones.
     After that: read the list sorted by modificationDate (newest first) only down to the mark (usually one
     small request) and open just the cases changed since then. Rating a case bumps its modificationDate, so
     newly rated cases are always picked up. The Reader's own list and case loads also feed the log. */
(() => {
  'use strict';
  if (window.top !== window || window.__tipsxWhsPanel || !globalThis.TipsWhsCore) return;
  window.__tipsxWhsPanel = true;
  const W = globalThis.TipsWhsCore, shared = window.__tipsxWhs || { headers: {} };

  const API = '/tips/case-service/api/v1';
  const LOG = 'trr.log.v1', META = 'trr.meta.v1', PREFS = 'trr.prefs.v1';
  const CHECK_MS = 10 * 60 * 1000;   // light check interval while the tab is visible
  const CONCURRENCY = 4;
  const PAGE_FULL = 100, PAGE_INC = 25;
  const OVERLAP_MS = 2 * 60 * 1000;  // re-check a little below the mark for clock/ordering slop
  const { keyOf, isRated } = W;

  const read = (k, dflt) => { try { return JSON.parse(localStorage.getItem(k)) || dflt; } catch (_) { return dflt; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };

  // One-time migration from the standalone extension's v1.2/1.3 caches: keep rated entries only.
  (() => {
    if (localStorage.getItem(LOG)) return;
    const old = read('trr.ratings.v2', null) || read('trr.ratings.v1', null);
    const names = read('trr.ratings.v2.names', {});
    if (!old) return;
    const log = {};
    for (const [id, c] of Object.entries(old)) {
      if (!isRated(c.r) || !c.d) continue;
      log[id] = { r: c.r, d: c.d, n: (names[c.c] && names[c.c].display) || c.c || '' };
    }
    write(LOG, log);
    ['trr.ratings.v1', 'trr.ratings.v2', 'trr.ratings.v2.names'].forEach(k => localStorage.removeItem(k));
  })();

  const prefs = read(PREFS, {});
  const savePrefs = () => write(PREFS, prefs);
  const state = {
    me: null,
    log: read(LOG, {}),
    meta: read(META, {}),
    sel: prefs.sel || null,
    view: prefs.view || 'person',
    teamSort: prefs.teamSort || '12m',
    busy: false, progress: '', lastCheck: null, error: null, added: 0,
    showMonths: false,
    standby: false, // the standalone extension is drawing its own panel: stay out of its way
  };
  const saveLog = () => { write(LOG, state.log); csv.schedule(); };
  const saveMeta = () => write(META, state.meta);

  // ---------- CSV mirror of the rating log (File System Access API) ----------
  // The user picks the file once. The handle lives in this site's IndexedDB; Chrome may ask to re-allow
  // access after a restart, and the panel shows a one-click "Reconnect" for that. The CSV holds rated
  // cases only, and is merged back in on load.
  const csv = (() => {
    const DB = 'trr-fs', STOREN = 'handles', KEY = 'csv';
    const idb = () => new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STOREN);
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    const idbGet = async () => { const db = await idb(); return new Promise(res => { const q = db.transaction(STOREN).objectStore(STOREN).get(KEY); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); };
    const idbSet = async v => { const db = await idb(); return new Promise(res => { const tx = db.transaction(STOREN, 'readwrite'); tx.objectStore(STOREN).put(v, KEY); tx.oncomplete = res; tx.onerror = res; }); };

    const st = { handle: null, perm: 'none', name: '', err: null, timer: null, writing: false };
    const perm = async () => {
      if (!st.handle) return (st.perm = 'none');
      try { st.perm = await st.handle.queryPermission({ mode: 'readwrite' }); } catch (_) { st.perm = 'prompt'; }
      return st.perm;
    };
    async function mergeFromFile() {
      try {
        const fileLog = W.parseCSV(await (await st.handle.getFile()).text());
        let changed = false;
        for (const [id, e] of Object.entries(fileLog)) if (!state.log[id]) { state.log[id] = e; changed = true; }
        if (changed) { write(LOG, state.log); render(); }
      } catch (e) { st.err = e.message; }
    }
    async function flush() {
      st.timer = null;
      if (!st.handle || (await perm()) !== 'granted') { render(); return; }
      if (st.writing) { schedule(); return; }
      st.writing = true;
      try {
        const w = await st.handle.createWritable();
        await w.write(W.toCSV(state.log));
        await w.close();
        st.err = null;
      } catch (e) { st.err = e.message; }
      finally { st.writing = false; render(); }
    }
    function schedule() { if (st.handle && !st.timer) st.timer = setTimeout(flush, 1000); }
    return {
      st, schedule,
      async init() {
        if (!('showSaveFilePicker' in window)) { st.perm = 'unsupported'; return; }
        st.handle = await idbGet().catch(() => null);
        if (!st.handle) return;
        st.name = st.handle.name;
        if ((await perm()) === 'granted') { await mergeFromFile(); schedule(); }
        render();
      },
      async link() { // user gesture
        try {
          const h = await window.showSaveFilePicker({
            suggestedName: 'whs-ratings.csv', startIn: st.handle || 'documents', id: 'trr-csv',
            types: [{ description: 'CSV', accept: { 'text/csv': ['.csv'] } }],
          });
          st.handle = h; st.name = h.name; await idbSet(h);
          await perm();
          await mergeFromFile(); // picking an existing CSV merges it in
          await flush();
        } catch (e) { if (e.name !== 'AbortError') st.err = e.message; render(); }
      },
      async reconnect() { // user gesture
        try { st.perm = await st.handle.requestPermission({ mode: 'readwrite' }); } catch (e) { st.err = e.message; }
        if (st.perm === 'granted') { await mergeFromFile(); await flush(); } else render();
      },
    };
  })();

  const fetchJSON = async url => {
    const f = shared.origFetch || window.fetch;
    const headers = Object.assign({ accept: 'application/json', sourceAppId: 'neo-reader' }, shared.headers || {});
    const r = await f(url, { credentials: 'include', headers });
    if (!r.ok) throw new Error(r.status + ' ' + url.split('?')[0]);
    return r.json();
  };

  // Org/locale from whatever the Reader sent; everything else fixed so filters/sorts in the Reader never
  // change what is scanned.
  function ctx() {
    const src = shared.listUrl || shared.anyCaseUrl;
    const q = src ? new URL(src, location.origin).searchParams : new URLSearchParams();
    const team = q.get('team') || q.get('currentOutlet') || (state.me && state.me.org) || '';
    return { lang: q.get('lang') || 'en', area: q.get('area') || 'WS', countryid: q.get('countryid') || 'US',
      team, currentOutlet: q.get('currentOutlet') || team };
  }
  function listUrl(page, size) {
    const c = ctx();
    const q = new URLSearchParams({
      lang: c.lang, area: c.area, countryid: c.countryid, currentOutlet: c.currentOutlet, team: c.team,
      sortField: 'modificationDate', sortOrder: 'desc', folder: 'A', correlationId: '1',
      pageNumber: String(page), pageSize: String(size), totalHitsCountOnly: 'false', favFilterActive: 'false',
    });
    return `${API}/cases?${q}`;
  }
  function detailUrl(id) {
    const c = ctx();
    const q = new URLSearchParams({ lang: c.lang, area: c.area, countryid: c.countryid, team: c.team, uid: state.me.uid, currentOutlet: c.currentOutlet });
    return `${API}/cases/${id}?${q}`;
  }
  async function whoAmI() {
    if (state.me) return state.me;
    const c = ctx();
    const u = await fetchJSON('/tips/common-service/api/v1/xentry/currentuser?currentOutlet=' + encodeURIComponent(c.currentOutlet || 'undefined'));
    const name = `${u.lastName}, ${u.firstName}`;
    state.me = { uid: u.uid, name, key: keyOf(name), org: (u.workingOrg && (u.workingOrg.id || u.workingOrg)) || c.team || null };
    return state.me;
  }

  const ts = s => (s ? Date.parse(s) : 0);
  // Hits changed since the mark (or all hits on first run).
  async function changedHits() {
    const hwm = ts(state.meta.hwm), full = !hwm, size = full ? PAGE_FULL : PAGE_INC, cutoff = hwm - OVERLAP_MS, out = [];
    for (let page = 1; page < 500; page++) {
      const j = await fetchJSON(listUrl(page, size));
      const h = j.hits || [];
      let reachedMark = false;
      for (const x of h) {
        if (!full && ts(x.modificationDate) <= cutoff) { reachedMark = true; break; }
        out.push(x);
      }
      if (full) { state.progress = `Building log… listing ${out.length}/${j.totalHits ?? '?'}`; render(); }
      if (reachedMark || h.length < size || (j.totalHits && page * size >= j.totalHits)) break;
    }
    return out;
  }
  function needsDetail(h) {
    const e = state.log[h.id];
    if (!e) return true;                       // not logged: unrated so far, or new
    return ts(h.modificationDate) > ts(e.m);   // logged, but the case changed after it was logged
  }
  async function readDetails(hits, label) {
    let done = 0, i = 0, added = 0;
    const worker = async () => {
      while (i < hits.length) {
        const h = hits[i++];
        try {
          const c = await fetchJSON(detailUrl(h.id));
          const r = c.rating ? c.rating.wsRating : null;
          if (isRated(r)) {
            const prev = state.log[h.id];
            state.log[h.id] = { r, d: h.exitDate || h.modificationDate, n: h.creator, m: h.modificationDate };
            if (!prev) added++;
          } else if (state.log[h.id]) delete state.log[h.id]; // rating withdrawn
        } catch (e) { console.warn('[TIPS Exporter] WhS rating: case', h.id, e.message); }
        done++;
        if (label) { state.progress = `${label} ${done}/${hits.length}`; if (done % 10 === 0) { saveLog(); render(); } }
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    return added;
  }
  async function check() {
    if (state.busy || state.standby) return;
    state.busy = true; state.error = null; render();
    try {
      await whoAmI();
      const full = !state.meta.hwm;
      const hits = await changedHits();
      if (full) hits.forEach(h => { const e = state.log[h.id]; if (e && !e.m) e.m = h.modificationDate; }); // migrated entries
      const todo = hits.filter(needsDetail);
      state.added += await readDetails(todo, full ? 'Building log… reading' : todo.length > 5 ? 'Checking' : '');
      const newest = hits.reduce((m, h) => Math.max(m, ts(h.modificationDate)), ts(state.meta.hwm));
      if (newest) state.meta.hwm = new Date(newest).toISOString();
      saveLog(); saveMeta();
      state.lastCheck = new Date();
    } catch (e) {
      state.error = e.message;
      console.warn('[TIPS Exporter] WhS rating check failed', e);
    } finally {
      state.busy = false; state.progress = ''; render();
    }
  }

  // Free updates from the Reader's own traffic.
  window.addEventListener('tipsx-whs:list', ev => {
    const hits = (ev.detail && ev.detail.hits) || [];
    if (!state.meta.hwm || state.busy || state.standby) return;
    if (hits.some(h => ts(h.modificationDate) > ts(state.meta.hwm) - OVERLAP_MS && needsDetail(h))) check();
  });
  window.addEventListener('tipsx-whs:case', ev => {
    const { id, raw } = ev.detail || {};
    if (!id || !raw || state.standby) return;
    const r = raw.rating ? raw.rating.wsRating : null, e = state.log[id];
    if (isRated(r) && e && e.r !== r) { e.r = r; saveLog(); render(); }
    else if (isRated(r) && !e) check(); // newly rated case just opened: pick up its list row via a check
  });

  // ---------- UI ----------
  const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const fmtMonth = k => { const [y, m] = k.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleString('en-US', { month: 'short', year: 'numeric' }); };
  const nameOf = (names, k) => W.shortName((names[k] && names[k].display) || k);
  function stars(avg) {
    const pct = avg == null ? 0 : Math.max(0, Math.min(100, (avg / 5) * 100));
    return `<span class="trr-st-stars" aria-hidden="true"><span class="trr-st-base">${'<i class="pi pi-star"></i>'.repeat(5)}</span><span class="trr-st-fill" style="width:${pct}%">${'<i class="pi pi-star-fill"></i>'.repeat(5)}</span></span>`;
  }
  const num = s => `<span class="trr-st-val">${s.avg == null ? '–' : s.avg.toFixed(2)}</span><span class="trr-st-n">${s.n ? `(${s.n})` : ''}</span>`;
  const row = (label, s, attrs = '') =>
    `<div class="trr-st-row"${attrs}><span class="trr-st-label" title="${esc(label)}">${esc(label)}</span>${stars(s.avg)}${num(s)}</div>`;

  function personView() {
    const key = state.sel || (state.me && state.me.key);
    const list = key ? W.casesOf(state.log, key) : [];
    const months = W.byMonth(list);
    return `
      ${row('This month', W.agg(list, W.monthStart()))}
      ${row('6 months', W.agg(list, W.monthsAgo(6)))}
      ${row('12 months', W.agg(list, W.monthsAgo(12)))}
      ${row('All time', W.agg(list, null))}
      <button class="trr-st-link" data-trr="months"><i class="pi ${state.showMonths ? 'pi-chevron-up' : 'pi-chevron-down'}"></i> By month</button>
      ${state.showMonths ? `<div class="trr-st-scroll">${months.length ? months.map(m => row(fmtMonth(m.k), m)).join('') : '<div class="trr-st-n">No rated cases</div>'}</div>` : ''}`;
  }
  function teamView(names) {
    const periods = { '6m': W.monthsAgo(6), '12m': W.monthsAgo(12), all: null };
    const rows = W.ranking(state.log, periods[state.teamSort]);
    const tab = (id, label) => `<button class="trr-st-tab${state.teamSort === id ? ' trr-on' : ''}" data-trr="sort" data-v="${id}">${label}</button>`;
    return `
      <div class="trr-st-tabs">${tab('6m', '6 mo')}${tab('12m', '12 mo')}${tab('all', 'All time')}</div>
      <div class="trr-st-scroll">${rows.length ? rows.map(x =>
        row(nameOf(names, x.k), x.s, ` data-trr="pick" data-k="${esc(x.k)}" role="button"${state.me && x.k === state.me.key ? ' data-me="1"' : ''}${x.s.n < W.MIN_N ? ' data-few="1"' : ''}`)
      ).join('') : '<div class="trr-st-n">No rated cases in this period</div>'}</div>`;
  }
  function picker(names) {
    const meKey = state.me && state.me.key;
    const keys = Object.keys(names).sort((a, b) => names[b].count - names[a].count);
    if (meKey && !names[meKey]) keys.unshift(meKey);
    const cur = state.sel || meKey || '';
    const opts = keys.map(k => `<option value="${esc(k)}"${k === cur ? ' selected' : ''}>${esc(names[k] ? nameOf(names, k) : state.me.name)}${k === meKey ? ' (me)' : ''} · ${names[k] ? names[k].count : 0}</option>`).join('');
    return `<select class="trr-st-select" data-trr="select" aria-label="Case opener">${opts || '<option>Loading…</option>'}</select>`;
  }
  function csvLine() {
    const s = csv.st;
    if (s.perm === 'unsupported') return '';
    let body;
    if (!s.handle) body = `<button class="trr-st-link" data-trr="csv-link"><i class="pi pi-file"></i> Save log to CSV…</button>`;
    else if (s.perm === 'granted') body = `<span class="trr-st-csv" title="Rewritten whenever a rating is added"><i class="pi pi-file"></i> ${esc(s.name)}${s.err ? ` · <span class="trr-st-err">${esc(s.err)}</span>` : ' · saved'}</span>
      <button class="trr-st-link" data-trr="csv-link" title="Choose a different file">Change</button>`;
    else body = `<button class="trr-st-link" data-trr="csv-reconnect"><i class="pi pi-lock-open"></i> Reconnect ${esc(s.name)}</button>`;
    return `<div class="trr-st-csvrow">${body}</div>`;
  }

  let panel = null;
  // The standalone extension draws the same panel without this marker.
  const foreignPanel = () => document.querySelector('.trr-st-panel:not([data-tipsx])');
  function ensurePanel() {
    if (foreignPanel()) {
      if (!state.standby) console.info('[TIPS Exporter] WhS rating: the standalone "TIPS Reader – Ratings" extension is active; its panel is used. Remove it to use this one.');
      state.standby = true;
      if (panel) { panel.remove(); panel = null; }
      return null;
    }
    const host = document.querySelector('.content-filter');
    if (!host) return null;
    if (panel && host.contains(panel)) return panel;
    panel = document.createElement('div');
    panel.className = 'trr-st-panel';
    panel.dataset.tipsx = '1';
    panel.addEventListener('click', e => {
      const a = e.target.closest('[data-trr]');
      if (!a || a.tagName === 'SELECT') return;
      const act = a.dataset.trr;
      if (act === 'sync') check();
      if (act === 'csv-link') { csv.link(); return; }
      if (act === 'csv-reconnect') { csv.reconnect(); return; }
      if (act === 'months') state.showMonths = !state.showMonths;
      if (act === 'view') { state.view = a.dataset.v; prefs.view = state.view; savePrefs(); }
      if (act === 'sort') { state.teamSort = a.dataset.v; prefs.teamSort = state.teamSort; savePrefs(); }
      if (act === 'pick') { state.sel = a.dataset.k; prefs.sel = state.sel; state.view = 'person'; prefs.view = 'person'; savePrefs(); }
      render(true);
    });
    panel.addEventListener('change', e => {
      if (e.target.dataset.trr !== 'select') return;
      state.sel = e.target.value === (state.me && state.me.key) ? null : e.target.value;
      prefs.sel = state.sel; savePrefs(); render(true);
    });
    panel.addEventListener('focusout', e => { if (e.target.tagName === 'SELECT' && deferred) setTimeout(() => render(true), 0); });
    host.appendChild(panel);
    render();
    return panel;
  }

  // force=true for user actions; background updates skip while the dropdown is open so a sync tick
  // doesn't close it under the cursor (they redraw when it closes).
  let deferred = false;
  function render(force) {
    if (!panel || !panel.isConnected) return;
    const a = document.activeElement;
    if (!force && a && panel.contains(a) && a.tagName === 'SELECT') { deferred = true; return; }
    deferred = false;
    const names = W.people(state.log);
    const logged = Object.keys(state.log).length;
    const time = d => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    const status = state.busy ? (state.progress || 'Checking for new ratings…')
      : state.error ? `Check failed (${state.error})`
      : state.lastCheck ? `${logged} rated cases saved · checked ${time(state.lastCheck)}${state.added ? ` · +${state.added} new` : ''}`
      : logged ? `${logged} rated cases saved` : '';
    const vt = (id, label) => `<button class="trr-st-tab${state.view === id ? ' trr-on' : ''}" data-trr="view" data-v="${id}">${label}</button>`;
    const scroll = panel.querySelector('.trr-st-scroll');
    const keepScroll = scroll ? scroll.scrollTop : 0;
    panel.innerHTML = `
      <div class="trr-st-head">
        <span class="trr-st-title">WhS rating</span>
        <button class="trr-st-btn" data-trr="sync" title="Check for new ratings" aria-label="Check for new ratings" ${state.busy ? 'disabled' : ''}><i class="pi pi-refresh${state.busy ? ' pi-spin' : ''}"></i></button>
      </div>
      <div class="trr-st-tabs trr-st-views">${vt('person', 'Person')}${vt('team', 'Team')}</div>
      ${state.view === 'person' ? picker(names) + personView() : teamView(names)}
      <div class="trr-st-foot" role="status">${esc(status)}</div>
      ${csvLine()}`;
    const ns = panel.querySelector('.trr-st-scroll');
    if (ns) ns.scrollTop = keepScroll;
  }

  let t = null;
  new MutationObserver(() => {
    if (t) return;
    t = setTimeout(() => { t = null; ensurePanel(); }, 200);
  }).observe(document.documentElement, { childList: true, subtree: true });

  const start = () => {
    ensurePanel();
    whoAmI().then(() => render()).catch(() => {});
    csv.init().catch(() => {});
    setTimeout(check, 2500); // first run builds the log; later runs are one small list request
    setInterval(() => { if (document.visibilityState === 'visible') check(); }, CHECK_MS);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && (!state.lastCheck || Date.now() - state.lastCheck > CHECK_MS)) check();
    });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
  window.TipsWhsPanel = { state, check, render, ensurePanel }; // for tests and troubleshooting
})();

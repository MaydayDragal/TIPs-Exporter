/* Hidden WhS rating reveal (page world, document_start, before the Reader boots).
   The case-detail response carries rating.wsRating even when rating.wsRatingVisibility is false, so the
   Reader simply doesn't draw it. This flips the flag to true in the response the Reader reads, remembers
   which cases were hidden, and tags the rendered stars "Hidden". It also shares the Reader's own list URL,
   request headers and the unwrapped fetch with whs-ratings.js. Nothing is sent to the server. */
(() => {
  'use strict';
  if (window.__tipsxWhs || !globalThis.TipsWhsCore) return;
  const W = globalThis.TipsWhsCore, CASE_RE = W.CASE_RE, LIST_RE = W.LIST_RE;
  const hiddenCases = new Map(); // caseId -> wsRating
  // Loaded before the Case Inspector observer, so this fetch is the page's own and the panel's sync
  // requests are not captured as if XENTRY had made them.
  const shared = window.__tipsxWhs = { origFetch: window.fetch.bind(window), headers: {}, listUrl: null, anyCaseUrl: null, hiddenCases };

  const announced = new WeakSet();
  function announce(id, j) {
    if (!j || typeof j !== 'object' || announced.has(j)) return;
    announced.add(j);
    try { window.dispatchEvent(new CustomEvent('tipsx-whs:case', { detail: { id, raw: j } })); } catch (_) {}
  }
  function remember(id, j) {
    announce(id, j);
    const rating = W.reveal(j);
    if (rating == null) return false;
    hiddenCases.set(id, rating);
    scheduleTag();
    return true;
  }
  function patch(text, url) {
    const id = W.caseIdOf(url);
    if (!id) return text;
    try {
      const j = JSON.parse(text);
      return remember(id, j) ? JSON.stringify(j) : text;
    } catch (_) { return text; } // not JSON, leave alone
  }

  // ---- XHR (Angular HttpClient default) ----
  const XP = XMLHttpRequest.prototype, XO = XP.open, XH = XP.setRequestHeader;
  XP.open = function (method, url) {
    this.__tipsxWhsUrl = String(url);
    if (LIST_RE.test(this.__tipsxWhsUrl)) shared.listUrl = this.__tipsxWhsUrl;
    else if (/\/tips\/case-service\/.*[?&]team=\w/.test(this.__tipsxWhsUrl)) shared.anyCaseUrl = this.__tipsxWhsUrl;
    this.__tipsxWhsCache = undefined; this.__tipsxWhsListSeen = false;
    return XO.apply(this, arguments);
  };
  XP.setRequestHeader = function (k, v) {
    if (/\/tips\/case-service\//.test(this.__tipsxWhsUrl || '')) shared.headers[k] = v;
    return XH.apply(this, arguments);
  };
  const patchProp = prop => {
    const d = Object.getOwnPropertyDescriptor(XP, prop);
    if (!d || !d.get) return;
    Object.defineProperty(XP, prop, {
      configurable: true, enumerable: d.enumerable,
      get() {
        const v = d.get.call(this), url = this.__tipsxWhsUrl || '';
        if (this.readyState !== 4) return v;
        if (!this.__tipsxWhsListSeen && LIST_RE.test(url)) {
          // Piggyback on the Reader's own list loads: hand the hits to the panel (read-only).
          this.__tipsxWhsListSeen = true;
          try {
            const j = typeof v === 'string' ? JSON.parse(v) : v;
            if (j && Array.isArray(j.hits)) window.dispatchEvent(new CustomEvent('tipsx-whs:list', { detail: { hits: j.hits } }));
          } catch (_) {}
        }
        const id = W.caseIdOf(url);
        if (!id) return v;
        if (prop === 'response' && v && typeof v === 'object') { remember(id, v); return v; } // responseType 'json': in place
        if (typeof v !== 'string') return v;
        if (this.__tipsxWhsCache === undefined) this.__tipsxWhsCache = patch(v, url);
        return this.__tipsxWhsCache;
      }
    });
  };
  patchProp('responseText');
  patchProp('response');

  // ---- fetch (in case the Reader uses withFetch) ----
  const F = window.fetch;
  window.fetch = async function (input, init) {
    const res = await F.apply(this, arguments);
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : (input && input.url) || '';
    if (!W.caseIdOf(url)) return res;
    let text;
    try { text = await res.clone().text(); } catch (_) { return res; }
    const out = patch(text, url);
    if (out === text) return res;
    return new Response(out, { status: res.status, statusText: res.statusText, headers: res.headers });
  };

  // ---- "Hidden" tag next to the rendered stars ----
  const currentCaseId = () => { const m = /\/cases\/(\d+)/.exec(location.pathname); return m && m[1]; };
  function findRatingEl() {
    // The Reader binds a read-only 5-star control.
    const sel = ['[ng-reflect-stars]', 'star-rating', 'ngx-star-rating', 'p-rating', 'bar-rating', 'ngb-rating',
      '[class*="star-rating"]', '[class*="rating"]:not(i):not(.trr-hidden-tag)'];
    for (const s of sel) {
      const el = [...document.querySelectorAll(s)].find(e => e.offsetParent !== null && !/ai-rating|trr-st-/.test(String(e.className || '')));
      if (el) return el;
    }
    return null;
  }
  function tag() {
    const id = currentCaseId();
    if (!id || !hiddenCases.has(id)) { document.querySelectorAll('.trr-hidden-tag').forEach(n => n.remove()); return false; }
    const el = findRatingEl();
    if (!el) return false;
    if (el.nextElementSibling && el.nextElementSibling.classList.contains('trr-hidden-tag')) return true;
    const t = document.createElement('span');
    t.className = 'trr-hidden-tag';
    const icon = document.createElement('i');
    icon.className = 'xy-i-eye-inactive';
    const label = document.createElement('span');
    label.textContent = 'Hidden';
    t.append(icon, label);
    t.title = 'Rating ' + hiddenCases.get(id) + '/5 — hidden from this view by XENTRY; shown by TIPS Exporter';
    el.insertAdjacentElement('afterend', t);
    return true;
  }
  shared.tag = tag;
  let pending = null;
  function scheduleTag() {
    if (pending) return;
    pending = setTimeout(() => { pending = null; tag(); }, 50);
  }
  const startObserver = () => new MutationObserver(scheduleTag).observe(document.documentElement, { childList: true, subtree: true });
  if (document.documentElement) startObserver();
  else document.addEventListener('DOMContentLoaded', startObserver);
})();

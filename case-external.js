/* External cases in TIPS Reader ("External case, limited reading view"): show the case's attachments and its
 * workshop-support rating the way the Reader shows them on its own cases. The Reader asks for an external case with
 * its outlet and user (area, team, uid, currentOutlet), and TIPS answers with the anonymized limited view: no
 * attachments, texts on "anonymization is in progress". Asked as just /cases/<id>?lang=en (as DiagDesk link does),
 * TIPS answers with the case itself, including attachments and rating.
 *
 * Requests: one GET of that address per opened external case, with the user's own session. Read-only.
 * Only the attachments and the rating are shown; no names or other fields of that answer go into the page.
 * Page data is untrusted: text goes in as text, links only to the XENTRY attachment service (/ats/). */
(() => {
  'use strict';
  if (globalThis.TipsCaseExternal) return;
  const ORIGIN = 'https://xentry.mercedes-benz.com';
  const CASE_URL = /\/tips\/case-service\/api\/v1\/cases\/(\d{9})(?:[?#]|$)/;
  let opened = null;                 // { id, at } — the last case the Reader loaded
  const cases = new Map();           // id -> { state: 'loading'|'ready'|'failed', data }

  window.addEventListener('message', e => {
    if (e.source !== window || e.origin !== location.origin || e.data?.type !== 'tipsx-case-data') return;
    const recs = e.data.kind === 'snapshot' && Array.isArray(e.data.records) ? e.data.records : e.data.kind === 'record' ? [e.data.record] : [];
    for (const r of recs) {
      const m = String(r?.url || '').match(CASE_URL);
      if (m && (r.method || 'GET').toUpperCase() === 'GET' && r.status === 200) { opened = { id: m[1], at: Date.now() }; schedule(); }
    }
  });

  // ------------------------------------------------------------------ data
  const caseUrl = id => `${ORIGIN}/tips/case-service/api/v1/cases/${encodeURIComponent(id)}?lang=en`;
  async function load(id) {
    const entry = { state: 'loading' }; cases.set(id, entry);
    try {
      const r = await fetch(caseUrl(id), { credentials: 'include', redirect: 'manual', headers: { Accept: 'application/json', SourceAppID: 'neo-reader' } });
      if (r.status !== 200) throw new Error('HTTP ' + r.status);
      const c = await r.json();
      if (String(c && c.id) !== id) throw new Error('other case');
      entry.data = { rating: c.rating, attachments: c.attachments };   // nothing else is kept
      entry.state = 'ready'; schedule();
    } catch (e) { entry.state = 'failed'; entry.error = String(e && e.message || e); }
  }

  // ------------------------------------------------------------------ page
  const isExternal = dlg => !!dlg.querySelector('.casedetail-header') && !dlg.querySelector('.casedetail-vehicle') && /external case/i.test(dlg.querySelector('.casedetail-header').textContent);
  function openId(dlg) {
    const m = location.pathname.match(/\/cases\/(\d{9})(?:\/|$)/);
    if (m) return m[1];
    return opened && Date.now() - opened.at < 10 * 60 * 1000 ? opened.id : '';
  }
  // Copy the Reader's style scope (Angular's _ngcontent-* attribute) so its own CSS for these elements applies.
  function scoped(doc, ref) {
    const attr = ref ? [...ref.attributes].find(a => /^_ngcontent-/.test(a.name)) : null;
    return (tag, cls, style) => {
      const el = doc.createElement(tag);
      if (attr) el.setAttribute(attr.name, '');
      if (cls) el.className = cls;
      if (style) el.style.cssText = style;
      return el;
    };
  }
  const dateText = s => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleString('en-US', { month: 'numeric', day: 'numeric', year: '2-digit', hour: 'numeric', minute: '2-digit' }); };
  function safeLink(u) {
    try { const x = new URL(String(u), ORIGIN); return x.origin === ORIGIN && /^\/ats\//.test(x.pathname) ? x.href : ''; } catch { return ''; }
  }
  const IMG = /\.(jpe?g|png|gif|bmp|webp)$/i, VIDEO = /\.(mp4|mov|avi|wmv|mkv|webm)$/i;

  function ratingBlock(doc, dlg, value) {
    const ref = dlg.querySelector('.casedetail-header');
    const el = scoped(doc, ref);
    const group = el('div', 'xy-input-group xy-d-flex tipsx-ext tipsx-ext-rating', 'width:100%;margin:10px');
    const label = el('b'); label.textContent = 'Rating from workshop support (WhS):';
    const row = el('div', 'xy-d-flex xy-flex-row', 'align-items:center');
    const stars = doc.createElement('p-rating');
    stars.className = 'p-disabled p-rating p-readonly';
    stars.style.cssText = 'display:flex;align-items:center;gap:0.25rem';
    stars.setAttribute('role', 'img'); stars.setAttribute('aria-label', `${value} of 5 stars`);
    for (let i = 1; i <= 5; i++) {
      const opt = doc.createElement('div'); opt.className = 'p-rating-option' + (i <= value ? ' p-rating-option-active' : '');
      const icon = doc.createElement('span'); icon.className = 'p-rating-icon ' + (i <= value ? 'p-rating-on-icon pi pi-star-fill' : 'p-rating-off-icon pi pi-star');
      opt.appendChild(icon); stars.appendChild(opt);
    }
    row.appendChild(stars); group.append(label, row);
    return group;
  }
  function attachmentBubble(doc, ref, a) {
    const el = scoped(doc, ref);
    const name = String(a.filename || 'attachment');
    const link = safeLink(a.dataUrl);
    const bubble = el('div', (String(a.uploadedArea).toUpperCase() === 'WS' ? 'speech-bubble-right' : 'speech-bubble') + ' xy-drop-shadow-sm xy-paragraph xy-p-1 tipsx-ext tipsx-ext-att');
    const head = el('div', '', 'display:flex;justify-content:space-between');
    const s1 = el('span'), t1 = el('strong'); t1.textContent = `New attachment (${name})`; s1.appendChild(t1);
    const s2 = el('span'), t2 = el('strong');
    const prev = el('div', '', 'position:relative;min-height:50px;text-align:center;width:100px');
    const a1 = el('a', '', 'text-decoration:none;color:inherit'); a1.target = '_blank'; a1.rel = 'noopener';
    if (link) { a1.href = link; a1.download = name; a1.title = 'Open ' + name; }
    if (IMG.test(name) && link) {
      const img = el('img', 'bigpic', 'max-height:56px;max-width:100%;object-fit:contain'); img.src = link; img.alt = name; img.loading = 'lazy';
      a1.appendChild(img);
    } else {
      const icon = el('span', 'tn-i-lg xy-obsidian ' + (/\.pdf$/i.test(name) ? 'xy-i-pdf' : VIDEO.test(name) ? 'xy-i-video' : 'xy-i-document'), 'font-size:64px');
      a1.appendChild(icon);
    }
    prev.appendChild(a1); t2.appendChild(prev); s2.appendChild(t2);
    const s3 = el('span'); s3.textContent = dateText(a.creationDate);
    head.append(s1, s2, s3);
    const body = el('div', 'ql-editor', 'overflow-wrap:break-word;padding:0');
    body.textContent = String(a.wsDescription || a.whsDescription || '');
    bubble.append(head, body);
    return bubble;
  }
  const bubbleDate = b => { const t = b.firstElementChild && b.firstElementChild.lastElementChild ? b.firstElementChild.lastElementChild.textContent.trim() : ''; const d = Date.parse(t); return isNaN(d) ? null : d; };

  const tipsRating = dlg => [...dlg.querySelectorAll('p-rating')].some(r => !r.closest('.tipsx-ext'));
  function expected(dlg, c) {
    const rating = c.rating && Number.isInteger(c.rating.wsRating) && c.rating.wsRating >= 0 && c.rating.wsRating <= 5 && !tipsRating(dlg) ? 1 : 0;
    const atts = Array.isArray(c.attachments) && !dlg.querySelector('tn-attachment-preview') ? c.attachments.filter(a => a && typeof a === 'object').length : 0;
    return rating + atts;
  }
  function render(doc, dlg, id, c) {
    // done for this case, unless the Reader re-drew its dialog and dropped what was added
    if (dlg.dataset.tipsxExt === id && dlg.querySelectorAll('.tipsx-ext').length === expected(dlg, c)) return;
    dlg.querySelectorAll('.tipsx-ext').forEach(x => { const s = x.nextElementSibling; if (s && s.classList.contains('tipsx-ext-gap')) s.remove(); x.remove(); });
    const header = dlg.querySelector('.casedetail-header'); if (!header) return;
    // rating, under the case summary, where the Reader has it on its own cases
    const value = c.rating && Number.isInteger(c.rating.wsRating) ? c.rating.wsRating : null;
    if (value != null && value >= 0 && value <= 5 && !tipsRating(dlg)) header.parentElement.appendChild(ratingBlock(doc, dlg, value));
    // attachments, as chat entries in date order (the Reader lists newest first)
    const atts = Array.isArray(c.attachments) ? c.attachments.filter(a => a && typeof a === 'object') : [];
    const bubbles = [...dlg.querySelectorAll('.speech-bubble, .speech-bubble-right')].filter(b => !b.classList.contains('tipsx-ext'));
    if (atts.length && !dlg.querySelector('tn-attachment-preview')) {
      const list = bubbles[0] ? bubbles[0].parentElement : null;
      for (const a of atts.slice().sort((x, y) => String(y.creationDate).localeCompare(String(x.creationDate)))) {
        const b = attachmentBubble(doc, bubbles[0] || header, a);
        const gap = scoped(doc, bubbles[0] || header)('div', 'xy-p-05 tipsx-ext-gap');
        const when = Date.parse(a.creationDate);
        const before = list && bubbles.find(x => { const d = bubbleDate(x); return d != null && !isNaN(when) && d < when - 60000; });
        if (before) { before.parentElement.insertBefore(b, before); before.parentElement.insertBefore(gap, before); }
        else if (list) { list.appendChild(b); list.appendChild(gap); }
        else { header.parentElement.appendChild(b); }
      }
    }
    dlg.dataset.tipsxExt = id;
  }
  function apply() {
    const dlg = document.querySelector('neo-case-detail'); if (!dlg || !isExternal(dlg)) return;
    const id = openId(dlg); if (!id) return;
    if (dlg.dataset.tipsxExt && dlg.dataset.tipsxExt !== id) { delete dlg.dataset.tipsxExt; }
    const entry = cases.get(id);
    if (!entry) { load(id); return; }
    if (entry.state === 'ready' && entry.data) render(document, dlg, id, entry.data);
  }

  let timer = 0, busy = false;
  function schedule() {
    if (timer || busy) return;
    timer = setTimeout(() => { timer = 0; busy = true; try { apply(); } catch {} finally { busy = false; } }, 200);
  }
  function watch() {
    new MutationObserver(muts => { if (!busy && muts.some(m => !(m.target.closest && m.target.closest('.tipsx-ext')))) schedule(); })
      .observe(document.documentElement, { childList: true, subtree: true });
    schedule();
  }
  if (document.documentElement) watch(); else document.addEventListener('DOMContentLoaded', watch, { once: true });
  try { window.postMessage({ type: 'tipsx-case-command', action: 'snapshot' }, location.origin); } catch {}
  globalThis.TipsCaseExternal = Object.freeze({ apply, render, _cases: cases });
})();

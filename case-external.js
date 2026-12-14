/* External cases in TIPS Reader ("External case, limited reading view"): show the WhS rating, and on request the
 * case's attachments, the way the Reader shows them on its own cases.
 *
 * Rating: comes with the case the Reader already loaded (rating.wsRating); no request of our own.
 * Attachments: the Reader asks for an external case with its outlet and user (area, team, uid, currentOutlet), and
 * TIPS answers with the anonymized view, which has no attachments. Asked as just /cases/<id>?lang=en (as DiagDesk
 * link does), TIPS answers with the full case, attachments included. That is a request the Reader itself never makes,
 * so it is only sent when the user clicks "Load attachments": one read-only GET with the user's own session, kept for
 * the rest of the tab's life so reopening the case does not ask again. Only the attachment list is kept from it.
 *
 * Order: the limited view prints every entry under one date, but the history the Reader loaded has the real time of
 * each entry. The entries it shows are the history's workshop-facing types, newest first, so each shown entry gets its
 * real time and each attachment goes in at its own time.
 * Print: a print button in the dialog's toolbar (TIPS has one only on its own cases) prints the case as shown. TIPS's own
 * print button on its own cases prints the same page; Shift+click it for TIPS's own print.
 * Page data is untrusted: text goes in as text, links only to the XENTRY attachment service (/ats/). */
(() => {
  'use strict';
  if (globalThis.TipsCaseExternal) return;
  const ORIGIN = 'https://xentry.mercedes-benz.com';
  const CASE_URL = /\/tips\/case-service(?:-anon)?\/api\/v1\/cases\/(\d{9})(\/history)?$/;
  // History types the Reader shows the workshop (the same list DiagDesk link uses).
  const SHOWN = new Set([101, 104, 107, 109, 110, 122, 125, 126, 128, 132]);
  let opened = null;                 // { id, at } — the last case the Reader loaded
  const seen = new Map();            // id -> { rating, messages } from what the Reader loaded
  const files = new Map();           // id -> { state: 'loading'|'ready'|'failed', attachments, error }

  window.addEventListener('message', e => {
    if (e.source !== window || e.origin !== location.origin || e.data?.type !== 'tipsx-case-data') return;
    const recs = e.data.kind === 'snapshot' && Array.isArray(e.data.records) ? e.data.records : e.data.kind === 'record' ? [e.data.record] : [];
    let changed = false;
    for (const r of recs) {
      const m = String(r?.url || '').split(/[?#]/)[0].match(CASE_URL);
      if (!m || (r.method || 'GET').toUpperCase() !== 'GET' || r.status !== 200 || r.response?.state !== 'json') continue;
      const v = r.response.value || {}, s = seen.get(m[1]) || {};
      if (m[2]) { if (Array.isArray(v.messages)) s.messages = v.messages; }
      else {
        if (v.rating && typeof v.rating === 'object') s.rating = v.rating;
        if (!s.messages && Array.isArray(v.history?.messages)) s.messages = v.history.messages;
        opened = { id: m[1], at: Date.now() };
      }
      seen.set(m[1], s); changed = true;
    }
    if (changed) schedule();
  });

  // ------------------------------------------------------------------ attachments (on request)
  const caseUrl = id => `${ORIGIN}/tips/case-service/api/v1/cases/${encodeURIComponent(id)}?lang=en`;
  async function loadFiles(id) {
    const entry = { state: 'loading' }; files.set(id, entry); schedule();
    try {
      const r = await fetch(caseUrl(id), { credentials: 'include', redirect: 'manual', headers: { Accept: 'application/json', SourceAppID: 'neo-reader' } });
      if (r.status !== 200) throw new Error(r.status ? 'TIPS answered ' + r.status : 'TIPS sign-in needed');
      const c = await r.json();
      if (String(c && c.id) !== id) throw new Error('TIPS answered for another case');
      entry.attachments = (Array.isArray(c.attachments) ? c.attachments : []).filter(a => a && typeof a === 'object');   // nothing else is kept
      entry.state = 'ready';
    } catch (e) { entry.state = 'failed'; entry.error = String(e && e.message || e); }
    schedule();
  }

  // ------------------------------------------------------------------ page
  const isExternal = dlg => { const h = dlg.querySelector('.casedetail-header'); return !!h && !dlg.querySelector('.casedetail-vehicle') && /external case/i.test(h.textContent); };
  function openId() {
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
  const tipsRating = dlg => [...dlg.querySelectorAll('p-rating')].some(r => !r.closest('.tipsx-ext'));
  const ratingOf = id => { const r = seen.get(id)?.rating; return r && Number.isInteger(r.wsRating) && r.wsRating >= 0 && r.wsRating <= 5 ? r.wsRating : null; };

  function ratingBlock(doc, ref, value) {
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
  // "Load attachments" button and its status, in the case header area
  function filesBar(doc, ref, id) {
    const el = scoped(doc, ref), f = files.get(id);
    const bar = el('div', 'tipsx-ext tipsx-ext-files', 'display:flex;align-items:center;gap:12px;margin:4px 10px 10px');
    bar.dataset.state = f ? f.state : 'idle';
    if (!f || f.state === 'failed') {
      const b = el('button', 'xy-themed-state-transparent-primary xy-base-button xy-button-reset tipsx-ext-load', 'display:inline-flex;align-items:center;gap:6px;padding:6px 10px;cursor:pointer');
      b.type = 'button'; b.title = 'Ask TIPS once for this case\'s attachments (TIPS Exporter)';
      const icon = el('span', 'xy-i-document xy-i-md'); const t = el('span'); t.textContent = f ? 'Try again' : 'Load attachments';
      b.append(icon, t); b.addEventListener('click', e => { e.stopPropagation(); loadFiles(id); });
      bar.appendChild(b);
      if (f) { const msg = el('span', '', 'color:#b00'); msg.textContent = 'Attachments could not be loaded: ' + f.error + '.'; bar.appendChild(msg); }
    } else {
      const msg = el('span', 'xy-copy');
      msg.textContent = f.state === 'loading' ? 'Loading attachments…' : f.attachments.length ? `${f.attachments.length} attachment${f.attachments.length > 1 ? 's' : ''} shown in the case communication below.` : 'This case has no attachments.';
      bar.appendChild(msg);
    }
    return bar;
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
      a1.appendChild(el('span', 'tn-i-lg xy-obsidian ' + (/\.pdf$/i.test(name) ? 'xy-i-pdf' : VIDEO.test(name) ? 'xy-i-video' : 'xy-i-document'), 'font-size:64px'));
    }
    prev.appendChild(a1); t2.appendChild(prev); s2.appendChild(t2);
    const s3 = el('span'); s3.textContent = dateText(a.creationDate);
    head.append(s1, s2, s3);
    const body = el('div', 'ql-editor', 'overflow-wrap:break-word;padding:0');
    body.textContent = String(a.wsDescription || a.whsDescription || '');
    bubble.append(head, body);
    return bubble;
  }
  // Real time of each entry the Reader shows: its history's shown types, newest first, line up with the entries.
  function entryTimes(id, bubbles) {
    const msgs = (seen.get(id)?.messages || []).filter(m => m && SHOWN.has(Number(m.type)));
    if (!msgs.length || msgs.length !== bubbles.length) return null;
    const times = msgs.map(m => Date.parse(m.creationDate)).sort((a, b) => b - a);
    return times.some(isNaN) ? null : times;
  }

  // ------------------------------------------------------------------ print
  // A print button in the case dialog's toolbar, as TIPS has on its own cases. Prints what the dialog shows (with the
  // rating and any loaded attachments), each entry at its real time, through the browser's print dialog.
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const longDate = t => { const d = new Date(t); return isNaN(d) ? '' : d.toLocaleString('en-US', { month: 'numeric', day: 'numeric', year: '2-digit', hour: 'numeric', minute: '2-digit' }); };
  // An entry's text as TIPS shows it: the editor's paragraphs, line breaks, bold, lists and indents, nothing else
  // (no links, styles, scripts or other elements; text is escaped).
  const KEEP = new Set(['P', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'STRIKE', 'UL', 'OL', 'LI', 'SPAN', 'DIV', 'H1', 'H2', 'H3', 'BLOCKQUOTE', 'PRE', 'CODE', 'SUB', 'SUP']);
  const TAG = { B: 'strong', I: 'em', STRIKE: 's', DIV: 'p', H1: 'h3', H2: 'h3', H3: 'h3' };
  function richHtml(node) {
    let out = '';
    for (const c of node.childNodes) {
      if (c.nodeType === 3) { out += esc(c.nodeValue); continue; }
      if (c.nodeType !== 1) continue;
      const t = c.tagName.toUpperCase();
      if (t === 'A') { out += richHtml(c); continue; }
      if (!KEEP.has(t)) continue;
      if (t === 'BR') { out += '<br>'; continue; }
      const tag = TAG[t] || t.toLowerCase();
      const cls = [...c.classList].filter(x => /^ql-(indent-[1-8]|align-(center|right|justify))$/.test(x));
      const list = c.getAttribute('data-list');
      if (t === 'LI' && list === 'bullet') cls.push('bullet');
      out += `<${tag}${cls.length ? ` class="${cls.join(' ')}"` : ''}>${richHtml(c)}</${tag}>`;
    }
    return out;
  }
  // The case header's fields (Vehicle, Case number, Status) as label/value pairs
  function headerFields(header) {
    if (!header) return [];
    return [...header.children].filter(c => !c.classList.contains('tipsx-casenum')).map(c => {
      const spans = [...c.children].filter(x => x.tagName === 'SPAN' || x.tagName === 'B' || x.tagName === 'STRONG');
      return spans.length >= 2 ? [spans[0].textContent.trim(), spans.slice(1).map(x => x.textContent.trim()).filter(Boolean).join(' ')] : null;
    }).filter(f => f && f[0] && f[1]);
  }
  function nativeRating(dlg) {
    const r = [...dlg.querySelectorAll('p-rating')].find(x => !x.closest('.tipsx-ext'));
    if (!r) return null;
    const label = r.closest('.xy-input-group')?.querySelector('b')?.textContent.trim().replace(/:$/, '') || 'Rating';
    return { label, value: r.querySelectorAll('.p-rating-option-active').length };
  }
  function printHtml(dlg, id) {
    const external = isExternal(dlg);
    const header = dlg.querySelector('.casedetail-header');
    const block = header ? header.parentElement : dlg;
    const summary = block.querySelector('pre'), note = block.querySelector('.editor-output');
    const f = files.get(id);
    const all = [...dlg.querySelectorAll('.speech-bubble, .speech-bubble-right')];
    const reader = all.filter(b => !b.classList.contains('tipsx-ext'));
    const times = external ? entryTimes(id, reader) : null;
    const entries = all.map(b => {
      const head = b.firstElementChild, strong = head && head.querySelector('strong');
      const label = strong ? strong.textContent.trim() : '';
      const spans = head ? [...head.children].filter(x => x.tagName === 'SPAN') : [];
      const who = spans[0] ? spans[0].textContent.replace(label, '').replace(/^\s*-\s*/, '').trim() : '';
      const i = reader.indexOf(b);
      const when = i >= 0 && times ? longDate(times[i]) : (spans.length > 1 ? spans[spans.length - 1].textContent.trim() : '');
      const body = b.querySelector('.ql-editor');
      const img = b.querySelector('tn-attachment-preview img.bigpic, .tipsx-ext-att img.bigpic');
      const src = img ? safeLink(img.getAttribute('src')) : '';
      const html = body ? richHtml(body) : '';
      // A short entry is kept on one page; a long one (about a page tall) flows across pages, or it would be pushed
      // whole to the next page and leave the rest of this one empty.
      const text = body ? body.textContent : '';
      const lines = (body ? body.querySelectorAll('p, li, br').length : 0) + (text.match(/\n/g) || []).length;
      const long = text.length > 1200 || lines > 20;
      return `<div class="ev${b.classList.contains('speech-bubble-right') ? ' r' : ''}${long ? ' long' : ''}"><div class="eh"><b>${esc(label)}</b>${who ? ' - ' + esc(who) : ''}<span>${esc(when)}</span></div>`
        + (body && body.textContent.trim() ? `<div class="eb">${html}</div>` : '')
        + (src ? `<img src="${esc(src)}" alt="">` : '') + '</div>';
    });
    const rows = [];
    if (external) {
      rows.push(['Case number', id]);
      const value = ratingOf(id);
      if (value != null) rows.push(['Rating from workshop support (WhS)', value]);
    } else {
      for (const [k, v] of headerFields(header)) rows.push([k, v]);
      if (!rows.some(r => /case number/i.test(r[0]))) rows.unshift(['Case number', id]);
      const r = nativeRating(dlg);
      if (r) rows.push([r.label, r.value]);
    }
    const cell = v => typeof v === 'number' ? esc('★'.repeat(v) + '☆'.repeat(5 - v) + ` (${v} of 5)`) : esc(v);
    if (external) {
      rows.push(['Attachments', !f ? 'Attachments were not loaded. Use “Load attachments” before printing to include them.'
        : f.state === 'ready' ? (f.attachments.length ? `${f.attachments.length} attachment${f.attachments.length > 1 ? 's' : ''}, listed in the case communication.` : 'This case has no attachments.') : 'Attachments were not loaded.']);
    } else {
      const n = dlg.querySelectorAll('tn-attachment-preview').length;
      rows.push(['Attachments', n ? `${n} attachment${n > 1 ? 's' : ''}, listed in the case communication.` : 'This case has no attachments.']);
    }
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Case ${esc(id)}</title><style>
      body{font:12px/1.45 Arial,sans-serif;color:#000;margin:16mm 14mm}h1{font-size:18px;margin:0 0 4px}.sub{color:#444;margin-bottom:12px}
      table{border-collapse:collapse;margin:8px 0 14px}td{padding:2px 12px 2px 0;vertical-align:top}td:first-child{font-weight:bold;white-space:nowrap}
      h2{font-size:14px;margin:16px 0 6px;border-bottom:1px solid #999;padding-bottom:2px}pre{white-space:pre-wrap;font:inherit;margin:4px 0}
      .eb{white-space:pre-wrap;overflow-wrap:break-word;margin:4px 0}.eb p,.eb h3,.eb pre,.eb blockquote{margin:0;padding:0;font:inherit}.eb h3{font-weight:bold}
      .eb ul,.eb ol{margin:0;padding-left:1.5em}.eb li.bullet{list-style-type:disc}.eb .ql-align-center{text-align:center}.eb .ql-align-right{text-align:right}
      .eb .ql-indent-1{padding-left:3em}.eb .ql-indent-2{padding-left:6em}.eb .ql-indent-3{padding-left:9em}.eb .ql-indent-4{padding-left:12em}
      .note{font-size:10px;color:#444}.ev{border:1px solid #bbb;border-left:4px solid #888;padding:6px 8px;margin:0 0 6px;break-inside:avoid}.ev.long{break-inside:auto}
      .eh{break-after:avoid}.eb p,.eb li{orphans:3;widows:3}
      .ev.r{border-left-color:#1e88c9}.eh span{float:right;color:#333}.ev img{max-width:60%;max-height:240px;display:block;margin-top:6px}
      footer{margin-top:18px;font-size:10px;color:#555}</style></head><body>
      <h1>Case ${esc(id)}</h1>${external ? '<div class="sub">External case, limited reading view</div>' : ''}
      <table>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${cell(v)}</td></tr>`).join('')}</table>
      ${summary ? `<h2>(AI) summary</h2><pre>${esc(summary.textContent.trim())}</pre>` : ''}${note && note.textContent.trim() ? `<div class="note eb">${richHtml(note)}</div>` : ''}
      <h2>Case communication</h2>${entries.join('') || '<p>No entries.</p>'}
      <footer>Printed ${esc(new Date().toLocaleString('en-US'))} from XENTRY TIPS Reader with TIPS Exporter.${times ? ' Entry times are from the case history.' : ''}</footer>
      </body></html>`;
  }
  function printCase(dlg, id) {
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
    frame.setAttribute('aria-hidden', 'true');
    frame.srcdoc = printHtml(dlg, id);
    frame.onload = () => {
      const w = frame.contentWindow;
      const done = () => setTimeout(() => frame.remove(), 1000);
      // let images (photos) load first, at most 5 seconds
      const imgs = [...frame.contentDocument.images].filter(i => !i.complete);
      Promise.race([Promise.all(imgs.map(i => new Promise(r => { i.onload = i.onerror = r; }))), new Promise(r => setTimeout(r, 5000))])
        .then(() => { try { w.focus(); w.addEventListener('afterprint', done, { once: true }); w.print(); } catch { done(); } });
    };
    document.body.appendChild(frame);
  }
  function printButton(doc, dlg, id) {
    const bar = dlg.querySelector('header > div > div.xy-d-flex:not(.xy-flex-column)') || dlg.querySelector('header .xy-i-close')?.closest('div.xy-d-flex');
    if (!bar) return;
    const existing = bar.querySelector('.tipsx-ext-print');
    if (existing) { existing.dataset.caseId = id; return; }
    const ref = bar.querySelector('button') || bar;
    const el = scoped(doc, ref);
    const wrap = el('div', 'xy-position-relative xy-d-inline-block tipsx-ext-printwrap');
    const b = el('button', 'xy-button-reset xy-i-print xy-i-md xy-p-1 xy-themed-state-transparent-primary tipsx-ext-print');
    b.type = 'button'; b.title = 'Print this case (TIPS Exporter)'; b.setAttribute('aria-label', 'Print this case');
    b.dataset.caseId = id;
    b.addEventListener('click', e => { e.stopPropagation(); const d = doc.querySelector('neo-case-detail'); if (d) printCase(d, b.dataset.caseId); });
    wrap.appendChild(b);
    bar.insertBefore(wrap, bar.firstChild);
  }

  function expectedCount(dlg, id) {
    const f = files.get(id);
    return (ratingOf(id) != null && !tipsRating(dlg) ? 1 : 0) + 1 + (f && f.state === 'ready' && !dlg.querySelector('tn-attachment-preview') ? f.attachments.length : 0);
  }
  function render(doc, dlg, id) {
    const f = files.get(id), key = id + ':' + (f ? f.state : 'idle');
    if (dlg.dataset.tipsxExt === key && dlg.querySelectorAll('.tipsx-ext').length === expectedCount(dlg, id)) return;
    dlg.querySelectorAll('.tipsx-ext, .tipsx-ext-gap').forEach(x => x.remove());
    const header = dlg.querySelector('.casedetail-header'); if (!header) return;
    const value = ratingOf(id);
    if (value != null && !tipsRating(dlg)) header.parentElement.appendChild(ratingBlock(doc, header, value));
    header.parentElement.appendChild(filesBar(doc, header, id));
    if (f && f.state === 'ready' && f.attachments.length && !dlg.querySelector('tn-attachment-preview')) {
      const bubbles = [...dlg.querySelectorAll('.speech-bubble, .speech-bubble-right')].filter(b => !b.classList.contains('tipsx-ext'));
      const times = entryTimes(id, bubbles);
      const list = bubbles[0] ? bubbles[0].parentElement : null;
      const ref = bubbles[0] || header;
      // newest first; each goes right before the newest entry that is older than it, so equal times stay newest first
      for (const a of f.attachments.slice().sort((x, y) => (Date.parse(y.creationDate) || 0) - (Date.parse(x.creationDate) || 0))) {
        const b = attachmentBubble(doc, ref, a), gap = scoped(doc, ref)('div', 'xy-p-05 tipsx-ext-gap');
        const when = Date.parse(a.creationDate);
        const i = times && !isNaN(when) ? times.findIndex(t => t < when) : -1;
        const before = i >= 0 ? bubbles[i] : null;
        if (before) { before.parentElement.insertBefore(b, before); before.parentElement.insertBefore(gap, before); }
        else if (list) { list.appendChild(b); list.appendChild(gap); }      // older than every entry, or times unknown
        else header.parentElement.appendChild(b);
      }
    }
    dlg.dataset.tipsxExt = key;
  }
  // TIPS's own print button on its own cases prints the same page (Shift+click keeps TIPS's own print).
  function dialogId(dlg) {
    const v = dlg.querySelector('.casedetail-id')?.textContent.match(/(?:^|\D)(\d{9})(?!\d)/);
    return v ? v[1] : openId();
  }
  document.addEventListener('click', e => {
    const b = e.target && e.target.closest && e.target.closest('neo-case-detail header button.xy-i-print');
    if (!b || b.classList.contains('tipsx-ext-print') || e.shiftKey) return;
    const dlg = b.closest('neo-case-detail'), id = dialogId(dlg);
    if (!id) return;
    e.preventDefault(); e.stopImmediatePropagation();
    printCase(dlg, id);
  }, true);
  function apply() {
    const dlg = document.querySelector('neo-case-detail'); if (!dlg) return;
    if (!isExternal(dlg)) { dlg.querySelectorAll('.tipsx-ext, .tipsx-ext-gap, .tipsx-ext-printwrap').forEach(x => x.remove()); return; }
    const id = openId(); if (!id) return;
    render(document, dlg, id);
    printButton(document, dlg, id);
  }

  let timer = 0, busy = false;
  function schedule() {
    if (timer || busy) return;
    timer = setTimeout(() => { timer = 0; busy = true; try { apply(); } catch {} finally { busy = false; } }, 200);
  }
  function watch() {
    new MutationObserver(muts => { if (!busy && muts.some(m => !(m.target.closest && m.target.closest('.tipsx-ext, .tipsx-ext-printwrap')))) schedule(); })
      .observe(document.documentElement, { childList: true, subtree: true });
    schedule();
  }
  if (document.documentElement) watch(); else document.addEventListener('DOMContentLoaded', watch, { once: true });
  try { window.postMessage({ type: 'tipsx-case-command', action: 'snapshot' }, location.origin); } catch {}
  globalThis.TipsCaseExternal = Object.freeze({ apply, render, printHtml, richHtml, _files: files, _seen: seen });
})();

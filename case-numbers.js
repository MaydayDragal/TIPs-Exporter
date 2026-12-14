/* Case numbers on TIPS Reader's case pages: fills the empty "Case number" column of the Cases list and shows the
 * number in the header of an open case. Read-only: uses only the responses the Reader already received (passed on by
 * the page observer in case-inspector-probe.js) and the page address. Never sends a request. Page data is untrusted:
 * only digits are ever written into the page, always as text. */
(() => {
  'use strict';
  if (globalThis.TipsCaseNumbers) return;
  const NUM = /^\d{9}$/;
  const HEADER = /^(case number|case no\.?|fallnummer|case id)$/i;
  // TIPS's own case object (case-service /cases/<id>) and the list hits carry the case number as id.
  const ID_KEYS = ['caseNumber', 'caseNo', 'caseId', 'id', 'ptssCaseNumber'];
  const CASEISH = /^(wsTitle|whsTitle|title|caseTitle|vin|fin|vehicle|creationDate|caseinvolveds|status|workstate|complaint|symptom)/i;
  const VIN_KEYS = ['vin', 'fin'];
  const TITLE_KEYS = ['wsTitle', 'whsTitle', 'title', 'caseTitle'];
  let lists = [];            // case lists in the order TIPS returned them, newest response last
  const byNumber = new Map();
  let lastOpened = null;     // the last single case the Reader loaded: { id, at }

  const norm = s => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  const plain = s => norm(String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' '));
  function numberOf(o) {
    for (const k of ID_KEYS) {
      const v = o[k];
      if ((typeof v === 'string' || typeof v === 'number') && NUM.test(String(v).trim())) return String(v).trim();
    }
    return '';
  }
  function deep(o, keys, depth = 0) {
    if (!o || typeof o !== 'object' || depth > 3) return '';
    for (const k of keys) if (typeof o[k] === 'string' && o[k].trim()) return o[k].trim();
    for (const v of Object.values(o)) { const f = v && typeof v === 'object' && !Array.isArray(v) ? deep(v, keys, depth + 1) : ''; if (f) return f; }
    return '';
  }
  function asCase(o) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    const num = numberOf(o); if (!num) return null;
    if (!Object.keys(o).some(k => CASEISH.test(k))) return null;
    return { num, vin: deep(o, VIN_KEYS).toUpperCase(), title: plain(deep(o, TITLE_KEYS)) };
  }
  // Every array of case objects in a response, in TIPS's order.
  function harvest(value) {
    const found = []; let seen = 0;
    (function walk(v, depth) {
      if (!v || typeof v !== 'object' || depth > 8 || ++seen > 5000) return;
      if (Array.isArray(v)) {
        const cs = v.map(asCase).filter(Boolean);
        if (cs.length && cs.length >= v.length / 2) found.push(cs);
      }
      for (const child of Object.values(v)) walk(child, depth + 1);
    })(value, 0);
    return found;
  }
  function take(record) {
    if (!record || record.response?.state !== 'json') return false;
    const value = record.response.value;
    let changed = false;
    for (const list of harvest(value)) {
      for (const c of list) byNumber.set(c.num, c);
      lists.push(list); changed = true;
    }
    if (lists.length > 20) lists = lists.slice(-20);
    // A single case: /case-service/api/v1/cases/<number>
    const m = String(record.url || '').match(/\/cases\/(\d{9})(?:[/?#]|$)/);
    if (m && !/\/(attachments?|history|ratings?|summar)/i.test(String(record.url).split('?')[0].split('/cases/')[1] || '')) {
      const c = asCase(value) || { num: m[1], vin: '', title: '' };
      byNumber.set(c.num, c); lastOpened = { id: m[1], at: Date.now() }; changed = true;
    }
    return changed;
  }

  // ------------------------------------------------------------------ page
  const own = el => [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
  function headerCells(doc) {
    const out = [];
    for (const el of doc.body ? doc.body.querySelectorAll('*') : []) {
      if (el.closest('#tipsx-host, .tipsx-casenum')) continue;
      const t = (own(el) || (el.children.length === 0 ? el.textContent : '')).replace(/\s+/g, ' ').trim();
      if (HEADER.test(t)) out.push(el);
    }
    return out;
  }
  // The header row: the nearest ancestor with several cells. Cell index = which of its children holds the header.
  function columnOf(cell) {
    let child = cell, row = cell.parentElement;
    while (row && row.children.length < 4) { child = row; row = row.parentElement; }
    if (!row) return null;
    return { row, index: [...row.children].indexOf(child) };
  }
  // Data rows: siblings of the header row (or rows under the next container) with as many cells as the header row.
  function dataRows(col) {
    const n = col.row.children.length, rows = new Set();
    // TIPS's case list: the header (xy-c-table-header > ul) and the cards (xy-c-card-table-card .xy-grid) share
    // xy-c-card-table. Elsewhere: the nearest ancestor that holds such rows.
    let scope = col.row.closest('xy-c-card-table, .xy-c-card-table, table, [role=table], [role=grid]');
    if (!scope) { scope = col.row.parentElement; for (let i = 0; i < 8 && scope?.parentElement && ![...scope.querySelectorAll('*')].some(el => el !== col.row && el.children.length === n && !col.row.contains(el)); i++) scope = scope.parentElement; }
    if (!scope) return [];
    for (const el of scope.querySelectorAll('*')) {
      if (el === col.row || el.children.length !== n || el.contains(col.row) || col.row.contains(el)) continue;
      if (el.parentElement && rows.has(el.parentElement)) continue;
      if (!/\S/.test(el.textContent) || /create new case/i.test(el.textContent)) continue;
      rows.add(el);
    }
    return [...rows];
  }
  const vinPart = v => String(v || '').toUpperCase().replace(/X+$/, '');
  function matchRow(row, list, i, sameLength) {
    const text = norm(row.textContent), up = row.textContent.toUpperCase();
    const hits = list.filter(c => {
      const vinOk = c.vin && vinPart(c.vin).length >= 8 && up.includes(vinPart(c.vin).slice(0, 10));
      const titleOk = c.title && c.title.length >= 8 && text.includes(c.title.slice(0, 25));
      return vinOk && titleOk || (titleOk && !c.vin) || (vinOk && !c.title);
    });
    if (hits.length === 1) return hits[0];
    // TIPS's own order: only when the list and the rows line up and nothing on the row disagrees
    if (sameLength) {
      const c = list[i], vinBad = c.vin && vinPart(c.vin).length >= 8 && /[A-Z0-9]{11,}/.test(up) && !up.includes(vinPart(c.vin).slice(0, 10));
      if (!vinBad) return c;
    }
    return null;
  }
  function put(cell, num, cls, row) {
    if (!cell) return false;
    const mine = cell.querySelector('.' + cls);
    if (mine) { if (mine.textContent !== num) mine.textContent = num; return true; }
    // TIPS filled it itself: leave it alone
    if (cell.textContent.replace(/\s+/g, '').length) return false;
    const s = cell.ownerDocument.createElement('span');
    s.className = 'tipsx-casenum ' + cls; s.textContent = num; s.title = 'Case number (added by TIPS Exporter)';
    s.style.userSelect = 'all';
    // Look like the other cells: same font as a text in the row, inside the cell's own (empty) padded box.
    const leaf = row && [...row.querySelectorAll('p, span')].find(e => !cell.contains(e) && !e.children.length && e.textContent.trim());
    if (leaf) try { s.style.font = getComputedStyle(leaf).font; } catch {}
    let box = cell; while (box.lastElementChild && !box.lastElementChild.classList.contains('tipsx-casenum')) box = box.lastElementChild;
    box.appendChild(s); return true;
  }
  function fillList(doc) {
    let n = 0;
    for (const h of headerCells(doc)) {
      const col = columnOf(h); if (!col || col.index < 0) continue;
      const rows = dataRows(col); if (!rows.length) continue;
      const list = lists[lists.length - 1] || [];
      const all = [...byNumber.values()];
      rows.forEach((row, i) => {
        const c = matchRow(row, list, i, list.length === rows.length) || matchRow(row, all, -1, false);
        if (c && put(row.children[col.index], c.num, 'tipsx-casenum-cell', row)) n++;
      });
    }
    return n;
  }
  // The open case: the address (/search/cases/<number>) or the last single case the Reader loaded.
  function openNumber(loc) {
    const m = String(loc.pathname).match(/\/cases\/(\d{9})(?:\/|$)/);
    if (m) return m[1];
    return lastOpened && Date.now() - lastOpened.at < 10 * 60 * 1000 ? lastOpened.id : '';
  }
  // Open case header. TIPS shows "Vehicle | Case number | Status" in .casedetail-header for its own cases; for external
  // cases that row only says "External case, limited reading view". There the number is added in the same style, in
  // the middle column, with a copy button like TIPS's own.
  function headerBox(doc, num) {
    const box = doc.createElement('div');
    box.className = 'tipsx-casenum tipsx-casenum-head';
    box.title = 'Case number (added by TIPS Exporter)';
    const label = doc.createElement('span'); label.textContent = 'Case number'; label.style.cssText = 'font-weight:700;margin-right:8px';
    const value = doc.createElement('span'); value.className = 'tipsx-casenum-value'; value.textContent = num; value.style.userSelect = 'all';
    const wrap = doc.createElement('span');
    const copy = doc.createElement('i');
    copy.className = 'xy-px-05 xy-i-md xy-i-clipboard tipsx-casenum-copy';
    copy.title = 'Click to copy content to clipboard'; copy.setAttribute('role', 'button'); copy.tabIndex = 0;
    copy.style.cursor = 'pointer';
    const doCopy = async () => {
      const text = value.textContent;
      try { await navigator.clipboard.writeText(text); copy.title = 'Copied'; }
      catch { try { const r = doc.createRange(); r.selectNodeContents(value); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); doc.execCommand('copy'); copy.title = 'Copied'; } catch {} }
      copy.style.opacity = '0.4'; setTimeout(() => { copy.style.opacity = ''; copy.title = 'Click to copy content to clipboard'; }, 800);
    };
    copy.addEventListener('click', e => { e.stopPropagation(); doCopy(); });
    copy.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); doCopy(); } });
    wrap.appendChild(copy); box.append(label, value, wrap);
    return box;
  }
  function fillHeader(doc, loc) {
    const dlg = doc.querySelector('neo-case-detail'); if (!dlg) return false;
    let mine = dlg.querySelector('.tipsx-casenum-head');
    // TIPS shows the number itself (its own cases): never add a second one.
    const native = [...dlg.querySelectorAll('.casedetail-id')].find(el => !el.classList.contains('tipsx-casenum') && /\d{6,}/.test(el.textContent));
    if (native) { mine?.remove(); return false; }
    const num = openNumber(loc); if (!num) { mine?.remove(); return false; }
    if (mine) {
      const v = mine.querySelector('.tipsx-casenum-value');
      if (v && v.textContent !== num) v.textContent = num;
      return true;
    }
    const row = dlg.querySelector('.casedetail-header');
    if (!row) return false;                       // not rendered yet; the observer tries again
    mine = headerBox(doc, num);
    let grid = false; try { grid = getComputedStyle(row).display === 'grid'; } catch {}
    if (grid) mine.style.gridColumn = '2'; else mine.style.cssText += ';display:inline-block;margin-left:auto;margin-right:auto';
    row.appendChild(mine);
    return true;
  }
  function apply(doc = document, loc = location) {
    if (!/\/cases(?:\/|$)/i.test(loc.pathname) && !doc.querySelector('neo-case-detail')) return 0;
    return fillList(doc) + (fillHeader(doc, loc) ? 1 : 0);
  }

  let timer = 0, busy = false;
  function schedule() {
    if (timer || busy) return;
    timer = setTimeout(() => { timer = 0; busy = true; try { apply(); } catch {} finally { busy = false; } }, 150);
  }
  window.addEventListener('message', e => {
    if (e.source !== window || e.origin !== location.origin || e.data?.type !== 'tipsx-case-data') return;
    const d = e.data; let changed = false;
    if (d.kind === 'snapshot' && Array.isArray(d.records)) for (const r of d.records.slice(-100)) changed = take(r) || changed;
    else if (d.kind === 'record') changed = take(d.record);
    if (changed) schedule();
  });
  function watch() {
    if (!document.documentElement) return;
    new MutationObserver(muts => { if (!busy && muts.some(m => !m.target.closest?.('.tipsx-casenum') && ![...m.addedNodes].every(n => n.nodeType === 1 && n.classList?.contains('tipsx-casenum')))) schedule(); })
      .observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    schedule();
  }
  if (document.documentElement) watch(); else document.addEventListener('DOMContentLoaded', watch, { once: true });
  // Ask the page observer for what it already caught (the Reader may have loaded the list before this script ran).
  try { window.postMessage({ type: 'tipsx-case-command', action: 'snapshot' }, location.origin); } catch {}
  globalThis.TipsCaseNumbers = Object.freeze({ take, apply, harvest, known: () => [...byNumber.keys()] });
})();

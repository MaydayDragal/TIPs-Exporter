/* WhS rating helpers shared by whs-reveal.js and whs-ratings.js (page world) and by the tests.
   Pure functions only: no page, storage or network access. */
(() => {
  'use strict';
  const root = typeof globalThis !== 'undefined' ? globalThis : window;
  if (root.TipsWhsCore) { if (typeof module === 'object' && module.exports) module.exports = root.TipsWhsCore; return; }

  const CASE_RE = /\/tips\/case-service\/api\/v1\/cases\/(\d+)(?:\?|$)/;
  const LIST_RE = /\/tips\/case-service\/api\/v1\/cases\?/;
  const MIN_N = 3; // team ranking: fewer rated cases sorts to the bottom

  const keyOf = name => String(name || '').toUpperCase().replace(/\s+/g, '');
  const isRated = r => r >= 1 && r <= 5; // 6 = "no rating"
  const caseIdOf = url => { const m = CASE_RE.exec(url || ''); return m ? m[1] : null; };

  // Flips a hidden rating to visible in a parsed case-detail body (in place).
  // Returns the rating when it was hidden, otherwise null.
  function reveal(body) {
    const r = body && typeof body === 'object' ? body.rating : null;
    if (!r || r.wsRatingVisibility !== false || r.wsRating == null) return null;
    r.wsRatingVisibility = true;
    return r.wsRating;
  }

  // ---------- CSV mirror of the rating log ----------
  const HEAD = ['case_id', 'rating', 'date', 'opener', 'modified'];
  const quote = s => { s = String(s ?? ''); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const toCSV = log => [HEAD.join(',')].concat(
    Object.entries(log).sort((a, b) => (b[1].d || '').localeCompare(a[1].d || ''))
      .map(([id, e]) => [id, e.r, e.d, e.n, e.m || ''].map(quote).join(','))).join('\r\n') + '\r\n';
  function parseCSV(text) {
    const rows = []; let row = [], f = '', inq = false;
    text = String(text || '');
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inq) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else inq = false; } else f += ch; }
      else if (ch === '"') inq = true;
      else if (ch === ',') { row.push(f); f = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
      else f += ch;
    }
    if (f || row.length) { row.push(f); rows.push(row); }
    const out = {};
    rows.slice(1).forEach(r => {
      const [id, rating, d, n, m] = r, v = Number(rating);
      if (id && isRated(v) && d) { out[id] = { r: v, d, n: n || '' }; if (m) out[id].m = m; }
    });
    return out;
  }

  // ---------- statistics ----------
  const monthsAgo = (m, now = new Date()) => { const d = new Date(now); d.setMonth(d.getMonth() - m); return d; };
  const monthStart = (now = new Date()) => new Date(now.getFullYear(), now.getMonth(), 1);
  // Case openers in the log, keyed by keyOf(name), with the most common spelling as display name.
  function people(log) {
    const spell = {};
    Object.values(log).forEach(e => {
      const k = keyOf(e.n); if (!k) return;
      (spell[k] = spell[k] || {})[e.n] = (spell[k][e.n] || 0) + 1;
    });
    const out = {};
    for (const k in spell) {
      const v = Object.entries(spell[k]).sort((a, b) => b[1] - a[1]);
      out[k] = { display: v[0][0], count: v.reduce((s, x) => s + x[1], 0) };
    }
    return out;
  }
  const casesOf = (log, key) => Object.values(log).filter(e => keyOf(e.n) === key && isRated(e.r) && e.d);
  function agg(list, from) {
    const v = from ? list.filter(e => new Date(e.d) >= from) : list;
    return v.length ? { avg: v.reduce((s, e) => s + e.r, 0) / v.length, n: v.length } : { avg: null, n: 0 };
  }
  function byMonth(list) {
    const g = {};
    list.forEach(e => { const k = e.d.slice(0, 7); (g[k] = g[k] || []).push(e.r); });
    return Object.keys(g).sort().reverse().map(k => ({ k, n: g[k].length, avg: g[k].reduce((a, b) => a + b, 0) / g[k].length }));
  }
  // Everyone with a rated case since `from`, best average first; fewer than MIN_N cases go last.
  function ranking(log, from) {
    return Object.keys(people(log)).map(k => ({ k, s: agg(casesOf(log, k), from) }))
      .filter(x => x.s.n > 0)
      .sort((a, b) => (b.s.n >= MIN_N) - (a.s.n >= MIN_N) || b.s.avg - a.s.avg || b.s.n - a.s.n);
  }
  // "ALLEN, MASON" -> "Mason Allen"
  function shortName(display) {
    const [last, first] = String(display || '').split(',').map(s => s.trim());
    const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : '';
    return first ? `${cap(first)} ${cap(last)}` : cap(last);
  }

  const api = Object.freeze({ CASE_RE, LIST_RE, MIN_N, keyOf, isRated, caseIdOf, reveal, HEAD, toCSV, parseCSV,
    monthsAgo, monthStart, people, casesOf, agg, byMonth, ranking, shortName });
  root.TipsWhsCore = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})();

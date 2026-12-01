// WhS rating on the TIPS Reader: the hidden-rating reveal (fetch and XHR), the "Hidden" tag, and the
// "WhS rating" panel's sync against a simulated case list. Synthetic cases and names only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const src = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const tick = (ms = 30) => new Promise(r => setTimeout(r, ms));
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

const API = 'https://xentry.mercedes-benz.com/tips/case-service/api/v1';
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const hiddenCase = (id, wsRating = 2) => ({ id, creator: { uid: 'u9' }, rating: { wsRating, wsRatingVisibility: false } });

function env(route = '/tips-reader/search/cases/123', body = '') {
  const dom = new JSDOM(`<!doctype html><body>${body}</body>`, { url: 'https://xentry.mercedes-benz.com' + route, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  Object.assign(w, { Response, Request, Headers });
  // jsdom does no layout: treat every attached element as rendered.
  Object.defineProperty(w.HTMLElement.prototype, 'offsetParent', { configurable: true, get() { return this.isConnected ? this.parentNode : null; } });
  return { dom, w };
}
// A stand-in for the Reader's XHR with the native shape: response getters on the prototype.
function fakeXHR(w, respond) {
  class XHR {
    open(method, url) { this.url = url; this._ready = 1; }
    setRequestHeader(k, v) { (this.sentHeaders ||= {})[k] = v; }
    send() { const r = respond(this.url); this.responseType = r.type || ''; this._body = r.body; this._ready = 4; }
  }
  Object.defineProperty(XHR.prototype, 'readyState', { configurable: true, get() { return this._ready || 0; } });
  Object.defineProperty(XHR.prototype, 'responseText', { configurable: true, get() { return typeof this._body === 'string' ? this._body : ''; } });
  Object.defineProperty(XHR.prototype, 'response', { configurable: true, get() { return this._body; } });
  w.XMLHttpRequest = XHR;
}
const load = (w, ...files) => files.forEach(f => w.eval(src(f)));

test('fetch: a hidden rating reaches the Reader as visible; other responses are passed through untouched', async () => {
  const { dom, w } = env(), seen = [];
  const list = json({ hits: [] }), pdf = new Response('%PDF', { headers: { 'content-type': 'application/pdf' } });
  w.fetch = async url => String(url).includes('/cases/123') ? json(hiddenCase(123, 2)) : String(url).includes('/cases/124') ? pdf : list;
  w.addEventListener('tipsx-whs:case', e => seen.push(e.detail.id));
  load(w, 'whs-ratings-core.js', 'whs-reveal.js');
  const body = await (await w.fetch(API + '/cases/123?lang=en&team=ORG')).json();
  assert.equal(body.rating.wsRatingVisibility, true);
  assert.equal(body.rating.wsRating, 2);
  assert.deepEqual(seen, ['123']);
  assert.equal(w.__tipsxWhs.hiddenCases.get('123'), 2);
  assert.equal(await w.fetch(API + '/cases?pageNumber=1'), list, 'the list response is the same object');
  assert.equal(await w.fetch(API + '/cases/124'), pdf, 'a non-JSON case response is the same object');
  dom.window.close();
});

test('XHR: text and JSON responses are revealed, list hits are shared once, and request headers are remembered', async () => {
  const { dom, w } = env(), lists = [];
  fakeXHR(w, url => /\/cases\/123/.test(url) ? { body: JSON.stringify(hiddenCase(123, 3)) }
    : /\/cases\/125/.test(url) ? { type: 'json', body: hiddenCase(125, 1) }
    : { body: JSON.stringify({ hits: [{ id: '1', modificationDate: '2026-11-20T00:00:00Z' }] }) });
  w.addEventListener('tipsx-whs:list', e => lists.push(e.detail.hits.length));
  load(w, 'whs-ratings-core.js', 'whs-reveal.js');
  const a = new w.XMLHttpRequest(); a.open('GET', API + '/cases/123?team=ORG'); a.setRequestHeader('sourceAppId', 'neo-reader'); a.send();
  assert.equal(JSON.parse(a.responseText).rating.wsRatingVisibility, true);
  assert.equal(a.responseText, a.responseText, 'read twice, same text');
  assert.equal(JSON.parse(a.response).rating.wsRating, 3, 'string response is patched like responseText');
  const b = new w.XMLHttpRequest(); b.open('GET', API + '/cases/125'); b.send();
  assert.equal(b.response.rating.wsRatingVisibility, true);
  const c = new w.XMLHttpRequest(); c.open('GET', API + '/cases?lang=en&team=ORG&pageNumber=1'); c.send();
  c.responseText; c.responseText; c.response;
  assert.deepEqual(lists, [1]);
  assert.equal(w.__tipsxWhs.listUrl, API + '/cases?lang=en&team=ORG&pageNumber=1');
  assert.equal(w.__tipsxWhs.headers.sourceAppId, 'neo-reader');
  dom.window.close();
});

test('the revealed rating is tagged "Hidden" on its own case only', async () => {
  const { dom, w } = env('/tips-reader/search/cases/123', '<div class="row"><p-rating></p-rating></div>');
  w.fetch = async () => json(hiddenCase(123, 4));
  load(w, 'whs-ratings-core.js', 'whs-reveal.js');
  await w.fetch(API + '/cases/123'); await tick(120);
  const t = w.document.querySelector('p-rating + .trr-hidden-tag');
  assert(t, 'tag next to the stars');
  assert.equal(t.textContent, 'Hidden');
  assert.match(t.title, /4\/5/);
  w.history.pushState({}, '', '/tips-reader/search/cases/999');
  w.document.body.append(w.document.createElement('div')); await tick(120);
  assert.equal(w.document.querySelector('.trr-hidden-tag'), null, 'removed on a case that was not hidden');
  dom.window.close();
});

function panelEnv(extra = '') {
  const e = env('/tips-reader/search/cases', `<div class="content-filter">${extra}</div>`), w = e.w, calls = [];
  w.localStorage.setItem('trr.meta.v1', JSON.stringify({ hwm: '2026-11-10T00:00:00.000Z' }));
  w.localStorage.setItem('trr.log.v1', JSON.stringify({ 100: { r: 3, d: '2026-11-05T00:00:00Z', n: 'Tester, Alex', m: '2026-11-05T00:00:00Z' } }));
  w.fetch = async url => {
    url = String(url); calls.push(url);
    if (url.includes('/currentuser')) return json({ uid: 'u1', firstName: 'Alex', lastName: 'Tester', workingOrg: { id: 'ORG' } });
    if (/\/cases\?/.test(url)) return json({ totalHits: 3, hits: [
      { id: '201', modificationDate: '2026-11-20T00:00:00.000Z', exitDate: '2026-11-19T00:00:00.000Z', creator: 'Tester, Alex' },
      { id: '202', modificationDate: '2026-11-15T00:00:00.000Z', creator: 'Sample, Sam' },
      { id: '100', modificationDate: '2026-11-01T00:00:00.000Z', creator: 'Tester, Alex' }] });
    if (url.includes('/cases/201')) return json({ rating: { wsRating: 5, wsRatingVisibility: false } });
    if (url.includes('/cases/202')) return json({ rating: { wsRating: 6, wsRatingVisibility: true } });
    throw new Error('Unexpected request ' + url);
  };
  load(w, 'whs-ratings-core.js', 'whs-reveal.js', 'whs-ratings.js');
  w.TipsWhsPanel.ensurePanel(); // jsdom may not fire DOMContentLoaded for scripts evaluated after parsing
  return { ...e, calls };
}

test('the panel checks only cases changed since the last check and shows averages for the signed-in opener', async () => {
  const { dom, w, calls } = panelEnv(), P = w.TipsWhsPanel;
  const panel = w.document.querySelector('.content-filter > .trr-st-panel[data-tipsx]');
  assert(panel, 'panel in the filter column');
  await P.check();
  const details = calls.filter(u => /\/cases\/\d+/.test(u));
  assert.deepEqual(details.map(u => u.match(/\/cases\/(\d+)/)[1]).sort(), ['201', '202'], 'case 100 is below the mark and already logged');
  assert(details.every(u => /[?&]uid=u1(&|$)/.test(u) && /[?&]team=ORG(&|$)/.test(u)));
  const log = JSON.parse(w.localStorage.getItem('trr.log.v1'));
  assert.deepEqual(log['201'], { r: 5, d: '2026-11-19T00:00:00.000Z', n: 'Tester, Alex', m: '2026-11-20T00:00:00.000Z' });
  assert.equal(log['202'], undefined, '6 means "no rating" and is not logged');
  assert.equal(JSON.parse(w.localStorage.getItem('trr.meta.v1')).hwm, '2026-11-20T00:00:00.000Z');
  assert.match(panel.textContent, /All time\s*4\.00\s*\(2\)/);
  assert.match(panel.querySelector('select').textContent, /Alex Tester \(me\)/);
  assert.match(panel.querySelector('.trr-st-foot').textContent, /2 rated cases saved/);
  panel.querySelector('[data-trr="view"][data-v="team"]').click();
  assert.match(panel.textContent, /Alex Tester\s*4\.00\s*\(2\)/);
  dom.window.close();
});

test('a second check with nothing new reads one list page and no cases', async () => {
  const { dom, w, calls } = panelEnv(), P = w.TipsWhsPanel;
  await P.check(); calls.length = 0;
  await P.check();
  assert.equal(calls.filter(u => /\/cases\?/.test(u)).length, 1);
  assert.equal(calls.filter(u => /\/cases\/\d+/.test(u)).length, 0, 'case 201 is logged at its current modification date');
  dom.window.close();
});

test('with the standalone ratings extension still active, its panel is used and no checks run', async () => {
  const { dom, w, calls } = panelEnv('<div class="trr-st-panel">standalone</div>'), P = w.TipsWhsPanel;
  P.ensurePanel();
  assert.equal(w.document.querySelectorAll('.trr-st-panel').length, 1);
  assert.equal(P.state.standby, true);
  calls.length = 0; await P.check();
  assert.equal(calls.length, 0);
  dom.window.close();
});

test('manifest loads the WhS scripts in every Reader frame, before the Case Inspector observer wraps fetch', () => {
  const m = JSON.parse(src('manifest.json'));
  const i = m.content_scripts.findIndex(s => s.js.includes('whs-reveal.js'));
  const probe = m.content_scripts.findIndex(s => s.js.includes('case-inspector-probe.js'));
  const g = m.content_scripts[i];
  assert(i >= 0 && i < probe);
  assert.deepEqual(g.js, ['whs-ratings-core.js', 'whs-reveal.js', 'whs-ratings.js']);
  assert.deepEqual(g.css, ['whs-ratings.css']);
  assert.equal(g.world, 'MAIN'); assert.equal(g.run_at, 'document_start'); assert.equal(g.all_frames, true);
  for (const f of [...g.js, ...g.css]) assert(fs.existsSync(path.join(__dirname, '..', f)), f);
});

(async () => {
  for (const [name, fn] of tests) { try { await fn(); console.log('PASS ' + name); } catch (err) { console.error('FAIL ' + name + ': ' + err.stack); process.exitCode = 1; } }
  process.exit();
})();

// Case numbers in the TIPS Cases list and the open case header. Synthetic page and data only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const src = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const tick = (ms = 250) => new Promise(r => setTimeout(r, ms));
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

const LIST_HTML = `<div class="cases"><div class="head"><span>Status</span><span>Case title</span><span>Case number</span><span>FIN/VIN</span><span>Creation date</span><span>Completion date</span></div>
  <div class="new"><span>Create new case</span></div>
  <div class="rows">
    <div class="row"><div>Closed</div><div>Symptom: The Pre-Safe Plus Inop light comes on the dashboar...</div><div></div><div>W1K2060471RXXXXXX</div><div>9/30/24</div><div>10/23/24</div></div>
    <div class="row"><div>Open</div><div>Engine rough idle after cold start</div><div> </div><div>W1N1671191AXXXXXX</div><div>1/2/25</div><div></div></div>
  </div></div>`;
function env(url, body) {
  const dom = new JSDOM('<!doctype html><body>' + body + '</body>', { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.postMessage = data => queueMicrotask(() => { if (w.location) w.dispatchEvent(new w.MessageEvent('message', { data, source: w, origin: w.location.origin })); });
  w.eval(src('case-numbers.js'));
  return { dom, w, doc: w.document };
}
const send = (w, record) => w.postMessage({ type: 'tipsx-case-data', kind: 'record', record });
const rec = (id, url, value) => ({ id, route: '/tips-reader/search/cases', url, method: 'POST', status: 200, started: '', duration: 1, request: { state: 'empty' }, response: { state: 'json', value } });
const LIST = { totalHits: 2, hits: [
  { id: 246094367, wsTitle: 'Symptom: The Pre-Safe Plus Inop light comes on the dashboard when driving', vehicle: { vin: 'W1K2060471R123456' }, caseNumber: null },
  { id: '246100001', wsTitle: 'Engine rough idle after cold start', vehicle: { fin: 'W1N1671191A654321' } }] };

test('fills the empty Case number cells from the list TIPS returned', async () => {
  const { dom, w, doc } = env('https://xentry.mercedes-benz.com/tips-reader/search/cases', LIST_HTML);
  send(w, rec(1, 'https://xentry.mercedes-benz.com/tips/case-service/api/v1/cases/search', LIST)); await tick();
  const rows = doc.querySelectorAll('.row');
  assert.equal(rows[0].children[2].textContent.trim(), '246094367');
  assert.equal(rows[1].children[2].textContent.trim(), '246100001');
  assert.equal(doc.querySelector('.new').textContent.trim(), 'Create new case');
  dom.window.close();
});
test('matches by title and VIN when the rows are in a different order', async () => {
  const { dom, w, doc } = env('https://xentry.mercedes-benz.com/tips-reader/search/cases', LIST_HTML);
  send(w, rec(1, 'https://xentry.mercedes-benz.com/tips/case-service/api/v1/cases/search', { hits: [LIST.hits[1], LIST.hits[0], { id: 246100002, wsTitle: 'Other case', vin: 'W1K0000000X000000' }] })); await tick();
  const rows = doc.querySelectorAll('.row');
  assert.equal(rows[0].children[2].textContent.trim(), '246094367');
  assert.equal(rows[1].children[2].textContent.trim(), '246100001');
  dom.window.close();
});
test('rows added later (paging, new search) are filled too, and a number TIPS shows is left alone', async () => {
  const { dom, w, doc } = env('https://xentry.mercedes-benz.com/tips-reader/search/cases', LIST_HTML);
  doc.querySelectorAll('.row')[1].children[2].textContent = '999999999';
  send(w, rec(1, 'https://xentry.mercedes-benz.com/tips/case-service/api/v1/cases/search', LIST)); await tick();
  assert.equal(doc.querySelectorAll('.row')[1].children[2].textContent, '999999999');
  const r = doc.createElement('div'); r.className = 'row';
  r.innerHTML = '<div>Open</div><div>Brake noise</div><div></div><div>W1KAAAAAAAAXXXXXX</div><div></div><div></div>';
  doc.querySelector('.rows').appendChild(r);
  send(w, rec(2, 'https://xentry.mercedes-benz.com/tips/case-service/api/v1/cases/search', { hits: [{ id: 246200000, wsTitle: 'Brake noise', vin: 'W1KAAAAAAAA111111' }] })); await tick();
  assert.equal(r.children[2].textContent.trim(), '246200000');
  dom.window.close();
});
test('TIPS card list layout (header ul, card grids, empty inner box)', async () => {
  const cell = t => `<xy-c-card-column><div><div><span><p>${t}</p></span></div></div></xy-c-card-column>`;
  const html = `<div class="case-table"><xy-c-card-table><div class="xy-c-card-table"><div><div><xy-c-table-header><div><div><ul>${['Status', 'Case title', 'Case number', 'FIN/VIN', 'Creation date', 'Completion date'].map(t => `<li><div><button><span>${t}</span></button></div></li>`).join('')}</ul></div></div></xy-c-table-header></div></div>
    <div><div><button><div><span>Create new case</span></div></button></div></div>
    <div><xy-c-card-list><div><div><div><xy-c-card-table-card><button><div><div><div class="xy-grid">${cell('Closed')}${cell('Symptom: The Pre-Safe Plus Inop light comes on the dashboar...')}<xy-c-card-column><div><div></div></div></xy-c-card-column>${cell('W1K2060471RXXXXXX')}${cell('9/30/24, 8:00 PM')}${cell('10/23/24, 6:00 PM')}</div></div></div></button></xy-c-card-table-card></div></div></div></xy-c-card-list></div></div></xy-c-card-table></div>`;
  const { dom, w, doc } = env('https://xentry.mercedes-benz.com/tips-reader/search/cases', html);
  send(w, rec(1, 'https://xentry.mercedes-benz.com/tips/case-service-anon/api/v1/cases/search?anonymized=true', { hits: [{ anonymized: true, id: '246094367', fin: 'W1K2060471RXXXXXX', wsTitle: 'Symptom: The Pre-Safe Plus Inop light comes on the dashboard.', whsTitle: '' }] })); await tick();
  const col = doc.querySelector('.xy-grid').children[2];
  assert.equal(col.textContent.trim(), '246094367');
  assert(col.querySelector('div > div > .tipsx-casenum'), 'inside the cell\'s own box');
  dom.window.close();
});
test('never writes page markup: only the digits, as text', async () => {
  const { dom, w, doc } = env('https://xentry.mercedes-benz.com/tips-reader/search/cases', LIST_HTML);
  send(w, rec(1, 'https://xentry.mercedes-benz.com/tips/case-service/api/v1/cases/search', { hits: [{ id: '<img src=x onerror=alert(1)>', wsTitle: 'Engine rough idle after cold start' }] })); await tick();
  assert.equal(doc.querySelector('img'), null);
  assert.equal(doc.querySelectorAll('.row')[1].children[2].textContent.trim(), '');
  dom.window.close();
});
test('open case: header shows the number from the address', async () => {
  const { dom, doc } = env('https://xentry.mercedes-benz.com/tips-reader/search/cases/246094367', '<neo-case-detail><div class="casedetail-id"><span>Case number</span><span></span></div><h2>Symptom: Pre-Safe</h2></neo-case-detail>');
  await tick();
  assert.equal(doc.querySelector('.casedetail-id span:nth-child(2)').textContent.trim(), '246094367');
  dom.window.close();
});
test('open case without the number in the address: header shows the case the Reader loaded', async () => {
  const { dom, w, doc } = env('https://xentry.mercedes-benz.com/tips-reader/search/cases/', '<neo-case-detail><header><div><div><h2>Case communication</h2></div></div></header><p>chat mentions 246094367</p></neo-case-detail>');
  send(w, rec(1, 'https://xentry.mercedes-benz.com/tips/case-service/api/v1/cases/246094367?lang=en', { id: 246094367, wsTitle: 'Symptom: Pre-Safe' })); await tick();
  const b = doc.querySelector('neo-case-detail .tipsx-casenum-head');
  assert(b, 'badge shown'); assert.equal(b.textContent, 'Case 246094367');
  assert.equal(b.previousElementSibling.tagName, 'H2');
  dom.window.close();
});
test('does nothing on topic pages', async () => {
  const { dom, w, doc } = env('https://xentry.mercedes-benz.com/tips-reader/search/topics/1/2', LIST_HTML);
  send(w, rec(1, 'https://xentry.mercedes-benz.com/tips/case-service/api/v1/cases/search', LIST)); await tick();
  assert.equal(doc.querySelector('.tipsx-casenum'), null);
  dom.window.close();
});

(async () => {
  for (const [name, fn] of tests) {
    try { await fn(); console.log('PASS ' + name); } catch (e) { console.log('FAIL ' + name + ': ' + (e && e.stack || e)); }
  }
})();

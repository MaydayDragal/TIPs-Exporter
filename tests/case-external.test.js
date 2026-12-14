// External cases: attachments and WhS rating shown like the Reader's own cases. Synthetic page and data only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const src = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const tick = (ms = 800) => new Promise(r => setTimeout(r, ms));
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

const bubble = (cls, label, date) => `<div _ngcontent-ng-c1="" class="${cls} xy-drop-shadow-sm xy-paragraph xy-p-1"><div _ngcontent-ng-c1="" style="display:flex"><span _ngcontent-ng-c1=""><strong _ngcontent-ng-c1="">${label}</strong></span><span _ngcontent-ng-c1="">${date}</span></div><div class="ql-editor">x</div></div><div class="xy-p-05"></div>`;
const EXT = `<neo-case-detail><header><h2>Case communication</h2></header><neo-case-chat><div class="xy-mb-2"><div><div _ngcontent-ng-c1="" class="casedetail-header"><div><span>External case, limited reading view</span></div></div><div class="xy-width-100 xy-pt-1"><pre>summary</pre></div></div>
  <div class="list">${bubble('speech-bubble-right', 'Case closed at WhS', '10/20/24')}${bubble('speech-bubble', 'Message workshop->WhS', '10/1/24')}</div></div></neo-case-chat></neo-case-detail>`;
const CASE = { id: 246094367, rating: { whsRating: 4, wsRating: 3, wsRatingVisibility: true }, complaint: 'secret text', caseinvolveds: [{ commonName: 'Jane Doe' }],
  attachments: [
    { id: 1, filename: 'report.pdf', creationDate: '2024-10-07T13:17:00Z', dataUrl: 'https://xentry.mercedes-benz.com/ats/public/attachment/v1/read?id=1&readKey=K', uploadedArea: 'WS', wsDescription: 'CUL N2/5' },
    { id: 2, filename: 'photo.jpg', creationDate: '2024-10-14T16:59:00Z', dataUrl: 'https://xentry.mercedes-benz.com/ats/public/attachment/v1/read?id=2&readKey=K', uploadedArea: 'WHS', whsDescription: 'from support' },
    { id: 3, filename: '<img src=x onerror=alert(1)>.pdf', creationDate: 'bad', dataUrl: 'javascript:alert(1)', uploadedArea: 'WS', wsDescription: '<b>bold</b>' }] };
function env(url, body, respond) {
  const dom = new JSDOM('<!doctype html><body>' + body + '</body>', { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window, calls = [];
  w.postMessage = data => queueMicrotask(() => { if (w.location) w.dispatchEvent(new w.MessageEvent('message', { data, source: w, origin: w.location.origin })); });
  w.fetch = async (u, o) => { calls.push({ u: String(u), o }); const r = respond ? respond(String(u)) : { status: 200, body: CASE }; return { status: r.status, json: async () => r.body }; };
  w.eval(src('case-external.js'));
  return { dom, w, doc: w.document, calls };
}
const sendCase = (w, id, query = 'lang=en&area=WS&uid=U1&currentOutlet=O1') => w.postMessage({ type: 'tipsx-case-data', kind: 'record', record: { url: `https://xentry.mercedes-benz.com/tips/case-service/api/v1/cases/${id}?${query}`, method: 'GET', status: 200, response: { state: 'json', value: {} } } });

test('rating and attachments appear on an external case, styled like the Reader\'s own', async () => {
  const { dom, doc, calls } = env('https://xentry.mercedes-benz.com/tips-reader/search/cases/246094367', EXT);
  await tick();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].u, 'https://xentry.mercedes-benz.com/tips/case-service/api/v1/cases/246094367?lang=en', 'the plain case address');
  assert.equal(calls[0].o.credentials, 'include');
  const rating = doc.querySelector('.tipsx-ext-rating');
  assert(rating, 'rating shown'); assert.equal(rating.querySelector('b').textContent, 'Rating from workshop support (WhS):');
  assert.equal(rating.querySelectorAll('.pi-star-fill').length, 3); assert.equal(rating.querySelectorAll('.pi-star').length, 2);
  assert(rating.hasAttribute('_ngcontent-ng-c1'), 'uses the Reader\'s style scope');
  const atts = [...doc.querySelectorAll('.tipsx-ext-att')];
  assert.equal(atts.length, 3);
  assert.equal(atts[0].querySelector('strong').textContent, 'New attachment (photo.jpg)', 'newest first');
  assert(atts[0].classList.contains('speech-bubble'), 'support upload on the left');
  assert(atts[0].querySelector('img.bigpic'), 'image preview');
  assert.equal(atts[0].querySelector('.ql-editor').textContent, 'from support');
  assert(atts.find(b => /report\.pdf/.test(b.textContent)).classList.contains('speech-bubble-right'), 'workshop upload on the right');
  assert(atts.find(b => /report\.pdf/.test(b.textContent)).querySelector('.xy-i-pdf'));
  // in date order among the Reader's own entries (newest first): 10/20 > photo 10/14 > report 10/7 > 10/1
  const order = [...doc.querySelectorAll('.list > .speech-bubble, .list > .speech-bubble-right')].map(b => b.querySelector('strong').textContent);
  assert(order.indexOf('New attachment (report.pdf)') < order.indexOf('Message workshop->WhS'));
  assert(order.indexOf('New attachment (photo.jpg)') > order.indexOf('Case closed at WhS'));
  dom.window.close();
});
test('untrusted values stay text; links only to the XENTRY attachment service', async () => {
  const { dom, doc } = env('https://xentry.mercedes-benz.com/tips-reader/search/cases/246094367', EXT);
  await tick();
  assert.equal(doc.querySelectorAll('img[src="x"]').length, 0);
  assert.equal(doc.querySelector('.tipsx-ext-att b'), null);
  for (const a of doc.querySelectorAll('.tipsx-ext a[href]')) assert(a.href.startsWith('https://xentry.mercedes-benz.com/ats/'), a.href);
  assert(!doc.body.textContent.includes('Jane Doe') && !doc.body.textContent.includes('secret text'), 'nothing else from the case is shown');
  dom.window.close();
});
test('opened from the list (no number in the address): uses the case the Reader loaded', async () => {
  const { dom, w, doc, calls } = env('https://xentry.mercedes-benz.com/tips-reader/search/cases/', EXT);
  sendCase(w, '246094367'); await tick();
  assert.equal(calls.length, 1); assert.match(calls[0].u, /cases\/246094367\?lang=en$/);
  assert.equal(doc.querySelectorAll('.tipsx-ext-att').length, 3);
  dom.window.close();
});
test('the Reader re-drawing its chat gets the entries back, without asking TIPS again', async () => {
  const { dom, doc, calls } = env('https://xentry.mercedes-benz.com/tips-reader/search/cases/246094367', EXT);
  await tick();
  doc.querySelectorAll('.tipsx-ext').forEach(x => x.remove()); await tick();
  assert.equal(doc.querySelectorAll('.tipsx-ext-att').length, 3);
  assert.equal(doc.querySelectorAll('.tipsx-ext-rating').length, 1);
  assert.equal(calls.length, 1);
  dom.window.close();
});
test('the Reader\'s own cases are left alone (no request)', async () => {
  const own = '<neo-case-detail><neo-case-chat><div><div class="casedetail-header"><div class="casedetail-vehicle"><span>Vehicle</span></div><div class="casedetail-id"><span>Case number</span><span>247036239</span></div></div></div></neo-case-chat></neo-case-detail>';
  const { dom, doc, calls } = env('https://xentry.mercedes-benz.com/tips-reader/search/cases/247036239', own);
  await tick();
  assert.equal(calls.length, 0); assert.equal(doc.querySelector('.tipsx-ext'), null);
  dom.window.close();
});
test('TIPS refusing the request: nothing shown, no retry loop', async () => {
  const { dom, doc, calls } = env('https://xentry.mercedes-benz.com/tips-reader/search/cases/246094367', EXT, () => ({ status: 500, body: null }));
  await tick(); await tick();
  assert.equal(calls.length, 1); assert.equal(doc.querySelector('.tipsx-ext'), null);
  dom.window.close();
});

(async () => {
  for (const [name, fn] of tests) {
    try { await fn(); console.log('PASS ' + name); } catch (e) { console.log('FAIL ' + name + ': ' + (e && e.stack || e)); }
  }
})();

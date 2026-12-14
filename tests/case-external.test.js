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
// What the Reader itself loaded for the case (the anonymized view): rating and history with real times.
const HISTORY = [
  { type: 100, creationDate: '2024-10-07T13:13:00Z' }, { type: 101, creationDate: '2024-10-07T13:19:00Z' },
  { type: 200, creationDate: '2024-10-08T20:01:00Z' }, { type: 107, creationDate: '2024-10-20T10:00:00Z' }];
const sendReader = (w, id, value = { id: Number(id), anonymized: true, attachments: [], rating: { wsRating: 3, whsRating: 4 }, history: { messages: HISTORY } }) =>
  w.postMessage({ type: 'tipsx-case-data', kind: 'record', record: { url: `https://xentry.mercedes-benz.com/tips/case-service/api/v1/cases/${id}?lang=en&area=WS&uid=U1&currentOutlet=O1`, method: 'GET', status: 200, response: { state: 'json', value } } });
const LIST = `${bubble('speech-bubble-right', 'Feedback, Workshop->WhS', '10/1/24')}${bubble('speech-bubble', 'Message workshop->WhS', '10/1/24')}`;
const PAGE = EXT.replace(/<div class="list">[\s\S]*$/, `<div class="list">${LIST}</div></div></neo-case-chat></neo-case-detail>`);
const click = async doc => { doc.querySelector('.tipsx-ext-load').click(); await tick(); };

test('rating shows from what the Reader loaded, with no request of its own', async () => {
  const { dom, w, doc, calls } = env('https://xentry.mercedes-benz.com/tips-reader/search/cases/246094367', PAGE);
  sendReader(w, '246094367'); await tick();
  assert.equal(calls.length, 0, 'no request until the button is clicked');
  const rating = doc.querySelector('.tipsx-ext-rating');
  assert(rating, 'rating shown'); assert.equal(rating.querySelector('b').textContent, 'Rating from workshop support (WhS):');
  assert.equal(rating.querySelectorAll('.pi-star-fill').length, 3); assert.equal(rating.querySelectorAll('.pi-star').length, 2);
  assert(rating.hasAttribute('_ngcontent-ng-c1'), 'uses the Reader\'s style scope');
  assert.equal(doc.querySelector('.tipsx-ext-load').textContent, 'Load attachments');
  assert.equal(doc.querySelector('.tipsx-ext-att'), null);
  dom.window.close();
});
test('Load attachments: one request, entries placed at their real time among the Reader\'s entries', async () => {
  const { dom, w, doc, calls } = env('https://xentry.mercedes-benz.com/tips-reader/search/cases/246094367', PAGE);
  sendReader(w, '246094367'); await tick();
  await click(doc);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].u, 'https://xentry.mercedes-benz.com/tips/case-service/api/v1/cases/246094367?lang=en', 'the plain case address');
  assert.equal(calls[0].o.credentials, 'include');
  // shown entries newest first: Feedback (10/20), Message (10/7 13:19); photo 10/14 between them, report 10/7 13:17 below
  const order = [...doc.querySelectorAll('.list > .speech-bubble, .list > .speech-bubble-right')].map(b => b.querySelector('strong').textContent);
  assert.deepEqual(order.slice(0, 3), ['Feedback, Workshop->WhS', 'New attachment (photo.jpg)', 'Message workshop->WhS'], order.join(' | '));
  assert(order.indexOf('New attachment (report.pdf)') > order.indexOf('Message workshop->WhS'), order.join(' | '));
  const photo = [...doc.querySelectorAll('.tipsx-ext-att')].find(b => /photo/.test(b.textContent));
  assert(photo.classList.contains('speech-bubble'), 'support upload on the left'); assert(photo.querySelector('img.bigpic'));
  assert.equal(photo.querySelector('.ql-editor').textContent, 'from support');
  const report = [...doc.querySelectorAll('.tipsx-ext-att')].find(b => /report\.pdf/.test(b.textContent));
  assert(report.classList.contains('speech-bubble-right')); assert(report.querySelector('.xy-i-pdf'));
  assert.match(doc.querySelector('.tipsx-ext-files').textContent, /3 attachments shown/);
  assert.equal(doc.querySelector('.tipsx-ext-load'), null, 'button gone once loaded');
  dom.window.close();
});
test('untrusted values stay text; links only to the XENTRY attachment service; nothing else shown', async () => {
  const { dom, w, doc } = env('https://xentry.mercedes-benz.com/tips-reader/search/cases/246094367', PAGE);
  sendReader(w, '246094367'); await tick(); await click(doc);
  assert.equal(doc.querySelectorAll('img[src="x"]').length, 0);
  assert.equal(doc.querySelector('.tipsx-ext-att b'), null);
  for (const a of doc.querySelectorAll('.tipsx-ext a[href]')) assert(a.href.startsWith('https://xentry.mercedes-benz.com/ats/'), a.href);
  assert(!doc.body.textContent.includes('Jane Doe') && !doc.body.textContent.includes('secret text'));
  dom.window.close();
});
test('opened from the list (no number in the address); reopening the case does not ask TIPS again', async () => {
  const { dom, w, doc, calls } = env('https://xentry.mercedes-benz.com/tips-reader/search/cases/', PAGE);
  sendReader(w, '246094367'); await tick(); await click(doc);
  assert.match(calls[0].u, /cases\/246094367\?lang=en$/);
  assert.equal(doc.querySelectorAll('.tipsx-ext-att').length, 3);
  doc.querySelectorAll('.tipsx-ext, .tipsx-ext-gap').forEach(x => x.remove()); sendReader(w, '246094367'); await tick();
  assert.equal(doc.querySelectorAll('.tipsx-ext-att').length, 3, 'shown again from the earlier answer');
  assert.equal(calls.length, 1);
  dom.window.close();
});
test('without matching history times the attachments still show, after the Reader\'s entries', async () => {
  const { dom, w, doc } = env('https://xentry.mercedes-benz.com/tips-reader/search/cases/246094367', PAGE);
  sendReader(w, '246094367', { id: 246094367, rating: null, history: { messages: [] } }); await tick(); await click(doc);
  const order = [...doc.querySelectorAll('.list > .speech-bubble, .list > .speech-bubble-right')].map(b => b.querySelector('strong').textContent);
  assert.deepEqual(order.slice(0, 2), ['Feedback, Workshop->WhS', 'Message workshop->WhS']);
  assert.equal(order.length, 5); assert.equal(doc.querySelector('.tipsx-ext-rating'), null);
  dom.window.close();
});
test('the Reader\'s own cases are left alone', async () => {
  const own = '<neo-case-detail><neo-case-chat><div><div class="casedetail-header"><div class="casedetail-vehicle"><span>Vehicle</span></div><div class="casedetail-id"><span>Case number</span><span>247036239</span></div></div></div></neo-case-chat></neo-case-detail>';
  const { dom, w, doc, calls } = env('https://xentry.mercedes-benz.com/tips-reader/search/cases/247036239', own);
  sendReader(w, '247036239'); await tick();
  assert.equal(calls.length, 0); assert.equal(doc.querySelector('.tipsx-ext'), null);
  dom.window.close();
});
test('TIPS refusing the request: message and Try again, no retry loop', async () => {
  const { dom, w, doc, calls } = env('https://xentry.mercedes-benz.com/tips-reader/search/cases/246094367', PAGE, () => ({ status: 500, body: null }));
  sendReader(w, '246094367'); await tick(); await click(doc); await tick();
  assert.equal(calls.length, 1); assert.equal(doc.querySelector('.tipsx-ext-att'), null);
  assert.match(doc.querySelector('.tipsx-ext-files').textContent, /could not be loaded: TIPS answered 500/);
  assert.equal(doc.querySelector('.tipsx-ext-load').textContent, 'Try again');
  dom.window.close();
});

const TOOLBAR = '<header><div><div class="xy-d-flex xy-flex-column"><h2>Case communication</h2></div><div class="xy-d-flex"><xy-c-spinner><div><button _ngcontent-ng-c9="" class="xy-i-info"></button></div></xy-c-spinner><xy-c-spinner><div><button class="xy-i-close"></button></div></xy-c-spinner></div></div></header>';
test('print: a print button in the dialog toolbar, printing the case as shown with real times', async () => {
  const page = PAGE.replace('<header><h2>Case communication</h2></header>', TOOLBAR);
  const { dom, w, doc } = env('https://xentry.mercedes-benz.com/tips-reader/search/cases/246094367', page);
  sendReader(w, '246094367'); await tick(); await click(doc);
  const b = doc.querySelector('header .tipsx-ext-print');
  assert(b, 'print button shown'); assert(b.classList.contains('xy-i-print')); assert(b.hasAttribute('_ngcontent-ng-c9'));
  assert.equal(b.closest('.xy-d-flex').firstElementChild, b.parentElement, 'first in the toolbar, like TIPS');
  const html = w.TipsCaseExternal.printHtml(doc.querySelector('neo-case-detail'), '246094367');
  assert.match(html, /<h1>Case 246094367<\/h1>/);
  assert.match(html, /★★★☆☆ \(3 of 5\)/);
  assert.match(html, /3 attachments, listed in the case communication/);
  assert.match(html, /<pre>summary<\/pre>/);
  assert(html.indexOf('Feedback, Workshop-&gt;WhS') < html.indexOf('New attachment (photo.jpg)'));
  assert.match(html, /10\/20\/24, \d+:00 [AP]M/, 'real time of the Feedback entry, not the 10\/1\/24 the view prints');
  assert(!/<img src=x/.test(html) && html.includes('&lt;img src=x onerror=alert(1)&gt;'), 'escaped');
  for (const m of html.matchAll(/<img src="([^"]*)"/g)) assert(m[1].startsWith('https://xentry.mercedes-benz.com/ats/'));
  // clicking prints through a hidden frame
  b.click();
  const frame = doc.querySelector('iframe'); assert(frame, 'print frame');
  dom.window.close();
});
test('print: no button and nothing left over on the Reader\'s own cases', async () => {
  const page = PAGE.replace('<header><h2>Case communication</h2></header>', TOOLBAR);
  const { dom, w, doc } = env('https://xentry.mercedes-benz.com/tips-reader/search/cases/246094367', page);
  sendReader(w, '246094367'); await tick();
  assert(doc.querySelector('.tipsx-ext-print'));
  // the Reader reuses the dialog for one of its own cases
  doc.querySelector('.casedetail-header').innerHTML = '<div class="casedetail-vehicle"><span>Vehicle</span></div>'; await tick();
  assert.equal(doc.querySelector('.tipsx-ext-print'), null);
  assert.equal(doc.querySelector('.tipsx-ext'), null);
  dom.window.close();
});

const OWN = `<neo-case-detail><header><div><div class="xy-d-flex xy-flex-column"><h2>Case communication</h2></div><div class="xy-d-flex"><xy-c-spinner><div><button class="xy-i-star"></button></div></xy-c-spinner><xy-c-spinner><div><button class="xy-i-print xy-i-md"></button></div></xy-c-spinner><xy-c-spinner><div><button class="xy-i-close"></button></div></xy-c-spinner></div></div></header>
  <neo-case-chat><div class="xy-mb-2"><div><div class="casedetail-header"><div class="casedetail-vehicle"><span>Vehicle</span><span>W1KTEST0000000001</span><span></span></div><div class="casedetail-id"><span>Case number</span><span>247027606</span><span></span></div><div class="casedetail-moddate"><span>Status (last modified)</span><span>12/8/26, 3:47 PM</span></div></div>
  <div class="xy-width-100 xy-pt-1"><label>(AI) summary</label><pre>sum</pre></div>
  <div class="xy-input-group xy-d-flex"><b>Your rating from workshop support (WhS):</b><div><p-rating><div class="p-rating-option p-rating-option-active"></div><div class="p-rating-option p-rating-option-active"></div><div class="p-rating-option p-rating-option-active"></div><div class="p-rating-option"></div><div class="p-rating-option"></div></p-rating></div></div></div>
  <div class="list"><div class="speech-bubble-right"><div style="display:flex"><span><strong>Notification WhS -&gt; workshop</strong> - (unknown) &gt;&gt; D7TEST (Test, Person)</span><span>12/14/26, 2:00 PM</span></div><div class="ql-editor"><p>Hi James,</p><p><br></p><p>Thanks for creating <strong>this</strong> case.</p><p><br></p><p>Best regards,</p><p>Timothy</p><p><a href="javascript:alert(1)">link</a><img src=x onerror="alert(1)"><script>alert(1)</script></p><ul><li>one</li></ul></div></div><div class="xy-p-05"></div>
  <div class="speech-bubble-right"><div style="display:flex"><span><strong>New attachment (pic.jpg)</strong></span><span><strong><tn-attachment-preview><div><img class="bigpic" src="https://xentry.mercedes-benz.com/ats/public/attachment/v1/read?id=9"></div></tn-attachment-preview></strong></span><span>12/8/26, 12:48 PM</span></div><div class="ql-editor">CUL</div></div></div></div></neo-case-chat></neo-case-detail>`;
test('print on the Reader\'s own cases: its print button prints the same page, with the text formatted as in the case', async () => {
  const { dom, w, doc } = env('https://xentry.mercedes-benz.com/tips-reader/search/cases/', OWN);
  await tick();
  assert.equal(doc.querySelector('.tipsx-ext-print'), null, 'no extra button: TIPS has its own');
  const html = w.TipsCaseExternal.printHtml(doc.querySelector('neo-case-detail'), '247027606');
  assert(!/External case/.test(html));
  for (const r of [/<td>Vehicle<\/td><td>W1KTEST0000000001<\/td>/, /<td>Case number<\/td><td>247027606<\/td>/, /<td>Status \(last modified\)<\/td><td>12\/8\/26, 3:47 PM<\/td>/,
    /<td>Your rating from workshop support \(WhS\)<\/td><td>★★★☆☆ \(3 of 5\)<\/td>/, /1 attachment, listed/, /<pre>sum<\/pre>/]) assert.match(html, r);
  assert.match(html, /<b>Notification WhS -&gt; workshop<\/b> - \(unknown\) &gt;&gt; D7TEST \(Test, Person\)<span>12\/14\/26, 2:00 PM<\/span>/);
  assert(html.includes('<div class="eb"><p>Hi James,</p><p><br></p><p>Thanks for creating <strong>this</strong> case.</p><p><br></p><p>Best regards,</p><p>Timothy</p><p>link</p><ul><li>one</li></ul></div>'), 'paragraphs, blank lines and bold kept; links, images and scripts dropped');
  assert.match(html, /<img src="https:\/\/xentry\.mercedes-benz\.com\/ats\/public\/attachment\/v1\/read\?id=9"/);
  assert(html.indexOf('Notification WhS') < html.indexOf('New attachment (pic.jpg)'), 'same order as shown');
  // TIPS's own print button is taken over; Shift+click leaves it to TIPS
  let tips = 0; const nb = doc.querySelector('button.xy-i-print'); nb.addEventListener('click', () => tips++);
  nb.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true }));
  assert.equal(tips, 1); assert.equal(doc.querySelector('iframe'), null);
  nb.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.equal(tips, 1, 'TIPS\'s own print not run'); assert(doc.querySelector('iframe'), 'printed through our frame');
  dom.window.close();
});

(async () => {
  for (const [name, fn] of tests) {
    try { await fn(); console.log('PASS ' + name); } catch (e) { console.log('FAIL ' + name + ': ' + (e && e.stack || e)); }
  }
})();

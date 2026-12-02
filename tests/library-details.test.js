// LI Library layout: the details file LI…_vN.json (the version's TIPS topic data) is saved beside the newest PDF by a
// library sync, and a library folder whose newest version lacks it is caught up with one small request and nothing else.
// Runs under `npm test` (jsdom) and in headless Chrome (tests\browser\run-in-chrome.ps1).
const assert = require('node:assert/strict');
const { LI, TOPIC, pdf, until, connected, content } = require('./helpers/documents-env');
const OLD = 'Older versions';
async function test(name, fn) { try { await fn(); console.log('PASS ' + name); } catch (e) { console.log('FAIL ' + name + ': ' + e.stack); process.exitCode = 1; } }
async function update(c, e) {
  e.messages.length = 0; c.$('doc_update').click();
  await until(() => e.messages.some(m => m.action === 'end'), 'folder update');
  await until(() => !c.$('doc_update').disabled, 'update idle');
}
const has = async (d, path) => { try { await d.read(path); return true; } catch (_) { return false; } };
const detailsOf = async (d, path) => JSON.parse(await d.read(path));
// A library document as LI Organizer leaves it: v5 on top, v1–v4 under Older versions, the attachment saved.
async function library() {
  const e = await connected({ olderFolder: OLD }), folder = await (await e.d.getDirectoryHandle('Batch 001')).getDirectoryHandle(TOPIC.split('/')[1]);
  for (let v = 1; v <= 4; v++) { await e.d.put(`${TOPIC}/${OLD}/${LI}_v${v}.pdf`, pdf(v)); await folder.removeEntry(`${LI}_v${v}.pdf`); }
  await e.d.put(`${TOPIC}/${LI}_v5.pdf`, pdf(5));
  return e;
}
(async () => {
  await test('a library folder whose newest version has no details file gets it with one request and no downloads', async () => {
    const e = await library(), c = await content(e);
    try {
      await e.d.put(`${TOPIC}/${OLD}/${LI}_v1.json`, '{"version":1}');      // an older version's details file does not count
      e.d.state.writes.length = 0;
      await update(c, e);
      assert.deepEqual(c.requests.map(u => u.replace(/\?.*/, '')), ['/tips/topic-service/api/v1/topics/101/5'], 'only the topic data of v5: no PDF, attachment or earlier-version request');
      assert.deepEqual(e.d.state.writes, [`${LI}_v5.json`]);
      const saved = await detailsOf(e.d, `${TOPIC}/${LI}_v5.json`);
      assert.equal(saved.version, 5); assert.equal(saved.attachments[0].filename, 'photo.jpg');   // the topic data exactly as TIPS sent it
      assert.equal(await e.d.read(`${TOPIC}/${OLD}/${LI}_v1.json`), '{"version":1}');
      assert.equal(await e.d.read(`${TOPIC}/${LI}_v5.pdf`), pdf(5));
      assert.match(c.$('doc_status').textContent, /1 details file\(s\) \(\.json\) saved/);
      c.requests.length = 0; e.d.state.writes.length = 0;
      await update(c, e);
      assert.deepEqual(c.requests, [], 'once it is there, the document is not requested again');
      assert.equal(e.d.state.writes.length, 0);
    } finally { c.close(); }
  });
  await test('a new version is saved with its details file on top; the previous PDF and details file move down', async () => {
    const e = await library(); await e.d.put(`${TOPIC}/${LI}_v5.json`, '{"version":5}');
    e.state.index[0].version = 6; const c = await content(e); c.active.version = 6;
    try {
      await update(c, e);
      assert(c.requests.some(u => u.includes('/file/topics/101/6?')), 'the new PDF is downloaded');
      assert.match(await e.d.read(`${TOPIC}/${LI}_v6.pdf`), /^%PDF-/);
      assert.equal((await detailsOf(e.d, `${TOPIC}/${LI}_v6.json`)).version, 6);
      assert.equal(await e.d.read(`${TOPIC}/${OLD}/${LI}_v5.json`), '{"version":5}');
      assert.equal(await has(e.d, `${TOPIC}/${LI}_v5.json`), false); assert.equal(await has(e.d, `${TOPIC}/${LI}_v5.pdf`), false);
      assert(await has(e.d, `${TOPIC}/${OLD}/${LI}_v5.pdf`));
    } finally { c.close(); }
  });
  await test('a details file already filed under Older versions is never replaced and asks for nothing', async () => {
    const e = await library(); await e.d.put(`${TOPIC}/${OLD}/${LI}_v5.json`, 'kept as it is');
    const c = await content(e);
    try {
      e.d.state.writes.length = 0;
      await update(c, e);
      assert.deepEqual(c.requests, []); assert.equal(e.d.state.writes.length, 0);
      assert.equal(await e.d.read(`${TOPIC}/${OLD}/${LI}_v5.json`), 'kept as it is');
      assert.equal(await has(e.d, `${TOPIC}/${LI}_v5.json`), false);
    } finally { c.close(); }
  });
  await test('when the new version\'s PDF cannot be saved, no details file is written for it', async () => {
    const e = await library(); e.state.index[0].version = 6;
    const c = await content(e, u => u.includes('/file/topics/101/6?') ? { ok: false, status: 404 } : null); c.active.version = 6;
    try {
      e.d.state.writes.length = 0;
      await update(c, e);
      assert.equal(await has(e.d, `${TOPIC}/${LI}_v6.json`), false); assert.equal(await has(e.d, `${TOPIC}/${LI}_v6.pdf`), false);
      assert(!e.d.state.writes.some(n => n.endsWith('.json')));
    } finally { c.close(); }
  });
  await test('an archive without the LI Library layout keeps PDFs and attachments only, as before', async () => {
    const e = await connected(), c = await content(e);
    try {
      await update(c, e);
      assert(await has(e.d, `${TOPIC}/${LI}_v5.pdf`));
      assert.equal(await has(e.d, `${TOPIC}/${LI}_v5.json`), false); assert(!e.d.state.writes.some(n => n.endsWith('.json')));
      c.requests.length = 0; await update(c, e); assert.deepEqual(c.requests, [], 'and is not selected again for a missing details file');
    } finally { c.close(); }
  });
})();

// WhS rating helpers (whs-ratings-core.js): revealing a hidden rating, the CSV mirror of the rating log, and the
// averages and team ranking the panel shows. Synthetic names and cases only. Runs in Node and in headless Chrome.
const assert = require('node:assert/strict');
const W = require('../whs-ratings-core.js');
async function test(name, fn) { try { await fn(); console.log('PASS ' + name); } catch (e) { console.log('FAIL ' + name + ': ' + e.stack); process.exitCode = 1; } }

(async () => {
  await test('a hidden rating is made visible in place; visible, missing and null ratings are left alone', () => {
    const hidden = { id: 1, rating: { wsRating: 4, wsRatingVisibility: false } };
    assert.equal(W.reveal(hidden), 4);
    assert.equal(hidden.rating.wsRatingVisibility, true);
    assert.equal(W.reveal(hidden), null, 'already visible');
    assert.equal(W.reveal({ rating: { wsRating: null, wsRatingVisibility: false } }), null);
    assert.equal(W.reveal({ rating: null }), null);
    assert.equal(W.reveal({}), null);
    assert.equal(W.reveal(null), null);
    assert.equal(W.reveal('text'), null);
  });

  await test('case-detail URLs are told apart from the case list', () => {
    assert.equal(W.caseIdOf('/tips/case-service/api/v1/cases/247017706?lang=en&team=X'), '247017706');
    assert.equal(W.caseIdOf('https://xentry.mercedes-benz.com/tips/case-service/api/v1/cases/12'), '12');
    assert.equal(W.caseIdOf('/tips/case-service/api/v1/cases?pageNumber=1'), null);
    assert.equal(W.caseIdOf('/tips/case-service/api/v1/cases/12/history'), null);
    assert(W.LIST_RE.test('/tips/case-service/api/v1/cases?pageNumber=1'));
    assert(!W.LIST_RE.test('/tips/case-service/api/v1/cases/12'));
  });

  await test('the rating log survives a CSV round trip, including commas and quotes in names', () => {
    const log = {
      101: { r: 5, d: '2026-11-02T10:00:00Z', n: 'Tester, Alex', m: '2026-11-02T11:00:00Z' },
      102: { r: 2, d: '2026-11-20T10:00:00Z', n: 'O"Brien, Sam' },
    };
    const text = W.toCSV(log);
    assert(text.startsWith('case_id,rating,date,opener,modified\r\n'));
    assert(text.indexOf('102,') < text.indexOf('101,'), 'newest first');
    assert(text.includes('"O""Brien, Sam"'));
    assert.deepEqual(W.parseCSV(text), log);
  });

  await test('reading a CSV keeps rated rows only and accepts LF line endings and a missing final newline', () => {
    const text = 'case_id,rating,date,opener,modified\n1,6,2026-01-01,"A, B",\n2,0,2026-01-01,"A, B",\n3,3,,"A, B",\n4,3,2026-01-01,"A, B",\n,4,2026-01-01,x,\n5,1,2026-02-01,"C, D",2026-02-02';
    assert.deepEqual(W.parseCSV(text), { 4: { r: 3, d: '2026-01-01', n: 'A, B' }, 5: { r: 1, d: '2026-02-01', n: 'C, D', m: '2026-02-02' } });
    assert.deepEqual(W.parseCSV(''), {});
  });

  await test('openers are grouped regardless of case and spacing, under their most common spelling', () => {
    const log = { 1: { r: 5, d: '2026-11-01', n: 'TESTER, ALEX' }, 2: { r: 3, d: '2026-11-02', n: 'Tester, Alex' }, 3: { r: 4, d: '2026-11-03', n: 'Tester,  Alex' }, 4: { r: 4, d: '2026-11-03', n: 'Tester, Alex' }, 5: { r: 2, d: '2026-11-04', n: '' } };
    const p = W.people(log);
    assert.deepEqual(Object.keys(p), ['TESTER,ALEX']);
    assert.deepEqual(p['TESTER,ALEX'], { display: 'Tester, Alex', count: 4 });
    assert.equal(W.shortName('TESTER, ALEX'), 'Alex Tester');
    assert.equal(W.shortName('Solo'), 'Solo');
  });

  await test('averages by period and by month', () => {
    const now = new Date(2026, 11, 15);
    const list = [{ r: 5, d: '2026-12-02T10:00:00Z' }, { r: 3, d: '2026-12-10T10:00:00Z' }, { r: 1, d: '2026-03-01T10:00:00Z' }, { r: 2, d: '2025-01-01T10:00:00Z' }];
    assert.deepEqual(W.agg(list, W.monthStart(now)), { avg: 4, n: 2 });
    assert.deepEqual(W.agg(list, W.monthsAgo(12, now)), { avg: 3, n: 3 });
    assert.deepEqual(W.agg(list, null), { avg: 2.75, n: 4 });
    assert.deepEqual(W.agg([], null), { avg: null, n: 0 });
    assert.deepEqual(W.byMonth(list).map(m => [m.k, m.n, m.avg]), [['2026-12', 2, 4], ['2026-03', 1, 1], ['2025-01', 1, 2]]);
  });

  await test('team ranking puts openers with at least three rated cases first, best average first', () => {
    const log = {}; let id = 0;
    const add = (n, ...rs) => rs.forEach(r => { log[++id] = { r, d: '2026-11-01', n }; });
    add('Few, Perfect', 5, 5);
    add('Good, Gina', 4, 4, 5);
    add('Fair, Finn', 3, 3, 3, 3);
    add('Good, Gail', 4, 5, 4, 4); // 4.25, just below Gina's 4.33
    log[++id] = { r: 6, d: '2026-11-01', n: 'Unrated, Uma' };
    const order = W.ranking(log, null).map(x => x.k);
    assert.deepEqual(order, ['GOOD,GINA', 'GOOD,GAIL', 'FAIR,FINN', 'FEW,PERFECT']);
    assert.equal(W.casesOf(log, 'UNRATED,UMA').length, 0);
  });
})();

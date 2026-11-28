// 1.8.20 (agreed with Salwan 28-11-2026, releases/whole-market-decisions.md): RS against the whole market.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../js/market.js';
import * as SC from '../js/scans.js';
import * as A from '../js/actions.js';
import { emptyState, migrate, dataProblems } from '../js/model.js';

const T = (iso) => Date.parse(iso);
const iso = (ms) => new Date(ms).toISOString();
const COLS = ['No.', 'Ticker', 'Sector', 'Industry', 'Performance (Quarter)', 'Performance (Half Year)', 'Performance (Year)', '52-Week High', 'Earnings Date'];
const r = (t, q, h = '', y = '') => ({ s: t, v: ['1', t, 'Tech', 'Software', q, h, y, '-5.00%', ''] });
const many = (n) => Array.from({ length: n }, (_, i) => r('S' + i, i + '%'));

test('ready = 16:15 New York on a weekday = 22:15 Swedish time in winter', () => {
  assert.equal(iso(M.readyBefore(T('2026-11-27T21:15:00Z'))), '2026-11-27T21:15:00.000Z'); // Friday 22:15 Stockholm: ready now
  assert.equal(iso(M.readyBefore(T('2026-11-27T21:14:00Z'))), '2026-11-26T21:15:00.000Z'); // 22:14: still Thursday's
  assert.equal(iso(M.readyBefore(T('2026-11-29T10:00:00Z'))), '2026-11-27T21:15:00.000Z'); // Sunday: Friday's
  assert.equal(iso(M.readyBefore(T('2026-11-30T08:00:00Z'))), '2026-11-27T21:15:00.000Z'); // Monday morning: Friday's
});
test('ready follows New York summer time: 21:15 Swedish time when only the US has changed its clocks', () => {
  assert.equal(iso(M.readyBefore(T('2026-03-10T20:20:00Z'))), '2026-03-10T20:15:00.000Z'); // US summer time, Sweden not yet
  assert.equal(iso(M.readyBefore(T('2026-07-01T21:00:00Z'))), '2026-07-01T20:15:00.000Z'); // both summer time: 22:15 Swedish
});
test('download when there is no snapshot, or it is older than the last ready moment; his computer closed at 22:15 is fine', () => {
  assert.equal(M.needsDownload(null, T('2026-11-28T08:00:00Z')), true);
  const thu = { fetchedAt: T('2026-11-27T07:00:00Z') }; // downloaded Friday morning = Thursday's close
  assert.equal(M.needsDownload(thu, T('2026-11-27T21:00:00Z')), false); // Friday 22:00: not ready yet
  assert.equal(M.needsDownload(thu, T('2026-11-28T08:00:00Z')), true); // he opens TJ Saturday 09:00: Friday's data comes
  const fri = { fetchedAt: T('2026-11-28T08:00:30Z') };
  assert.equal(M.needsDownload(fri, T('2026-11-29T12:00:00Z')), false); // Sunday: nothing new
  assert.equal(M.asOfDay(fri.fetchedAt), '2026-11-27');
});
test('the orange ◆ only after more than 5 trading days without a download', () => {
  const s = { fetchedAt: T('2026-11-20T22:00:00Z') }; // data from Friday 20-11
  assert.equal(M.closesMissed(s, T('2026-11-21T10:00:00Z')), 0);
  assert.equal(M.isStale(s, T('2026-11-27T22:00:00Z')), false); // 5 closes missed (23–27)
  assert.equal(M.closesMissed(s, T('2026-11-30T22:00:00Z')), 6); assert.equal(M.isStale(s, T('2026-11-30T22:00:00Z')), true);
  assert.equal(M.isStale(null, T('2026-11-30T22:00:00Z')), false);
});
test('a download that is not the whole market is refused, so the old snapshot stays', () => {
  const now = T('2026-11-28T08:00:00Z');
  assert.equal(M.makeSnapshot({ cols: COLS, rows: many(40) }, now).ok, false); // e.g. his W1-1M address by mistake
  assert.match(M.makeSnapshot({ cols: COLS, rows: many(40) }, now).error, /only 40 stocks/);
  assert.match(M.makeSnapshot({ cols: ['Ticker', 'Sector'], rows: many(2000) }, now).error, /Performance \(Quarter\)/);
  const ok = M.makeSnapshot({ cols: COLS, rows: many(M.MIN_STOCKS) }, now);
  assert.equal(ok.ok, true); assert.equal(ok.snap.asOf, '2026-11-27'); assert.equal(ok.snap.fetchedAt, now); assert.equal(M.snapOk(ok.snap), true);
});
test('RS is ranked against every stock in the snapshot (2×3M + 6M + 1Y), BRK.B matches BRK-B', () => {
  const m = M.marketOf({ v: 1, fetchedAt: 1, asOf: '2026-11-27', cols: COLS, rows: [r('AAA', '60%', '40%', '60%'), r('BRK-B', '20%'), r('CCC', '10%', '10%', '10%'), r('NEW', '')] });
  assert.equal(m.count, 4); assert.equal(m.ranks.get('AAA'), 99); assert.equal(m.ranks.get('BRK-B'), 50); assert.equal(m.ranks.get('CCC'), 1); assert.equal(m.ranks.has('NEW'), false);
  SC.setMarket(m);
  assert.deepEqual(SC.rsOf('AAA'), { rs: 99, rsWhy: null });
  assert.deepEqual(SC.rsOf('BRK.B'), { rs: 50, rsWhy: null });
  assert.deepEqual(SC.rsOf('NEW'), { rs: null, rsWhy: null }); // in the market but under 3 months: "–" as before
  assert.deepEqual(SC.rsOf('ZZZ'), { rs: null, rsWhy: 'out' }); // not in the whole-market data
  // a scan's own columns no longer decide RS: a scan of 2 stocks keeps the whole-market ranks
  const st = migrate(emptyState());
  A.addScanRun(st, { scanner: 'W1', date: '2026-11-27', cols: COLS, rows: [r('CCC', '90%'), r('ZZZ', '80%')] });
  const v = SC.sourceView(st, { kind: 'scanner', name: 'W1' }, '2026-11-27');
  assert.deepEqual(v.rows.map((x) => [x.t, x.rs, x.rsWhy]), [['CCC', 1, null], ['ZZZ', null, 'out']]);
  SC.setMarket(null); assert.deepEqual(SC.rsOf('AAA'), { rs: null, rsWhy: 'none' });
});
test('a damaged snapshot in the browser is simply not used', () => {
  for (const bad of [null, {}, { v: 2, fetchedAt: 1, cols: [], rows: [] }, { v: 1, fetchedAt: 'x', cols: [], rows: [] }, { v: 1, fetchedAt: 1, cols: [], rows: [{ s: 1 }] }]) assert.equal(M.marketOf(bad), null);
});
test('the Whole market address lives in the journal (filters only, never auth=); old files get it empty', () => {
  const st = migrate(emptyState()); assert.equal(st.scans.fvMarket, null);
  assert.equal(A.setFvMarket(st, '').ok, false);
  assert.equal(A.setFvMarket(st, 'https://example.com/x').ok, false);
  const x = A.setFvMarket(st, 'https://elite.finviz.com/screener?v=151&f=ind_stocksonly&c=1,2,3&auth=SECRET');
  assert.equal(x.ok, true); assert.doesNotMatch(st.scans.fvMarket.q, /auth|SECRET/); assert.match(st.scans.fvMarket.q, /ind_stocksonly/);
  assert.equal(A.setFvMarket(st, '  ').ok, true); assert.match(st.scans.fvMarket.q, /ind_stocksonly/); // empty = keep the same filters
  assert.deepEqual(dataProblems(st), []);
  const old = emptyState(); delete old.scans.fvMarket; assert.equal(migrate(old).scans.fvMarket, null);
  st.scans.fvMarket = 'x'; assert.ok(dataProblems(st).some((p) => /Whole market/.test(p)));
  st.scans.fvMarket = { q: 5 }; assert.ok(dataProblems(st).some((p) => /Whole market/.test(p)));
});
test('review 28-11-2026: due again when the clock was ahead, or when the screen address changed', () => {
  const now = T('2026-11-28T08:00:00Z');
  assert.equal(M.needsDownload({ fetchedAt: now + 3600000 }, now), true);
  const s = M.makeSnapshot({ cols: COLS, rows: many(M.MIN_STOCKS) }, now, 'f=a').snap;
  assert.equal(M.needsDownload(s, now + 60000, 'f=a'), false);
  assert.equal(M.needsDownload(s, now + 60000, 'f=b'), true);
});

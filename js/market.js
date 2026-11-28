// 1.8.20 — the whole market ("knowledge"): pure logic, no page code (tested on its own).
// Agreed with Salwan 28-11-2026 (releases/whole-market-decisions.md):
// - one snapshot of the whole market from his Finviz "knowledge" screen, kept in the browser (never in the journal file);
// - RS = rank 1–99 against the whole market (same formula 2×3M + 6M + 1Y), shown in the RS column everywhere;
// - "ready" = 15 minutes after the US close (his choice): 16:15 New York time on a weekday = 22:15 Swedish time
//   (21:15 for a few weeks in March and Oct/Nov, when the US and Sweden change their clocks on different dates);
// - TJ reads the snapshot by COLUMN NAMES, not "from Finviz", so the source can be swapped later.
import { PERF_COLS as PERF, findCol, pctNum, rsScore, rsRanks, tickerOf, finvizTicker } from './scans.js';

export const READY_H = 16, READY_M = 15; // New York time
export const STALE_DAYS = 5; // more than 5 trading days without a download → the orange ◆ (his choice 28-11-2026)
export const MIN_STOCKS = 1000; // fewer → it is not the whole market (a wrong address), so it is not used

const NY = 'America/New_York';
let FMT = null;
function nyParts(ms) {
  FMT ??= new Intl.DateTimeFormat('en-US', { timeZone: NY, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const o = {}; for (const p of FMT.formatToParts(new Date(ms))) o[p.type] = p.value;
  return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute };
}
// a New York wall-clock time → the real moment (handles summer and winter time)
function nyToMs(y, m, d, h, mi) {
  const want = Date.UTC(y, m - 1, d, h, mi); let t = want + 5 * 3600000;
  for (let i = 0; i < 3; i++) { const p = nyParts(t); t += want - Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi); }
  return t;
}
// the latest "ready" moment at or before `now` (a weekday 16:15 New York). A US holiday counts as a day: one harmless extra download.
export function readyBefore(now) {
  const p = nyParts(now); let day = Date.UTC(p.y, p.m - 1, p.d);
  for (let i = 0; i < 10; i++, day -= 86400000) {
    const x = new Date(day); const wd = x.getUTCDay(); if (wd === 0 || wd === 6) continue;
    const t = nyToMs(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate(), READY_H, READY_M);
    if (t <= now) return t;
  }
  return null;
}
// the US trading day a snapshot covers (yyyy-mm-dd, New York date of the last close before it was downloaded)
export function asOfDay(fetchedAt) { const t = readyBefore(fetchedAt); if (t === null) return null; const p = nyParts(t); return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`; }
// no snapshot, or it was downloaded before the last ready moment → download
// (review 28-11-2026) also due when the computer's clock was ahead at download time, or when the screen address changed
export const needsDownload = (snap, now, q = null) => !snap || snap.fetchedAt > now || !(snap.fetchedAt >= readyBefore(now)) || (q !== null && snap.q !== undefined && snap.q !== q);
// how many US closes have passed since the snapshot was downloaded (0 = up to date). Counted up to 60.
export function closesMissed(snap, now) {
  if (!snap) return null; let n = 0; let t = readyBefore(now);
  while (t !== null && t > snap.fetchedAt && n < 60) { n++; t = readyBefore(t - 60000); }
  return n;
}
export const isStale = (snap, now) => !!snap && closesMissed(snap, now) > STALE_DAYS;

// a downloaded scan ({cols, rows} from the Finviz CSV) → a snapshot, or a plain-words error (nothing is replaced then)
export function makeSnapshot(scan, now, q = undefined) {
  if (!scan || !Array.isArray(scan.cols) || !Array.isArray(scan.rows)) return { ok: false, error: 'The file could not be read.' };
  if (findCol(scan.cols, PERF.m3) < 0) return { ok: false, error: 'The Whole market screen has no Performance (Quarter) column. Add it on Finviz and copy the address again.' };
  if (scan.rows.length < MIN_STOCKS) return { ok: false, error: `The Whole market screen gave only ${scan.rows.length} stocks, so it is not the whole market. Check its filters on Finviz and copy the address again.` };
  return { ok: true, snap: { v: 1, fetchedAt: now, asOf: asOfDay(now), q, cols: scan.cols, rows: scan.rows } }; // q = the address it came from
}
// a snapshot read back from the browser: is it usable? (a damaged one is simply not used)
export const snapOk = (s) => !!s && s.v === 1 && Number.isFinite(s.fetchedAt) && Array.isArray(s.cols) && Array.isArray(s.rows) && s.rows.every((r) => r && typeof r.s === 'string' && Array.isArray(r.v));

// the snapshot → what the screens use: RS rank per ticker against every stock in it
export function marketOf(snap) {
  if (!snapOk(snap)) return null;
  const i3 = findCol(snap.cols, PERF.m3), i6 = findCol(snap.cols, PERF.m6), i1 = findCol(snap.cols, PERF.y1);
  const val = (r, i) => (i < 0 ? null : pctNum(r.v[i]));
  const scores = new Map(); const tickers = new Set();
  for (const r of snap.rows) { const k = key(r.s); tickers.add(k); scores.set(k, rsScore(val(r, i3), val(r, i6), val(r, i1))); }
  return { ranks: rsRanks(scores), tickers, count: snap.rows.length, asOf: snap.asOf, fetchedAt: snap.fetchedAt };
}
// one way to write a ticker on both sides: Finviz writes BRK-B, TradingView BRK.B
export const key = (s) => finvizTicker(tickerOf(s));

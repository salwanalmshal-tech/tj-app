// All trading calculations. Pure functions: they read the data and never change it.
import * as D from './decimal.js';
import { diffDays, addDays, weekStart } from './dates.js';

const n = (x) => (x === null || x === undefined || x === '' ? null : D.d(x));
export const N = n;

// ---------- one trade (one buy line) ----------
export const soldQty = (t) => t.sales.reduce((a, s) => a + D.d(s.qty), 0n);
export const openQty = (t) => D.d(t.qty) - soldQty(t);
export function status(t) {
  const o = openQty(t);
  if (o === 0n) return 'closed';
  return t.sales.length ? 'partly' : 'open';
}
const sortedSales = (t) => [...t.sales].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.seq - b.seq));

// Buy commission is split by shares sold; the remainder goes on the last sale so parts add up exactly.
export function buyShares(t) {
  const sales = sortedSales(t);
  const q = D.d(t.qty), comm = n(t.buyCommission) ?? 0n;
  const closed = openQty(t) === 0n;
  let used = 0n; const out = new Map();
  sales.forEach((s, i) => {
    let share;
    if (closed && i === sales.length - 1) share = comm - used;
    else share = q === 0n ? 0n : D.div(D.mul(comm, D.d(s.qty)), q);
    used += share; out.set(s.id, share);
  });
  return out;
}
export function saleNet(t, s, shares = buyShares(t)) {
  const gross = D.mul(D.sub(D.d(s.price), D.d(t.buyPrice)), D.d(s.qty));
  return gross - (shares.get(s.id) ?? 0n) - (n(s.commission) ?? 0n);
}
export function salesDetail(t) {
  const shares = buyShares(t);
  return sortedSales(t).map((s) => ({ sale: s, buyShare: shares.get(s.id) ?? 0n, net: saleNet(t, s, shares) }));
}
export const realized = (t) => salesDetail(t).reduce((a, x) => a + x.net, 0n);
export const tradeNet = realized; // net P&L of all its sales (a trade is counted when closed)
export function riskPerShare(t) { const s = n(t.initialStop), b = D.d(t.buyPrice); return s === null ? null : D.sub(b, s); }
export function riskOfQty(t, qty) { const r = riskPerShare(t); return r === null ? null : D.mul(r, qty); }
// R = total result / risk of the shares sold (Initial stop). null when there is no stop.
export function rMultiple(t, qty = soldQty(t), net = realized(t)) {
  const risk = riskOfQty(t, qty);
  if (risk === null || risk <= 0n) return null;
  return D.div(net, risk);
}
export const lastSaleDate = (t) => { const s = sortedSales(t); return s.length ? s[s.length - 1].date : null; };
export const holdingDays = (t) => { const l = lastSaleDate(t); return l ? diffDays(t.buyDate, l) : null; };
export const saleDays = (t, s) => diffDays(t.buyDate, s.date);

// ---------- labels saved with a trade (F6) ----------
export function rCategory(R, settings) {
  if (R === null) return null;
  for (const [lim, name] of settings.rCategories) if (R >= D.d(lim)) return name;
  return settings.rCategoryElse;
}
// Decision #13: the colour of a result label follows its POSITION in the list, never its name text — renaming a
// label (e.g. "WINNER" -> something else) must not lose its colour, and this is the one place both Settings and
// History read the colour from, so they can never disagree.
export const R_TONES = ['green', 'green', 'green', 'grey', 'amber', 'red', 'red'];
export function rCategoryTone(R, settings) {
  if (R === null) return null;
  const i = settings.rCategories.findIndex(([lim]) => R >= D.d(lim));
  return i === -1 ? (R_TONES.at(-1) ?? 'blue') : (R_TONES[i] ?? 'blue');
}
export function stopDistancePct(t) { // buy -> initial stop, % of buy price
  const r = riskPerShare(t); if (r === null) return null;
  return D.pct(r, D.d(t.buyPrice));
}
export function stopDistanceLabel(pct, settings) {
  if (pct === null) return null;
  for (const [lim, name] of settings.stopDistance) if (pct <= D.d(lim)) return name;
  return settings.stopDistanceElse;
}

// ---------- capital ----------
// Events that change capital. Each has a date and a seq (order of entry). Same-day order = order entered.
export function capitalEvents(state) {
  const ev = [];
  const st = state.capital.start;
  if (st) ev.push({ kind: 'start', date: st.date, seq: st.seq ?? 0, amount: D.d(st.amount) });
  for (const f of state.capital.flows) ev.push({ kind: f.type, date: f.date, seq: f.seq, amount: f.type === 'withdrawal' ? -D.d(f.amount) : D.d(f.amount), id: f.id });
  for (const dv of state.dividends) ev.push({ kind: 'dividend', date: dv.payDate, seq: dv.seq, amount: D.d(dv.amount), id: dv.id });
  for (const t of state.trades) for (const x of salesDetail(t)) ev.push({ kind: 'sale', date: x.sale.date, seq: x.sale.seq, amount: x.net, id: x.sale.id, tradeId: t.id });
  ev.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.seq - b.seq));
  return ev;
}
// capital just before an entry at (date, seq). Pass seq = Infinity to include everything on that date.
export function capitalBefore(state, date, seq = Infinity, ev = capitalEvents(state)) {
  let c = 0n;
  for (const e of ev) { if (e.date < date || (e.date === date && e.seq < seq)) c += e.amount; }
  return c;
}
export const capitalNow = (state) => capitalEvents(state).reduce((a, e) => a + e.amount, 0n);
// Fast lookup for many trades at once: sorted events + running totals + binary search (same result as capitalBefore).
export function capitalLookup(state, ev = capitalEvents(state)) {
  const run = []; let c = 0n; for (const e of ev) { c += e.amount; run.push(c); }
  const before = (e, date, seq) => e.date < date || (e.date === date && e.seq < seq);
  return (date, seq = Infinity) => { let lo = 0, hi = ev.length; while (lo < hi) { const m = (lo + hi) >> 1; if (before(ev[m], date, seq)) lo = m + 1; else hi = m; } return lo ? run[lo - 1] : 0n; };
}
export const invested = (state) => {
  let s = state.capital.start ? D.d(state.capital.start.amount) : 0n;
  for (const f of state.capital.flows) if (f.type === 'deposit') s += D.d(f.amount);
  return s;
};
// capital timeline for the chart: running total after each event
export function capitalSeries(state) {
  let c = 0n; return capitalEvents(state).map((e) => { c += e.amount; return { ...e, capital: c }; });
}

// ---------- open lines at last prices ----------
export function lineValues(t) {
  const q = openQty(t);
  const last = n(t.last), stop = n(t.currentStop), buy = D.d(t.buyPrice);
  return {
    openQty: q,
    openPL: last === null ? null : D.mul(D.sub(last, buy), q),
    value: last === null ? null : D.mul(last, q),
    lossIfStop: last === null || stop === null ? null : D.mul(D.sub(stop, last), q),
    toStopPct: last === null || stop === null || last === 0n ? null : D.pct(D.sub(last, stop), last),
  };
}
export function openTrades(state) { return state.trades.filter((t) => openQty(t) > 0n); }
export function estimatedAccount(state) {
  let c = capitalNow(state);
  for (const t of openTrades(state)) { const v = lineValues(t); if (v.openPL !== null) c += v.openPL; }
  return c;
}
export function lineMetrics(state, t, account = estimatedAccount(state)) {
  const v = lineValues(t);
  const q = v.openQty, buy = D.d(t.buyPrice), stop = n(t.currentStop);
  const cap = n(t.capitalAtOpen);
  const positionPct = v.value === null || account <= 0n ? null : D.pct(v.value, account);
  // loss at the stop as % of the capital the trade was opened with; none when the stop is at/above the buy price
  let riskAtStopPct = null, lossAtStop = null;
  if (stop !== null && stop < buy && cap && cap > 0n) { lossAtStop = D.mul(D.sub(stop, buy), q); riskAtStopPct = D.pct(-lossAtStop, cap); }
  const realizedSo = t.sales.length ? realized(t) : null;
  const rReal = t.sales.length ? rMultiple(t, soldQty(t), realizedSo) : null;
  const lockedAtStop = stop === null ? null : D.mul(D.sub(stop, buy), q); // result if stopped out now (before commission)
  return { ...v, positionPct, riskAtStopPct, lossAtStop, realized: realizedSo, rReal, lockedAtStop,
    lockedR: stop === null || riskPerShare(t) === null || riskPerShare(t) <= 0n ? null : D.div(D.sub(stop, buy), riskPerShare(t)) };
}

// ---------- dashboard top numbers ----------
export function monthResult(state, isoMonth) {
  let s = 0n; for (const t of state.trades) for (const x of salesDetail(t)) if (x.sale.date.slice(0, 7) === isoMonth) s += x.net; return s;
}
export function yearResult(state, year) {
  let s = 0n; for (const t of state.trades) for (const x of salesDetail(t)) if (x.sale.date.slice(0, 4) === year) s += x.net; return s;
}
export function progress(state) {
  const inv = invested(state); let res = 0n;
  for (const e of capitalEvents(state)) if (e.kind === 'sale' || e.kind === 'dividend') res += e.amount;
  return { invested: inv, result: res, pct: inv > 0n ? D.pct(res, inv) : null };
}
export function lossIfAllStopsHit(state) {
  let s = 0n, missing = 0; for (const t of openTrades(state)) { const v = lineValues(t); if (v.lossIfStop === null) missing++; else s += v.lossIfStop; }
  return { loss: s, pctOfAccount: (() => { const a = estimatedAccount(state); return a > 0n ? D.pct(s, a) : null; })(), missing };
}

// 1.7.3 (his wish): the same, but measured from each trade's Highest price: what you give back from the top if every stop is hit
export function lossFromHighest(state) {
  let s = 0n, missing = 0;
  for (const t of openTrades(state)) { const hi = n(t.highest), stop = n(t.currentStop); if (hi === null || stop === null) { missing++; continue; } s += D.mul(D.sub(stop, hi), openQty(t)); }
  return { loss: s, pctOfAccount: (() => { const a = estimatedAccount(state); return a > 0n ? D.pct(s, a) : null; })(), missing };
}

// ---------- quantity check (F4): bought = sold + open ----------
export function quantityProblems(t) {
  const q = D.d(t.qty), sold = soldQty(t);
  const out = [];
  if (q < sold) out.push({ type: 'oversold', bought: q, sold, missing: sold - q });
  return out;
}

// ---------- statistics for closed trades ----------
export function closedTrades(state) { return state.trades.filter((t) => t.sales.length && openQty(t) === 0n); }
export { weekStart, addDays };

// ---------- Dashboard v2 (2026-11-14, agreed with him one point at a time) ----------
// Open positions grouped by symbol. Value at last price; a line without a last price uses its buy price and is marked
// (noLast) so it is never invisible. "If stop hit" = from NOW: (Current stop - last) x shares, buy price when no last;
// null when the line has no stop. Percentages are of the estimated account (same base as Loss if all stops hit / In market).
export function dashExposure(state) {
  const account = estimatedAccount(state);
  const by = new Map();
  for (const t of openTrades(state)) {
    const stock = state.stocks.find((s) => s.id === t.stockId);
    const sym = stock?.symbol ?? '?';
    const q = openQty(t), last = n(t.last), stop = n(t.currentStop), buy = D.d(t.buyPrice);
    const price = last ?? buy;
    const r = by.get(sym) ?? { sym, sector: (stock?.sector || '').trim() || 'No sector', value: 0n, loss: 0n, noStop: false, noLast: false, pl: 0n, plKnown: true };
    r.value += D.mul(price, q);
    if (last === null) { r.noLast = true; r.plKnown = false; } else r.pl += D.mul(D.sub(last, buy), q);
    if (stop === null) r.noStop = true; else r.loss += D.mul(D.sub(stop, price), q);
    by.set(sym, r);
  }
  const pctOf = (v) => (account > 0n ? D.pct(v, account) : null);
  const rows = [...by.values()].map((r) => ({ ...r, loss: r.noStop ? null : r.loss, pl: r.plKnown ? r.pl : null, pct: pctOf(r.value) }))
    .sort((a, b) => (b.value > a.value ? 1 : b.value < a.value ? -1 : 0));
  const sec = new Map();
  for (const r of rows) sec.set(r.sector, (sec.get(r.sector) ?? 0n) + r.value);
  const sectors = [...sec.entries()].map(([key, value]) => ({ key, value, pct: pctOf(value) })).sort((a, b) => (b.value > a.value ? 1 : b.value < a.value ? -1 : 0));
  const total = rows.reduce((a, r) => a + r.value, 0n);
  return { account, total, totalPct: pctOf(total), rows, sectors };
}

// Months between two ISO dates (inclusive), as 'YYYY-MM'.
export function monthsBetween(from, to) {
  const out = []; let [y, m] = from.slice(0, 7).split('-').map(Number); const [ey, em] = to.slice(0, 7).split('-').map(Number);
  while (y < ey || (y === ey && m <= em)) { out.push(`${y}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; y++; } }
  return out;
}
// One entry per month: result by SALE date (C13), its % of the capital on the 1st, the trades CLOSED that month
// (month of last sale, C4) with won/lost/at 0 and the best one, and the running total over the shown months.
export function monthStats(state, from, to) {
  const ev = capitalEvents(state); const capAt = capitalLookup(state, ev);
  const net = new Map(), closedIn = new Map();
  for (const t of state.trades) {
    for (const x of salesDetail(t)) { if (x.sale.date < from || x.sale.date > to) continue; const k = x.sale.date.slice(0, 7); net.set(k, (net.get(k) ?? 0n) + x.net); }
    if (t.sales.length && openQty(t) === 0n) { const l = lastSaleDate(t); if (l >= from && l <= to) { const k = l.slice(0, 7); (closedIn.get(k) ?? closedIn.set(k, []).get(k)).push(t); } }
  }
  let run = 0n;
  return monthsBetween(from, to).map((k) => {
    const has = net.has(k); const v = net.get(k) ?? 0n; if (has) run += v;
    const cap = capAt(k + '-01', -Infinity);
    const tr = closedIn.get(k) ?? [];
    let won = 0, lost = 0, zero = 0, best = null;
    for (const t of tr) { const r = realized(t); if (r > 0n) won++; else if (r < 0n) lost++; else zero++; if (!best || r > best.net) best = { net: r, sym: state.stocks.find((s) => s.id === t.stockId)?.symbol ?? '?' }; }
    return { month: k, has, net: v, pct: has && cap > 0n ? D.pct(v, cap) : null, closed: tr.length, won, lost, zero, best, run: has ? run : null };
  });
}
// Closed trades (month of last sale inside the period) grouped by setup. Win rate = wins / (wins + losses), as in History.
export function setupStats(state, from, to) {
  const by = new Map();
  for (const t of closedTrades(state)) {
    const l = lastSaleDate(t); if (l < from || l > to) continue;
    // shown name only (1.7.0, word list): no setup and the stored "Unclassified" both show as "Not filled in", as in History
    const sn = state.setups.find((s) => s.id === t.setupId)?.name; const name = sn && sn !== 'Unclassified' ? sn : 'Not filled in';
    const g = by.get(name) ?? { name, n: 0, net: 0n, won: 0, lost: 0, zero: 0, rSum: 0n, rN: 0 };
    const r = realized(t); g.n++; g.net += r; if (r > 0n) g.won++; else if (r < 0n) g.lost++; else g.zero++;
    const R = rMultiple(t); if (R !== null) { g.rSum += R; g.rN++; }
    by.set(name, g);
  }
  return [...by.values()].map((g) => ({ ...g, winRate: g.won + g.lost ? D.pct(D.d(String(g.won)), D.d(String(g.won + g.lost))) : null, avgR: g.rN ? D.div(g.rSum, D.d(String(g.rN))) : null }))
    .sort((a, b) => (b.net > a.net ? 1 : b.net < a.net ? -1 : 0));
}
// Capital after every event, plus highest, lowest and the deepest drop (peak to following low, in %).
export function capitalCurve(state) {
  const pts = capitalSeries(state).map((e) => ({ date: e.date, kind: e.kind, amount: e.amount, capital: e.capital }));
  if (!pts.length) return { pts, high: null, low: null, drop: null };
  let high = pts[0], low = pts[0], peak = pts[0], drop = null;
  for (const p of pts) {
    if (p.capital > high.capital) high = p;
    if (p.capital < low.capital) low = p;
    if (p.capital > peak.capital) peak = p;
    if (peak.capital > 0n) { const dd = D.pct(p.capital - peak.capital, peak.capital); if (dd < 0n && (!drop || dd < drop.pct)) drop = { pct: dd, from: peak, to: p }; }
  }
  return { pts, high, low, drop };
}

// ---------- "On Open positions" (1.5.1): which Dashboard number cards also show on Open positions ----------
// He ticks up to 4 on the Dashboard; their order is the order he drags them into on Open positions.
// Saved in the data file as layouts.dashboard.onOpen. Nothing saved yet = the four cards Open positions always had.
export const OPEN_CARD_KEYS = ['capital', 'openpl', 'loss', 'progress', 'month', 'year', 'market', 'exposure'];
export const OPEN_CARD_DEFAULT = ['capital', 'openpl', 'loss', 'market'];
export const OPEN_CARD_MAX = 4;
export function openCards(state) {
  const saved = state.layouts?.dashboard?.onOpen;
  if (!Array.isArray(saved)) return [...OPEN_CARD_DEFAULT];
  return [...new Set(saved.filter((k) => OPEN_CARD_KEYS.includes(k)))].slice(0, OPEN_CARD_MAX);
}
// the capital a period is measured against: the capital just before it starts, or the start capital when
// the journal began later in that period (so a year that started in May still gets a %)
export function periodBaseCapital(state, from, to) {
  const s0 = state.capital.start; if (!s0) return 0n;
  const c = capitalBefore(state, from, -Infinity); if (c > 0n) return c;
  return s0.date <= to ? D.d(s0.amount) : 0n;
}

// ---------- 1.5.2: share calculator in Open trade ----------
// Whole shares whose loss at the Initial stop stays within riskPct % of the capital: floor(capital × % ÷ (buy − stop)).
// It only suggests; null when a value is missing or the stop is not below the buy price.
export function sharesForRisk(capital, riskPct, buy, stop) {
  if ([capital, riskPct, buy, stop].some((x) => x === null || x === undefined)) return null;
  if (capital <= 0n || riskPct <= 0n || buy <= 0n || stop >= buy) return null;
  const budget = D.div(D.mul(capital, riskPct), D.d('100')); const per = D.sub(buy, stop);
  const shares = budget / per; // both are scaled the same way, so this is the whole number of shares (rounded down)
  const qty = shares * D.SCALE;
  return { shares: qty, budget, risk: D.mul(per, qty), cost: D.mul(buy, qty) };
}

// ---------- 1.5.5: two History facts (agreed 2026-11-14) ----------
// "How much of the move did I keep?" for a CLOSED trade. One answer per trade; a trade sold in parts uses the average sell price.
//   kept     : sold above the buy price -> pct = (average sell − buy) ÷ (highest − buy) × 100
//   gaveback : was above the buy price, sold at or below it -> upPct (highest vs buy) and endPct (average sell vs buy)
//   never    : never went above the buy price
//   unknown  : highest price empty ('missing'), or below the buy price or below a price he sold at ('low'). Nothing is guessed.
export function moveKept(t) {
  if (!t.sales.length || openQty(t) !== 0n) return null;
  const buy = D.d(t.buyPrice); let maxSale = 0n, value = 0n;
  for (const x of t.sales) { const p = D.d(x.price); if (p > maxSale) maxSale = p; value += D.mul(p, D.d(x.qty)); }
  const avgSell = D.div(value, soldQty(t)); const highest = n(t.highest); const base = { buy, avgSell, highest, maxSale };
  if (highest === null) return { ...base, kind: 'unknown', why: 'missing' };
  if (highest < buy || highest < maxSale) return { ...base, kind: 'unknown', why: 'low' };
  if (avgSell > buy) return { ...base, kind: 'kept', pct: D.pct(D.sub(avgSell, buy), D.sub(highest, buy)) };
  const endPct = D.pct(D.sub(avgSell, buy), buy);
  if (highest > buy) return { ...base, kind: 'gaveback', upPct: D.pct(D.sub(highest, buy), buy), endPct };
  return { ...base, kind: 'never', endPct };
}
// "Did I move a stop down?" from the saved stop changes of ONE trade (state.stopHistory lines of that trade).
// A day counts when the stop at the end of that day is lower than the stop at the end of the day before
// (so a typing mistake fixed the same day does not count). Setting a first stop or removing the stop is not "lower".
// Stock splits change stops without a stop-history line, so they never count.
export function stopMovesDown(entries) {
  const pad = (x) => String(x).padStart(2, '0'); const day = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const sorted = [...entries].sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0)); const days = new Map();
  for (const e of sorted) { const k = day(e.ts); if (!days.has(k)) days.set(k, { date: k, first: e.old, last: e.new }); else days.get(k).last = e.new; }
  const downs = [];
  for (const d of days.values()) { const from = n(d.first), to = n(d.last); if (from !== null && to !== null && to < from) downs.push({ date: d.date, from, to }); }
  return { changes: sorted.length, downs };
}

// ===================================================================== Performance verdicts (plan step 2, agreed 2026-11-01 / 2026-11-13)
// One word for each of three averages, from limits he can change in Settings → Performance verdicts (start values = his Excel).
// History shows the word; Settings shows where his current result lands. Both use this one rule, so they can never differ.
// Each kind: 6 zone names (lowest number first), and for each of the 5 limits whether a value EQUAL to it still belongs to the zone
// below (incl = "up to") or already to the next one (below).
export const VERDICTS = {
  win: { key: 'verdictWin', title: 'Average winner', sub: 'How big your average win is, in R (risk)', unit: 'R',
    names: ['Very weak', 'Weak', 'Acceptable', 'Good', 'Very good', 'Excellent'], tones: ['bad', 'bad', 'ok', 'good', 'good', 'good'],
    colors: ['var(--x-ac4c45-j,#AC4C45)', 'var(--x-e3a49b-j,#E3A49B)', 'var(--x-e8c98f-j,#E8C98F)', 'var(--x-8cc2a8-j,#8CC2A8)', 'var(--x-28765a-j,#28765A)', 'var(--x-1c5641-j,#1C5641)'], incl: [false, false, false, false, false] },
  loss: { key: 'verdictLoss', title: 'Average loser (size)', sub: 'How big your average loss is, in R (risk), without the minus sign', unit: 'R',
    names: ['Excellent', 'Good', 'Acceptable', 'Weak', 'Bad', 'Very bad'], tones: ['good', 'good', 'ok', 'bad', 'bad', 'bad'],
    colors: ['var(--x-1c5641-j,#1C5641)', 'var(--x-28765a-j,#28765A)', 'var(--x-e8c98f-j,#E8C98F)', 'var(--x-e3a49b-j,#E3A49B)', 'var(--x-c66a60-j,#C66A60)', 'var(--x-ac4c45-j,#AC4C45)'], incl: [false, false, true, true, true] },
  ratio: { key: 'verdictRatio', title: 'Winner ÷ loser', sub: 'Average win divided by average loss', unit: '',
    names: ['Very bad', 'Weak', 'Acceptable', 'Good', 'Very good', 'Excellent'], tones: ['bad', 'bad', 'ok', 'good', 'good', 'good'],
    colors: ['var(--x-ac4c45-j,#AC4C45)', 'var(--x-e3a49b-j,#E3A49B)', 'var(--x-e8c98f-j,#E8C98F)', 'var(--x-8cc2a8-j,#8CC2A8)', 'var(--x-28765a-j,#28765A)', 'var(--x-1c5641-j,#1C5641)'], incl: [false, false, false, false, false] },
};
// x = the average as a plain number (win R, loss size in R, or the ratio); limits = 5 numbers, each higher than the one before.
// Returns the zone (0..5) and where the knob sits on a 6-zone scale (0..100), or null when there is no value.
export function verdictOf(kind, x, limits) {
  const V = VERDICTS[kind]; if (x === null || x === undefined || !Number.isFinite(x) || !limits || limits.length !== 5) return null;
  let at = 5;
  for (let i = 0; i < 5; i++) if (V.incl[i] ? x <= limits[i] : x < limits[i]) { at = i; break; }
  const lo = at === 0 ? 0 : limits[at - 1], hi = at === 5 ? null : limits[at];
  const frac = hi === null ? 0.5 : hi === lo ? 0.5 : Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return { at, name: V.names[at], tone: V.tones[at], pos: Math.round(((at + frac) / 6) * 1000) / 10 };
}
export const verdictLimits = (S, kind) => (S[VERDICTS[kind].key] || []).map((v) => Number(String(v)));

// ===================================================================== Reports and placement (plan step 3, agreed 2026-11-15)
// One library of everything that can be shown: the 7 number cards, the Dashboard blocks, the History blocks and his own
// reports ('r:<id>'). Each screen keeps an ordered list of what it shows: layouts.place[screen] = { cards: [...], blocks: [...] }.
// Nothing saved yet = exactly what each screen showed before (so an old data file looks the same).
// Fixed, never in these lists: the 7 checks (History tab) and the position cards on Open positions.
export const SCREENS = ['dashboard', 'history', 'open'];
export const SCREEN_NAME = { dashboard: 'Dashboard', history: 'History', open: 'Open positions' };
export const CARD_KEYS = ['capital', 'openpl', 'loss', 'progress', 'month', 'year', 'market'];
export const BUILTIN = [
  { id: 'c.capital', kind: 'card', home: 'dashboard', name: 'Capital (closed trades)', desc: 'Start capital, deposits, dividends and every sale' },
  { id: 'c.openpl', kind: 'card', home: 'dashboard', name: 'Open P&L', desc: 'Open trades at the last price' },
  { id: 'c.loss', kind: 'card', home: 'dashboard', name: 'Loss if all stops hit', desc: 'From today’s prices to every Current stop' },
  { id: 'c.progress', kind: 'card', home: 'dashboard', name: 'Result vs money put in', desc: 'Sale results and dividends next to money put in' },
  { id: 'c.month', kind: 'card', home: 'dashboard', name: 'This month', desc: 'Sales this month' },
  { id: 'c.year', kind: 'card', home: 'dashboard', name: 'This year', desc: 'Sales this year' },
  { id: 'c.market', kind: 'card', home: 'dashboard', name: 'In market / Cash', desc: 'Share of the account in open trades' },
  // 1.7.4 (his wish): a small Exposure card; shown nowhere until he puts it on a screen
  { id: 'c.exposure', kind: 'card', home: 'dashboard', name: 'Exposure (small)', desc: 'Small ring and the 3 biggest, by stock or sector' },
  { id: 'd.exposure', kind: 'block', home: 'dashboard', name: 'Exposure — your open trades', desc: 'Ring and table per stock' },
  { id: 'd.months', kind: 'block', home: 'dashboard', name: 'Your year, month by month', desc: 'Month bars and running total' },
  { id: 'd.curve', kind: 'block', home: 'dashboard', name: 'Capital over time', desc: 'Line since the start, deepest drop' },
  { id: 'd.setups', kind: 'block', home: 'dashboard', name: 'Result by setup', desc: 'Net result, win rate, average per trade' },
  { id: 'h.cards', kind: 'block', home: 'history', name: 'Number cards (6)', desc: 'Trades, win rate, average win/loss, average per trade, net result' },
  { id: 'h.verdicts', kind: 'block', home: 'history', name: 'How good are these results?', desc: 'The 3 verdict scales' },
  { id: 'h.big', kind: 'block', home: 'history', name: 'Biggest trades', desc: 'Largest winner and loser' },
  { id: 'h.time', kind: 'block', home: 'history', name: 'Time in trades', desc: 'Days held for winners and losers' },
  { id: 'h.open', kind: 'block', home: 'history', name: 'At the moment you opened', desc: 'Average risk, largest position' },
];
export const BUILTIN_BY_ID = Object.fromEntries(BUILTIN.map((b) => [b.id, b]));
export const PLACE_CARD_MAX = { open: 4 };
const DASH_CARDS = ['capital', 'openpl', 'loss', 'progress', 'month', 'year', 'market'];
const DASH_BLOCKS = ['exposure', 'months', 'curve', 'setups'];
const keepOrder = (saved, def) => { const ok = (saved || []).filter((k) => def.includes(k)); return [...ok, ...def.filter((k) => !ok.includes(k))]; };
// what a screen showed before 1.7.0 (and shows when nothing is saved)
export function placeDefault(state, screen) {
  const lay = state.layouts || {};
  if (screen === 'dashboard') return { cards: keepOrder(lay.dashboard?.cards, DASH_CARDS).map((k) => 'c.' + k), blocks: keepOrder(lay.dashboard?.blocks, DASH_BLOCKS).map((k) => 'd.' + k) };
  if (screen === 'history') return { cards: [], blocks: ['h.cards', 'h.verdicts', 'h.big', 'h.time', 'h.open'] };
  return { cards: openCards(state).map((k) => 'c.' + k), blocks: [] };
}
export const isReportId = (id) => typeof id === 'string' && id.startsWith('r:');
// may this id stand in this list? cards: the 7 number cards; blocks: any built-in block or one of his reports
export function placeable(state, id, kind) {
  if (isReportId(id)) return kind === 'block' && (state.reports || []).some((r) => 'r:' + r.id === id);
  const b = BUILTIN_BY_ID[id]; return !!b && b.kind === kind;
}
export function placement(state, screen) {
  const saved = state.layouts?.place?.[screen];
  const base = saved ? { cards: saved.cards || [], blocks: saved.blocks || [] } : placeDefault(state, screen);
  const clean = (list, kind) => [...new Set(list)].filter((id) => placeable(state, id, kind));
  let cards = screen === 'history' ? [] : clean(base.cards, 'card');
  if (PLACE_CARD_MAX[screen]) cards = cards.slice(0, PLACE_CARD_MAX[screen]);
  return { cards, blocks: clean(base.blocks, 'block') };
}
// the standard order of a screen's list ("Reset order": order only, nothing shown or hidden changes)
// the screen's own blocks first (in their usual order), then blocks from other screens, then his reports
export function standardOrder(ids, screen) {
  const at = (id) => { if (isReportId(id)) return 1000; const i = BUILTIN.findIndex((b) => b.id === id); return (screen && BUILTIN[i]?.home !== screen ? 500 : 0) + i; };
  return [...ids].sort((a, b) => at(a) - at(b) || ids.indexOf(a) - ids.indexOf(b));
}
// which screens show this id
export const shownOn = (state, id) => SCREENS.filter((s) => { const p = placement(state, s); return p.cards.includes(id) || p.blocks.includes(id); });

import * as D from './decimal.js';
// Data model, defaults and settings for the Trade Journal data file (one JSON file in Google Drive).
// Raise APP_VERSION with EVERY release that goes live: the first time a new version opens the data file,
// a "before update" backup is made (B5).
export const APP_VERSION = '1.8.23'; // 1.8.13 (24-11-2026) = the first version after the restart of the project. 1.8.12 is the last version before it (rollback point).
export const SCHEMA = 1;

export function defaultSettings() {
  return {
    // Stops check (G1): percent distance between last price and Current stop
    stopBelowBuy: { raiseAbove: '6', closeWithin: '1' },
    stopAboveBuy: { raiseAbove: '9', closeWithin: '2' },
    // Next report (G2)
    reportedAgoDays: 6, reportStaleDays: 30,
    // G3..G8
    highestToStop: '10', emaNear: '1.5', stopFarBelowBuy: '5.5', stopFarBelowBuyRisk: '0.2', profitLocked: '15',
    riskWarn: '0.2', riskRed: '0.56',
    posTooBig: '12.01', posNear: '11', posSmallFrom: '1', posSmallTo: '5',
    histLoss: '0.5', histGain: '1',
    stockLoss1: '1', stockLoss2: '1.5', stockGain1: '1', stockGain2: '1.5',
    // F6 labels
    rCategories: [['3', 'BIG WINNER'], ['1.5', 'GOOD WINNER'], ['0.5', 'WINNER'], ['0', 'SMALL GAIN'], ['-0.5', 'CONTROLLED LOSS'], ['-1.11', 'STOP LOSS']],
    rCategoryElse: 'BAD LOSS',
    stopDistance: [['3', 'Tight'], ['7', 'Good'], ['10', 'Wide']], stopDistanceElse: 'High Risk',
    // saving
    saveDelaySec: 3,
    // weekly Excel copy in the Backups folder (readable copy; restore always uses the JSON backups)
    excelCopyDays: 7, excelCopyKeep: 4,
    // price jump check on typed prices. NOT yet decided by the owner: value below is a starting value, shown in Settings.
    bigJumpPct: '20',
    // share calculator in Open trade: the risk % he accepts per trade. Empty = start from his own "orange above" risk limit (riskWarn).
    calcRiskPct: '',
    scanKeepDays: 90, // 1.8.0: Scans — full scan runs kept this many days, then only date, scanner and tickers
    trashKeepDays: 15, // 1.8.15: deleted items stay this many days in the Trash (his setting, 1 to 90)
    // Performance verdicts (plan step 2): the 5 limits of each scale, lowest first. Start values = his Excel Calculator.
    verdictWin: ['0.5', '1', '1.5', '2.5', '4'], verdictLoss: ['0.5', '0.75', '1', '1.25', '1.5'], verdictRatio: ['1', '1.5', '2', '3', '5'],
  };
}

// 1.7.0 Reports: the 3 example reports a journal starts with (he can change, copy or delete them)
export function exampleReports() {
  return [
    { id: 'RP-1', name: 'Win rate per month', g1: 'month', g2: '', measures: ['winRate', 'trades', 'net', 'avgR'], chart: 'line', filters: { period: 'year' } },
    { id: 'RP-2', name: 'Result by setup', g1: 'setup', g2: '', measures: ['net', 'avgR', 'trades', 'winRate'], chart: 'bar', filters: { period: 'all' } },
    { id: 'RP-3', name: 'Result by sector', g1: 'sector', g2: '', measures: ['net', 'trades', 'winRate', 'capPct'], chart: 'bar', filters: { period: 'year' } },
  ];
}

export function emptyState(now = new Date().toISOString()) {
  return {
    meta: { app: 'trade-journal', schema: SCHEMA, version: APP_VERSION, createdAt: now, savedAt: null, envelope: null, scans1817: true, status1819: true },
    counters: { trade: 0, seq: 0, id: 0 },
    settings: defaultSettings(),
    capital: { start: null, flows: [] },
    stocks: [], setups: [], errors: [],
    trades: [], dividends: [],
    trash: [], changeLog: [], stopHistory: [], splits: [],
    reports: exampleReports(), layouts: {}, columnTemplates: {},
    historySeen: null, reminders: {},
    // 1.8.0 Scans tab: dated scan runs grouped by scanner, one status per stock (kept across scans), his reject reasons
    scans: emptyScans(),
    rejects: rejects1817(defaultRejects()),
  };
}

// 1.8.1: his own folders and lists (folder = one TradingView watchlist, list = a section), folded scanners
export function emptyScans() { return { runs: [], marks: {}, showCols: null, lists: [], folders: [], fold: {}, compares: [], keyCols: null, fvScreens: [], fvMarket: null, statuses: defaultStatuses(), order: [], own: {} }; } // 1.8.20: fvMarket = his whole-market screen address
// 1.8.17 (his choice 25-11-2026): his own statuses, each with a colour. The first three keep the old ids, so every old mark stays valid.
// rej = the Rejected kind: asks for a reason, hidden from scans and lists, kept "almost for ever".
export const STATUS_COLORS = ['blue', 'green', 'amber', 'red', 'grey', 'purple', 'teal', 'pink', 'yellow', 'black'];
export function defaultStatuses() { return [{ id: 'watch', name: 'Watching', color: 'blue' }, { id: 'near', name: 'Near buy', color: 'green' }, { id: 'rej', name: 'Rejected', color: 'red', rej: true }]; } // 1.8.10: his Finviz screeners (filters only, never the key) // 1.8.2: saved comparisons, key values under the chart
// 1.8.0: the reject reason chips he starts with (his choice A); he adds, renames and archives them in Lists
// 1.8.17 (his choice 25-11-2026): the chips are No character, Weak volume, Low RS; the old starting four are archived (kept on old marks)
export function rejects1817(list) {
  for (const r of list) if (r && ['rj-ext', 'rj-earn', 'rj-sma50', 'rj-base'].includes(r.id)) r.archived = true;
  if (!list.some((r) => r && String(r.name).toLowerCase() === 'no character')) list.unshift({ id: 'rj-char', name: 'No character', archived: false });
  return list;
}
export function defaultRejects() {
  return [['rj-ext', 'Extended'], ['rj-vol', 'Weak volume'], ['rj-earn', 'Earnings soon'], ['rj-sma50', 'Below SMA 50'], ['rj-base', 'Bad base'], ['rj-rs', 'Low RS']].map(([id, name]) => ({ id, name, archived: false }));
}

export function nextId(state, prefix = 'x') { state.counters.id += 1; return prefix + state.counters.id.toString(36); }
export function nextSeq(state) { state.counters.seq += 1; return state.counters.seq; }
export function nextTradeId(state) { state.counters.trade += 1; return 'T-' + String(state.counters.trade).padStart(4, '0'); }

// A file written by a newer program is refused (the old program can never damage it).
export function checkFile(data) {
  if (!data || data.meta?.app !== 'trade-journal') return { ok: false, reason: 'This is not a Trade Journal data file.' };
  if (data.meta.schema > SCHEMA) return { ok: false, reason: 'This data file was saved by a newer version of the program. Update the program first.' };
  const probs = dataProblems(data);
  if (probs.length) return { ok: false, reason: 'Some values in this file are not valid, so it is not used:\n• ' + probs.slice(0, 8).join('\n• ') + (probs.length > 8 ? `\n… and ${probs.length - 8} more` : ''), problems: probs };
  return { ok: true };
}
// Review fix 2026-11-09: every number and date the program calculates with is checked before a file is used,
// so one wrong value can never make the program unusable. Returns a list of plain-language problems (empty = fine).
export function dataProblems(data) {
  const out = []; const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const isNum = (v) => (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && D.parse(v) !== null);
  const num = (v, where, { opt = false, pos = false } = {}) => {
    if ((v === '' || v === null || v === undefined) && opt) return;
    if (!isNum(v)) return out.push(`${where}: "${v ?? ''}" is not a number`);
    if (pos && D.parse(String(v)) <= 0n) out.push(`${where}: must be above 0`);
  };
  const date = (v, where, { opt = false } = {}) => { if ((v === '' || v === null || v === undefined) && opt) return; if (typeof v !== 'string' || !ISO.test(v) || Number.isNaN(Date.parse(v))) out.push(`${where}: "${v ?? ''}" is not a valid date`); };
  const arr = (v, where) => { if (v !== undefined && !Array.isArray(v)) { out.push(`${where} is not a list`); return []; } return v || []; };
  const stocks = arr(data.stocks, 'Stocks'); const ids = new Set(stocks.map((x) => x?.id));
  // IDs are only letters, digits, - _ . (they are used inside the page and to find things again)
  const ID = /^[A-Za-z0-9_.-]{1,40}$/;
  for (const [list, name] of [['stocks', 'Stock'], ['setups', 'Setup'], ['errors', 'Mistake'], ['rejects', 'Reject reason']]) for (const x of arr(data[list], name + 's')) if (!x || !ID.test(String(x.id))) out.push(`${name} "${x?.id ?? ''}": not a valid ID`);
  for (const t of arr(data.trades, 'Trades')) {
    const w = `Trade ${t?.id ?? '?'}`; if (!t || typeof t !== 'object') { out.push('A trade is empty'); continue; }
    if (!ID.test(String(t.id))) out.push(`${w}: not a valid trade ID`);
    if (!ids.has(t.stockId)) out.push(`${w}: its stock is missing`);
    date(t.buyDate, w + ' buy date'); num(t.qty, w + ' shares', { pos: true }); num(t.buyPrice, w + ' buy price', { pos: true });
    for (const k of ['buyCommission', 'initialStop', 'currentStop', 'last', 'highest', 'ema10', 'capitalAtOpen']) num(t[k], `${w} ${k}`, { opt: true });
    date(t.nextReport, w + ' next report', { opt: true });
    // half stars (1.4.8) are still read here; migrate() clears them (decision 2026-11-10: whole stars only)
    if (t.stars !== undefined && t.stars !== null && !(typeof t.stars === 'number' && t.stars >= 0.5 && t.stars <= 5 && Math.round(t.stars * 2) === t.stars * 2)) out.push(`${w} stars: "${t.stars}" is not 1 to 5`);
    for (const x of arr(t.sales, w + ' sales')) { if (!ID.test(String(x?.id))) out.push(w + ': a sale has no valid ID'); date(x?.date, w + ' sale date'); num(x?.qty, w + ' sold shares', { pos: true }); num(x?.price, w + ' sell price'); num(x?.commission, w + ' sell commission', { opt: true }); }
  }
  // 1.8.13 (24-11-2026, first version after the restart): the parts the program reads at start-up and on every screen are
  // checked too, so one damaged value is reported here (and a bad file is refused by Restore) instead of stopping a screen.
  for (const [k, name] of [['trash', 'Trash'], ['changeLog', 'Change log'], ['stopHistory', 'Stop history'], ['splits', 'Splits'], ['reports', 'Reports']]) arr(data[k], name);
  for (const e of Array.isArray(data.trash) ? data.trash : []) if (!e || typeof e !== 'object' || typeof e.kind !== 'string') out.push('Trash: an item is not readable');
  if (data.counters !== undefined) { const c = data.counters; if (!c || typeof c !== 'object') out.push('Counters are not readable'); else for (const k of ['trade', 'seq', 'id']) if (c[k] !== undefined && !(Number.isInteger(c[k]) && c[k] >= 0)) out.push(`Counter ${k}: "${c[k]}" is not a whole number`); }
  settingProblems(data.settings, out);
  const cap = data.capital || {};
  if (cap.start) { num(cap.start.amount, 'Start capital'); date(cap.start.date, 'Start capital date'); }
  for (const f of arr(cap.flows, 'Deposits and withdrawals')) { num(f?.amount, 'Deposit/withdrawal amount', { pos: true }); date(f?.date, 'Deposit/withdrawal date'); }
  for (const dv of arr(data.dividends, 'Dividends')) { num(dv?.amount, 'Dividend amount'); date(dv?.payDate, 'Dividend date'); }
  // 1.8.0 Scans: runs need an ID, a date and a list of stocks; statuses need a known status (bad scan data can never stop the program)
  if (data.scans !== undefined) {
    if (!data.scans || typeof data.scans !== 'object') out.push('Scans are not readable');
    else {
      for (const r of arr(data.scans.runs, 'Scan runs')) { if (!r || !ID.test(String(r.id))) { out.push('A scan run has no valid ID'); continue; } date(r.date, `Scan run ${r.id} date`); const rows = arr(r.rows, `Scan run ${r.id} stocks`); if (rows.some((x) => !x || typeof x.s !== 'string' || !x.s.trim())) out.push(`Scan run ${r.scanner ?? r.id} (${r.date}): a stock has no ticker`); } // 1.8.13: a row without a ticker stopped Scans
      for (const l of arr(data.scans.lists ?? [], 'Scan lists')) { if (!l || !ID.test(String(l.id))) { out.push('A scan list has no valid ID'); continue; } arr(l.items, `Scan list ${l.name} stocks`); }
      for (const c of arr(data.scans.compares ?? [], 'Scan comparisons')) if (!c || !ID.test(String(c.id)) || !Array.isArray(c.scanners)) out.push('A saved comparison is not readable');
      for (const f of arr(data.scans.folders ?? [], 'Scan folders')) if (!f || !ID.test(String(f.id))) out.push('A scan folder has no valid ID');
      // 1.8.17: his own statuses; a stock's status must be one of them (old files: the three built-in ones)
      const sl = data.scans.statuses;
      if (sl !== undefined && (!Array.isArray(sl) || sl.some((x) => !x || typeof x.id !== 'string' || !x.id || typeof x.name !== 'string'))) out.push('Your statuses are not readable');
      if (Array.isArray(sl) && new Set(sl.map((x) => x?.id)).size !== sl.length) out.push('Two of your statuses have the same ID');
      const ids = new Set(Array.isArray(sl) && sl.length ? sl.filter((x) => x && typeof x.id === 'string').map((x) => x.id) : ['watch', 'near', 'rej']);
      if (data.scans.order !== undefined && (!Array.isArray(data.scans.order) || data.scans.order.some((k) => typeof k !== 'string'))) out.push('The scanner order is not readable');
      // 1.8.17 (A4, agreed 27-11-2026): his own order of the stocks inside a scanner, by scanner name
      const own = data.scans.own; if (own !== undefined && (!own || typeof own !== 'object' || Array.isArray(own) || Object.values(own).some((x) => !Array.isArray(x) || x.some((t) => typeof t !== 'string')))) out.push('Your own order of the scanner stocks is not readable');
      // 1.8.20: the Whole market screen address (empty, or filters as text)
      const fm = data.scans.fvMarket; if (fm !== undefined && fm !== null && (typeof fm !== 'object' || Array.isArray(fm) || typeof fm.q !== 'string')) out.push('The Whole market screen is not readable');
      const m = data.scans.marks; if (m !== undefined && (typeof m !== 'object' || Array.isArray(m) || m === null)) out.push('Scan statuses are not readable');
      else for (const [k, v] of Object.entries(m || {})) if (!v || !ids.has(v.st)) out.push(`Scan status of ${k} is not valid`);
    }
  }
  return out;
}
// 1.8.13: every setting the file has must fit the shape of its default (numbers as numbers, label lists as [limit, name]).
// Missing settings are fine (migrate fills them). Unknown extra keys are left alone. Empty is allowed only where the default is empty.
function settingProblems(s, out) {
  if (s === undefined) return; if (!s || typeof s !== 'object' || Array.isArray(s)) { out.push('Settings are not readable'); return; }
  const isNum = (v) => (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && D.parse(v) !== null);
  const numText = (v) => typeof v === 'string' && D.parse(v) !== null; // the screens read these as text (e.g. riskWarn.replace)
  const shown = (v) => (v === null ? 'empty' : `"${v ?? ''}"`);
  const walk = (v, def, where) => {
    if (v === undefined) return;
    if (Array.isArray(def)) {
      if (!Array.isArray(v)) return out.push(`Setting ${where} is not a list`);
      if (Array.isArray(def[0])) { v.forEach((p, i) => { if (!Array.isArray(p) || !isNum(p[0]) || typeof p[1] !== 'string') out.push(`Setting ${where}, line ${i + 1}: needs a limit and a name`); }); return; }
      if (!v.every(isNum)) out.push(`Setting ${where}: needs numbers`); return; // length not checked: the screens cope with any length, so older files are never refused for it
    }
    if (def && typeof def === 'object') { if (!v || typeof v !== 'object') return out.push(`Setting ${where} is not readable`); for (const k of Object.keys(def)) walk(v[k], def[k], `${where}.${k}`); return; }
    if (typeof def === 'number') { if (!isNum(v)) out.push(`Setting ${where}: ${shown(v)} is not a number`); return; }
    if (typeof def === 'string' && def !== '') { if (!numText(v)) out.push(`Setting ${where}: ${shown(v)} is not a number`); return; }
    if (def === '' && v !== '' && !numText(v)) out.push(`Setting ${where}: ${shown(v)} is not a number`);
  };
  const def = defaultSettings();
  for (const k of Object.keys(def)) { if (typeof def[k] === 'string' && Number.isNaN(Number(def[k])) && def[k] !== '') { if (s[k] !== undefined && typeof s[k] !== 'string') out.push(`Setting ${k} is not a text`); continue; } walk(s[k], def[k], k); }
}

// Notes from the last migrate() that he should see when the file opens (1.8.19); the app shows them once and empties the list.
export const MIGRATE_NOTES = [];
export function takeMigrateNotes() { const t = MIGRATE_NOTES.join(' '); MIGRATE_NOTES.length = 0; return t; }
// Migration hook: each future structure change is one step. Returns the (possibly upgraded) data.
export function migrate(data) {
  MIGRATE_NOTES.length = 0; // the notes always belong to the last file migrated
  const out = structuredClone(data);
  const base = emptyState();
  for (const k of Object.keys(base)) if (out[k] === undefined) out[k] = base[k];
  out.settings = { ...base.settings, ...out.settings };
  // 1.8.1: scans from 1.8.0 get the new parts (lists, folders, folded scanners)
  if (out.scans && typeof out.scans === 'object') out.scans = { ...emptyScans(), ...out.scans };
  // 1.8.17 (agreed 25-11-2026): My lists = lists (the old folders) with sections (the old lists). A section without a list
  // goes into one list "My list". Reject reasons on the chips become No character, Weak volume, Low RS; the others are
  // archived (stocks already rejected keep them). Done once.
  if (out.scans && typeof out.scans === 'object' && !out.meta.scans1817) {
    const sc = out.scans; sc.folders = Array.isArray(sc.folders) ? sc.folders : []; sc.lists = Array.isArray(sc.lists) ? sc.lists : [];
    const loose = sc.lists.filter((l) => l && !sc.folders.some((f) => f.id === l.folder));
    if (loose.length) { let f = sc.folders.find((x) => x.name === 'My list'); if (!f) { let id; do { id = nextId(out, 'sf'); } while (sc.folders.some((x) => x.id === id) || sc.lists.some((x) => x.id === id)); f = { id, name: 'My list' }; sc.folders.unshift(f); } for (const l of loose) l.folder = f.id; }
    if (Array.isArray(out.rejects)) rejects1817(out.rejects);
    out.meta.scans1817 = true;
  }
  // 1.8.19 (his rule 28-11-2026): each colour belongs to one status. A status whose colour is already used by one above it
  // (or not a known colour) gets the first free colour; the change is told to him when the file opens (MIGRATE_NOTES).
  // Checked at every opening (review 28-11-2026: an older version could bring doubles back); nothing changes when all is fine.
  if (out.scans && typeof out.scans === 'object') {
    const L = Array.isArray(out.scans.statuses) ? out.scans.statuses : []; const used = new Set();
    for (const x of L) {
      if (!x || typeof x !== 'object') continue;
      if (STATUS_COLORS.includes(x.color) && !used.has(x.color)) { used.add(x.color); continue; }
      const free = STATUS_COLORS.find((c) => !used.has(c) && !L.some((y) => y && y !== x && y.color === c));
      if (!free) continue; // more than 10 statuses: the rest keep their colour
      const by = STATUS_COLORS.includes(x.color) ? L.find((y) => y && y !== x && y.color === x.color) : null; const cap = (c) => c[0].toUpperCase() + c.slice(1);
      MIGRATE_NOTES.push(`${String(x.name)} is now ${cap(free)}` + (by ? `, because ${cap(x.color)} is used by ${String(by.name)}.` : '.'));
      x.color = free; used.add(free);
    }
    out.meta.status1819 = true;
  }
  // 1.7.0: a journal from before the Reports page gets the 3 example reports once (never again after he deletes them)
  if (!out.meta.reportsSeeded) { if (!Array.isArray(out.reports) || !out.reports.length) out.reports = exampleReports(); out.meta.reportsSeeded = true; }
  // 1.4.9: whole stars only. A half-star rating from 1.4.8 is cleared, so the trade shows as not rated and can be rated again.
  for (const t of out.trades || []) if (t && t.stars !== undefined && t.stars !== null && !Number.isInteger(t.stars)) t.stars = null;
  out.meta.schema = SCHEMA; out.meta.version = APP_VERSION;
  return out;
}

// B5: a new program version (or a structure change) is opening this file for the first time -> back up first
export function needsUpdateBackup(data) { return !!data && (data.meta?.version !== APP_VERSION || (data.meta?.schema ?? 0) < SCHEMA); }

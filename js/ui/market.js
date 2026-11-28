// 1.8.20 — the whole-market snapshot in THIS browser (IndexedDB), never in the journal file (agreed 28-11-2026).
// Each computer keeps its own copy; the screen address comes from the journal (scans.fvMarket).
import * as M from '../market.js';
import * as SC from '../scans.js';

const DB = 'tj-market', STORE = 'kv';
let dbP = null;
function db() {
  dbP ??= new Promise((res, rej) => {
    if (typeof indexedDB === 'undefined') { rej(new Error('no IndexedDB')); return; }
    const q = indexedDB.open(DB, 1);
    q.onupgradeneeded = () => q.result.createObjectStore(STORE);
    q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
  });
  return dbP;
}
async function get(k) { const d = await db(); return new Promise((res, rej) => { const q = d.transaction(STORE).objectStore(STORE).get(k); q.onsuccess = () => res(q.result ?? null); q.onerror = () => rej(q.error); }); }
async function put(k, v) { const d = await db(); return new Promise((res, rej) => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(v, k); t.oncomplete = () => res(true); t.onerror = () => rej(t.error); }); }

// what this browser has: the snapshot and how the last download went ({ at, ok, error })
export const MK = { snap: null, status: null, busy: false, loaded: false, running: null };

export async function load() {
  try { const s = await get('snap'); MK.snap = M.snapOk(s) ? s : null; MK.status = (await get('status')) || null; } catch (e) { console.error(e); }
  MK.loaded = true; SC.setMarket(M.marketOf(MK.snap));
}
// one download through his helper; a failed or wrong download never replaces the snapshot he has
// (review 28-11-2026) a click while the automatic download runs waits for it and gets its result
export function download(fetcher, q) {
  if (MK.running) return MK.running;
  MK.running = doDownload(fetcher, q).finally(() => { MK.running = null; });
  return MK.running;
}
async function doDownload(fetcher, q) {
  MK.busy = true;
  try {
    const now = Date.now(); const r = await fetcher(q);
    const made = r.ok ? M.makeSnapshot(r, now, q) : r;
    if (!made.ok) { MK.status = { at: now, ok: false, error: made.error }; try { await put('status', MK.status); } catch (e) { console.error(e); } return made; }
    MK.snap = made.snap; MK.status = { at: now, ok: true };
    SC.setMarket(M.marketOf(MK.snap));
    try { await put('snap', MK.snap); await put('status', MK.status); } catch (e) { console.error(e); return { ok: true, count: MK.snap.rows.length, note: 'Kept for this session only: the browser did not let Trade Journal save it.' }; }
    return { ok: true, count: MK.snap.rows.length };
  } finally { MK.busy = false; }
}
// after a failed automatic download, wait 30 minutes before trying again by itself (a click always tries)
// (review 28-11-2026) another window of this browser may have downloaded already: read again before deciding
export async function refresh() {
  try { const s = await get('snap'); const st = (await get('status')) || null; MK.status = st; if (M.snapOk(s) && (!MK.snap || s.fetchedAt !== MK.snap.fetchedAt)) { MK.snap = s; SC.setMarket(M.marketOf(MK.snap)); return true; } } catch (e) { console.error(e); }
  return false;
}
export const autoDue = (now, q = null) => M.needsDownload(MK.snap, now, q) && !(MK.status && !MK.status.ok && now - MK.status.at < 30 * 60000);
// the last download failed after the snapshot was made → its reason is shown in the Whole market row
export const lastFailed = () => (MK.status && !MK.status.ok && (!MK.snap || MK.status.at > MK.snap.fetchedAt) ? MK.status.error : null);

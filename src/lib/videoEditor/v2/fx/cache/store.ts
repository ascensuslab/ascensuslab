// Retouch (fx) — cache des analyses (spec §8.2, §8.3) : mémoire (LRU de 12 analyses
// décodées) → IndexedDB « ascensus-fx-v1 » (base À PART : celle de media.ts n'est pas
// touchée) → stockage partagé (SidecarRemote) → calcul.
//   - une seule tâche par besoin (single-flight), annulée seulement si TOUS ses appelants
//     abandonnent ;
//   - écriture une fois : "created" → synchronisé ; "exists" → un autre appareil a gagné :
//     ses octets sont téléchargés, remplacent la copie locale, et les abonnés sont prévenus
//     (tous les appareils convergent vers les mêmes octets) ; "local-only" → copie locale ;
//   - un envoi raté est réessayé (5 s, 30 s, 2 min, et au retour du réseau) ; flush() réessaie
//     tout de suite ;
//   - une entrée locale non synchronisée ne sert que si aucune entrée distante ne couvre le
//     besoin (hors ligne) ;
//   - IndexedDB : magasins « sidecars » ({bytes, at, size, synced, mediaId}, clé
//     `${identité}|${niveau}|${t0ms}-${t1ms}`) et « luts » ; LRU par `at` au-delà de 200 Mo ;
//     toute erreur dégrade en mémoire seule.
// Aucun accès au DOM à l'import (IndexedDB, fetch et l'événement « online » à l'usage).

import type { FxAnalysis, FxAnalysisLevel, FxSidecarCache, MediaIdentity, SidecarNeed, SidecarRemote } from "../types";

export const FX_IDB_NAME = "ascensus-fx-v1";
export const FX_IDB_VERSION = 1;
const STORE_SIDECARS = "sidecars";
const STORE_LUTS = "luts";
const MEM_MAX = 12;
const IDB_MAX_BYTES = 200 * 1024 * 1024;
const RETRY_MS = [5_000, 30_000, 120_000];
const LIST_TTL_MS = 10_000;
const TOUCH_MS = 3_600_000;
const EPS = 1e-3;

/* ─────────────── Règle de choix (identique partout) ─────────────── */

export interface ChoiceItem { level: FxAnalysisLevel; t0: number; t1: number }

/** Entrée retenue pour un besoin (spec §8.3) : couvre [t0, t1] ; un besoin « face » préfère le niveau
 *  visage puis le corps, un besoin « body » ne prend que le corps ; plus petite étendue, puis t0 le plus tôt. */
export function chooseSidecar<T extends ChoiceItem>(list: readonly T[], need: Pick<SidecarNeed, "level" | "t0" | "t1">): T | null {
  const levels: FxAnalysisLevel[] = need.level === "face" ? ["face", "body"] : ["body"];
  for (const lv of levels) {
    let best: T | null = null;
    for (const it of list) {
      if (it.level !== lv || !(it.t0 <= need.t0 + EPS && it.t1 >= need.t1 - EPS)) continue;
      if (!best) { best = it; continue; }
      const span = it.t1 - it.t0, bs = best.t1 - best.t0;
      if (span < bs - 1e-9 || (Math.abs(span - bs) <= 1e-9 && it.t0 < best.t0)) best = it;
    }
    if (best) return best;
  }
  return null;
}

/** Clé stable d'une identité de média. */
export function identityKey(id: MediaIdentity): string {
  return id.kind === "r2" ? `r2:${id.key}` : id.kind === "ct" ? `ct:${id.contentId}` : `local:${id.fileKey}`;
}
const ms = (t: number): number => Math.round(t * 1000);
const idbKeyOf = (prefix: string, level: FxAnalysisLevel, t0: number, t1: number): string => `${prefix}|${level}|${ms(t0)}-${ms(t1)}`;
/** Clé IndexedDB d'une analyse. */
export function sidecarIdbKey(id: MediaIdentity, level: FxAnalysisLevel, t0: number, t1: number): string {
  return idbKeyOf(identityKey(id), level, t0, t1);
}
/** (niveau, t0, t1) d'une clé IndexedDB, ou null. */
export function parseIdbKey(key: string): { prefix: string; level: FxAnalysisLevel; t0: number; t1: number } | null {
  const m = /^(.*)\|(face|body)\|(-?\d+)-(-?\d+)$/.exec(key);
  return m ? { prefix: m[1], level: m[2] as FxAnalysisLevel, t0: Number(m[3]) / 1000, t1: Number(m[4]) / 1000 } : null;
}

/* ─────────────── IndexedDB (dégradation silencieuse en mémoire) ─────────────── */

interface IdbEntry { bytes: Uint8Array; at: number; size: number; synced: boolean; mediaId?: string }

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}

let dbPromise: Promise<IDBDatabase | null> | null = null;
/** Base « ascensus-fx-v1 » partagée par le cache et les LUT (null = indisponible). */
export function openFxDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase | null>((res) => {
    try {
      const idb = (globalThis as { indexedDB?: IDBFactory }).indexedDB;
      if (!idb) { res(null); return; }
      const r = idb.open(FX_IDB_NAME, FX_IDB_VERSION);
      r.onupgradeneeded = () => {
        try {
          const db = r.result;
          if (!db.objectStoreNames.contains(STORE_SIDECARS)) db.createObjectStore(STORE_SIDECARS);
          if (!db.objectStoreNames.contains(STORE_LUTS)) db.createObjectStore(STORE_LUTS);
        } catch { /* la base reste inutilisable : mémoire seule */ }
      };
      r.onsuccess = () => {
        const db = r.result;
        try { db.onversionchange = () => { try { db.close(); } catch { /* déjà fermée */ } dbPromise = null; }; } catch { /* sans effet */ }
        res(db);
      };
      r.onerror = () => res(null);
      r.onblocked = () => res(null);
    } catch {
      res(null);
    }
  });
  return dbPromise;
}
/** Tests : oublie la base ouverte (nouveau indexedDB factice). */
export function resetFxDbForTests(): void { dbPromise = null; }

async function withStore<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const db = await openFxDb();
    if (!db) return undefined;
    const tx = db.transaction(store, mode);
    const done = new Promise<void>((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
    const v = await req(fn(tx.objectStore(store)));
    await done;
    return v;
  } catch {
    return undefined;
  }
}

/** Index léger des entrées (clé, at, taille), construit une fois par session par un curseur. */
async function scanSidecars(): Promise<Map<string, { at: number; size: number; synced: boolean; mediaId?: string }> | null> {
  try {
    const db = await openFxDb();
    if (!db) return null;
    const tx = db.transaction(STORE_SIDECARS, "readonly");
    const out = new Map<string, { at: number; size: number; synced: boolean; mediaId?: string }>();
    await new Promise<void>((res, rej) => {
      const c = tx.objectStore(STORE_SIDECARS).openCursor();
      c.onsuccess = () => {
        const cur = c.result;
        if (!cur) { res(); return; }
        const v = cur.value as IdbEntry;
        out.set(String(cur.key), { at: v?.at ?? 0, size: v?.size ?? 0, synced: !!v?.synced, mediaId: v?.mediaId });
        cur.continue();
      };
      c.onerror = () => rej(c.error);
    });
    return out;
  } catch {
    return null;
  }
}

/** LUT (FXL1) gardée dans la même base (moteur, LUT importées). */
export async function idbLutGet(id: string): Promise<Uint8Array | null> {
  const v = await withStore<unknown>(STORE_LUTS, "readonly", (s) => s.get(id));
  return v instanceof Uint8Array ? v : v instanceof ArrayBuffer ? new Uint8Array(v) : null;
}
export async function idbLutPut(id: string, bytes: Uint8Array): Promise<void> {
  await withStore(STORE_LUTS, "readwrite", (s) => s.put(bytes, id));
}

/* ─────────────── Cache ─────────────── */

interface MemEntry { mediaId: string; level: FxAnalysisLevel; t0: number; t1: number; an: FxAnalysis; synced: boolean; idbKey: string | null }

export interface SidecarCacheOptions {
  remote: SidecarRemote | null;
  /** false = mémoire seule (défaut : IndexedDB si disponible). */
  idb?: boolean;
  /** Octets FXA1 → analyse (lève FxSidecarError si invalide ou périmée). */
  load: (b: Uint8Array) => Promise<FxAnalysis>;
  /** Téléchargement d'une URL signée (défaut : fetch). */
  fetchBytes?: (url: string, signal?: AbortSignal) => Promise<Uint8Array>;
  /** Horloge (tests). */
  now?: () => number;
}

async function defaultFetch(url: string, signal?: AbortSignal): Promise<Uint8Array> {
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`The analysis couldn't be downloaded (${r.status}).`);
  return new Uint8Array(await r.arrayBuffer());
}

function abortError(): Error {
  const e = new Error("The operation was aborted.");
  e.name = "AbortError";
  return e;
}

export function createSidecarCache(o: SidecarCacheOptions): FxSidecarCache {
  const remote = o.remote, useIdb = o.idb !== false;
  const fetchBytes = o.fetchBytes ?? defaultFetch;
  const now = o.now ?? (() => Date.now());
  const mem = new Map<string, MemEntry>();               // clé mémoire : mediaId|niveau|t0ms-t1ms
  const listeners = new Set<(mediaId: string) => void>();
  const inflight = new Map<string, { p: Promise<FxAnalysis>; ctl: AbortController; users: number }>();
  const listCache = new Map<string, { at: number; list: Awaited<ReturnType<SidecarRemote["list"]>> }>();
  const pending = new Map<string, { mediaId: string; attempt: number; timer: ReturnType<typeof setTimeout> | null }>();
  /** Octets des envois en attente (indispensable sans IndexedDB). */
  const pendingBytes = new Map<string, Uint8Array>();
  let index: Map<string, { at: number; size: number; synced: boolean; mediaId?: string }> | null = null;
  const idbOff = !useIdb;
  let onlineHooked = false;

  const memKey = (mediaId: string, level: FxAnalysisLevel, t0: number, t1: number): string => `${mediaId}|${level}|${ms(t0)}-${ms(t1)}`;
  const emit = (mediaId: string): void => { for (const fn of listeners) { try { fn(mediaId); } catch { /* un abonné ne casse pas les autres */ } } };

  const remember = (e: MemEntry): void => {
    const k = memKey(e.mediaId, e.level, e.t0, e.t1);
    mem.delete(k);
    mem.set(k, e);
    while (mem.size > MEM_MAX) mem.delete(mem.keys().next().value as string);
  };

  /* IndexedDB */
  const idbGet = async (key: string): Promise<IdbEntry | null> => {
    if (idbOff) return null;
    const v = await withStore<IdbEntry | undefined>(STORE_SIDECARS, "readonly", (s) => s.get(key) as IDBRequest<IdbEntry | undefined>);
    if (!v || !(v.bytes instanceof Uint8Array || (v.bytes as unknown) instanceof ArrayBuffer)) return null;
    return { ...v, bytes: v.bytes instanceof Uint8Array ? v.bytes : new Uint8Array(v.bytes as unknown as ArrayBuffer) };
  };
  const idbIndex = async (): Promise<Map<string, { at: number; size: number; synced: boolean; mediaId?: string }>> => {
    if (idbOff) return new Map();
    if (!index) index = (await scanSidecars()) ?? new Map();
    return index;
  };
  const idbPut = async (key: string, v: IdbEntry): Promise<void> => {
    if (idbOff) return;
    const ok = await withStore(STORE_SIDECARS, "readwrite", (s) => s.put(v, key));
    if (ok === undefined) return;
    const ix = await idbIndex();
    ix.set(key, { at: v.at, size: v.size, synced: v.synced, mediaId: v.mediaId });
    // LRU par `at` au-delà de 200 Mo.
    let total = 0;
    for (const e of ix.values()) total += e.size;
    if (total > IDB_MAX_BYTES) {
      const old = [...ix.entries()].sort((p, q) => p[1].at - q[1].at);
      for (const [k, e] of old) {
        if (total <= IDB_MAX_BYTES) break;
        if (k === key) continue;
        await withStore(STORE_SIDECARS, "readwrite", (s) => s.delete(k));
        ix.delete(k);
        total -= e.size;
      }
    }
  };
  const idbDel = async (key: string): Promise<void> => {
    if (idbOff) return;
    await withStore(STORE_SIDECARS, "readwrite", (s) => s.delete(key));
    index?.delete(key);
  };
  /** Entrées locales (IndexedDB) d'une identité. */
  const idbCandidates = async (id: MediaIdentity): Promise<{ key: string; level: FxAnalysisLevel; t0: number; t1: number; synced: boolean }[]> => {
    const ix = await idbIndex(), pre = identityKey(id), out: { key: string; level: FxAnalysisLevel; t0: number; t1: number; synced: boolean }[] = [];
    for (const [key, e] of ix) {
      const p = parseIdbKey(key);
      if (p && p.prefix === pre) out.push({ key, level: p.level, t0: p.t0, t1: p.t1, synced: e.synced });
    }
    return out;
  };

  /** Charge une entrée IndexedDB (supprimée si invalide ou périmée). */
  const loadIdb = async (need: SidecarNeed, key: string): Promise<FxAnalysis | null> => {
    const v = await idbGet(key);
    if (!v) return null;
    let an: FxAnalysis;
    try { an = await o.load(v.bytes); } catch { await idbDel(key); return null; }
    if (now() - v.at > TOUCH_MS) void idbPut(key, { ...v, at: now() });
    remember({ mediaId: need.mediaId, level: an.header.level, t0: an.header.t0, t1: an.header.t1, an, synced: v.synced, idbKey: key });
    return an;
  };

  const listRemote = async (mediaId: string): Promise<Awaited<ReturnType<SidecarRemote["list"]>> | null> => {
    if (!remote) return null;
    const hit = listCache.get(mediaId);
    if (hit && now() - hit.at < LIST_TTL_MS) return hit.list;
    try {
      const list = await remote.list(mediaId);
      listCache.set(mediaId, { at: now(), list });
      return list;
    } catch {
      return null; // hors ligne
    }
  };

  /** Télécharge une entrée distante, la garde (synchronisée) et la charge. */
  const download = async (need: SidecarNeed, item: { level: FxAnalysisLevel; t0: number; t1: number; url: string }, signal?: AbortSignal): Promise<FxAnalysis | null> => {
    let bytes: Uint8Array;
    try { bytes = await fetchBytes(item.url, signal); } catch (e) { if ((e as Error)?.name === "AbortError") throw e; return null; }
    let an: FxAnalysis;
    try { an = await o.load(bytes); } catch { return null; }
    const key = need.identity ? sidecarIdbKey(need.identity, an.header.level, an.header.t0, an.header.t1) : null;
    if (key) await idbPut(key, { bytes, at: now(), size: bytes.byteLength, synced: true, mediaId: need.mediaId });
    remember({ mediaId: need.mediaId, level: an.header.level, t0: an.header.t0, t1: an.header.t1, an, synced: true, idbKey: key });
    return an;
  };

  const peek = (need: SidecarNeed): FxAnalysis | null => {
    const mine = [...mem.values()].filter((e) => e.mediaId === need.mediaId);
    const pick = chooseSidecar(mine.filter((e) => e.synced), need) ?? chooseSidecar(mine, need);
    return pick ? pick.an : null;
  };

  const resolve = async (need: SidecarNeed, signal?: AbortSignal): Promise<FxAnalysis | null> => {
    if (signal?.aborted) throw abortError();
    // 1. Mémoire (une entrée synchronisée fait foi).
    const mine = [...mem.values()].filter((e) => e.mediaId === need.mediaId);
    const mSynced = chooseSidecar(mine.filter((e) => e.synced), need);
    if (mSynced) { remember(mSynced); return mSynced.an; }
    // 2. IndexedDB (une entrée illisible est retirée et la suivante essayée).
    let local = need.identity ? await idbCandidates(need.identity) : [];
    for (let c = chooseSidecar(local.filter((e) => e.synced), need); c; c = chooseSidecar(local.filter((e) => e.synced), need)) {
      const an = await loadIdb(need, c.key);
      if (an) return an;
      local = local.filter((e) => e !== c);
    }
    // 3. Distant (pas pour un média local).
    if (remote && need.identity && need.identity.kind !== "local") {
      const list = await listRemote(need.mediaId);
      if (signal?.aborted) throw abortError();
      if (list && list !== "local-only") {
        let cands = list.slice();
        for (let r = chooseSidecar(cands, need); r; r = chooseSidecar(cands, need)) {
          const an = await download(need, r, signal);
          if (an) return an;
          cands = cands.filter((x) => x !== r);
        }
      }
    }
    // 4. Hors ligne / rien de distant : la copie locale non synchronisée, publiée dès que possible.
    const canPut = !!remote && !!need.identity && need.identity.kind !== "local";
    const mAny = chooseSidecar(mine, need);
    if (mAny) { if (canPut && mAny.idbKey && !mAny.synced && !pending.has(mAny.idbKey)) queuePut(mAny.mediaId, mAny.idbKey, 0); return mAny.an; }
    for (let c = chooseSidecar(local, need); c; c = chooseSidecar(local, need)) {
      const an = await loadIdb(need, c.key);
      if (an) { if (canPut && !c.synced && !pending.has(c.key)) queuePut(need.mediaId, c.key, 0); return an; }
      local = local.filter((e) => e !== c);
    }
    return null;
  };

  /** Publie une entrée : created → synchronisée ; exists → adopte le gagnant ; échec → réessai. */
  const publish = async (mediaId: string, key: string, bytes?: Uint8Array): Promise<FxAnalysis | null> => {
    if (!remote) return null;
    const data = bytes ?? pendingBytes.get(key) ?? (await idbGet(key))?.bytes;
    if (!data) { pending.delete(key); return null; }
    let r: Awaited<ReturnType<SidecarRemote["put"]>>;
    try {
      r = await remote.put(mediaId, data);
    } catch {
      if (idbOff) pendingBytes.set(key, data);
      queuePut(mediaId, key, (pending.get(key)?.attempt ?? -1) + 1);
      return null;
    }
    const p = pending.get(key);
    if (p?.timer) clearTimeout(p.timer);
    pending.delete(key);
    pendingBytes.delete(key);
    listCache.delete(mediaId);
    const markSynced = async (): Promise<void> => {
      const v = await idbGet(key);
      if (v) await idbPut(key, { ...v, synced: true, at: now() });
      for (const e of mem.values()) if (e.idbKey === key) e.synced = true;
    };
    if (r.status === "created") { await markSynced(); return null; }
    if (r.status === "local-only") return null;
    // "exists" : un autre appareil a gagné, ou une analyse déjà publiée couvre la nôtre (même
    // niveau ou corps : le serveur n'écrit pas une plage déjà couverte) — on télécharge ses
    // octets, qui remplacent notre copie, rangés sous LEUR niveau et LEUR plage.
    let win: Uint8Array;
    try { win = await fetchBytes(r.url); } catch { return null; }
    let an: FxAnalysis;
    try { an = await o.load(win); } catch { return null; }
    const pk = parseIdbKey(key);
    const wkey = pk ? idbKeyOf(pk.prefix, an.header.level, an.header.t0, an.header.t1) : key;
    if (!idbOff) {
      if (wkey !== key) await idbDel(key);
      await idbPut(wkey, { bytes: win, at: now(), size: win.byteLength, synced: true, mediaId });
    }
    for (const [k, e] of mem) if (e.idbKey === key || e.idbKey === wkey || (e.mediaId === mediaId && e.level === an.header.level && ms(e.t0) === ms(an.header.t0) && ms(e.t1) === ms(an.header.t1))) mem.delete(k);
    remember({ mediaId, level: an.header.level, t0: an.header.t0, t1: an.header.t1, an, synced: true, idbKey: wkey });
    emit(mediaId);
    return an;
  };

  function hookOnline(): void {
    if (onlineHooked) return;
    onlineHooked = true;
    try {
      const g = globalThis as { addEventListener?: (t: string, fn: () => void) => void };
      g.addEventListener?.("online", () => { void flush(); });
    } catch { /* pas d'événement : flush() et les minuteries suffisent */ }
  }

  function queuePut(mediaId: string, key: string, attempt: number): void {
    const cur = pending.get(key);
    if (cur?.timer) clearTimeout(cur.timer);
    hookOnline();
    const delay = RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)];
    const entry = { mediaId, attempt, timer: null as ReturnType<typeof setTimeout> | null };
    // Après le dernier palier, on attend le retour du réseau ou un flush().
    if (attempt < RETRY_MS.length) {
      entry.timer = setTimeout(() => { entry.timer = null; void publish(mediaId, key); }, delay);
      const t = entry.timer as unknown as { unref?: () => void };
      t.unref?.();
    }
    pending.set(key, entry);
  }

  async function flush(): Promise<void> {
    const jobs = [...pending.entries()].map(([key, p]) => { if (p.timer) clearTimeout(p.timer); p.timer = null; return publish(p.mediaId, key); });
    await Promise.all(jobs);
  }

  const ensure = (need: SidecarNeed, compute: (signal: AbortSignal) => Promise<Uint8Array>, signal?: AbortSignal): Promise<FxAnalysis> => {
    const key = memKey(need.mediaId, need.level, need.t0, need.t1) + `|${need.identity ? identityKey(need.identity) : "-"}`;
    let job = inflight.get(key);
    // Un travail abandonné (plus aucun appelant) peut mettre du temps à se terminer (chargement des
    // modèles) : un nouvel appelant ne le rejoint pas, il en relance un neuf (le `finally` de l'ancien
    // n'efface l'entrée que si elle est encore la sienne).
    if (job && job.ctl.signal.aborted) job = undefined;
    if (!job) {
      const ctl = new AbortController();
      const p = (async (): Promise<FxAnalysis> => {
        const hit = await resolve(need, ctl.signal);
        if (hit) return hit;
        const bytes = await compute(ctl.signal);
        if (ctl.signal.aborted) throw abortError();
        const an = await o.load(bytes);
        const h = an.header;
        const idbKey = need.identity ? sidecarIdbKey(need.identity, h.level, h.t0, h.t1) : null;
        remember({ mediaId: need.mediaId, level: h.level, t0: h.t0, t1: h.t1, an, synced: false, idbKey });
        if (idbKey) await idbPut(idbKey, { bytes, at: now(), size: bytes.byteLength, synced: false, mediaId: need.mediaId });
        if (remote && idbKey && need.identity && need.identity.kind !== "local") {
          const won = await publish(need.mediaId, idbKey, bytes);
          if (won) return won;
        }
        return an;
      })();
      job = { p, ctl, users: 0 };
      inflight.set(key, job);
      const j = job;
      p.then(() => undefined, () => undefined).finally(() => { if (inflight.get(key) === j) inflight.delete(key); });
    }
    const j = job;
    j.users++;
    if (!signal) return j.p;
    return new Promise<FxAnalysis>((res, rej) => {
      let done = false;
      const onAbort = (): void => {
        if (done) return;
        done = true;
        if (--j.users <= 0) j.ctl.abort();
        rej(abortError());
      };
      if (signal.aborted) { onAbort(); return; }
      signal.addEventListener("abort", onAbort, { once: true });
      j.p.then((v) => { if (done) return; done = true; signal.removeEventListener("abort", onAbort); res(v); },
        (e) => { if (done) return; done = true; signal.removeEventListener("abort", onAbort); rej(e); });
    });
  };

  const alias = async (mediaId: string, from: MediaIdentity, to: MediaIdentity): Promise<void> => {
    if (identityKey(from) === identityKey(to)) return;
    const local = await idbCandidates(from);
    for (const c of local) {
      const v = await idbGet(c.key);
      if (!v) continue;
      const key = sidecarIdbKey(to, c.level, c.t0, c.t1);
      await idbPut(key, { bytes: v.bytes, at: now(), size: v.size, synced: false, mediaId });
      for (const e of mem.values()) if (e.mediaId === mediaId && e.idbKey === c.key) { e.idbKey = key; e.synced = false; }
      if (remote && to.kind !== "local") await publish(mediaId, key, v.bytes);
    }
    // Sans IndexedDB, les octets ne sont pas gardés : la prochaine analyse de ce média sera publiée.
  };

  return {
    peek,
    resolve,
    ensure,
    alias,
    subscribe(fn) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    flush,
  };
}

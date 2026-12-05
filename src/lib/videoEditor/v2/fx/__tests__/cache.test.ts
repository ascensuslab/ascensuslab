// Retouch (fx) — cache des analyses (cache/store.ts) avec un IndexedDB factice et un
// stockage distant factice : single-flight, gagnant adopté ("exists"), entrée locale non
// synchronisée seulement hors couverture distante, règle de choix, alias, réessais.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { FxAnalysis, FxAnalysisLevel, MediaIdentity, SidecarListing, SidecarNeed, SidecarRemote } from "../types";
import { chooseSidecar, createSidecarCache, identityKey, idbLutGet, idbLutPut, parseIdbKey, resetFxDbForTests, sidecarIdbKey } from "../cache/store";

/* ─────────────── IndexedDB factice (le sous-ensemble utilisé) ─────────────── */

type Store = Map<string, unknown>;
class FakeRequest<T> {
  onsuccess: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onupgradeneeded: (() => void) | null = null;
  onblocked: (() => void) | null = null;
  result!: T;
  error: unknown = null;
}
/** Transaction : terminée quand toutes ses requêtes (curseurs compris) ont répondu. */
class FakeTx {
  oncomplete: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  error: unknown = null;
  private open = 0;
  constructor(private stores: Map<string, Store>) {}
  private begin(): void { this.open++; }
  private end(): void { if (--this.open === 0) setTimeout(() => { if (this.open === 0) this.oncomplete?.(); }, 0); }
  private reply<T>(f: () => T): FakeRequest<T> {
    const r = new FakeRequest<T>();
    this.begin();
    setTimeout(() => { r.result = f(); r.onsuccess?.(); this.end(); }, 0);
    return r;
  }
  objectStore(name: string): unknown {
    const s = this.stores.get(name)!;
    // Clonage structuré (les octets sont copiés, comme IndexedDB).
    const clone = (v: unknown): unknown => (v instanceof Uint8Array ? new Uint8Array(v) : v && typeof v === "object" && "bytes" in (v as object) ? { ...(v as object), bytes: new Uint8Array((v as { bytes: Uint8Array }).bytes) } : v);
    return {
      get: (k: string) => this.reply(() => clone(s.get(k))),
      put: (v: unknown, k: string) => { const c = clone(v); return this.reply(() => { s.set(k, c); return k; }); },
      delete: (k: string) => this.reply(() => { s.delete(k); return undefined; }),
      openCursor: () => {
        const r = new FakeRequest<unknown>();
        const keys = [...s.keys()].sort();
        let i = 0;
        this.begin();
        const step = (): void => {
          setTimeout(() => {
            if (i >= keys.length) { r.result = null; r.onsuccess?.(); this.end(); return; }
            const key = keys[i];
            r.result = { key, value: clone(s.get(key)), continue: () => { i++; step(); } };
            r.onsuccess?.();
          }, 0);
        };
        step();
        return r;
      },
    };
  }
}
function fakeIndexedDB(): { factory: unknown; data: Map<string, Store> } {
  const data = new Map<string, Store>();
  const db = {
    objectStoreNames: { contains: (n: string) => data.has(n) },
    createObjectStore: (n: string) => { data.set(n, new Map()); return {}; },
    transaction: () => new FakeTx(data),
    close: () => undefined,
    onversionchange: null as unknown,
  };
  const factory = {
    open: () => {
      const r = new FakeRequest<typeof db>();
      setTimeout(() => {
        r.result = db;
        if (!data.size) r.onupgradeneeded?.();
        r.onsuccess?.();
      }, 0);
      return r;
    },
  };
  return { factory, data };
}

/* ─────────────── Analyses factices ─────────────── */

const enc = (o: { level: FxAnalysisLevel; t0: number; t1: number; tag: string }): Uint8Array => new TextEncoder().encode(JSON.stringify(o));
async function load(b: Uint8Array): Promise<FxAnalysis> {
  const o = JSON.parse(new TextDecoder().decode(b)) as { level: FxAnalysisLevel; t0: number; t1: number; tag: string };
  if (o.tag === "corrupt") throw new Error("corrupt");
  return { id: `${o.level}:${o.tag}`, level: o.level, n: 1, header: { level: o.level, t0: o.t0, t1: o.t1 } } as unknown as FxAnalysis;
}

class FakeRemote implements SidecarRemote {
  store = new Map<string, Uint8Array>();     // url → bytes
  listing = new Map<string, SidecarListing[]>();
  puts: string[] = [];
  failPuts = 0;
  offline = false;
  async list(mediaId: string): Promise<SidecarListing[] | "local-only"> {
    if (this.offline) throw new Error("offline");
    return this.listing.get(mediaId) ?? [];
  }
  async put(mediaId: string, bytes: Uint8Array): Promise<{ status: "created" } | { status: "exists"; url: string } | { status: "local-only" }> {
    if (this.offline || this.failPuts > 0) { this.failPuts--; throw new Error("network"); }
    const o = JSON.parse(new TextDecoder().decode(bytes)) as { level: FxAnalysisLevel; t0: number; t1: number };
    const url = `https://r2/${mediaId}/${o.level}-${o.t0}-${o.t1}`;
    this.puts.push(url);
    if (this.store.has(url)) return { status: "exists", url };
    this.store.set(url, bytes);
    const l = this.listing.get(mediaId) ?? [];
    l.push({ level: o.level, t0: o.t0, t1: o.t1, size: bytes.byteLength, url });
    this.listing.set(mediaId, l);
    return { status: "created" };
  }
  fetch = async (url: string): Promise<Uint8Array> => { const b = this.store.get(url); if (!b) throw new Error("404"); return b; };
}

const R2: MediaIdentity = { kind: "r2", key: "crm/editor/media/p1/a.mov" };
const need = (o: Partial<SidecarNeed> = {}): SidecarNeed => ({ mediaId: "m1", identity: R2, level: "face", t0: 0, t1: 7, ...o });

let fake: ReturnType<typeof fakeIndexedDB>;
beforeEach(() => {
  fake = fakeIndexedDB();
  (globalThis as { indexedDB?: unknown }).indexedDB = fake.factory;
  resetFxDbForTests();
});
afterEach(() => {
  delete (globalThis as { indexedDB?: unknown }).indexedDB;
  resetFxDbForTests();
});

describe("règle de choix (chooseSidecar)", () => {
  const L = (level: FxAnalysisLevel, t0: number, t1: number): SidecarListing => ({ level, t0, t1, size: 1, url: `${level}${t0}-${t1}` });
  it("visage : niveau visage d'abord, puis corps ; corps : corps seulement", () => {
    const list = [L("body", 0, 10), L("face", 0, 10)];
    assert.equal(chooseSidecar(list, { level: "face", t0: 1, t1: 5 })!.level, "face");
    assert.equal(chooseSidecar([L("body", 0, 10)], { level: "face", t0: 1, t1: 5 })!.level, "body");
    assert.equal(chooseSidecar([L("face", 0, 10)], { level: "body", t0: 1, t1: 5 }), null);
  });
  it("plus petite étendue, puis t0 le plus tôt ; couverture exigée", () => {
    const list = [L("face", 0, 20), L("face", 2, 9), L("face", 1, 8), L("face", 3, 4)];
    assert.equal(chooseSidecar(list, { level: "face", t0: 3, t1: 7 })!.url, "face1-8");
    assert.equal(chooseSidecar(list, { level: "face", t0: 0, t1: 21 }), null);
  });
  it("clés : identité, niveau, millisecondes", () => {
    const k = sidecarIdbKey(R2, "body", 1.2345, 7.0004);
    assert.equal(k, "r2:crm/editor/media/p1/a.mov|body|1235-7000");
    assert.deepEqual(parseIdbKey(k), { prefix: identityKey(R2), level: "body", t0: 1.235, t1: 7 });
  });
});

describe("cache des analyses", () => {
  it("single-flight : un seul calcul pour des demandes simultanées", async () => {
    const remote = new FakeRemote();
    const cache = createSidecarCache({ remote, load, fetchBytes: remote.fetch });
    let calls = 0;
    const compute = async (): Promise<Uint8Array> => { calls++; await new Promise((r) => setTimeout(r, 20)); return enc({ level: "face", t0: 0, t1: 7, tag: "mine" }); };
    const [a, b] = await Promise.all([cache.ensure(need(), compute), cache.ensure(need(), compute)]);
    assert.equal(calls, 1);
    assert.equal(a, b);
    assert.equal(a.id, "face:mine");
    assert.equal(remote.puts.length, 1, "publié une fois");
    assert.equal(cache.peek(need())!.id, "face:mine");
    // Déjà en mémoire : plus de calcul.
    await cache.ensure(need(), compute);
    assert.equal(calls, 1);
  });

  it("« exists » : le gagnant remplace la copie locale et prévient une fois", async () => {
    const remote = new FakeRemote();
    const winner = enc({ level: "face", t0: 0, t1: 7, tag: "winner" });
    remote.store.set("https://r2/m1/face-0-7", winner); // écrit par un autre appareil, pas encore listé
    const cache = createSidecarCache({ remote, load, fetchBytes: remote.fetch });
    const events: string[] = [];
    cache.subscribe((id) => events.push(id));
    const an = await cache.ensure(need(), async () => enc({ level: "face", t0: 0, t1: 7, tag: "mine" }));
    assert.equal(an.id, "face:winner");
    assert.deepEqual(events, ["m1"]);
    const row = fake.data.get("sidecars")!.get(sidecarIdbKey(R2, "face", 0, 7)) as { bytes: Uint8Array; synced: boolean };
    assert.equal(new TextDecoder().decode(row.bytes), new TextDecoder().decode(winner));
    assert.equal(row.synced, true);
    assert.equal(cache.peek(need())!.id, "face:winner");
  });

  it("« exists » avec une analyse qui couvre déjà la nôtre (corps, plage plus large) : rangée sous SA clé", async () => {
    const remote = new FakeRemote();
    const winner = enc({ level: "body", t0: 0, t1: 10, tag: "winner" });
    remote.store.set("https://r2/m1/body-0-10", winner);
    // Le serveur n'écrit pas une plage déjà couverte : il renvoie l'analyse qui la couvre.
    remote.put = async () => ({ status: "exists", url: "https://r2/m1/body-0-10" });
    const cache = createSidecarCache({ remote, load, fetchBytes: remote.fetch });
    const events: string[] = [];
    cache.subscribe((id) => events.push(id));
    const an = await cache.ensure(need(), async () => enc({ level: "face", t0: 0, t1: 7, tag: "mine" }));
    assert.equal(an.id, "body:winner");
    assert.deepEqual(events, ["m1"]);
    const rows = fake.data.get("sidecars")!;
    assert.equal(rows.has(sidecarIdbKey(R2, "face", 0, 7)), false, "notre copie remplacée");
    const row = rows.get(sidecarIdbKey(R2, "body", 0, 10)) as { bytes: Uint8Array; synced: boolean };
    assert.equal(new TextDecoder().decode(row.bytes), new TextDecoder().decode(winner));
    assert.equal(row.synced, true);
    assert.equal(cache.peek(need())!.id, "body:winner");
    // Nouvelle session, même IndexedDB : le gagnant sert directement, rien n'est recalculé.
    const c2 = createSidecarCache({ remote, load, fetchBytes: async () => { throw new Error("no network"); } });
    assert.equal((await c2.resolve(need({ t0: 1, t1: 9 })))!.id, "body:winner");
  });

  it("une entrée locale non synchronisée ne sert que si rien de distant ne couvre", async () => {
    const remote = new FakeRemote();
    remote.failPuts = 1; // l'envoi échoue : la copie reste non synchronisée
    const c1 = createSidecarCache({ remote, load, fetchBytes: remote.fetch });
    await c1.ensure(need(), async () => enc({ level: "face", t0: 0, t1: 7, tag: "local" }));
    // Un autre appareil publie entre-temps.
    const theirs = enc({ level: "face", t0: 0, t1: 7, tag: "remote" });
    remote.store.set("https://r2/m1/face-0-7", theirs);
    remote.listing.set("m1", [{ level: "face", t0: 0, t1: 7, size: 1, url: "https://r2/m1/face-0-7" }]);
    // Nouvelle session (mémoire vide), même IndexedDB.
    const c2 = createSidecarCache({ remote, load, fetchBytes: remote.fetch });
    assert.equal((await c2.resolve(need()))!.id, "face:remote");
    // Hors ligne et rien de synchronisé ailleurs : la copie locale sert.
    fake = fakeIndexedDB(); (globalThis as { indexedDB?: unknown }).indexedDB = fake.factory; resetFxDbForTests();
    const off = new FakeRemote();
    off.failPuts = 1;
    const c3 = createSidecarCache({ remote: off, load, fetchBytes: off.fetch });
    await c3.ensure(need(), async () => enc({ level: "face", t0: 0, t1: 7, tag: "local" }));
    off.offline = true;
    const c4 = createSidecarCache({ remote: off, load, fetchBytes: off.fetch });
    assert.equal((await c4.resolve(need()))!.id, "face:local");
  });

  it("réessai : flush() republie, puis l'entrée est synchronisée", async () => {
    const remote = new FakeRemote();
    remote.failPuts = 1;
    const cache = createSidecarCache({ remote, load, fetchBytes: remote.fetch });
    await cache.ensure(need(), async () => enc({ level: "face", t0: 0, t1: 7, tag: "mine" }));
    assert.equal(remote.puts.length, 0);
    await cache.flush();
    assert.equal(remote.puts.length, 1);
    const row = fake.data.get("sidecars")!.get(sidecarIdbKey(R2, "face", 0, 7)) as { synced: boolean };
    assert.equal(row.synced, true);
  });

  it("une analyse « body » couvre un besoin « face » ; une entrée invalide est retirée", async () => {
    const remote = new FakeRemote();
    const cache = createSidecarCache({ remote, load, fetchBytes: remote.fetch });
    await cache.ensure(need({ level: "body" }), async () => enc({ level: "body", t0: 0, t1: 7, tag: "b" }));
    assert.equal(cache.peek(need({ level: "face", t0: 1, t1: 2 }))!.id, "body:b");
    fake.data.get("sidecars")!.set(sidecarIdbKey(R2, "face", 0, 3), { bytes: enc({ level: "face", t0: 0, t1: 3, tag: "corrupt" }), at: 1, size: 10, synced: true });
    const c2 = createSidecarCache({ remote: null, load });
    assert.equal((await c2.resolve(need({ t0: 0, t1: 3 })))!.id, "body:b", "la copie invalide est ignorée");
    assert.equal(fake.data.get("sidecars")!.has(sidecarIdbKey(R2, "face", 0, 3)), false, "et supprimée");
  });

  it("abandon : le calcul continue tant qu'un appelant attend, s'arrête quand tous partent", async () => {
    const cache = createSidecarCache({ remote: null, load, idb: false });
    let seen: AbortSignal | null = null;
    const compute = (sig: AbortSignal): Promise<Uint8Array> => { seen = sig; return new Promise((res, rej) => { const t = setTimeout(() => res(enc({ level: "face", t0: 0, t1: 7, tag: "x" })), 30); sig.addEventListener("abort", () => { clearTimeout(t); rej(new Error("aborted")); }); }); };
    const a1 = new AbortController(), a2 = new AbortController();
    const p1 = cache.ensure(need({ identity: null }), compute, a1.signal), p2 = cache.ensure(need({ identity: null }), compute, a2.signal);
    a1.abort();
    await assert.rejects(p1, /aborted/);
    const v = await p2;
    assert.equal(v.id, "face:x");
    assert.equal(seen!.aborted, false);
    const b1 = new AbortController();
    const first = seen;
    const p3 = cache.ensure(need({ identity: null, t1: 9 }), compute, b1.signal);
    for (let i = 0; seen === first && i < 200; i++) await new Promise((r) => setTimeout(r, 1)); // le calcul a commencé
    b1.abort();
    await assert.rejects(p3, /aborted/);
    assert.equal(seen!.aborted, true, "plus personne n'attend : calcul annulé");
  });

  it("abandon puis nouvel essai : un travail annulé qui traîne n'est pas rejoint, un neuf est lancé", async () => {
    const cache = createSidecarCache({ remote: null, load, idb: false });
    let calls = 0;
    // Le calcul ignore l'abandon pendant 40 ms (chargement des modèles).
    const compute = async (): Promise<Uint8Array> => { calls++; await new Promise((r) => setTimeout(r, 40)); return enc({ level: "face", t0: 0, t1: 7, tag: `c${calls}` }); };
    const a1 = new AbortController();
    const p1 = cache.ensure(need({ identity: null }), compute, a1.signal);
    a1.abort();
    await assert.rejects(p1, /aborted/);
    const a2 = new AbortController();
    const v = await cache.ensure(need({ identity: null }), compute, a2.signal);
    assert.equal(a2.signal.aborted, false);
    assert.equal(calls, 2, "un nouveau calcul, pas l'ancien annulé");
    assert.equal(v.id, "face:c2");
    await new Promise((r) => setTimeout(r, 60)); // l'ancien se termine : il n'efface pas l'entrée du neuf
    assert.equal(cache.peek(need({ identity: null }))!.id, "face:c2");
  });

  it("alias : un média local devenu r2 copie ses analyses et les publie", async () => {
    const remote = new FakeRemote();
    const LOCAL: MediaIdentity = { kind: "local", fileKey: "f1" };
    const cache = createSidecarCache({ remote, load, fetchBytes: remote.fetch });
    await cache.ensure(need({ identity: LOCAL }), async () => enc({ level: "face", t0: 0, t1: 7, tag: "l" }));
    assert.equal(remote.puts.length, 0, "un média local ne se publie pas");
    await cache.alias("m1", LOCAL, R2);
    assert.equal(remote.puts.length, 1);
    const row = fake.data.get("sidecars")!.get(sidecarIdbKey(R2, "face", 0, 7)) as { synced: boolean };
    assert.equal(row.synced, true);
  });

  it("LUT dans la même base", async () => {
    await idbLutPut("abc", new Uint8Array([1, 2, 3]));
    assert.deepEqual(Array.from((await idbLutGet("abc"))!), [1, 2, 3]);
    assert.equal(await idbLutGet("nope"), null);
  });

  it("sans IndexedDB : mémoire seule, sans erreur", async () => {
    delete (globalThis as { indexedDB?: unknown }).indexedDB; resetFxDbForTests();
    const cache = createSidecarCache({ remote: null, load });
    const an = await cache.ensure(need(), async () => enc({ level: "face", t0: 0, t1: 7, tag: "mem" }));
    assert.equal(an.id, "face:mem");
    assert.equal(cache.peek(need())!.id, "face:mem");
  });
});

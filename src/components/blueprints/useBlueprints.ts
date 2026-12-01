"use client";

// The Blueprints page's state (CS4 Blueprint mode's hook, CSW5 — the handoff's README 13). Two cases, one page:
//   - a new batch (?batch= absent): the reels put in, her, the quality — the draft, kept in this browser. Generate N
//     starts the batch (POST /api/blueprints/batches): every reel runs to the cut-outs and stops there.
//   - a batch (?batch=<id>): read from GET /api/blueprints/batches/<id>, again every 3 s while a reel is in flight; the
//     ticks (POST …/ok) show at once and are written behind; Make N videos (POST …/run); a band again (POST …/again);
//     another keyframe for a reel (POST …/keyframe).
// The page is drawn from `view` (src/lib/blueprintMode/view.ts batchView). Nothing paid runs without a press.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { fetchCharacters, type CharacterWithAssets } from "@/lib/characters";
import { REEL_BLUEPRINT, checksOf } from "@/lib/blueprintMode/spec";
import { batchView, type BatchRead, type BatchSummary, type BatchView, type ReelRead } from "@/lib/blueprintMode/view";

/** a reel put in (not started yet): our storage copy, and the Trending item it came from (its tile is veiled) */
export type DraftReel = { url: string; label: string; seconds: number | null; poster: string | null; itemId: string | null };
type Draft = { reels: DraftReel[]; characterId: string | null; settings: Record<string, string> };

const POLL_MS = 3000;
const spec = REEL_BLUEPRINT;
const DRAFT_KEY = "blueprints:draft:v2";
const settingsDefault = (): Record<string, string> => Object.fromEntries(spec.settings.map((s) => [s.key, s.default]));

function readDraft(): Draft {
  const empty: Draft = { reels: [], characterId: null, settings: settingsDefault() };
  try {
    const raw = JSON.parse(window.localStorage.getItem(DRAFT_KEY) ?? "null") as Partial<Draft> | null;
    if (!raw || typeof raw !== "object") return empty;
    const reels = Array.isArray(raw.reels)
      ? raw.reels
          .filter((r): r is DraftReel => !!r && typeof r.url === "string" && /^https:\/\//.test(r.url))
          .map((r) => ({ url: r.url, label: String(r.label ?? ""), seconds: typeof r.seconds === "number" ? r.seconds : null, poster: typeof r.poster === "string" ? r.poster : null, itemId: typeof r.itemId === "string" ? r.itemId : null }))
      : [];
    const settings = { ...empty.settings };
    for (const s of spec.settings) if (typeof raw.settings?.[s.key] === "string" && s.options.includes(raw.settings[s.key])) settings[s.key] = raw.settings[s.key];
    return { reels, characterId: typeof raw.characterId === "string" ? raw.characterId : null, settings };
  } catch {
    return empty;
  }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init, headers: init?.body ? { "Content-Type": "application/json" } : undefined });
  const b = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !b) throw new Error(b?.error ?? `HTTP ${res.status}`);
  return b;
}
const post = <T>(url: string, body: unknown) => call<T>(url, { method: "POST", body: JSON.stringify(body) });

export function useBlueprints() {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const batchId = sp?.get("batch") ?? null;

  const [characters, setCharacters] = useState<CharacterWithAssets[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetchCharacters()
      .then((cs) => live && setCharacters(cs))
      .catch(() => live && setCharacters([]));
    return () => {
      live = false;
    };
  }, []);

  // ── the draft (a new batch) — read once from this browser, written on each change ──
  const [draft, setDraft] = useState<Draft | null>(null);
  useEffect(() => queueMicrotask(() => setDraft(readDraft())), []);
  useEffect(() => {
    if (!draft) return;
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      /* no storage */
    }
  }, [draft]);
  const edit = useCallback((f: (d: Draft) => Draft) => setDraft((d) => f(d ?? { reels: [], characterId: null, settings: settingsDefault() })), []);
  const addReels = useCallback((rs: DraftReel[]) => edit((d) => ({ ...d, reels: [...d.reels, ...rs.filter((r) => !d.reels.some((x) => x.url === r.url || (!!r.itemId && x.itemId === r.itemId)))] })), [edit]);
  const removeReel = useCallback((url: string) => edit((d) => ({ ...d, reels: d.reels.filter((r) => r.url !== url) })), [edit]);
  const clearReels = useCallback(() => edit((d) => ({ ...d, reels: [] })), [edit]);
  const setCharacter = useCallback((id: string | null) => edit((d) => ({ ...d, characterId: id })), [edit]);
  const setSetting = useCallback((key: string, value: string) => edit((d) => ({ ...d, settings: { ...d.settings, [key]: value } })), [edit]);
  const characterId = draft?.characterId && characters?.some((c) => c.id === draft.characterId) ? draft.characterId : (characters?.[0]?.id ?? null);

  // ── a hand-off (Trending's or Saved's Select → "Open in Blueprints": ?reels=<ids>&for=<character>): each reel copied
  // to our storage (free, the store's shared copy when there is one), then the new batch's reels; the address is cleaned ──
  const handoff = sp?.get("reels") ?? "";
  const handoffFor = sp?.get("for") ?? "";
  const tookHandoff = useRef<string | null>(null);
  useEffect(() => {
    if (!handoff || tookHandoff.current === handoff) return;
    tookHandoff.current = handoff;
    const ids = handoff.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 50);
    type Clip = { url: string; seconds: number; handle: string; poster: string | null };
    const copy = (id: string) =>
      post<Clip>("/api/studio/clip", { reel_id: id }).then(
        (c): DraftReel => ({ url: c.url, label: c.handle ? `@${c.handle.replace(/^@/, "")}` : "Reel", seconds: c.seconds ?? null, poster: c.poster ?? null, itemId: id }),
        () => null,
      );
    void Promise.all(ids.map(copy)).then((got) => {
      const reels = got.filter((r): r is DraftReel => !!r);
      edit((d) => ({ ...d, reels, characterId: handoffFor || d.characterId }));
      if (reels.length < ids.length) setError(`${ids.length - reels.length} of ${ids.length} reels could not be copied to our storage.`);
      const q = new URLSearchParams(window.location.search);
      for (const k of ["reels", "for", "batch"]) q.delete(k);
      router.replace(`${path}${q.size ? `?${q}` : ""}`, { scroll: false });
    });
  }, [handoff, handoffFor, router, path, edit]);

  // ── the batch menu, and the price list for a new batch (read again after a press, and as a batch settles) ──
  const [batches, setBatches] = useState<BatchSummary[] | null>(null);
  const [priceList, setPriceList] = useState<Record<string, number>>({});
  const [listTick, setListTick] = useState(0);
  const readList = useCallback(() => setListTick((n) => n + 1), []);
  const resolution = draft?.settings.resolution ?? settingsDefault().resolution;
  useEffect(() => {
    let live = true;
    call<{ batches: BatchSummary[]; stepUsd: Record<string, number> }>(`/api/blueprints/batches?${new URLSearchParams({ blueprint: spec.id, resolution })}`).then(
      (b) => {
        if (!live) return;
        setBatches(b.batches);
        setPriceList(b.stepUsd);
      },
      () => live && setBatches((x) => x ?? []),
    );
    return () => {
      live = false;
    };
  }, [resolution, listTick]);

  // ── a batch (kept with its id: another ?batch= shows nothing of this one) ──
  const [batch, setBatch] = useState<BatchRead | null>(null);
  const [missingId, setMissingId] = useState<string | null>(null);
  const readBatch = useCallback(
    (id: string) =>
      call<{ batch: BatchRead }>(`/api/blueprints/batches/${id}`).then(
        (b) => setBatch(b.batch),
        (e: unknown) => {
          if (e instanceof Error && /no batch/i.test(e.message)) setMissingId(id);
        },
      ),
    [],
  );
  useEffect(() => {
    if (batchId) void readBatch(batchId);
  }, [batchId, readBatch]);
  const missing = !!batchId && missingId === batchId;

  const read = useMemo<BatchRead | null>(() => {
    if (batchId) return batch && batch.id === batchId ? batch : null;
    if (!draft) return null;
    const reels: ReelRead[] = draft.reels.map((r, i) => ({ id: r.url, index: i, label: r.label, clip: r.url, status: "queued", stopAfter: null, error: null, ok: [], steps: {} }));
    return { id: null, blueprint: spec.id, status: "draft", createdAt: null, characterId, settings: draft.settings, stepUsd: priceList, reels };
  }, [batchId, batch, draft, characterId, priceList]);
  const view = useMemo<BatchView | null>(() => (read ? batchView(spec, read) : null), [read]);

  // read again while a reel is in flight (and once more after it settles: the menu's waits)
  const inFlight = !!batchId && !!view && (view.running > 0 || batch?.status === "running" || batch?.status === "queued");
  useEffect(() => {
    if (!inFlight || !batchId) return;
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") void readBatch(batchId);
    }, POLL_MS);
    return () => {
      window.clearInterval(t);
      void readList();
    };
  }, [inFlight, batchId, readBatch, readList]);

  // ── the presses ──
  const [busy, setBusy] = useState<string | null>(null);
  const openBatch = useCallback((id: string | null) => {
    setError(null);
    const q = new URLSearchParams(sp?.toString() ?? "");
    if (id) q.set("batch", id);
    else q.delete("batch");
    const s = q.toString();
    router.replace(`${path}${s ? `?${s}` : ""}`, { scroll: false });
  }, [sp, router, path]);

  const guard = useCallback(async (key: string, f: () => Promise<void>) => {
    if (busy) return;
    setBusy(key);
    setError(null);
    try {
      await f();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }, [busy]);

  /** Generate N: the batch starts, every reel in, each running to the cut-outs */
  const start = useCallback(() => guard("start", async () => {
    if (!draft?.reels.length) return;
    if (!characterId) throw new Error("Pick a character first.");
    const b = await post<{ id: string }>("/api/blueprints/batches", {
      blueprint: spec.id, characterId, settings: draft.settings, reels: draft.reels.map((r) => ({ url: r.url, label: r.label })),
    });
    edit((d) => ({ ...d, reels: [] }));
    openBatch(b.id);
    readList();
  }), [guard, draft, characterId, edit, openBatch, readList]);

  /** Make N videos (the next check's press) for the reels ticked at the cut-outs */
  const pressNext = useCallback(() => guard("next", async () => {
    const n = view?.next;
    if (!batchId || !n) return;
    await post(`/api/blueprints/batches/${batchId}/run`, { check: n.check, reels: n.reels });
    await readBatch(batchId);
  }), [guard, view, batchId, readBatch]);

  /** a band again for these reels ("Swap again", "Cut out again for 1") */
  const again = useCallback((band: string, reels: readonly string[]) => guard(`again:${band}`, async () => {
    if (!batchId || !reels.length) return;
    await post(`/api/blueprints/batches/${batchId}/again`, { band, reels });
    await readBatch(batchId);
  }), [guard, batchId, readBatch]);

  /** Take this frame for Reel n */
  const takeFrame = useCallback((reel: string, at: number) => guard("frame", async () => {
    if (!batchId) return;
    await post(`/api/blueprints/batches/${batchId}/keyframe`, { reel, at });
    await readBatch(batchId);
  }), [guard, batchId, readBatch]);

  /** the tick (and OK all): shown at once, written behind; a refusal reads the batch again */
  const ok = useCallback(async (check: string, reelIds: readonly string[], on: boolean) => {
    if (!batchId || !reelIds.length) return;
    const ids = new Set(reelIds);
    setBatch((b) => b && {
      ...b,
      reels: b.reels.map((r) => (ids.has(r.id) ? { ...r, ok: on ? [...r.ok.filter((k) => k !== check), check] : r.ok.filter((k) => k !== check) } : r)),
    });
    try {
      await post(`/api/blueprints/batches/${batchId}/ok`, { check, reels: [...ids], ok: on });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      void readBatch(batchId);
    }
  }, [batchId, readBatch]);

  const character = characters?.find((c) => c.id === (read?.characterId ?? characterId)) ?? null;
  return {
    spec, checks: checksOf(spec), batchId, batch: read, view, missing, characters, character, characterId, draft,
    batches, busy, error, setError,
    addReels, removeReel, clearReels, setCharacter, setSetting, start, pressNext, again, takeFrame, ok, openBatch,
  };
}

export type BlueprintsState = ReturnType<typeof useBlueprints>;

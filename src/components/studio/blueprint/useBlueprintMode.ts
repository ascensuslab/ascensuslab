"use client";

// Blueprint mode's state (Create · Studio slice 4 — handoff 9a–9d). Two cases, one page:
//   - a new batch (no ?batch=): the reels you put in, her, the settings — the draft, kept in this browser per blueprint
//     (so the Image and Video drafts and this one never touch). Its first check's Run starts the batch.
//   - a batch (?batch=<id>): read from GET /api/blueprints/batches/<id>, again every few seconds while a reel is in
//     flight; the ticks (POST …/ok) show at once and are written behind; Run for N (POST …/run); leave a reel out
//     (DELETE /api/workflows/runs/<its run>).
// The page is drawn from `view` (src/lib/blueprintMode/view.ts batchView). Nothing paid runs without a press of Run.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { fetchCharacters, type CharacterWithAssets } from "@/lib/characters";
import { moved } from "@/components/ui/useReorder";
import { REEL_BLUEPRINT, blueprintOf, checksOf, type BlueprintSpec } from "@/lib/blueprintMode/spec";
import { batchView, type BatchRead, type BatchSummary, type BatchView, type ReelRead } from "@/lib/blueprintMode/view";

/** a reel put in (not started yet) */
export type DraftReel = { url: string; label: string; from: string; seconds: number | null };
type Draft = { reels: DraftReel[]; characterId: string | null; settings: Record<string, string> };

const POLL_MS = 3000;
const draftKey = (b: BlueprintSpec) => `blueprint-mode:draft:${b.id}`;
const settingsDefault = (b: BlueprintSpec): Record<string, string> => Object.fromEntries(b.settings.map((s) => [s.key, s.default]));

function readDraft(b: BlueprintSpec): Draft {
  const empty: Draft = { reels: [], characterId: null, settings: settingsDefault(b) };
  try {
    const raw = JSON.parse(window.localStorage.getItem(draftKey(b)) ?? "null") as Partial<Draft> | null;
    if (!raw || typeof raw !== "object") return empty;
    const reels = Array.isArray(raw.reels) ? raw.reels.filter((r): r is DraftReel => !!r && typeof r.url === "string" && /^https:\/\//.test(r.url)) : [];
    const settings = { ...empty.settings };
    for (const s of b.settings) if (typeof raw.settings?.[s.key] === "string" && s.options.includes(raw.settings[s.key])) settings[s.key] = raw.settings[s.key];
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

/** a failure in words, on the row it came from ("reels" = the input row) */
export type ModeError = { at: string; text: string };

export function useBlueprintMode() {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const spec = blueprintOf(sp?.get("blueprint")) ?? REEL_BLUEPRINT;
  const batchId = sp?.get("batch") ?? null;

  const [characters, setCharacters] = useState<CharacterWithAssets[] | null>(null);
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
  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (loadedFor.current === spec.id) return;
    loadedFor.current = spec.id;
    setDraft(readDraft(spec));
  }, [spec]);
  useEffect(() => {
    if (!draft) return;
    try {
      window.localStorage.setItem(draftKey(spec), JSON.stringify(draft));
    } catch {
      /* no storage */
    }
  }, [draft, spec]);
  const edit = useCallback((f: (d: Draft) => Draft) => setDraft((d) => f(d ?? { reels: [], characterId: null, settings: settingsDefault(spec) })), [spec]);
  const addReels = useCallback((rs: DraftReel[]) => edit((d) => ({ ...d, reels: [...d.reels, ...rs.filter((r) => !d.reels.some((x) => x.url === r.url))] })), [edit]);
  const removeReel = useCallback((url: string) => edit((d) => ({ ...d, reels: d.reels.filter((r) => r.url !== url) })), [edit]);
  /** drag to reorder: the reel at `from` goes to `to` */
  const moveReel = useCallback((from: number, to: number) => edit((d) => ({ ...d, reels: moved(d.reels, from, to) })), [edit]);
  const setCharacter = useCallback((id: string) => edit((d) => ({ ...d, characterId: id })), [edit]);
  const setSetting = useCallback((key: string, value: string) => edit((d) => ({ ...d, settings: { ...d.settings, [key]: value } })), [edit]);
  // her: the one picked, else the first character
  const characterId = draft?.characterId && characters?.some((c) => c.id === draft.characterId) ? draft.characterId : (characters?.[0]?.id ?? null);

  // ── a hand-off (Trending's or Saved's Select → ?reels=<ids>&for=<character>): each reel copied to our storage (free,
  // the store's shared copy when there is one), then the draft's reels (in place of any before); the address keeps
  // ?reels= while they copy (the page says so) and is cleaned after ──
  const [error, setError] = useState<ModeError | null>(null);
  const handoff = sp?.get("reels") ?? "";
  const handoffFor = sp?.get("for") ?? "";
  const handoffIds = useMemo(() => handoff.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 50), [handoff]);
  const tookHandoff = useRef<string | null>(null);
  useEffect(() => {
    if (!handoff || tookHandoff.current === handoff) return;
    tookHandoff.current = handoff;
    type Clip = { url: string; seconds: number; handle: string };
    const copy = (id: string) =>
      call<Clip>("/api/studio/clip", { method: "POST", body: JSON.stringify({ reel_id: id }) }).then(
        (c): DraftReel => ({ url: c.url, label: "Reel", from: c.handle ? `@${c.handle.replace(/^@/, "")}` : "", seconds: c.seconds ?? null }),
        () => null,
      );
    void Promise.all(handoffIds.map(copy)).then((got) => {
      const reels = got.filter((r): r is DraftReel => !!r);
      edit((d) => ({ ...d, reels, characterId: handoffFor || d.characterId }));
      if (reels.length < handoffIds.length) setError({ at: "reels", text: `${handoffIds.length - reels.length} of ${handoffIds.length} reels could not be copied to our storage.` });
      const q = new URLSearchParams(window.location.search);
      for (const k of ["reels", "for", "batch"]) q.delete(k);
      router.replace(`${path}${q.size ? `?${q}` : ""}`, { scroll: false });
    });
  }, [handoff, handoffIds, handoffFor, router, path, edit]);
  const copying = handoffIds.length;

  // ── the batch pick, and the price list for a new batch (read again after a press, and as a batch settles) ──
  const [batches, setBatches] = useState<BatchSummary[] | null>(null);
  const [priceList, setPriceList] = useState<Record<string, number>>({});
  const [listTick, setListTick] = useState(0);
  const readList = useCallback(() => setListTick((n) => n + 1), []);
  // the settings change the prices (the resolution); the rest of the draft does not
  const settingsKey = JSON.stringify(draft?.settings ?? {});
  useEffect(() => {
    let live = true;
    const q = new URLSearchParams({ blueprint: spec.id, ...(JSON.parse(settingsKey) as Record<string, string>) });
    call<{ batches: BatchSummary[]; stepUsd: Record<string, number> }>(`/api/blueprints/batches?${q}`).then(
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
  }, [spec.id, settingsKey, listTick]);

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
    const reels: ReelRead[] = draft.reels.map((r, i) => ({ id: r.url, index: i, label: r.from || r.label, clip: r.url, status: "queued", stopAfter: null, error: null, ok: [], steps: {} }));
    return { id: null, blueprint: spec.id, status: "draft", createdAt: null, characterId, settings: draft.settings, stepUsd: priceList, reels };
  }, [batchId, batch, draft, spec.id, characterId, priceList]);
  const view = useMemo<BatchView | null>(() => (read ? batchView(spec, read) : null), [spec, read]);

  // read again while a reel is in flight (and once more after it settles: the list's waits)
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
  const go = useCallback((id: string | null) => {
    setError(null);
    const q = new URLSearchParams(sp?.toString() ?? "");
    if (id) q.set("batch", id);
    else q.delete("batch");
    const s = q.toString();
    router.replace(`${path}${s ? `?${s}` : ""}`, { scroll: false });
  }, [sp, router, path]);

  /** Run for N: a new batch starts (every reel in, to the first check); a batch goes on to `check` for the reels
   *  OK'd at the check before */
  const press = useCallback(async (check: string) => {
    if (!view || busy) return;
    const row = view.items.find((i) => i.type === "check" && i.check.key === check);
    if (!row || row.type !== "check" || !row.run.reels.length) return;
    setBusy(check);
    setError(null);
    try {
      if (!batchId) {
        if (!draft?.reels.length) return;
        if (!characterId) throw new Error("Pick a character first.");
        const b = await post<{ id: string }>("/api/blueprints/batches", {
          blueprint: spec.id, characterId, settings: draft.settings, reels: draft.reels.map((r) => ({ url: r.url, label: r.from || r.label })),
        });
        edit((d) => ({ ...d, reels: [] }));
        go(b.id);
        void readList();
      } else {
        await post(`/api/blueprints/batches/${batchId}/run`, { check, reels: row.run.reels });
        await readBatch(batchId);
      }
    } catch (e) {
      setError({ at: check, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  }, [view, busy, batchId, draft, characterId, spec.id, edit, go, readList, readBatch]);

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
      setError({ at: check, text: e instanceof Error ? e.message : String(e) });
      void readBatch(batchId);
    }
  }, [batchId, readBatch]);

  /** leave a reel out: its run is stopped (it keeps its column, dimmed where it stopped) */
  const leaveOut = useCallback(async (reelId: string, at: string) => {
    if (!batchId) return;
    try {
      await call(`/api/workflows/runs/${reelId}`, { method: "DELETE" });
    } catch (e) {
      setError({ at, text: e instanceof Error ? e.message : String(e) });
    }
    await readBatch(batchId);
  }, [batchId, readBatch]);

  const character = characters?.find((c) => c.id === (read?.characterId ?? characterId)) ?? null;
  return {
    spec, checks: checksOf(spec), batchId, batch: read, view, missing, characters, character, characterId, draft, copying,
    batches, busy, error, setError,
    addReels, removeReel, moveReel, setCharacter, setSetting, press, ok, leaveOut, openBatch: go,
  };
}

export type BlueprintModeState = ReturnType<typeof useBlueprintMode>;

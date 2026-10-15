"use client";

// The Copy sheet's data (slice H2, 2026-10-14 — CHANGES §4 "Behaviour and rules"). Reads only, except the outfit pick
// (the one named call that spends before Queue — Claude Haiku 5.5, "under $0.01") and Queue itself.
//   useCopyCharacters   the user's characters (the characters list through the client cache)
//   useWorkflowChoices  `Video · Wan 3.0` + the saved workflows that take a clip and a character, each with its presets
//   useKeyBalance       what is left on the active Atlas key (the Workflows Run popover's read) — null = unknown
//   usePrice            the copy-run route's dry run of ONE run for a workflow / preset / character (cached by that key,
//                       debounced 250 ms) — the sheet folds it per reel (copyModel.priceOf)
//   useReelContext      GET /api/trending/copy-run?id= — a reel's making part (For, done, copies, Added by …), cached
//   picks               a module store of the outfit picks by reel + character (the lightbox re-targets the sheet and
//                       comes back: a pick that landed stays; the route reuses a pick it already made)
//   inputs              a module store of the sheet's inputs (H4: collapse, don't close — see the block)
//   queueCopy / markReel  Queue · the For row's Done / Retire

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { characterAvatar, fetchCharacters } from "@/lib/characters";
import { getLibrary, type LibraryCard, type PresetCard } from "@/lib/workflows/client";
import { useKeyMeta } from "@/components/shell/KeyMeta";
import { loadAtlasBalancesIfStale, useAtlasBalances } from "@/lib/useAtlasBalances";
import type { TrendingCopy } from "@/lib/trending/types";
import { CS_COPY, copyInputsOf, type DryPrice, type OutfitMode, type PickState } from "@/components/trending/copy/copyModel";

type Obj = Record<string, unknown>;

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const d = (await res.json().catch(() => null)) as (T & { error?: unknown }) | null;
  // `words`: the route answered its own words (an { error } body) — a network failure / a non-JSON answer has none
  if (!res.ok || !d) throw Object.assign(new Error(typeof d?.error === "string" ? d.error : `HTTP ${res.status}`), { status: res.status, words: typeof d?.error === "string" });
  return d;
}

// ── characters ──
export type CopyCharacter = { id: string; name: string; avatar: string | null };
export function useCopyCharacters(): CopyCharacter[] | null {
  const [list, setList] = useState<CopyCharacter[] | null>(null);
  useEffect(() => {
    let on = true;
    fetchCharacters()
      .then((cs) => on && setList(cs.map((c) => ({ id: c.id, name: c.name, avatar: characterAvatar(c) }))))
      .catch(() => on && setList([]));
    return () => {
      on = false;
    };
  }, []);
  return list;
}

// ── workflows ──
export type WorkflowChoice = { key: string; ref: string; presetId: string | null; name: string; sub: string };
export const DEFAULT_CHOICE: WorkflowChoice = { key: "builtin:video", ref: "builtin:video", presetId: null, name: "Video · Wan 3.0", sub: "480p · sound on" };

const subOf = (inputs: LibraryCard["inputs"], values: Obj = {}): string => {
  const v = (k: string) => (k in values ? values[k] : inputs.find((i) => i.key === k)?.default);
  const parts: string[] = [];
  const r = v("resolution");
  if (typeof r === "string" && r) parts.push(r);
  const a = v("audio");
  if (typeof a === "boolean") parts.push(a ? "sound on" : "sound off");
  return parts.join(" · ");
};
/** a card the sheet can run: it takes a clip and a character */
const runnable = (c: LibraryCard) => {
  const k = copyInputsOf(c.inputs);
  return !!k && (!!k.people || !!k.character);
};
export function choicesOf(builtins: readonly LibraryCard[], workflows: readonly LibraryCard[], presets: readonly PresetCard[]): WorkflowChoice[] {
  const out: WorkflowChoice[] = [];
  // the system workflows that copy a reel — a clip and the people in it (a characters list), the Video first (SD1,
  // 2026-10-15: + Video · Seedance 2.5; the Upscale's clip + character is a finished video, not a reel to copy)
  const video = builtins.find((b) => b.ref === "builtin:video");
  const others = builtins.filter((b) => b.ref !== "builtin:video" && !!copyInputsOf(b.inputs)?.people);
  const cards = [...(video ? [video] : []), ...others, ...workflows.filter(runnable)];
  for (const c of cards) {
    out.push({ key: c.ref, ref: c.ref, presetId: null, name: c.name, sub: subOf(c.inputs) });
    for (const p of presets.filter((x) => x.workflow === c.ref)) out.push({ key: `${c.ref}#${p.id}`, ref: c.ref, presetId: p.id, name: `${c.name} · ${p.name}`, sub: subOf(c.inputs, p.values) });
  }
  return out.length ? out : [DEFAULT_CHOICE];
}
export function useWorkflowChoices(): WorkflowChoice[] {
  const [list, setList] = useState<WorkflowChoice[]>([DEFAULT_CHOICE]);
  useEffect(() => {
    let on = true;
    getLibrary()
      .then((l) => on && setList(choicesOf(l.builtins, l.workflows, l.presets)))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, []);
  return list;
}

// ── the key's balance (Editor.tsx useBalance) ──
export function useKeyBalance(): { usd: number } | null {
  const { meta } = useKeyMeta();
  const bal = useAtlasBalances();
  const active = meta?.active?.id;
  useEffect(() => {
    if (active) loadAtlasBalancesIfStale();
  }, [active]);
  const b = active ? bal.byId[active] : undefined;
  return b && b.ok ? { usd: b.balance } : null;
}

// ── the price (the dry run) ──
const PRICES = new Map<string, Promise<DryPrice & { settings?: string }>>();
export function priceRequest(ref: string, presetId: string | null, characterId: string): Promise<DryPrice & { settings?: string }> {
  const key = `${ref}|${presetId ?? ""}|${characterId}`;
  let p = PRICES.get(key);
  if (!p) {
    p = call<DryPrice & { settings?: string }>("/api/trending/copy-run", {
      method: "POST",
      body: JSON.stringify({ workflow: { id: ref, ...(presetId ? { presetId } : {}) }, character: { id: characterId }, items: [], dryRun: true }),
    });
    p.catch(() => PRICES.delete(key));
    PRICES.set(key, p);
  }
  return p;
}
export function usePrice(ref: string, presetId: string | null, characterId: string | null): { dry: (DryPrice & { settings?: string }) | null; error: string | null } {
  const key = characterId ? `${ref}|${presetId ?? ""}|${characterId}` : "";
  const [got, setGot] = useState<{ key: string; dry: (DryPrice & { settings?: string }) | null; error: string | null } | null>(null);
  useEffect(() => {
    if (!characterId) return;
    let on = true;
    const t = setTimeout(() => {
      priceRequest(ref, presetId, characterId)
        .then((d) => on && setGot({ key, dry: d, error: null }))
        .catch((e: unknown) => on && setGot({ key, dry: null, error: e instanceof Error ? e.message : String(e) }));
    }, 250);
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [key, ref, presetId, characterId]);
  return got && got.key === key ? { dry: got.dry, error: got.error } : { dry: null, error: null };
}

// ── a reel's making part ──
export type ReelContext = {
  item: { id: string; handle: string; caption: string | null; seconds: number; added_by: string; created_at: string; network: string; status: string } | null;
  for_character_id: string | null;
  done_for: string[];
  copies: TrendingCopy[];
};
const CTX = new Map<string, Promise<ReelContext>>();
const ctxStore = { v: 0, subs: new Set<() => void>() };
const bump = () => {
  ctxStore.v++;
  for (const f of ctxStore.subs) f();
};
export function reelContext(id: string, fresh = false): Promise<ReelContext> {
  let p = fresh ? undefined : CTX.get(id);
  if (!p) {
    p = call<ReelContext>(`/api/trending/copy-run?id=${encodeURIComponent(id)}`);
    p.catch(() => CTX.delete(id));
    CTX.set(id, p);
  }
  return p;
}
/** a local change (Queue, Done): the reel's context as it is now, then the server's */
export function patchReelContext(id: string, f: (c: ReelContext) => ReelContext): void {
  const p = CTX.get(id);
  if (!p) return;
  CTX.set(id, p.then(f));
  bump();
}
export function refreshReelContext(id: string): void {
  void reelContext(id, true).then(bump, () => {});
}
export function useReelContext(id: string | null): ReelContext | null {
  const v = useSyncExternalStore(
    (f) => {
      ctxStore.subs.add(f);
      return () => ctxStore.subs.delete(f);
    },
    () => ctxStore.v,
    () => 0,
  );
  const [got, setGot] = useState<{ id: string; v: number; ctx: ReelContext | null } | null>(null);
  useEffect(() => {
    if (!id) return;
    let on = true;
    reelContext(id)
      .then((c) => on && setGot({ id, v, ctx: c }))
      .catch(() => on && setGot({ id, v, ctx: null }));
    return () => {
      on = false;
    };
  }, [id, v]);
  return got && got.id === id ? got.ctx : null;
}

// ── the outfit picks ──
const PICKS = new Map<string, PickState>();
const pickSubs = new Set<() => void>();
let pickV = 0;
const pickBump = () => {
  pickV++;
  for (const f of pickSubs) f();
};
export const pickKey = (reelId: string, characterId: string) => `${reelId}|${characterId}`;
export const pickOf = (reelId: string, characterId: string | null): PickState | null => (characterId ? (PICKS.get(pickKey(reelId, characterId)) ?? null) : null);

/** the one paid call before Queue (see the header): `again` = Try again (the route excludes what it offered before) */
export function requestPick(reelId: string, characterId: string, again = false): void {
  const k = pickKey(reelId, characterId);
  if (PICKS.get(k)?.kind === "reading") return;
  if (!again && PICKS.has(k)) return;
  PICKS.set(k, { kind: "reading" });
  pickBump();
  void call<{ pick_id: string | null; outfit_id: string | null; outfit?: { id: string; name: string; url: string }; reason: string; frames?: string[] }>("/api/trending/outfit-pick", {
    method: "POST",
    body: JSON.stringify({ reel_id: reelId, character_id: characterId, ...(again ? { again: true } : {}) }),
  })
    .then((a) => {
      PICKS.set(k, a.outfit_id && a.outfit ? { kind: "picked", pickId: a.pick_id ?? "", outfit: a.outfit, reason: a.reason, frames: a.frames ?? [] } : { kind: "failed", reason: a.reason });
      pickBump();
    })
    .catch((e: unknown) => {
      // H4: the route's own words (the day's cap, a gone reel, …); only no words (the network, a non-JSON answer) reads
      // "Couldn't reach the server — try again."
      PICKS.set(k, { kind: "failed", reason: pickFailureWords(e) });
      pickBump();
    });
}
/** a thrown pick request → the line the sheet shows (pure; the golden reads it) */
export function pickFailureWords(e: unknown): string {
  const words = (e as { words?: unknown } | null)?.words === true && e instanceof Error ? e.message.trim() : "";
  return words || CS_COPY.pickUnreachable;
}
/** re-render on any pick change */
export function usePicks(): number {
  return useSyncExternalStore(
    (f) => {
      pickSubs.add(f);
      return () => pickSubs.delete(f);
    },
    () => pickV,
    () => 0,
  );
}

// ── the sheet's inputs (H4, Daniel: "so I can go back and forth with that sidebar and look at the reel again without
// losing the input info") ──
// A module store like PICKS / PRICES: the sheet reads it on mount and writes it on every change, so collapsing the set
// sheet / going Back to Details and reopening finds everything as left, until the context ends. Keys: `set:<the reel ids,
// sorted>` (Select's sheet — one set at a time, a new key replaces the old) and `one:<reel id>` (the lightbox).
// Restore: the newest entry of the mode gives the SHARED settings (workflow, character, outfit mode, the outfit picked by
// hand); each reel's own part (its note, its row mode / hand pick, removed) comes from the newest entry that has it, for
// the reels in the sheet now — so a set whose reels changed keeps the shared settings and the notes of the reels still in
// it, and the lightbox moving to another reel keeps the shared settings and uses that reel's own note.
// Cleared: after Queue (that key — CopySheet), Clear / leaving Select mode (every set key — TrendingPage), the lightbox
// closing (every one key — Lightbox). A scope clear bumps its epoch: a sheet still open starts over.
export type Hand = { id: string; name: string; url: string };
export type SheetInputs = {
  choiceKey: string | null;
  charPicked: string | null;
  outfitMode: OutfitMode;
  rowMode: Record<string, OutfitMode>;
  byHand: Hand | null;
  rowHand: Record<string, Hand>;
  notes: Record<string, string>;
  removed: Record<string, true>;
};
export const EMPTY_INPUTS: SheetInputs = { choiceKey: null, charPicked: null, outfitMode: "auto", rowMode: {}, byHand: null, rowHand: {}, notes: {}, removed: {} };
type Scope = "one" | "set";
const INPUTS = new Map<string, SheetInputs>();
const inputsEpoch: Record<Scope, number> = { one: 0, set: 0 };
const inputsSubs = new Set<() => void>();
export const inputsKey = (mode: Scope, ids: readonly string[]): string => (mode === "one" ? `one:${ids[0] ?? ""}` : `set:${[...ids].sort().join(",")}`);
const scopeOf = (key: string): Scope => (key.startsWith("one:") ? "one" : "set");
/** the sheet's write (every change): the newest entry of its scope is the last one in the map */
export function saveInputs(key: string, v: SheetInputs): void {
  const scope = scopeOf(key);
  if (scope === "set") for (const k of [...INPUTS.keys()]) if (k !== key && scopeOf(k) === "set") INPUTS.delete(k);
  INPUTS.delete(key);
  INPUTS.set(key, v);
}
/** what a sheet opening on these reels starts from (null = nothing kept: the defaults) */
export function loadInputs(mode: Scope, ids: readonly string[]): SheetInputs | null {
  const entries = [...INPUTS.entries()].filter(([k]) => scopeOf(k) === mode).map(([, v]) => v).reverse();
  const latest = entries[0];
  if (!latest) return null;
  const out: SheetInputs = { ...latest, rowMode: {}, rowHand: {}, notes: {}, removed: {} };
  for (const id of ids) {
    const note = entries.find((e) => id in e.notes)?.notes[id];
    if (note !== undefined) out.notes[id] = note;
    const rm = entries.find((e) => id in e.rowMode)?.rowMode[id];
    if (rm) out.rowMode[id] = rm;
    const rh = entries.find((e) => id in e.rowHand)?.rowHand[id];
    if (rh) out.rowHand[id] = rh;
    if (latest.removed[id]) out.removed[id] = true;
  }
  return out;
}
/** a key (after Queue), or a whole scope ("set": Clear / leaving Select; "one": the lightbox closed) */
export function clearInputs(what: Scope | { key: string }): void {
  if (typeof what === "object") {
    INPUTS.delete(what.key);
    return;
  }
  let had = false;
  for (const k of [...INPUTS.keys()])
    if (scopeOf(k) === what) {
      INPUTS.delete(k);
      had = true;
    }
  if (!had) return;
  inputsEpoch[what]++;
  for (const f of inputsSubs) f();
}
/** a scope's clears so far (a sheet that is open when its scope is cleared starts over) */
export function useInputsEpoch(mode: Scope): number {
  return useSyncExternalStore(
    (f) => {
      inputsSubs.add(f);
      return () => inputsSubs.delete(f);
    },
    () => inputsEpoch[mode],
    () => 0,
  );
}

// ── Queue, the marks ──
export type QueueItem = { reel_id: string; outfit: { mode: OutfitMode; outfit_id: string | null; pick_id: string | null }; note: string };
export type QueueAnswer = { run_id: string; items: { reel_id: string; run_id: string }[] };
export function queueCopy(o: { ref: string; presetId: string | null; characterId: string; items: QueueItem[] }): Promise<QueueAnswer> {
  return call<QueueAnswer>("/api/trending/copy-run", {
    method: "POST",
    body: JSON.stringify({ source: "trending", workflow: { id: o.ref, ...(o.presetId ? { presetId: o.presetId } : {}) }, character: { id: o.characterId }, items: o.items, id: crypto.randomUUID() }),
  });
}
export function markReel(id: string, action: "done" | "undo" | "retire" | "unretire", characterId?: string): Promise<unknown> {
  return call("/api/trending/mark", { method: "POST", body: JSON.stringify({ id, action, ...(characterId ? { character_id: characterId } : {}) }) });
}

// ── remembered per browser ──
const LAST_WF = "rs.copy.workflow";
const LAST_CH = "rs.copy.character";
export const lastUsed = {
  workflow: (): string | null => {
    try {
      return localStorage.getItem(LAST_WF);
    } catch {
      return null;
    }
  },
  character: (): string | null => {
    try {
      return localStorage.getItem(LAST_CH);
    } catch {
      return null;
    }
  },
  keep: (k: "workflow" | "character", v: string) => {
    try {
      localStorage.setItem(k === "workflow" ? LAST_WF : LAST_CH, v);
    } catch {
      // not kept
    }
  },
};

/** a memo of an object by its JSON (the sheet's derived lists) */
export const useStable = <T,>(v: T): T => {
  const s = JSON.stringify(v);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => v, [s]);
};

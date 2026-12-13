// The Trending Lightbox's making part — the PURE model. No React, no network: TrendingMaking.tsx (the For row, Details'
// rows), PhoneLightbox.tsx, RecreateSheet.tsx (its Collapse words), the Studio's outfit default (studioView.ts) and the
// copies read (lib/trending/copies.ts) use it; scripts/trending-copy-golden.mts pins it.
//   - CS_COPY: the making part's words (For, Done, Retire, Details' labels) and Collapse
//   - THE outfit default rule (outfitNowOf, the Studio's): her ★ default outfit when she has one (Pick… with it), else None
//   - the Details Status words, the settle flip, the copies field (trending_copies: the copies queued before CR1/CR2)
// CR1 (2026-12-12, Bartolic's pick "Remove it from the Lightbox") took the Copy sheet away; CR2 (2026-12-13) took its
// server routes (the Queue, the price) and what only they used here: the price maths, the run items, the sheet's words.

import { runShortId } from "@/lib/displayIds";
import type { TrendingCopy } from "@/lib/trending/types";

// ── copy ──
export const CS_COPY = {
  /** Recreate's sheet (RecreateSheet.tsx): an icon, so it doesn't look like the settings are lost */
  collapse: "Collapse",
  collapseTip: "Collapse — your settings stay",
  // the lightbox (CR1, 2026-12-12: no Copy this reel… there, no `c` key)
  forLabel: "For",
  forPhone: (name: string) => `For ${name}`,
  /** a reel with no mapped character picks one in the For row */
  forPick: "For which character",
  forPickTip: "Done marks this reel for the chosen character",
  done: "Done",
  doneOn: "Done ✓",
  retire: "Retire",
  /** not drawn: the agency's retire taken back */
  retired: "Retired ✓",
  addedBy: "Added by",
  posted: "Posted",
  length: "Length",
  status: "Status",
  platform: "Platform",
  region: "Region",
} as const;

export type OutfitMode = "pick" | "own" | "none";

// ── lengths ──
/** "0:15" · "1:05" */
export function clock(sec: number): string {
  const s = Math.max(0, Math.round(Number.isFinite(sec) ? sec : 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// ── the outfit (Pick… · Own clothes · None) ──
/** an outfit as the Studio holds it: the wardrobe item's id, its picture, its name (displayNameOf) */
export type OutfitRef = { id: string; url: string; name: string };
/** THE default rule (the Studio's Video mode's; the Copy sheet's until CR1): nothing chosen yet (`mode` null) → her ★
*  default outfit when she has one (Pick… with that outfit), else None. A mode chosen stays; Pick… with no outfit picked
*  by hand wears her ★ default (none when she has none). `isDefault`: the outfit worn is her ★ default. Pure. */
export function outfitNowOf(mode: OutfitMode | null, byHand: OutfitRef | null, def: OutfitRef | null): { mode: OutfitMode; outfit: OutfitRef | null; isDefault: boolean } {
  if (mode === null) return def ? { mode: "pick", outfit: def, isDefault: true } : { mode: "none", outfit: null, isDefault: false };
  const outfit = mode === "pick" ? (byHand ?? def) : null;
  return { mode, outfit, isDefault: !!outfit && !!def && outfit.id === def.id };
}

// ── the lightbox's Details: Status, the copies, the settle ──
export type CopyState = { kind: "none" } | { kind: "queued" | "failed" | "copied"; run: string } | { kind: "done"; run: string | null };

/** The For row's character: the reel's mapped character (agency names → ours) when it has one — no picker; else the
*  one picked in the row, else the page's Character filter, else the last used, else the first of ours. Each candidate
*  counts only when it is one of ours. null = no characters at all. */
export function forChoiceOf(o: { mapped: string | null; picked: string | null; hint: string | null; last: string | null; ids: readonly string[] }): { id: string | null; mapped: boolean } {
  const ours = (x: string | null) => (x && o.ids.includes(x) ? x : null);
  if (ours(o.mapped)) return { id: o.mapped, mapped: true };
  return { id: ours(o.picked) ?? ours(o.hint) ?? ours(o.last) ?? o.ids[0] ?? null, mapped: false };
}

/** this reel's state for one character: our copy rows (the newest wins) over the done marks */
export function copyStateOf(copies: readonly TrendingCopy[] | undefined, doneFor: readonly string[], characterId: string | null): CopyState {
  if (!characterId) return { kind: "none" };
  const mine = (copies ?? []).filter((c) => c.character_id === characterId);
  const short = (c: TrendingCopy) => runShortId(c.batch_id ?? c.run_id);
  const queued = mine.find((c) => c.status === "queued");
  if (queued) return { kind: "queued", run: short(queued) };
  // Done is set by hand only — a settled copy is "copied", the mark alone is "done"
  if (doneFor.includes(characterId)) return { kind: "done", run: null };
  const copied = mine.find((c) => c.status === "done");
  if (copied) return { kind: "copied", run: short(copied) };
  const failed = mine.find((c) => c.status === "failed");
  if (failed) return { kind: "failed", run: short(failed) };
  return { kind: "none" };
}

/** Details' Status: `not made yet for Elena/Valentine` · `queued · run a41c` · `done for Elena/Valentine`; a failed
*  copy: `failed · run a41c`. No character: the words alone. */
export function statusWords(s: CopyState, name: string | null): string {
  if (s.kind === "queued") return `queued · run ${s.run}`;
  if (s.kind === "failed") return `failed · run ${s.run}`;
  if (s.kind === "copied") return `copied · run ${s.run}`;
  if (s.kind === "done") return name ? `done for ${name}` : "done";
  return name ? `not made yet for ${name}` : "not made yet";
}

/** a child run's terminal status → the copy row's (null = not settled yet). A cancelled run will never make the reel. */
export function settledStatusOf(runStatus: string): "done" | "failed" | null {
  if (runStatus === "done") return "done";
  if (runStatus === "failed" || runStatus === "cancelled") return "failed";
  return null;
}

/** the copies field: the user's trending_copies rows → per item, newest first */
export function copiesByItem(rows: readonly { item_id: string; character_id: string; run_id: string; batch_id: string | null; status: string; created_at: string }[]): Map<string, TrendingCopy[]> {
  const out = new Map<string, TrendingCopy[]>();
  const sorted = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
  for (const r of sorted) {
    if (r.status !== "queued" && r.status !== "done" && r.status !== "failed") continue;
    const l = out.get(r.item_id) ?? [];
    l.push({ character_id: r.character_id, run_id: r.run_id, batch_id: r.batch_id, status: r.status });
    out.set(r.item_id, l);
  }
  return out;
}

/** the run's note in History — also the settle's cheap guard (a child inherits its batch's params) */
export const COPY_RUN_NOTE = "Copied from Trending";

/** "12 Oct" (Details' Posted) */
export function postedOf(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  return `${d.getDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()]}`;
}

/** the phone's short character names ("Elena/Valentine" → "Elena") */
export const shortName = (name: string): string => name.split(/[/·,]/)[0]!.trim() || name;

/** Details' Reel rows (Platform · Region · Length · Added by · Posted · Status), the page's own rows kept (their values,
*  the phone's glyph) and the ones it does not carry added; the page's other rows (Views, Tags) after them. `status`
*  replaces the page's Status (the copy state per character). */
export function detailRowsOf<R extends { label: string; value: string }>(
  info: readonly R[],
  add: { seconds: number; addedBy: string; posted: string; status: string },
): (R | { label: string; value: string })[] {
  const by = new Map(info.map((r) => [r.label, r]));
  const out: (R | { label: string; value: string })[] = [];
  const put = (label: string, value: string) => {
    if (label === CS_COPY.status) out.push({ ...(by.get(label) ?? {}), label, value } as R);
    else if (by.has(label)) out.push(by.get(label)!);
    else if (value) out.push({ label, value });
  };
  put(CS_COPY.platform, "");
  put(CS_COPY.region, "");
  put(CS_COPY.length, add.seconds > 0 ? clock(add.seconds) : "");
  put(CS_COPY.addedBy, add.addedBy);
  put(CS_COPY.posted, add.posted);
  put(CS_COPY.status, add.status);
  const done = new Set(out.map((r) => r.label));
  for (const r of info) if (!done.has(r.label)) out.push(r);
  return out;
}

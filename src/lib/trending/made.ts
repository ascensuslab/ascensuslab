// HD1 (2026-12-19 — Adam: a Reel or photo that has been made goes to Done by itself, and still shows in All; To do = not
// made yet): what was made from each Trending item, by the ✦ badge's own rule — never a second one. The runs that used
// the item (lib/originals.ts runsOf over a whole post, n null: any of its pictures; the post's other id counted too,
// UB1) that have at least one finished output (lib/madeOutputs.ts, counted on the server by madeOutputsServer.ts) — the
// runs whose badge shows. An item's entry = the characters those runs were made for (the run's params.characterId, the
// same as "Done by <her>"; "" = a run made for none); no entry = nothing made. Status reads it (trendingModel
// statusOfRow). The server computes it (lib/trending/madeServer.ts) and answers it beside the view, so the page's
// re-filter of its held tiles says the same. PURE and CLIENT-SAFE (scripts/trending-ui-golden.mts).

import { runsOf, type OriginalUses } from "@/lib/originals";
import { postKeyOfItem } from "@/lib/trending/postKey";
import type { TrendingItem } from "@/lib/trending/types";

/** an item id → the characters it was made for ("" = a run with none); absent = not made */
export type MadeById = Readonly<Record<string, readonly string[]>>;
export const NO_MADE: MadeById = Object.freeze({});

type ItemKey = Pick<TrendingItem, "id" | "original_url">;

/** the runs that used any of these items (what is counted) — each once */
export function runsOfItems(items: readonly ItemKey[], uses: OriginalUses): string[] {
  const out = new Set<string>();
  for (const it of items) for (const r of runsOf(uses, it.id, null, postKeyOfItem(it))) out.add(r);
  return [...out];
}

/** the items made from: their runs with a finished output (`outputs`: a run → its outputs, as the badge counts them) */
export function madeOfItems(items: readonly ItemKey[], uses: OriginalUses, outputs: ReadonlyMap<string, number>): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const it of items) {
    const runs = runsOf(uses, it.id, null, postKeyOfItem(it)).filter((r) => (outputs.get(r) ?? 0) > 0);
    if (runs.length) out[it.id] = [...new Set(runs.map((r) => uses.charOf.get(r) ?? ""))];
  }
  return out;
}

/** made for the character (null = for anyone) */
export const isMadeFor = (made: readonly string[] | null | undefined, characterId: string | null): boolean =>
  !!made && made.length > 0 && (characterId === null || made.includes(characterId));

/** the answer's `made` read back (anything else → none) */
export function readMadeById(v: unknown): MadeById {
  if (!v || typeof v !== "object" || Array.isArray(v)) return NO_MADE;
  const out: Record<string, string[]> = {};
  for (const [k, xs] of Object.entries(v as Record<string, unknown>)) {
    if (Array.isArray(xs) && xs.every((x) => typeof x === "string")) out[k] = xs as string[];
  }
  return out;
}

/** two answers' made as one (a page read on adds its own); `a` kept when `b` adds nothing */
export function mergeMade(a: MadeById, b: MadeById): MadeById {
  const keys = Object.keys(b);
  if (!keys.length) return a;
  return { ...a, ...b };
}

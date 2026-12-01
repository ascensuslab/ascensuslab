// Her body pictures for a swap (Character swap's bust + body, the reel's bodyRefs). Bartolic, 2026-12-01: every
// character carries the same three pictures the reel recipe sends Seedream: her face ★, her bust-up with the white
// clothes greyed, and her half body with a white circle over the face, clothes greyed. The two body ones are extras
// with fixed labels (they are not slots: slot 08 stays her body ★ for Wan); when she has them they go first, bust then
// body, and her body pictures (★ first) follow. Pure: the Studio, the blueprints and the server read the same rule.

import type { CharacterAsset, CharacterWithAssets } from "@/lib/characters";

/** the extras' labels (Characters › her extras); matched without case or outer spaces */
export const SWAP_BUST_LABEL = "Bust, clothes grey";
export const SWAP_BODY_LABEL = "Body, no face, clothes grey";

const same = (a: string | null | undefined, b: string) => (a ?? "").trim().toLowerCase() === b.toLowerCase();

/** her swap body pictures: [made bust, made body] (those she has), then her body pictures ★ first; at most `max` */
export function swapBodyRefs(c: Pick<CharacterWithAssets, "assets"> | null, max: number): string[] {
  if (!c) return [];
  const extras: CharacterAsset[] = c.assets?.extra ?? [];
  const made = [SWAP_BUST_LABEL, SWAP_BODY_LABEL].map((l) => extras.find((a) => same(a.label, l))?.url).filter((u): u is string => !!u);
  const body = [...(c.assets?.body ?? [])].sort((a, b) => Number(b.is_default) - Number(a.is_default) || a.sort - b.sort).map((a) => a.url);
  return [...made, ...body.filter((u) => !made.includes(u))].slice(0, max);
}

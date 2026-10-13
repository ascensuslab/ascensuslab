// A workflow's people input as the Run popover and the editor's node fields read it (pure): the person list (1–3
// characters, each with an outfit and its picked versions) and the outfit a person shows. These lived in the Run
// sheet's fields module until the sheet's form was retired (Hairline U8, 2026-10-13 — U3a's popover and the board's
// node fields draw their own rows; only these two readers were still shared).

import type { CharacterRole, CharacterWithAssets } from "@/lib/characters";
import type { WardrobeItem } from "@/lib/wardrobe";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** one person of a people input: the saved character, its outfit (absent = the character's default, null = none) and
 *  the versions picked per role */
export type PersonValue = { characterId: string; outfitId?: string | null; refAssets?: Partial<Record<CharacterRole, string>> };
export const readPeople = (v: unknown): PersonValue[] =>
  Array.isArray(v)
    ? v.flatMap((x) =>
        isObj(x) && typeof x.characterId === "string"
          ? [
              {
                characterId: x.characterId,
                ...(x.outfitId !== undefined ? { outfitId: (x.outfitId as string | null) ?? null } : {}),
                ...(isObj(x.refAssets) ? { refAssets: x.refAssets as PersonValue["refAssets"] } : {}),
              },
            ]
          : [],
      )
    : [];

/** what the Outfit slot shows for a person: the picked outfit, the character's default (undefined), none (null) */
export function outfitOf(p: PersonValue | undefined, c: CharacterWithAssets | undefined, outfits: readonly WardrobeItem[]): WardrobeItem | null {
  if (!p || p.outfitId === null) return null;
  if (p.outfitId === undefined) return c?.default_outfit ?? null;
  return outfits.find((o) => o.id === p.outfitId) ?? null;
}

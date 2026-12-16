"use client";

// The character switched in the bar (CSW7): her pictures follow her (lib/studio/herSwitch.ts) — in the page's pictures (a
// plain model's bar; Character swap's picture to reproduce too, when it is one of hers), in Cut-out's and Depth map's
// picture, in Neon's pictures and in Describe & generate's References (RS1). One toast, about the bar on show. Character
// swap's her three and Carousel's face already follow the character (they are read from her) and are left alone.
// Answers whether it said so in a toast (HC1's Switch to her adds its own words only when it did not).
// HFD8: Motion control's and Seedance creative's picks made for the character before go (hwForHer, scForHer).

import { isVoiceEngine } from "@/lib/studio/voiceEngine";
import { SC_ENGINE, isScEngine, readScSettings, scForHer, scSettingsValue } from "@/lib/studio/seedanceCreative";
import { HW_ENGINE, hwForHer, hwSettingsValue, isHwEngine, readHwSettings } from "@/lib/studio/happywanEngine";
import { toast } from "@/components/ui/feedback";
import type { CharacterWithAssets } from "@/lib/characters";
import { DESCRIBE_ENGINE, describeSettingsValue, isDescribeEngine, readDescribeSettings } from "@/lib/studio/describeEngine";
import { herSwitchWords, switchHerPictures, switchHerRefs, type HerSwitch } from "@/lib/studio/herSwitch";
import type { StudioDraft } from "@/lib/studio/play";
import type { ToolsApi } from "../tools/useTools";

export function followHer(o: {
  draft: StudioDraft;
  setDraft: (f: (d: StudioDraft) => StudioDraft) => void;
  tools: ToolsApi;
  characters: readonly CharacterWithAssets[] | null;
  /** the character picked (null = Nobody) */
  id: string | null;
}): boolean {
  const { draft, tools } = o;
  const prev = o.characters?.find((c) => c.id === draft.characterId) ?? null;
  const next = o.characters?.find((c) => c.id === o.id) ?? null;
  const bar = switchHerPictures(draft.pictures, prev, next);
  // Describe & generate's References (kept in its settings, by file): any character's pictures there — the one before,
  // another, or one replaced since (RS2) — become the new character's, the rest stay
  const described = readDescribeSettings(draft.settings[DESCRIBE_ENGINE]);
  const refs = switchHerRefs(described.refs, prev, next, o.characters ?? []);
  const refsMoved = refs.replaced > 0 || refs.out.length > 0;
  o.setDraft((d) => {
    const settings = { ...d.settings };
    if (refsMoved) settings[DESCRIBE_ENGINE] = describeSettingsValue({ ...readDescribeSettings(d.settings[DESCRIBE_ENGINE]), refs: refs.refs });
    // HFD8 (the owner 12-13 09:56Z: "the defaults dont get replaced for aria??"): Motion control's and Seedance creative's
    // picks were for the character before — she starts from her own suggested references
    const hw = d.settings[HW_ENGINE] ? readHwSettings(d.settings[HW_ENGINE]) : null;
    if (hw && hwForHer(hw, o.id) !== hw) settings[HW_ENGINE] = hwSettingsValue(hwForHer(hw, o.id));
    const sc = d.settings[SC_ENGINE] ? readScSettings(d.settings[SC_ENGINE]) : null;
    if (sc && scForHer(sc, o.id) !== sc) settings[SC_ENGINE] = scSettingsValue(scForHer(sc, o.id));
    return { ...d, characterId: o.id, pictures: bar.pics, settings };
  });
  if (!prev || !next) return false;
  // the toast speaks of the bar on show: a plain model's or Character swap's pictures, Describe & generate's References,
  // else the tool's (Keyframe: none)
  // VE1: the Voice engine's bar shows no pictures (a reel at most): the kept ones follow her silently, no toast
  // SC1: Seedance creative's her references are read from her (hers again on a switch): no toast either; HW1: likewise
  let shown: HerSwitch | null = tools.key || isVoiceEngine(draft.model) || isScEngine(draft.model) || isHwEngine(draft.model) ? null : isDescribeEngine(draft.model) ? { pics: [], replaced: refs.replaced, out: refs.out } : bar;
  for (const k of ["cutout", "depth"] as const) {
    const input = tools.td[k].input;
    if (!input) continue;
    const r = switchHerPictures([input], prev, next);
    if (!r.replaced && !r.out.length) continue;
    tools.setInput(k, r.pics[0] ?? null);
    if (tools.key === k) shown = r;
  }
  const helperPics = tools.helper.draft?.pictures ?? [];
  const neon = switchHerPictures(helperPics, prev, next);
  if (neon.replaced || neon.out.length) tools.helper.setDraft((d) => ({ ...d, pictures: switchHerPictures(d.pictures, prev, next).pics }));
  if (tools.key === "neon") shown = neon;
  const words = shown && herSwitchWords(shown, prev.name, next.name);
  if (words) toast({ kind: "ok", ...words });
  return !!words;
}

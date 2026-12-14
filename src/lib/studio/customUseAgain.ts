// UA1 (2026-12-03, the owner: "after the image is done … the option to reuse … put all the inputs back in as they were
// for that image … sometimes we maybe just wanna change the model and everything was okay"; then: "just replace the
// button 'generate again' with 'use again'"): a Character swap or Describe & generate try's Use again puts that try's
// inputs back in the bar — the engine, her, the picture, the settings (Describe & generate's references and clothing as
// they were sent, its describe model, meta prompt and generation model) — and nothing runs. UA2 (the owner: "use again
// should be visible in the video … not visible on custom engines"): the Video Studio's Character swap try too (its reel,
// her, quality, match). Pure: no React, no network.

import { CHARACTER_SWAP_VIDEO } from "@/lib/characterSwap/video";
import { CHARACTER_SWAP, type HerThree } from "@/lib/studio/characterSwap";
import { DESCRIBE_ENGINE, describeSettingsValue, readDescribeSettings, type HerRef } from "@/lib/studio/describeEngine";
import { KREA2_ENGINE } from "@/lib/studio/krea2Engine";
import { QWEN21_ENGINE } from "@/lib/studio/qwen21Engine";
import { openedDraft, readStudioStamp, type StudioDraft } from "@/lib/studio/play";

type View = { studio?: unknown; inputs?: Record<string, unknown> | null };
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** the try's draft over `base` and, for Character swap, her three pictures as the run got them (`her`: the bar's
 *  overrides are worked out against the character's own by the caller); null = the try does not hold what was sent */
export function customUseAgainOf(view: View, base: StudioDraft): { draft: StudioDraft; her: HerThree | null } | null {
  const st = readStudioStamp(view.studio);
  if (!st || ![CHARACTER_SWAP, DESCRIBE_ENGINE, KREA2_ENGINE, QWEN21_ENGINE, CHARACTER_SWAP_VIDEO].includes(st.model)) return null;
  const d = openedDraft({ studio: view.studio, inputs: view.inputs, model: null, characterId: null }, base);
  if (!d || !d.pictures.length) return null;
  const i = view.inputs ?? {};
  if (st.model === DESCRIBE_ENGINE) {
    // the references and clothing exactly as sent (a Generate again with changed pictures sent its own), the rest stamped
    const urls = strs(i.refs);
    const labels = Array.isArray(i.refLabels) ? i.refLabels.map(str) : [];
    const cloth = str(i.clothing);
    const s = readDescribeSettings(st.settings);
    const refs: HerRef[] = urls.length ? urls.flatMap((url, k) => (url === cloth ? [] : [{ url, label: labels[k] || "Her picture" }])) : s.refs;
    const place = d.pictures[0].url;
    const clothing = cloth ? { [place]: { url: cloth, label: labels[urls.indexOf(cloth)] || "Clothing" } } : s.clothing;
    return { draft: { ...d, settings: { ...d.settings, [DESCRIBE_ENGINE]: describeSettingsValue({ ...s, refs, clothing }) } }, her: null };
  }
  // Q21: Qwen 2.1 likewise — the photo, her and the settings (Steps, Stop before generating) come back from the stamp
  if (st.model === KREA2_ENGINE || st.model === QWEN21_ENGINE) return { draft: d, her: null };
  const body = strs(i.bodyRefs);
  const face = str(i.face);
  return { draft: d, her: face ? { face, bust: body[0] ?? null, body: body[1] ?? null } : null };
}

/** her pictures the run got that are not the character's own: the bar's overrides (Her photos picks) to put back */
export function herOverridesOf(sent: HerThree, own: HerThree): Partial<HerThree> {
  const out: Partial<HerThree> = {};
  for (const k of ["face", "bust", "body"] as const) if (sent[k] !== own[k]) out[k] = sent[k];
  return out;
}

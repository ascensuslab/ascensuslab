// TE2 (2026-11-29, Adam: "Image Studio still lists video templates — not logical") — which Studio a prompt template
// belongs in, and its engine families per kind. Pure: no React, no network. TemplatePicker and /studio/templates read it.
//   templateKindOf(t)        → "image" | "video" | null (null = both Studios show it)
//   fitsKind(t, kind)        → whether that Studio lists it
//   engineFamily(kind, key)  → the family a tag names, read in that kind's families (the same key — "wan", "vega",
//                              "grok"… — exists in both: the kind separates them, never the key alone)
//   engineChoicesFor(kind,…) → the families a tag can be chosen from: that kind's Featured, then the given keys
// The rule for a template saved before TE2 (no `kind`): it has engine tags → video (TE1 only ever wrote them from Video
// Studio and /studio/templates' video chips, so every such tag is a video family); none → both Studios.
// CS1 (2026-11-30): kind "meta" = a meta prompt (Image Studio's combo step "Meta prompt": the text Neon reads the picture
// to reproduce with). Only that step lists them; no prompt menu does, and a kind-less template is never a meta one.

import { FEATURED_FAMILIES, familyByKey, type VideoFamily } from "@/lib/models/videoPicker";
import { IMAGE_FEATURED, imageFamilyByKey } from "@/lib/models/imagePicker";
import type { TemplateKind } from "@/lib/studio/play";

/** a template's Studio: its own kind, else (before TE2) video when it has engine tags, else null = both. Pure. */
export function templateKindOf(t: { kind?: TemplateKind | null; engines: readonly string[] }): TemplateKind | null {
  if (t.kind === "image" || t.kind === "video" || t.kind === "meta") return t.kind;
  return t.engines.length ? "video" : null;
}

/** whether a menu of this kind lists the template: its own kind; no kind = both Studios' prompt menus, never the meta
 *  prompt's (CS1). Pure. */
export const fitsKind = (t: { kind?: TemplateKind | null; engines: readonly string[] }, kind: TemplateKind): boolean => {
  const k = templateKindOf(t);
  return k ? k === kind : kind !== "meta";
};

/** a tag's family, read in that kind's families (curated, else the "x:" fallback; junk → null). Pure. */
export const engineFamily = (kind: TemplateKind, key: string): VideoFamily | null => (kind === "meta" ? null : kind === "image" ? imageFamilyByKey(key) : familyByKey(key));

/** the families a tag can be chosen from: the kind's Featured families, then the current one and those already tagged;
 *  a meta prompt has no engines (CS1: none) */
export const engineChoicesFor = (kind: TemplateKind, ...keys: (string | null | undefined)[]): string[] =>
  kind === "meta" ? [] : [...new Set([...(kind === "image" ? IMAGE_FEATURED : FEATURED_FAMILIES).map((f) => f.key), ...keys.filter((k): k is string => !!k)])];

/** the label of a template's Studio (TE2, /studio/templates); CS1: a meta prompt's */
export const KIND_LABEL: Record<TemplateKind, string> = { image: "Image", video: "Video", meta: "Meta prompt" };

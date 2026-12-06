// RD1j (2026-12-06, Adam): the Library → Studio hand-off. A Library photo's panel opens the Studio with that photo in the
// picture bar — as a Library pick, exactly the way the Studio's Library source adds it ({ url: the Library url, from
// "Library" }: Raw › Done's matching (wardrobeExtractedFrom.ts) reads that very url back from the run's stamp) — the
// character set to the photo's owner, and, for "Extract outfit in Studio", the account's outfit-extraction template
// (isOutfitExtraction on its name / prompt; several → the most recently used or updated) with the engine its last try
// used. Nothing is generated: the person presses Generate. PURE (client and server).
//   /studio?handoff=library&pic=<Library url>&label=<its label>&for=<character>[&template=<id>][&model=<engine>]
//   libraryStudioHref(h)       → that link (docs/CODE_MAP.md "Studio")
//   readLibraryHandoff(search) → the hand-off read back (an own-storage picture, a character id) or null
//   handedDraft(base, h, kind) → the Studio's page with it: the bar = this one picture, her, the engine (else the picture
//                                Studio's own if the page was on a video engine); prompt and template as they were (the
//                                template, when named, is applied by StudioPlay's ?template= path once the list is read),
//                                except a leftover outfit-extraction template when none is named (RD1m: unset, prompt cleared)
//   pickExtractionTemplate(templates, uses) → { template, model } | null

import { isOwnStorageUrl } from "@/lib/media";
import { isOutfitExtraction } from "@/lib/studio/outfitExtraction";
import { STUDIO_DEFAULT_MODEL, kindOfUrl, studioKindOf, type StudioDraft, type StudioKind, type StudioPic } from "@/lib/studio/play";

export const LIBRARY_HANDOFF = "library";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MODEL_RE = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._/:-]{0,160}$/i;
const LABEL_MAX = 120;

export type LibraryHandoff = {
  /** the picture as the Studio's Library source adds it */
  pic: StudioPic;
  characterId: string;
  templateId: string | null;
  model: string | null;
};

/** The Studio link for a Library photo. `label` = libraryLabel(it) (cut to 120 characters). Pure. */
export function libraryStudioHref(h: { url: string; label: string; characterId: string; templateId?: string | null; model?: string | null }): string {
  const q = new URLSearchParams();
  q.set("handoff", LIBRARY_HANDOFF);
  q.set("pic", h.url);
  q.set("label", (h.label || "Library picture").slice(0, LABEL_MAX));
  q.set("for", h.characterId);
  if (h.templateId) q.set("template", h.templateId);
  if (h.model) q.set("model", h.model);
  return `/studio?${q.toString()}`;
}

/** The hand-off a Studio URL carries (`?handoff=library`), or null: the picture must be our own storage's, the character
 *  an id; a template id or a model that does not read → left out. Pure. */
export function readLibraryHandoff(search: string | URLSearchParams): LibraryHandoff | null {
  const q = typeof search === "string" ? new URLSearchParams(search) : search;
  if (q.get("handoff") !== LIBRARY_HANDOFF) return null;
  const url = (q.get("pic") ?? "").trim();
  const who = (q.get("for") ?? "").trim();
  if (!isOwnStorageUrl(url) || !UUID_RE.test(who)) return null;
  const t = (q.get("template") ?? "").trim();
  const m = (q.get("model") ?? "").trim();
  const label = (q.get("label") ?? "").trim().slice(0, LABEL_MAX) || "Library picture";
  return {
    pic: { url, kind: kindOfUrl(url), label, from: "Library" },
    characterId: who.toLowerCase(),
    templateId: UUID_RE.test(t) ? t.toLowerCase() : null,
    model: MODEL_RE.test(m) ? m : null,
  };
}

/** RD1m (2026-12-06, Adam): a hand-off that names no template ("Use in Studio") and finds an outfit-extraction template
 *  left on the page (the last "Extract outfit in Studio": isOutfitExtraction on its prompt / name) → that template unset
 *  and its prompt cleared, so the outfit is not extracted again; any other template or prompt stays. A hand-off naming a
 *  template keeps the page as it was (the ?template= path applies it). Pure. */
export function leftoverExtractionCleared(base: StudioDraft, h: Pick<LibraryHandoff, "templateId">): StudioDraft {
  if (h.templateId || !base.template || !isOutfitExtraction(base.prompt, base.template.name)) return base;
  return { ...base, template: null, prompt: "" };
}

/** The Studio's page with the hand-off: the bar holds this one picture, her picked, the engine named (else the page's own
 *  when it is a picture engine, else the picture Studio's default); a leftover extraction template cleared when none is
 *  named (leftoverExtractionCleared). `kindOf` = the Studio's studioKindOf. Pure. */
export function handedDraft(base: StudioDraft, h: LibraryHandoff, kindOf: (model: string) => StudioKind): StudioDraft {
  const model = h.model ?? (kindOf(base.model) === "image" ? base.model : STUDIO_DEFAULT_MODEL.image);
  return { ...leftoverExtractionCleared(base, h), model, pictures: [h.pic], characterId: h.characterId };
}

type TemplateLike = { id: string; name: string; prompt: string; kind?: StudioKind | null; updatedAt: string };
/** a try made with a template (its run's stamp): the template id, the engine, when */
export type TemplateUse = { template: string; model: string | null; at: string };

const time = (iso: string | null | undefined): number => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t : 0;
};

/** The account's outfit-extraction template to hand over: among the templates that extract an outfit (isOutfitExtraction on
 *  the prompt or the name; not a video one), the most recently used (its newest try in `uses`) or updated — a tie keeps the
 *  list's order; its engine = the model of its newest try (a picture engine id), else null. None → null. Pure. */
export function pickExtractionTemplate<T extends TemplateLike>(templates: readonly T[], uses: readonly TemplateUse[]): { template: T; model: string | null } | null {
  let best: { template: T; at: number } | null = null;
  for (const t of templates) {
    if (t.kind === "video" || !isOutfitExtraction(t.prompt, t.name)) continue;
    const id = t.id.toLowerCase();
    const used = uses.filter((u) => u.template.toLowerCase() === id).reduce((a, u) => Math.max(a, time(u.at)), 0);
    const at = Math.max(used, time(t.updatedAt));
    if (!best || at > best.at) best = { template: t, at };
  }
  if (!best) return null;
  const id = best.template.id.toLowerCase();
  const last = uses
    .filter((u) => u.template.toLowerCase() === id && typeof u.model === "string" && MODEL_RE.test(u.model) && studioKindOf(u.model) === "image")
    .sort((a, b) => time(b.at) - time(a.at))[0];
  return { template: best.template, model: last?.model ?? null };
}

/** The hover tips' words (one place: the golden reads them). */
export const HANDOFF_WORDS = {
  extract: "Extract outfit in Studio",
  extractAgain: "Extract again in Studio",
  useInStudio: "Use in Studio",
  seeRaw: "See raw photo",
  extractTip: (template: string | null, who: string) =>
    template
      ? `Opens the Studio with ${template}, this photo and ${who} ready — you press Generate`
      : `Opens the Studio with this photo and ${who} ready (no outfit extraction template found yet) — you press Generate`,
  inStudioTip: (who: string) => `Opens the Studio with this outfit in the picture bar and ${who} picked — no template, nothing generated`,
  seeRawTip: "Open the raw photo this outfit was extracted from, side by side with it",
  noTemplate: "No outfit extraction template",
  noTemplateDetail: "The photo and the character are in the Studio. Write the prompt, or save one as a template, then Generate.",
} as const;

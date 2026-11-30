// The Image mode's three catalog edit models. PURE, client-safe: the Studio (imageView.ts), the system workflow
// builtin:image-edit (its message and final scripts get these facts as literal fields — builtins/imageEdit.ts) and the
// goldens read it.
// Each takes a picture list (the photo first, then the references) + a prompt, runs on the user's own key and is priced
// by the dry run's quote. The facts are the catalog schemas' (scripts/fixtures/models/schemas — the studio golden holds
// each to its fixture: the list field, its maxItems, the settings' options and defaults):
//   - Nano Banana 2 — `google/nano-banana-2/edit-developer` (deliberately 2, not 2.1; the model the carousel runs):
//     `images` ≤ 14, aspect_ratio (no default: the model decides), resolution 1k · 2k · 4k.
//   - Grok Imagine Image 2.0 — `xai/grok-imagine-image-2.0/edit`: `image_urls` ≤ 5. Its cheaper "-developer" twin takes
//     only 3 pictures, so the non-developer id is used. Its schema documents how a prompt cites the pictures:
//     <IMAGE_0>, <IMAGE_1> … (0-based) — the writer uses exactly that.
//   - GPT Image 2 — `openai/gpt-image-2-developer/edit`: `images` ≤ 10, size, quality (billed by image tokens: an
//     estimate, "≈").
// The settings shown are the ones a picture's look depends on (aspect ratio / size / quality / resolution); every other
// schema field stays at its default.

import { classicLabels, shownSizeOptions } from "@/lib/models/sizeClass";

export type EditModelKey = "nano" | "grok" | "gpt";
/** how the prompt names the pictures: plain words ("the first picture") — or the schema's own tokens (Grok: <IMAGE_0>) */
export type EditNaming = "ordinal" | "grok";
export type EditOption = { value: string; label: string };
export type EditSettingSpec = {
  /** the schema's field name */
  key: string;
  label: string;
  options: readonly EditOption[];
  /** the schema's default; null = it has none — "Auto", nothing sent, the model decides */
  default: string | null;
};
export type EditModel = {
  key: EditModelKey;
  /** the catalog id the workflow's model step runs */
  id: string;
  /** the switch's word and every line's model name (Model disclosure: the model, never the host) */
  label: string;
  /** the schema's picture-list field */
  list: "images" | "image_urls";
  /** pictures in all, the photo included (the list's maxItems) */
  max: number;
  naming: EditNaming;
  /** the longest prompt it takes (Grok's schema: 8000 characters; the others state none — the workflow's own cap) */
  promptMax: number;
  settings: readonly EditSettingSpec[];
  /** the default tier's price per picture on the price list — the first paint until the dry run's quote answers */
  listUsd: number;
  /** billed by tokens: the provider's own figure is an estimate (≈) */
  listEstimated: boolean;
  /** a price per picture SENT, on top (Grok's schema: "Each input image is billed at $0.01") — the dry run's quote is
   *  asked without the pictures (they come from her character step), so the Studio adds it in words */
  perPictureUsd?: number;
};

const opts = (values: readonly string[], label: (v: string) => string = (v) => v): EditOption[] => values.map((v) => ({ value: v, label: label(v) }));
const upper = (v: string) => v.toUpperCase();
const cap = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);
/** SZ1 (2026-11-30, Adam: classic resolution names only): a pixel size reads its class and shape ("1K · 1:1", "4K · 3:4"
 *  — lib/models/sizeClass); the value sent stays the pixels */
const sized = (values: readonly string[]): EditOption[] => {
  const kept = shownSizeOptions(values.map((v) => ({ value: v, label: v })), "image", "size"); // SZ1b: one per class in a shape
  const ls = classicLabels(kept, "image", "size");
  return kept.map((o, i) => ({ value: o.value, label: ls[i].label }));
};
/** the workflow's own cap on a typed prompt (= builtin:image's `prompt` maxLength) */
export const EDIT_PROMPT_MAX = 20000;

export const EDIT_MODELS: readonly EditModel[] = [
  {
    key: "nano",
    id: "google/nano-banana-2/edit-developer",
    label: "Nano Banana 2",
    list: "images",
    max: 14,
    naming: "ordinal",
    promptMax: EDIT_PROMPT_MAX,
    settings: [
      { key: "aspect_ratio", label: "Ratio", options: opts(["1:1", "3:2", "2:3", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"]), default: null },
      { key: "resolution", label: "Resolution", options: opts(["1k", "2k", "4k"], upper), default: "1k" },
    ],
    listUsd: 0.028,
    listEstimated: false,
  },
  {
    key: "grok",
    id: "xai/grok-imagine-image-2.0/edit",
    label: "Grok Imagine Image 2.0",
    list: "image_urls",
    max: 5,
    naming: "grok",
    promptMax: 8000,
    settings: [
      { key: "aspect_ratio", label: "Ratio", options: opts(["auto", "1:1", "3:4", "4:3", "9:16", "16:9", "2:3", "3:2", "9:19.5", "19.5:9", "9:20", "20:9", "1:2", "2:1"], (v) => (v === "auto" ? "Auto" : v)), default: "auto" },
      { key: "resolution", label: "Resolution", options: opts(["1k", "2k"], upper), default: "1k" },
      { key: "quality", label: "Quality", options: opts(["low", "medium"], cap), default: "medium" },
    ],
    listUsd: 0.07,
    listEstimated: false,
    perPictureUsd: 0.01,
  },
  {
    key: "gpt",
    id: "openai/gpt-image-2-developer/edit",
    label: "GPT Image 2",
    list: "images",
    max: 10,
    naming: "ordinal",
    promptMax: EDIT_PROMPT_MAX,
    settings: [
      {
        key: "size", label: "Size",
        options: sized(["1024x1024", "1024x768", "768x1024", "1024x1536", "1536x1024", "2048x2048", "2048x1152", "1152x2048", "2560x1088", "1088x2560", "2880x2160", "2160x2880", "3840x2160", "2160x3840"]),
        default: "1024x1024",
      },
      { key: "quality", label: "Quality", options: opts(["low", "medium", "high"], cap), default: "medium" },
    ],
    listUsd: 0.02884,
    listEstimated: true,
  },
];
export const EDIT_MODEL_KEYS: readonly EditModelKey[] = EDIT_MODELS.map((m) => m.key);
export const editModelOf = (keyOrId: string | null | undefined): EditModel | null =>
  EDIT_MODELS.find((m) => m.key === keyOrId || m.id === keyOrId) ?? null;

/** the system workflow that runs them (the Image mode's Qwen 2.1 is builtin:image) */
export const IMAGE_EDIT_WORKFLOW = "builtin:image-edit" as const;
export const IMAGE_EDIT_SLUG = "image-edit" as const;
/** a run of builtin:image-edit as the Feed / History name it: "Image · Nano Banana 2" (the workflow's own name holds
 *  no model — the model is its input); null = not one of these models */
export function imageEditNameOf(model: string | null | undefined): string | null {
  const m = editModelOf(model);
  return m ? `Image · ${m.label}` : null;
}
/** a workflow ref / slug ("builtin:image-edit", "image-edit") is this workflow */
export const isImageEditRef = (v: unknown): boolean => v === IMAGE_EDIT_WORKFLOW || v === IMAGE_EDIT_SLUG;
/** a workflow run's name as History shows it: a run of builtin:image-edit by its model ("Image · Nano Banana 2"), else
 *  the definition's name, else "Workflow". One rule — History's run rows (historyModel.runFromWorkflow) and the
 *  Library's "Used in" (src/lib/wardrobeUses.ts) read it. */
export function workflowRunName(r: { workflow_slug: string | null | undefined; model?: string | null; name: string | null | undefined }): string {
  return (isImageEditRef(r.workflow_slug) ? imageEditNameOf(r.model) : null) || r.name || "Workflow";
}

/** what the workflow's scripts are given per model (the step's `models` field — builtins/imageEdit.ts) */
export type EditModelFacts = Record<string, { label: string; list: EditModel["list"]; max: number; naming: EditNaming; promptMax: number }>;
export const EDIT_MODEL_FACTS: EditModelFacts = Object.fromEntries(
  EDIT_MODELS.map((m) => [m.id, { label: m.label, list: m.list, max: m.max, naming: m.naming, promptMax: m.promptMax }]),
);

/** a setting's value as sent: the chosen one when it is an option, else the default (null = not sent) */
export function editSettingValue(spec: EditSettingSpec, v: unknown): string | null {
  return typeof v === "string" && spec.options.some((o) => o.value === v) ? v : spec.default;
}
/** the model's settings as the workflow's `settings` input sends them (only the shown ones; "Auto" left out) */
export function editSettingsBody(m: EditModel, chosen: Record<string, unknown> | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of m.settings) {
    const v = editSettingValue(s, chosen?.[s.key]);
    if (v !== null) out[s.key] = v;
  }
  return out;
}

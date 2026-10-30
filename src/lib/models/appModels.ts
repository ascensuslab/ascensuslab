// The app's own models in the Playground (AR4, 2026-10-24 — Daniel: "display a couple that are important to us"). Two
// of the important set (src/lib/models/important.json) are not models of the provider's catalog: the Qwen 2.1 swap runs
// on a GPU worker (src/lib/workflows/runpod.json `qwen21-bfs` — the user's own RunPod endpoint since PK1) and Gemini 3.8 Flash is the writer every
// system workflow calls (src/lib/workflows/llmCatalog.ts DEFAULT_LLM). Here they are as plain data, so the catalogue can
// draw them as tiles beside the catalog's (catalogView.appRowOf) and the favourites route can accept their ids. They
// have no page of their own: a tile opens where the model runs. The model is named; the host never is (Model disclosure).
// Pure and client-safe (no catalog, no LLM snapshot): the prices come from the server page (app/(app)/playground/page.tsx).

/** an input / output type word, as the catalogue's filters spell them (catalogView InType / OutType) */
type TypeWord = "Text" | "Image" | "Video" | "Audio";

export type AppModel = {
  /** the id the important list, a favourite and a tile carry: `worker:<runpod.json id>` | `llm:<llm id>` */
  id: string;
  /** what the product calls it (the model named — Model disclosure) */
  name: string;
  /** the breadcrumb's developer word */
  developer: string;
  /** the capability the tile's caption shows (input type(s) → the output) */
  cap: string;
  ins: TypeWord[];
  out: TypeWord;
  /** the one line under the name: what it is for */
  forLine: string;
  /** where a click goes: where the model runs */
  href: string;
  /** the per-run unit of its price (on the user's own key since PK1: "· your key") */
  unit: string;
  /** the id the account's workflows name it by (a step's `model` for the writer, its `worker` for the GPU worker — the
   *  "used" badge's count) */
  usedBy: string;
  /** the generations.model of the rows it makes (the tile's still: the account's newest) — null when it makes none */
  rowModel: string | null;
};

export const APP_MODELS: readonly AppModel[] = [
  {
    id: "worker:qwen21-bfs",
    name: "Qwen 2.1 BFS",
    developer: "Qwen",
    cap: "Image to image",
    ins: ["Image"],
    out: "Image",
    forLine: "puts your character into a photo",
    href: "/studio?mode=image",
    unit: "/ image",
    usedBy: "worker:qwen21-bfs",
    rowModel: "qwen21-bfs",
  },
  {
    id: "llm:google/gemini-3.8-flash",
    name: "Gemini 3.8 Flash",
    developer: "Google",
    cap: "Writes the prompts",
    ins: ["Text", "Image", "Video"],
    out: "Text",
    forLine: "reads the pictures and the clip, writes the prompt",
    href: "/workflows/builtin:image",
    unit: "/ call",
    usedBy: "google/gemini-3.8-flash",
    rowModel: null,
  },
];

const BY_ID = new Map(APP_MODELS.map((m) => [m.id, m]));
export const appModelOf = (id: string): AppModel | null => BY_ID.get(id) ?? null;
export const isAppModelId = (id: string): boolean => BY_ID.has(id);

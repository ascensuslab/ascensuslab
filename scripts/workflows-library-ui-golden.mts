// Workflows library golden (slice U1, 2026-10-07; the designer's handoff design/handoff-workflows-2026-10-07/CHANGES.md
// "Workflows library /workflows", the look Workflows Library.dc.html 2e / 2f): offline (fetch blocked), no browser. The
// library's pure parts (src/components/workflows/libraryView.ts) on the four REAL system workflows (BUILTINS — the TS
// modules, version 3 RAW), the real models snapshot and the real LLM catalog, and its components rendered to a string
// (react-dom/server — effects never run: what a row / the panel paints):
//   A  the step chips — model steps by the MODEL'S NAME (a model / GPU step's title kept when it agrees with the step's
//      model, else the model's own name without its task words; an LLM step's title is the step's, never shown),
//      consecutive LLM steps on one model folded ("Gemini 3.8 Flash × 2"), a map "× n", a workflow-as-step outlined,
//      the free steps NOT shown (FR, 2026-10-07 — Daniel: "if it's free just don't display": no "+ 8 free", a
//      free-only workflow has no chips); never an id; the phone's chip line; the card's own steps (the route's model /
//      worker / workflow ids, no `with`) give the definition's chips — no GET per card
//   B  the kind seg — firstOutputKind (declared type → the producing model's kind → the output's words), filterRows by it
//   C  the words — workflowSub ("system", "v3 · saved 09:14", the agent's "yesterday"), presetSub ("Video · Wan 3.0 ·
//      10 of 14 saved"), the panel's status lines, savedWhen / agoWords, lastRunLine ("last run 2 h ago · 41 runs"),
//      runStats (exact counts only when the page holds every run), cardRunStat (the card's runs / lastRunAt first)
//   D  the search — matchesSearch / filterRows (name, sub, chips, description; every word), the Models group from
//      ModelPicker's curated set (modelRows: one chip, the lowest price, HOT or "one step", "+ N more")
//   E  the price — priceLine on the built-ins' real estimates ("$0.0612 / s · your key", "≈ $0.064 / picture · app") and
//      on the card alone (the one-model-step rows; needsEstimate: only the GPU built-in reads its estimate), an
//      LLM-only workflow ("$0.75 / M tokens · app"), several paid steps ("≈ $1.55 / run"), nothing paid ("" — no price, FR)
//   F  the side panel's data — inputRows (the first 7 + "+ 7 more", types in words, a preset's empty inputs),
//      fieldRows (a model's inputs), givesLine, runMedia, firstPicture, copyName
//   G  the renders — WorkflowRow (desktop: thumbs, name, the agent's plug, sub, chips with "→", the price in mono, Run,
//      "…" — none on a model row; phone: name · chip line · last run; a hidden system workflow: dimmed, "hidden",
//      Restore only), StepChip's two looks, WorkflowSidePanel (Inputs N · "what the Run sheet asks for", "+ N more",
//      Gives, Recent runs + All runs, the foot), NewMenu closed
//   H  the copy (the spec's strings verbatim; the system library's — S4b, RAW 2026-10-07: "System", "Show system
//      workflows · 2 hidden", Hide + its confirm, Restore, "… is back"; no "built-in" left), no provider name or model id
//      in any render, no <video> at rest, no new custom property in workflows.css, no old switch name in the sources
//   I  the client (src/lib/workflows/client.ts, fetch recorded): getLibrary({ hidden }) → ?hidden=1 under its own cache
//      key, hideSystem → DELETE builtin:<slug>, restoreSystem → POST …/restore, each read again after (invalidated)
//   npm run workflows:library-ui-golden        exit 0 = N/N OK; otherwise the failures, exit 1
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { CatalogEntry } from "@/lib/models/types";
import type { WorkflowDefinition, RunEstimate } from "@/lib/workflows/types";

process.env.CLOUDFLARE_R2_PUBLIC_URL = "https://storage.realstagram.ai";
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  throw new Error(`workflows library golden is offline: fetch ${url}`);
}) as typeof fetch;

const lv = await import("@/components/workflows/libraryView");
const mv = await import("@/components/models/modelsView");
const llm = await import("@/lib/workflows/llmCatalog");
const WorkflowRowMod = await import("@/components/workflows/WorkflowRow");
const SidePanelMod = await import("@/components/workflows/WorkflowSidePanel");
const StepChipMod = await import("@/components/ui/StepChip");
const StepChipsMod = await import("@/components/workflows/StepChips");
const NewMenuMod = await import("@/components/workflows/NewMenu");

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got:  ${g}\n  want: ${w}`);
  }
}
const count = (s: string, re: string | RegExp) => (typeof re === "string" ? s.split(re).length - 1 : (s.match(new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g")) ?? []).length);
const RENDERS: { name: string; html: string }[] = [];
const render = (name: string, el: Parameters<typeof renderToStaticMarkup>[0]) => {
  const html = renderToStaticMarkup(el);
  RENDERS.push({ name, html });
  return html;
};
const text = (html: string) => html.replace(/<[^>]+>/g, "\u0001").split("\u0001").map((s) => s.trim()).filter(Boolean);

// ── the fixtures: the real built-ins, the real catalogs ──────────────────────────────────────────────────────────────
const read = (p: string) => JSON.parse(readFileSync(p, "utf8"));
// the system workflows as the app loads them (S3: TS modules, the scripts bundled in)
const { BUILTINS } = await import("@/lib/workflows/builtins");
const BI: Record<string, WorkflowDefinition> = { ...BUILTINS };
const SNAP = read("src/lib/models/catalog.snapshot.json") as { models: CatalogEntry[] };
const CURATED_IDS = Object.keys(read("src/lib/models/curated.json"));
const ALL = SNAP.models;
const CURATED = CURATED_IDS.flatMap((id) => ALL.filter((e) => e.id === id));
const byId = new Map(ALL.map((e) => [e.id, e]));
const NAMES: import("@/components/workflows/libraryView").Names = {
  model: (id) => byId.get(id) ?? null,
  llm: (id) => {
    const m = llm.getLlmModel(id ?? llm.DEFAULT_LLM);
    return m ? { name: m.name, promptUsdPerM: m.pricing.prompt } : null;
  },
  worker: (id) => (id === "qwen21-bfs" ? "Qwen 2.1 swap" : null),
  workflow: (ref) => (ref === "builtin:video" ? "Video · Wan 3.0" : null),
};
/** a card's steps with their titles only (no `with`, no ids) — what the chips fall back on */
const titleSteps = (d: WorkflowDefinition) => d.steps.map((s) => ({ key: s.key, kind: s.kind, ...(s.title ? { title: s.title } : {}), ...(s.map ? { map: s.map } : {}) }));
/** a card's steps as GET /api/workflows lists them (stepsLine, EF follow-up): no `with`; the literal model / worker /
 *  workflow ids its fields name ({ $literal } unwrapped; a reference gives none); `paid` from the registry */
const PAID_KINDS = new Set(["model", "gpu"]);
const lit = (v: unknown): string | undefined => {
  const x = v && typeof v === "object" && !Array.isArray(v) && "$literal" in v ? (v as { $literal: unknown }).$literal : v;
  return typeof x === "string" && x && !x.startsWith("$") ? x : undefined;
};
const cardSteps = (d: WorkflowDefinition): import("@/components/workflows/libraryView").StepLike[] =>
  d.steps.map((s) => {
    const ids = Object.fromEntries((["model", "worker", "workflow"] as const).flatMap((f) => (lit(s.with?.[f]) ? [[f, lit(s.with?.[f])]] : [])));
    return { ...titleSteps({ ...d, steps: [s] })[0], paid: PAID_KINDS.has(s.kind), ...ids };
  });
const texts = (c: { text: string }[]) => c.map((x) => x.text);
const kinds = (c: { kind: string }[]) => c.map((x) => x.kind[0]).join("");

// ── A · the step chips ───────────────────────────────────────────────────────────────────────────────────────────────
{
  const v = lv.stepChips(BI.video.steps, NAMES);
  check("A video: Gemini 3.8 Flash × 2 → Wan 3.0 (the two calls fold; the eight free steps not shown — FR)", texts(v), ["Gemini 3.8 Flash × 2", "Wan 3.0"]);
  check("A video: model · model, no free chip", kinds(v), "mm");
  check("A image: Gemini 3.8 Flash → Qwen 2.1 (the GPU title agrees with the worker)", texts(lv.stepChips(BI.image.steps, NAMES)), ["Gemini 3.8 Flash", "Qwen 2.1"]);
  check("A upscale: BytePlus Video Upscaler (its measure step not shown)", texts(lv.stepChips(BI.upscale.steps, NAMES)), ["BytePlus Video Upscaler"]);
  const car = lv.stepChips(BI.carousel.steps, NAMES);
  check("A carousel: the map step reads × n", texts(car), ["Gemini 3.8 Flash", "Nano Banana 2 × n"]);
  check("A carousel kinds", kinds(car), "mm");
  check("A the LLM steps' own titles are not chips (the library shows models)", texts(v).some((t) => /who is who|body sizes/i.test(t)), false);
  // the card's steps as the route sends them (the ids, no fields): the same chips as the definition — no GET per card
  for (const s of ["video", "image", "upscale", "carousel"]) {
    check(`A ${s}: the card's steps (ids) give the definition's chips`, lv.stepChips(cardSteps(BI[s]), NAMES), lv.stepChips(BI[s].steps, NAMES));
  }
  // titles only (no catalog read yet): a model / GPU step's title is its model's name; an LLM step reads "LLM" until the
  // catalog is read (its title is the step's own, "Who is who")
  check("A titles only (no catalog read yet)", ["video", "image", "upscale", "carousel"].map((s) => texts(lv.stepChips(titleSteps(BI[s])))), [
    ["LLM × 2", "Wan 3.0"],
    ["LLM", "Qwen 2.1"],
    ["BytePlus Video Upscaler"],
    ["LLM", "Nano Banana 2 × n"],
  ]);
  check("A a model step's bare title kept when it agrees with the model (Wan 3.0, not Wan-3.0-Prime)", texts(lv.stepChips([{ key: "v", kind: "model", title: "Wan 3.0", model: "alibaba/wan-3.0-prime/reference-to-video" }], NAMES)), ["Wan 3.0"]);
  check("A a model step's bare title that names something else gives way to the model", texts(lv.stepChips([{ key: "v", kind: "model", title: "Make the hook", model: "kwaivgi/kling-v3.0-pro/image-to-video" }], NAMES)), ["Kling v3.0 Pro"]);
  check(
    "A only consecutive LLM steps on ONE model fold (free steps between do not part them; a model step does)",
    texts(lv.stepChips(
      [
        { key: "a", kind: "llm", model: "google/gemini-3.8-flash" }, { key: "s", kind: "script" },
        { key: "b", kind: "llm", model: "anthropic/claude-sonnet-5.5" }, { key: "c", kind: "llm", model: "anthropic/claude-sonnet-5.5" },
        { key: "v", kind: "model", title: "Wan 3.0" }, { key: "d", kind: "llm", model: "anthropic/claude-sonnet-5.5" },
      ],
      NAMES,
    )),
    ["Gemini 3.8 Flash", "Claude Sonnet 5.5 × 2", "Wan 3.0", "Claude Sonnet 5.5"],
  );
  check("A two model steps on one model do not fold", texts(lv.stepChips([{ key: "a", kind: "model", title: "Wan 3.0" }, { key: "b", kind: "model", title: "Wan 3.0" }])), ["Wan 3.0", "Wan 3.0"]);
  check("A FR: free steps only (measure, character, template, script) — no chips at all", lv.stepChips([{ key: "m", kind: "measure" }, { key: "c", kind: "character" }, { key: "t", kind: "template" }, { key: "a", kind: "script" }, { key: "b", kind: "script" }]), []);
  check("A the card's video step names its model id", cardSteps(BI.video).find((x) => x.key === "video")?.model, "alibaba/wan-3.0-prime/reference-to-video");
  check("A a card step: a stale title gives way to its `model` id's name", texts(lv.stepChips([{ key: "v", kind: "model", title: "Model · Wan 3.0", model: "kwaivgi/kling-v3.0-pro/image-to-video" }], NAMES)), ["Kling v3.0 Pro"]);
  check("A a card step: the `model` id wins over a `with` one", lv.stepId({ key: "v", kind: "model", model: "a/b", with: { model: "c/d" } }, "model"), "a/b");
  check("A a card's GPU step with no title: its `worker` id's name", texts(lv.stepChips([{ key: "g", kind: "gpu", worker: "qwen21-bfs" }], NAMES)), ["Qwen 2.1 swap"]);
  check("A a card's LLM step with no id (unset): the default's name", texts(lv.stepChips([{ key: "w", kind: "llm" }], NAMES)), ["Gemini 3.8 Flash"]);
  check("A a card's LLM step with its id", texts(lv.stepChips([{ key: "w", kind: "llm", model: "anthropic/claude-sonnet-5.5" }], NAMES)), ["Claude Sonnet 5.5"]);
  check("A a card's workflow step: its `workflow` ref's name, outlined", lv.stepChips([{ key: "s", kind: "workflow", workflow: "builtin:video" }], NAMES), [{ kind: "workflow", text: "Video · Wan 3.0" }]);
  // a stale title: the model changed under it → the model's own name, its task words cut
  const stale = [{ key: "v", kind: "model", title: "Model · Wan 3.0", with: { model: "kwaivgi/kling-v3.0-pro/image-to-video" } }];
  check("A a stale title gives way to the model's name (task words cut)", texts(lv.stepChips(stale, NAMES)), ["Kling v3.0 Pro"]);
  check("A no title: the catalog name shortened", texts(lv.stepChips([{ key: "e", kind: "model", with: { model: "google/nano-banana-2/edit-developer" } }], NAMES)), ["Nano Banana 2"]);
  check("A an unknown model id and no title: the kind's word, never the id", texts(lv.stepChips([{ key: "x", kind: "model", with: { model: "acme/secret-model/v9" } }], NAMES)), ["Model"]);
  check("A no catalogs read yet, no title: the kind's word", texts(lv.stepChips([{ key: "x", kind: "llm", with: { model: "anthropic/claude-sonnet-5.5" } }])), ["LLM"]);
  check("A an LLM with its model: the model's name", texts(lv.stepChips([{ key: "x", kind: "llm", with: { model: "anthropic/claude-sonnet-5.5" } }], NAMES)), ["Claude Sonnet 5.5"]);
  check("A an LLM with no model: the default's name", texts(lv.stepChips([{ key: "x", kind: "llm", with: { prompt: "hi" } }], NAMES)), ["Gemini 3.8 Flash"]);
  check("A an LLM whose model is a reference: the kind's word", texts(lv.stepChips([{ key: "x", kind: "llm", with: { model: "$inputs.m" } }], NAMES)), ["LLM"]);
  check("A a { $literal } model id is read", texts(lv.stepChips([{ key: "x", kind: "model", with: { model: { $literal: "alibaba/wan-3.0-prime/reference-to-video" } } }], NAMES)), ["Wan-3.0-Prime"]);
  check("A a GPU step with no title: the worker's name", texts(lv.stepChips([{ key: "g", kind: "gpu", with: { worker: "qwen21-bfs" } }], NAMES)), ["Qwen 2.1 swap"]);
  const wf = lv.stepChips(
    [
      { key: "a", kind: "template", with: {} },
      { key: "b", kind: "template", with: {} },
      { key: "w", kind: "workflow", with: { workflow: "builtin:video" } },
      { key: "u", kind: "model", title: "Model · BytePlus Video Upscaler", with: { model: "byteplus/video/upscaler" } },
    ],
    NAMES,
  );
  check("A a workflow-as-step outlined by its name; the two templates not shown (FR)", wf, [
    { kind: "workflow", text: "Video · Wan 3.0" },
    { kind: "model", text: "BytePlus Video Upscaler" },
  ]);
  check("A an unknown paid kind reads as a model step by its title", lv.stepChips([{ key: "z", kind: "core.thing", title: "Something paid", paid: true }]), [{ kind: "model", text: "Something paid" }]);
  check("A an unknown kind nothing marks paid: not shown (only what costs is displayed — FR)", lv.stepChips([{ key: "z", kind: "core.helper" }]), []);
  check("A the phone's chip line (no free count)", lv.chipLine(v), "Gemini 3.8 Flash × 2 → Wan 3.0");
  check("A the chip line of a free-only workflow: empty", lv.chipLine(lv.stepChips([{ key: "m", kind: "measure" }, { key: "t", kind: "template" }])), "");
  check("A shortModelName", ["Kling v3.0 Pro Image-to-Video", "Wan-3.0-Prime Reference-to-video", "Nano Banana 2 Edit Developer", "Seedream v5.0 Pro Text-to-Image", "BytePlus Video Upscaler", "Edit"].map(lv.shortModelName), ["Kling v3.0 Pro", "Wan-3.0-Prime", "Nano Banana 2", "Seedream v5.0 Pro", "BytePlus Video Upscaler", "Edit"]);
  check("A titleModelName", [lv.titleModelName("LLM · Gemini 3.8 Flash", "llm"), lv.titleModelName("Template · the Wan prompt", "llm"), lv.titleModelName("Wan", "model")], ["Gemini 3.8 Flash", null, null]);
  check("A namesAgree", [lv.namesAgree("Wan 3.0", "Wan-3.0-Prime Reference-to-video"), lv.namesAgree("Wan 3.0", "Kling v3.0 Pro Image-to-Video"), lv.namesAgree("Qwen 2.1", "Qwen 2.1 swap")], [true, false, true]);
  const every = ["video", "image", "upscale", "carousel"].flatMap((s) => texts(lv.stepChips(BI[s].steps, NAMES)));
  check("A no chip of the four system workflows holds an id (a slash)", every.filter((t) => t.includes("/")), []);
}

// ── B · the kind seg: by the FIRST output ────────────────────────────────────────────────────────────────────────────
{
  const k = (d: WorkflowDefinition) => lv.firstOutputKind(d, NAMES);
  check("B the four system workflows' first outputs: video · image · video · image", ["video", "image", "upscale", "carousel"].map((s) => k(BI[s])), ["video", "image", "video", "image"]);
  const card = (d: WorkflowDefinition) => lv.firstOutputKind({ inputs: d.inputs, steps: cardSteps(d), outputs: d.outputs.map((o) => ({ key: o.key })) });
  check("B the cards (no from, no type): the same by the output's words", ["video", "image", "upscale", "carousel"].map((s) => card(BI[s])), ["video", "image", "video", "image"]);
  check("B a declared type wins", lv.firstOutputKind({ inputs: [], steps: [], outputs: [{ key: "clip", from: "$steps.a.outputs.x", type: "audio" }] }), "audio");
  check(
    "B the producing model's kind (an image model's `url` output)",
    lv.firstOutputKind({ inputs: [], steps: [{ key: "e", kind: "model", with: { model: "google/nano-banana-2/edit-developer" } }], outputs: [{ key: "out", from: "$steps.e.outputs.url" }] }, NAMES),
    "image",
  );
  check("B an input passed through: its type", lv.firstOutputKind({ inputs: [{ key: "photo", type: "image" }], steps: [], outputs: [{ key: "original", from: "$inputs.photo" }] }), "image");
  check("B a text output: none (All only)", lv.firstOutputKind({ inputs: [], steps: [{ key: "w", kind: "llm" }], outputs: [{ key: "caption", from: "$steps.w.outputs.text" }] }), null);
  check("B no outputs: none", lv.firstOutputKind({ inputs: [], steps: [], outputs: [] }), null);
  check("B wordKind", ["voiceover", "slides", "upscaled", "caption"].map(lv.wordKind), ["audio", "image", "video", null]);
  const rows = ["video", "image", "upscale", "carousel"].map((s) => fakeRow({ key: s, name: BI[s].name, outKind: k(BI[s]) }));
  check("B seg Video keeps Video · Wan 3.0 and Upscale", lv.filterRows(rows, "video", "").map((r) => r.key), ["video", "upscale"]);
  check("B seg Image keeps Image and Carousel", lv.filterRows(rows, "image", "").map((r) => r.key), ["image", "carousel"]);
  check("B seg Audio keeps none", lv.filterRows(rows, "audio", "").map((r) => r.key), []);
  check("B seg All keeps every row", lv.filterRows(rows, "all", "").length, 4);
  check("B the seg's words", lv.SEGS.map((s) => s.label), ["All", "Video", "Image", "Audio"]);
}

function fakeRow(p: Partial<import("@/components/workflows/libraryView").LibRow> & { key: string }): import("@/components/workflows/libraryView").LibRow {
  return {
    kind: "builtin", ref: p.key, id: null, name: p.key, sub: "", agent: false, agentToken: null, thumbs: [], chips: [], price: null,
    last: null, outKind: null, description: null, readOnly: true, ...p,
  };
}

// ── C · the words ────────────────────────────────────────────────────────────────────────────────────────────────────
const NOW = new Date(2026, 9, 7, 14, 0, 0).getTime();
const at = (d: number, hh: number, mm: number) => new Date(2026, 9, d, hh, mm, 0).toISOString();
{
  check("C a system workflow's sub", lv.workflowSub({ readOnly: true, version: 3 }, NOW), "system");
  check("C yours: v3 · saved 09:14", lv.workflowSub({ readOnly: false, version: 3, createdBy: "user", updatedAt: at(7, 9, 14) }, NOW), "v3 · saved 09:14");
  check("C yours, saved yesterday", lv.workflowSub({ readOnly: false, version: 1, createdBy: "user", updatedAt: at(6, 22, 0) }, NOW), "v1 · saved yesterday");
  check("C the agent's: when", lv.workflowSub({ readOnly: false, version: 1, createdBy: "agent", updatedAt: at(6, 10, 0) }, NOW), "yesterday");
  check("C status: a system workflow — the first edit saves a copy", lv.workflowStatus({ readOnly: true, version: 3 }, NOW), "system · your first edit saves a copy");
  check("C status: yours", lv.workflowStatus({ readOnly: false, version: 3, createdBy: "user", updatedAt: at(7, 9, 14) }, NOW), "Saved · 09:14 · v3");
  check("C status: the agent's with its token", lv.workflowStatus({ readOnly: false, version: 1, createdBy: "agent", updatedAt: at(6, 10, 0), createdVia: "mac" }, NOW), "made by the agent · mac · yesterday");
  check("C status: the agent's, no token known", lv.workflowStatus({ readOnly: false, version: 1, createdBy: "agent", updatedAt: at(6, 10, 0) }, NOW), "made by the agent · yesterday");
  const vals: Record<string, unknown> = {
    characters: ["c1"], backgroundId: null, props: [], notes: "gym morning", extra: "", describe: false, analyze: true, resolution: "480p",
    duration: "auto", ratio: "9:16", audio: true, seed: null, promptOverride: "", clip: "",
  };
  const pc = lv.presetCounts(vals, BI.video.inputs);
  check("C presetCounts: 14 inputs, the empty ones not counted (false counts — it is a value)", pc, { saved: 8, total: 14 });
  check("C preset sub", lv.presetSub("Video · Wan 3.0", 10, 14), "Video · Wan 3.0 · 10 of 14 saved");
  check("C preset status", lv.presetStatus("Video · Wan 3.0", 10, 14), "preset of Video · Wan 3.0 · 10 of 14 saved");
  check("C savedWhen", [lv.savedWhen(at(7, 9, 14), NOW), lv.savedWhen(at(6, 9, 14), NOW), lv.savedWhen(at(1, 9, 0), NOW), lv.savedWhen(new Date(2025, 8, 26).toISOString(), NOW), lv.savedWhen(null, NOW)], ["09:14", "yesterday", "1 Oct", "26 Sep 2025", ""]);
  check(
    "C agoWords",
    [at(7, 14, 0), at(7, 13, 56), at(7, 12, 0), at(6, 12, 0), at(4, 12, 0), new Date(2026, 7, 26).toISOString()].map((x) => lv.agoWords(x, NOW + 30_000)),
    ["just now", "4 min ago", "2 h ago", "yesterday", "3 d ago", "26 Aug"],
  );
  check("C last run line", lv.lastRunLine(at(7, 12, 0), 41, NOW), "last run 2 h ago · 41 runs");
  check("C last run line, one run", lv.lastRunLine(at(6, 12, 0), 1, NOW), "last run yesterday · 1 run");
  check("C last run line, no count known", lv.lastRunLine(at(4, 12, 0), null, NOW), "last run 3 d ago");
  check("C no run: nothing", lv.lastRunLine(null, 0, NOW), null);
  const runs = [
    { id: "r1", status: "done", workflow: { ref: "builtin:video" }, presetId: null, createdAt: at(7, 12, 0) },
    { id: "r2", status: "failed", workflow: { ref: "builtin:video" }, presetId: "p1", createdAt: at(7, 13, 0) },
    { id: "r3", status: "done", workflow: { ref: "w-1" }, presetId: null, createdAt: at(5, 9, 0) },
  ];
  const st = lv.runStats(runs, true);
  check("C runStats: per workflow, newest first, exact counts", [st.get("builtin:video")?.last, st.get("builtin:video")?.count, st.get("builtin:video")?.runs.map((r) => r.id)], [at(7, 13, 0), 2, ["r2", "r1"]]);
  check("C runStats: per preset", [st.get("preset:p1")?.count, st.get("w-1")?.count], [1, 1]);
  check("C runStats: a page that may miss runs gives no count", lv.runStats(runs, false).get("builtin:video")?.count, null);
  // the card's own runs / lastRunAt (GET /api/workflows) win; the runs list only when the card carries neither
  const line = (c: { ref: string; runs?: number | null; lastRunAt?: string | null }) => {
    const r = lv.cardRunStat(c, st);
    return lv.lastRunLine(r.last, r.count, NOW);
  };
  check("C the card's runs + lastRunAt", line({ ref: "builtin:video", runs: 41, lastRunAt: at(7, 12, 0) }), "last run 2 h ago · 41 runs");
  check("C a card never run (0 / null): no line, whatever the runs list holds", line({ ref: "builtin:video", runs: 0, lastRunAt: null }), null);
  check("C a card past the route's read (runs null): the time, no count", line({ ref: "builtin:video", runs: null, lastRunAt: at(6, 12, 0) }), "last run yesterday");
  check("C a card with neither: the runs list's", line({ ref: "builtin:video" }), "last run 1 h ago · 2 runs");
}

// ── D · the search, the Models group ─────────────────────────────────────────────────────────────────────────────────
{
  check("D every word must match", [lv.matchesSearch("wan gemini", ["Video · Wan 3.0", "Gemini 3.8 Flash"]), lv.matchesSearch("wan kling", ["Video · Wan 3.0"]), lv.matchesSearch("  ", ["x"])], [true, false, true]);
  const rows = ["video", "image", "upscale", "carousel"].map((s) =>
    fakeRow({ key: s, name: BI[s].name, sub: lv.WORDS.builtinSub, chips: lv.stepChips(BI[s].steps, NAMES), outKind: lv.firstOutputKind(BI[s], NAMES), description: BI[s].description ?? null }),
  );
  check("D search by a chip's model name: gemini", lv.filterRows(rows, "all", "gemini").map((r) => r.key), ["video", "image", "carousel"]);
  check("D search by name: upscale", lv.filterRows(rows, "all", "upscale").map((r) => r.key), ["upscale"]);
  check("D search by the sub: system", lv.filterRows(rows, "all", "system").length, 4);
  check("D search by the description: gpu", lv.filterRows(rows, "all", "gpu").map((r) => r.key), ["image"]);
  check("D search + seg: nano on Video → none", lv.filterRows(rows, "video", "nano").map((r) => r.key), []);
  check("D search is case-blind: QWEN", lv.filterRows(rows, "all", "QWEN").map((r) => r.key), ["image"]);
  const g = mv.pickerGroups({ curated: CURATED, all: ALL, kind: "all", q: "", showAll: false });
  const mr = lv.modelRows(g.groups);
  check("D Models: the curated set by default", mr.length, CURATED.length);
  check("D Models: + N more · search to find them", mv.moreLine(g.more), `+ ${ALL.length - CURATED.length} more · search to find them`);
  const wan = mr.find((r) => r.id === "alibaba/wan-3.0-prime/reference-to-video")!;
  check("D a model row: model:<id> ref, one model chip, the lowest price, the vendor · task sub", [wan.ref, wan.chips, wan.price, wan.sub, wan.outKind], ["model:alibaba/wan-3.0-prime/reference-to-video", [{ text: "Wan-3.0-Prime", kind: "model" }], "$0.0612 / s", "Alibaba · video-to-video", "video"]);
  check("D a model row's last line: HOT or one step", [...new Set(mr.map((r) => r.last))].sort(), ["HOT", "one step"].filter((x) => mr.some((r) => r.last === x)).sort());
  const q = lv.modelRows(mv.pickerGroups({ curated: CURATED, all: ALL, kind: "all", q: "kling pro", showAll: false }).groups);
  check("D the search reaches every model (kling pro)", q.length > 0 && q.every((r) => /kling/i.test(r.name) || /kling/i.test(r.sub)), true);
  const vid = lv.modelRows(mv.pickerGroups({ curated: CURATED, all: ALL, kind: lv.pickerKindOf("video"), q: "", showAll: true }).groups);
  check("D seg Video + Show all: video models only", vid.every((r) => r.outKind === "video"), true);
  check("D Show all: every video model", vid.length, ALL.filter((e) => mv.groupOf(e) === "video").length);
}

// ── E · the price ────────────────────────────────────────────────────────────────────────────────────────────────────
const EST: Record<string, Pick<RunEstimate, "usd" | "steps">> = {
  // GET /api/workflows/builtin:<slug>'s estimate with the defaults (the dev server, 2026-10-07)
  video: { usd: 0.8668, steps: [
    { key: "measure", kind: "measure", usd: 0, paidBy: "none", text: "free" }, { key: "who", kind: "character", usd: 0, paidBy: "none", text: "free" },
    { key: "analysis", kind: "llm", usd: 0.01, paidBy: "app", text: "≈ $0.01 · app" }, { key: "merge", kind: "template", usd: 0, paidBy: "none", text: "free" },
    { key: "compose", kind: "template", usd: 0, paidBy: "none", text: "free" }, { key: "settings", kind: "template", usd: 0, paidBy: "none", text: "free" },
    { key: "video", kind: "model", usd: 0.8568, paidBy: "key", text: "480P · $0.0612 /s × 14 s ≈ $0.86 · your key" } ] },
  image: { usd: 0.074, steps: [
    { key: "who", kind: "character", usd: 0, paidBy: "none", text: "free" }, { key: "write", kind: "llm", usd: 0.01, paidBy: "app", text: "≈ $0.01 · app" },
    { key: "swap", kind: "gpu", usd: 0.064, paidBy: "app", text: "Qwen 2.1 swap ≈ $0.064 · app GPU" } ] },
  upscale: { usd: 0.2066, steps: [
    { key: "measure", kind: "measure", usd: 0, paidBy: "none", text: "free" }, { key: "upscale", kind: "model", usd: 0.2066, paidBy: "key", text: "≈ $0.21 · your key" } ] },
  carousel: { usd: 0.228, steps: [
    { key: "who", kind: "character", usd: 0, paidBy: "none", text: "free" }, { key: "read", kind: "llm", usd: 0.004, paidBy: "app", text: "≈ $0.004 · app" },
    { key: "slides", kind: "template", usd: 0, paidBy: "none", text: "free × 8" }, { key: "edit", kind: "model", usd: 0.224, paidBy: "key", text: "≈ $0.028 · your key × 8" } ] },
};
{
  check("E video: the Wan step's rate on your key", lv.priceLine(BI.video, EST.video, NAMES), "$0.0612 / s · your key");
  check("E image: the GPU step per picture, app", lv.priceLine(BI.image, EST.image, NAMES), "≈ $0.064 / picture · app");
  check("E carousel: the edit model's rate", lv.priceLine(BI.carousel, EST.carousel, NAMES), "$0.028 / image · your key");
  check("E upscale: the catalog's own row (its unit as the pricing page gives it)", lv.priceLine(BI.upscale, EST.upscale, NAMES), "$0.00344 / min · your key");
  check("E a model step the catalog does not know: the estimate", lv.priceLine({ steps: [{ key: "x", kind: "model", with: { model: "acme/x" } }] }, { usd: 0.5, steps: [{ key: "x", kind: "model", usd: 0.5, paidBy: "key", text: "" }] }, NAMES), "≈ $0.50 · your key");
  check("E titles only (no ids, no estimate): not known yet", lv.priceLine({ steps: titleSteps(BI.video) }, null, NAMES), null);
  // the card alone (the route's ids, NO estimate): the one-model-step rows are priced; the GPU row needs the estimate
  check(
    "E the card alone prices video · upscale · carousel; image waits for its estimate",
    ["video", "image", "upscale", "carousel"].map((s) => lv.priceLine({ steps: cardSteps(BI[s]) }, null, NAMES)),
    ["$0.0612 / s · your key", null, "$0.00344 / min · your key", "$0.028 / image · your key"],
  );
  check("E image's card + its estimate: the GPU step per picture", lv.priceLine({ steps: cardSteps(BI.image) }, EST.image, NAMES), "≈ $0.064 / picture · app");
  check("E needsEstimate: only the GPU built-in (one GET instead of four)", ["video", "image", "upscale", "carousel"].map((s) => lv.needsEstimate(cardSteps(BI[s]))), [false, true, false, false]);
  check("E needsEstimate: two paid model steps, a workflow as a step", [lv.needsEstimate([{ key: "a", kind: "model" }, { key: "b", kind: "model" }]), lv.needsEstimate([{ key: "w", kind: "workflow" }]), lv.needsEstimate([{ key: "t", kind: "template" }])], [true, true, false]);
  check("E FR: a card of free steps only, no estimate: no price (\"\" — known, empty)", lv.priceLine({ steps: [{ key: "m", kind: "measure", paid: false }, { key: "t", kind: "template", paid: false }] }, null, NAMES), "");
  check("E an unknown paid kind, no estimate: not known", lv.priceLine({ steps: [{ key: "z", kind: "core.thing", paid: true }] }, null, NAMES), null);
  check("E an LLM-only card (no estimate): the default model's rate", lv.priceLine({ steps: [{ key: "w", kind: "llm", paid: false }] }, null, NAMES), "$0.75 / M tokens · app");
  const two = { steps: [{ key: "w", kind: "model", with: { model: "alibaba/wan-3.0-prime/reference-to-video" } }, { key: "u", kind: "model", with: { model: "byteplus/video/upscaler" } }] };
  check("E two paid steps: the run's estimate", lv.priceLine(two, { usd: 1.55, steps: [{ key: "w", kind: "model", usd: 1.3, paidBy: "key", text: "" }, { key: "u", kind: "model", usd: 0.25, paidBy: "key", text: "" }] }, NAMES), "≈ $1.55 / run");
  check("E a workflow as a step: the run's estimate", lv.priceLine({ steps: [{ key: "s", kind: "workflow", with: { workflow: "builtin:video" } }] }, { usd: 0.87, steps: [] }, NAMES), "≈ $0.87 / run");
  check("E an LLM-only workflow: the model's rate per M tokens, app", lv.priceLine({ steps: [{ key: "w", kind: "llm", with: { prompt: "x" } }] }, { usd: 0.0002, steps: [{ key: "w", kind: "llm", usd: 0.0002, paidBy: "app", text: "" }] }, NAMES), "$0.75 / M tokens · app");
  check("E FR: nothing paid: no price", lv.priceLine({ steps: [{ key: "t", kind: "template", with: {} }] }, { usd: 0, steps: [{ key: "t", kind: "template", usd: 0, paidBy: "none", text: "free" }] }, NAMES), "");
  check("E FR: the copy has no \"free\" word left", Object.prototype.hasOwnProperty.call(lv.WORDS, "free"), false);
}

// ── F · the side panel's data ────────────────────────────────────────────────────────────────────────────────────────
{
  const ir = lv.inputRows(BI.video.inputs);
  check("F video inputs: N = 14, the first 7, + 7 more", [ir.n, ir.rows.length, ir.more, lv.moreInputs(ir.more)], [14, 7, 7, "+ 7 more"]);
  check("F video inputs: label · type in words · required", ir.rows.map((r) => `${r.label} · ${r.type}${r.required ? " · required" : ""}`), [
    "Clip · video · required", "People · character list · required", "Background · background", "Props · image list", "Notes · text", "Extra instruction · text", "Describe the clip · switch",
  ]);
  const pr = lv.inputRows(BI.video.inputs, { characters: ["c1"], notes: "x", resolution: "480p", duration: "auto", ratio: "9:16", audio: true, analyze: true, describe: false, backgroundId: "b1", props: ["p"] });
  check("F a preset: only the empty inputs, \"· empty\"", pr.rows.map((r) => `${r.label} · ${r.type}`), ["Clip · video · empty", "Extra instruction · text · empty", "Seed · number · empty", "Prompt · text · empty"]);
  check("F inputTypeWord", [
    lv.inputTypeWord({ type: "select" }), lv.inputTypeWord({ type: "boolean" }), lv.inputTypeWord({ type: "trending" }), lv.inputTypeWord({ type: "list", item: "video" }),
    lv.inputTypeWord({ type: "list" }), lv.inputTypeWord({ type: "asset", widget: "face" }), lv.inputTypeWord({ type: "json", widget: "plan" }),
  ], ["choice", "switch", "trending item", "video list", "list", "image", "json"]);
  check("F gives: the outputs' keys", ["video", "image", "upscale", "carousel"].map((s) => lv.givesLine(BI[s].outputs)), ["video · prompt · analysis", "graded · raw · prompt", "video", "slides · original"]);
  check("F gives: a label wins", lv.givesLine([{ key: "v", label: "the video" }, { key: "hook" }]), "the video · hook");
  const fr = lv.fieldRows([
    { name: "prompt", label: "Prompt", kind: "textarea", required: true },
    { name: "image", label: "Image", kind: "upload", accept: "image", required: true },
    { name: "refs", label: "References", kind: "uploads", accept: "video", required: false },
    { name: "res", label: "Resolution", kind: "select", required: false },
    { name: "seed", label: "Seed", kind: "integer", required: false },
    { name: "model", label: "Model", kind: "text", required: true, hidden: true },
  ]);
  check("F a model's inputs: hidden ones left out, types in words", [fr.n, fr.rows.map((r) => `${r.label} · ${r.type}${r.required ? " · required" : ""}`)], [5, ["Prompt · text · required", "Image · image · required", "References · video list", "Resolution · choice", "Seed · number"]]);
  const S = "https://storage.realstagram.ai";
  check("F runMedia: the first declared output's video", lv.runMedia({ prompt: "x", video: `${S}/a/b.mp4` }, ["video", "prompt"]), { url: `${S}/a/b.mp4`, kind: "video" });
  check("F runMedia: a list of pictures → its first", lv.runMedia({ slides: [`${S}/s1.png`, `${S}/s2.png`], original: `${S}/o.jpg` }, ["slides", "original"]), { url: `${S}/s1.png`, kind: "image" });
  check("F runMedia: an object with a url", lv.runMedia({ out: { url: `${S}/x.webp` } }), { url: `${S}/x.webp`, kind: "image" });
  check("F runMedia: text only → none", lv.runMedia({ caption: "hello", n: 3 }), null);
  check("F runMedia: no outputs → none", lv.runMedia(null), null);
  check("F firstPicture: a URL picture, not a clip or an asset id", [lv.firstPicture({ clip: `${S}/c.mp4`, outfitId: "a1b2", photo: `${S}/p.jpg` }), lv.firstPicture({ clip: `${S}/c.mp4` })], [`${S}/p.jpg`, null]);
  check("F copyName", [lv.copyName("Video · Wan 3.0"), lv.copyName("x".repeat(80)).length, lv.copyName("x".repeat(80)).endsWith(" (copy)")], ["Video · Wan 3.0 (copy)", 80, true]);
}

// ── G · the renders ──────────────────────────────────────────────────────────────────────────────────────────────────
{
  const WorkflowRow = WorkflowRowMod.default;
  const noop = () => {};
  const videoRow = fakeRow({
    key: "builtin:video", ref: "builtin:video", name: "Video · Wan 3.0", sub: lv.WORDS.builtinSub, chips: lv.stepChips(BI.video.steps, NAMES),
    price: "$0.0612 / s · your key", last: "last run 2 h ago · 41 runs", outKind: "video",
  });
  const html = render("WorkflowRow system", h(WorkflowRow, { row: videoRow, selected: true, onSelect: noop, onRun: noop, onMore: noop }));
  const t = text(html);
  check("G a system row: name, sub, the chips with an arrow between (no free count — FR), the price, the last run, Run, …", t, [
    "Video · Wan 3.0", "system", "Gemini 3.8 Flash × 2", "→", "Wan 3.0", "$0.0612 / s · your key", "last run 2 h ago · 41 runs", "Run", "…",
  ]);
  check("G the selected row is ringed (.on) and pressed", [html.includes('class="wf-row on"'), html.includes('aria-pressed="true"')], [true, true]);
  check("G the price is mono", /<span class="num">\$0\.0612/.test(html), true);
  check("G two model chips, no free chip, one arrow", [count(html, "st-stepchip model"), count(html, "st-stepchip free"), count(html, ">→<"), /\bfree\b/.test(t.join(" "))], [2, 0, 1, false]);
  // FR: a workflow of free steps only — the name stands alone: no chips, no empty chip row, no price
  const freeRow = fakeRow({ key: "w9", kind: "mine", name: "Tidy the prompt", sub: "v2 · saved 09:14", chips: lv.stepChips([{ key: "a", kind: "script" }, { key: "t", kind: "template" }], NAMES), price: lv.priceLine({ steps: [{ key: "a", kind: "script", paid: false }, { key: "t", kind: "template", paid: false }] }, null, NAMES), last: null, readOnly: false });
  const freeHtml = render("WorkflowRow free-only", h(WorkflowRow, { row: freeRow, selected: false, onSelect: noop, onRun: noop, onMore: noop }));
  check("G FR: a free-only row: the name and sub alone — no chip row, no price, no \"free\"", [text(freeHtml), freeHtml.includes("st-stepchip"), freeHtml.includes('class="num"'), /free/.test(freeHtml)], [["Tidy the prompt", "v2 · saved 09:14", "Run", "…"], false, false, false]);
  const freePhone = render("WorkflowRow free-only phone", h(WorkflowRow, { row: freeRow, selected: false, phone: true, onSelect: noop, onRun: noop, onMore: noop }));
  check("G FR: … on the phone: no empty chip line", [text(freePhone), freePhone.includes('class="cl"')], [["Tidy the prompt", "Run", "…"], false]);
  const hiddenHtml = render("WorkflowRow hidden", h(WorkflowRow, { row: { ...videoRow, key: "hidden:builtin:video", sub: lv.WORDS.hiddenSub, price: null, last: null }, selected: false, onSelect: noop, onRun: noop, onMore: null, onRestore: noop }));
  check("G a hidden system row: name, \"hidden\", the chips, Restore — no price, no Run, no …", text(hiddenHtml), ["Video · Wan 3.0", "hidden", "Gemini 3.8 Flash × 2", "→", "Wan 3.0", "Restore"]);
  check("G a hidden system row is dimmed, never pressed or focusable", [hiddenHtml.includes("opacity:0.5"), hiddenHtml.includes("aria-pressed"), hiddenHtml.includes("tabindex"), hiddenHtml.includes('class="st-link"')], [true, false, false, true]);
  const hiddenPhone = render("WorkflowRow hidden phone", h(WorkflowRow, { row: { ...videoRow, sub: lv.WORDS.hiddenSub }, selected: false, phone: true, onSelect: noop, onRun: noop, onMore: null, onRestore: noop }));
  check("G a hidden system row on the phone: name · the chip line · Restore", text(hiddenPhone), ["Video · Wan 3.0", "Gemini 3.8 Flash × 2 → Wan 3.0", "Restore"]);
  const agentHtml = render("WorkflowRow agent", h(WorkflowRow, { row: fakeRow({ key: "w1", kind: "mine", name: "Gym hook → Kling", sub: "yesterday", agent: true, agentToken: "mac", readOnly: false }), selected: false, onSelect: noop, onRun: noop, onMore: noop }));
  check("G the agent's row: the plug + \"agent · mac\" before the sub", text(agentHtml).slice(0, 3), ["Gym hook → Kling", "agent · mac", "yesterday"]);
  check("G the plug glyph", agentHtml.includes("M9 3v5 M15 3v5 M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0z M12 17v4"), true);
  const presetHtml = render("WorkflowRow preset", h(WorkflowRow, { row: fakeRow({ key: "preset:p1", kind: "preset", name: "Elena gym reels", sub: "Video · Wan 3.0 · 10 of 14 saved", thumbs: ["https://storage.realstagram.ai/a.jpg", "https://storage.realstagram.ai/b.jpg"], readOnly: false }), selected: false, onSelect: noop, onRun: noop, onMore: noop }));
  check("G a preset row: two 30 px round thumbs through the 64 px variant", [count(presetHtml, "<img"), count(presetHtml, "width=64")], [2, 2]);
  const modelHtml = render("WorkflowRow model", h(WorkflowRow, { row: lv.modelRows(mv.pickerGroups({ curated: CURATED, all: ALL, kind: "all", q: "", showAll: false }).groups)[0], selected: false, onSelect: noop, onRun: noop, onMore: null }));
  check("G a model row: Run, no \"…\" (the cell keeps its room)", [text(modelHtml).includes("Run"), text(modelHtml).includes("…"), modelHtml.includes("wf-dots blank")], [true, false, true]);
  const phoneHtml = render("WorkflowRow phone", h(WorkflowRow, { row: videoRow, selected: false, phone: true, onSelect: noop, onRun: noop, onMore: noop }));
  check("G phone: name · the chip line · the last run, Run, …", text(phoneHtml), ["Video · Wan 3.0", "Gemini 3.8 Flash × 2 → Wan 3.0", "last run 2 h ago · 41 runs", "Run", "…"]);
  check("G phone: no thumbs, no price column", [phoneHtml.includes("wf-price"), phoneHtml.includes("wf-thumbs")], [false, false]);

  const { default: StepChip } = StepChipMod;
  const m = render("StepChip model", h(StepChip, { kind: "model", children: "Wan 3.0" }));
  const w = render("StepChip workflow", h(StepChip, { kind: "workflow", children: "Video · Wan 3.0" }));
  check("G StepChip: model = --surface-3 + --text, 22 tall, 0 9 px", [m.includes("background:var(--surface-3)"), m.includes("color:var(--text)"), m.includes("height:22px"), m.includes("padding:0 9px")], [true, true, true, true]);
  check("G StepChip: workflow = outlined (an inset --line-strong ring)", w.includes("box-shadow:inset 0 0 0 1px var(--line-strong)"), true);
  const line = render("StepChips line", h(StepChipsMod.default, { steps: BI.image.steps, names: NAMES, line: true }));
  check("G StepChips as one line", text(line), ["Gemini 3.8 Flash → Qwen 2.1"]);
  const row = render("StepChips row", h(StepChipsMod.default, { steps: BI.image.steps, names: NAMES }));
  check("G StepChips (ChipRow): the model chips with an arrow, no free count", [text(row), count(row, ">→<")], [["Gemini 3.8 Flash", "→", "Qwen 2.1"], 1]);
  const freeChips = [render("StepChips free-only", h(StepChipsMod.default, { steps: [{ key: "m", kind: "measure" }], names: NAMES })), render("StepChips free-only line", h(StepChipsMod.default, { steps: [{ key: "m", kind: "measure" }], names: NAMES, line: true }))];
  check("G FR: StepChips of a free-only workflow: nothing (row and line)", freeChips, ["", ""]);

  const Panel = SidePanelMod.default;
  const S = "https://storage.realstagram.ai";
  const detail = {
    name: "Video · Wan 3.0",
    status: lv.WORDS.builtinStatus,
    description: "A clip, one to three characters …",
    inputs: lv.inputRows(BI.video.inputs),
    gives: lv.givesLine(BI.video.outputs),
    recent: [
      { id: "11111111-aaaa", media: { url: `${S}/v1.mp4`, kind: "video" as const } },
      { id: "22222222-bbbb", media: { url: `${S}/i1.png`, kind: "image" as const } },
    ],
    editWord: "Open",
  };
  const ph = render("WorkflowSidePanel", h(Panel, { detail, phone: "inline", onEdit: noop, onRun: noop, onOpenRun: noop }));
  const pt = text(ph);
  check("G panel: name, status, description first", pt.slice(0, 3), ["Video · Wan 3.0", "system · your first edit saves a copy", "A clip, one to three characters …"]);
  check("G panel: \"Inputs 14 what the Run sheet asks for\"", pt.slice(3, 6), ["Inputs", "14", "what the Run sheet asks for"]);
  check("G panel: the rows (label · type · required) and + 7 more", [pt.includes("· character list"), count(ph, ">required<"), pt.includes("+ 7 more")], [true, 2, true]);
  check("G panel: Gives", pt.slice(pt.indexOf("Gives"), pt.indexOf("Gives") + 2), ["Gives", "video · prompt · analysis"]);
  check("G panel: Recent runs + All runs → /runs", [pt.includes("Recent runs"), /href="\/runs"[^>]*>All runs</.test(ph)], [true, true]);
  check("G panel: the tiles — a video as its poster still (no <video>), a picture through the 200 px variant", [count(ph, "wf-stile"), count(ph, "<video"), ph.includes("v1.mp4.poster.jpg"), ph.includes("width=200")], [2, 0, true, true]);
  check("G panel: the foot reads Open · Run", pt.slice(-2), ["Open", "Run"]);
  const none = render("WorkflowSidePanel no runs", h(Panel, { detail: { ...detail, recent: [] }, phone: "inline", onEdit: noop, onRun: noop, onOpenRun: noop }));
  check("G panel: no finished run yet — the line", text(none).includes("No runs yet — the agent’s and yours will show here"), true);
  const failedOnly = render("WorkflowSidePanel failed runs only", h(Panel, { detail: { ...detail, recent: [], hasRuns: true }, phone: "inline", onEdit: noop, onRun: noop, onOpenRun: noop }));
  check("G panel: runs but none finished with a picture — no tiles, no \"No runs yet\"", [text(failedOnly).includes("No runs yet — the agent’s and yours will show here"), count(failedOnly, "wf-stile"), text(failedOnly).includes("All runs")], [false, 0, true]);
  const loading = render("WorkflowSidePanel loading", h(Panel, { detail: { ...detail, recent: null, inputs: null }, phone: "inline", onEdit: noop, onRun: noop, onOpenRun: noop }));
  check("G panel: not read yet — no line, no spinner", [text(loading).includes("No runs yet — the agent’s and yours will show here"), text(loading).includes("Inputs"), /spinner|loading/i.test(loading)], [false, false, false]);
  const model = render("WorkflowSidePanel model", h(Panel, { detail: { ...detail, recent: undefined, editWord: "Open" }, phone: "inline", onEdit: noop, onRun: noop, onOpenRun: noop }));
  check("G panel: a model has no Recent runs block", text(model).includes("Recent runs"), false);
  const preset = render("WorkflowSidePanel preset", h(Panel, { detail: { ...detail, editWord: "Edit preset" }, phone: "inline", onEdit: noop, onRun: noop, onOpenRun: noop }));
  check("G panel: a preset's foot reads Edit preset · Run", text(preset).slice(-2), ["Edit preset", "Run"]);

  const nm = render("NewMenu closed", h(NewMenuMod.default, { phone: false, curated: CURATED, all: ALL, onBlank: noop, onModel: noop, onImport: noop }));
  check("G New ▾ closed: the primary pill + the caret, the file input for Import", [text(nm).slice(0, 2), nm.includes('accept=".json,application/json"'), nm.includes("wf-newmenu")], [["New", "▼"], true, false]);
  const nmp = render("NewMenu phone", h(NewMenuMod.default, { phone: true, curated: CURATED, all: ALL, onBlank: noop, onModel: noop, onImport: noop }));
  check("G phone: \"New\" alone", text(nmp), ["New"]);
}

// ── H · the copy, no provider, no id, no new token ───────────────────────────────────────────────────────────────────
{
  const W = lv.WORDS;
  check("H the header", [W.title, W.sub], ["Workflows", "system, yours, and the presets you saved"]);
  check("H the tools", [W.search, W.newBtn], ["Search workflows", "New"]);
  check("H New ▾'s rows", [W.blank, W.blankSub, W.fromModel, lv.fromModelSub(413), W.importIt, W.importSub], ["Blank", "an empty canvas", "From a model", "any of the 413, as one step", "Import", "a workflow file"]);
  check("H the groups", [W.builtin, W.mine, W.presets, W.presetsNote, W.models, W.modelsNote], ["System", "Mine", "Presets", "a workflow with saved values", "Models", "a model is a one-step workflow"]);
  check("H empty Mine", W.mineEmpty, "No workflows of yours yet — open a system one and save it to start");
  check("H a system workflow's sub + status", [W.builtinSub, W.builtinStatus], ["system", "system · your first edit saves a copy"]);
  check("H the system library", [W.hidden(2), W.hidden(1), W.showSystem, W.hiddenSub, W.hide, W.hideConfirm, W.hideTitle("Video · Wan 3.0"), W.hideBody, W.restore, W.restored("Video · Wan 3.0")], [
    "Show system workflows · 2 hidden", "Show system workflows · 1 hidden", "Show system workflows", "hidden", "Hide", "Hide workflow", "Hide Video · Wan 3.0?",
    "It leaves your library. Show system workflows brings it back — nothing is deleted.", "Restore", "Video · Wan 3.0 is back",
  ]);
  const wordValues = Object.values(W).map((x) => (typeof x === "function" ? (x as (a: never) => string)(2 as never) : x));
  check("H no \"built-in\" in the library's words", wordValues.filter((x) => /built-?in/i.test(String(x))), []);
  check("H no \"built-in\" in any render", RENDERS.filter((r) => /built-?in/i.test(text(r.html).join(" "))).map((r) => r.name), []);
  check("H the panel", [W.inputs, W.inputsNote, W.gives, W.recent, W.allRuns, W.open, W.edit, W.editPreset, W.run], ["Inputs", "what the Run sheet asks for", "Gives", "Recent runs", "All runs", "Open", "Edit", "Edit preset", "Run"]);
  check("H the … menu (yours: Duplicate · Export · Delete; a system one: Open · Export · Hide)", [W.duplicate, W.exportIt, W.deleteIt, W.open, W.hide], ["Duplicate", "Export", "Delete", "Open", "Hide"]);
  const named = RENDERS.filter((r) => /atlas|runpod|openrouter/i.test(r.html)).map((r) => r.name);
  check(`H no provider name in any of the ${RENDERS.length} renders`, named, []);
  const ids = RENDERS.filter((r) => /alibaba\/|google\/|kwaivgi\/|byteplus\/|qwen21-bfs|gemini-3\.8/.test(r.html)).map((r) => r.name);
  check("H no model id in any render", ids, []);
  check("H no <video> at rest in any render", RENDERS.filter((r) => r.html.includes("<video")).map((r) => r.name), []);
  const css = readFileSync("src/components/workflows/workflows.css", "utf8");
  check("H workflows.css defines no custom property", /(^|[{;\s])--[a-z0-9-]+\s*:/m.test(css), false);
  const src = ["WorkflowsLibrary.tsx", "WorkflowRow.tsx", "WorkflowSidePanel.tsx", "NewMenu.tsx", "StepChips.tsx", "libraryView.ts"]
    .map((n) => readFileSync(`src/components/workflows/${n}`, "utf8"))
    .join("\n");
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  check("H the library's strings never name a provider", [...code.matchAll(/["'`][^"'`\n]*(atlas|runpod|openrouter)[^"'`\n]*["'`]/gi)].map((m) => m[0]), []);
  check("H the library's code holds no <video> and no spinner", [count(code, /<video\b/), count(code, /spinner/i)], [0, 0]);
  // the grep gate (S4b): the old switch's name is nowhere in the library's sources (+ the client)
  const OLD = new RegExp(["prompt", "enhance"].join("[ -]"), "i");
  const lib = [...["WorkflowsLibrary.tsx", "WorkflowRow.tsx", "WorkflowSidePanel.tsx", "NewMenu.tsx", "StepChips.tsx", "libraryView.ts"].map((n) => `src/components/workflows/${n}`), "src/lib/workflows/client.ts"];
  check("H no old switch name in the library's sources", lib.filter((f) => OLD.test(readFileSync(f, "utf8"))), []);
  check("H no \"Built-in\" / \"built-in\" string in the library's code", [...code.matchAll(/["'`][^"'`\n]*built-in[^"'`\n]*["'`]/gi)].map((m) => m[0]), []);
}

// ── I · the client: the system library's calls (fetch recorded, not sent) ────────────────────────────────────────────
{
  const client = await import("@/lib/workflows/client");
  const cache = await import("@/lib/clientCache");
  const calls: { url: string; method: string; body: string | null }[] = [];
  const answers: Record<string, unknown> = {
    "GET /api/workflows?hidden=1": { builtins: [{ ref: "builtin:video", hidden: true }], workflows: [], presets: [], count: { builtins: 1, hiddenBuiltins: 1, workflows: 0, presets: 0 } },
    "GET /api/workflows": { builtins: [], workflows: [], presets: [], count: { builtins: 0, hiddenBuiltins: 1, workflows: 0, presets: 0 } },
    "DELETE /api/workflows/builtin%3Avideo": { ref: "builtin:video", hidden: true, name: "Video · Wan 3.0", note: "Video · Wan 3.0 is hidden — Show system workflows brings it back." },
    "POST /api/workflows/builtin%3Avideo/restore": { ref: "builtin:video", restored: true, name: "Video · Wan 3.0" },
  };
  const was = globalThis.fetch;
  // the client cache works only in a browser (a script goes straight to the fetcher): a stand-in window for this section
  const g = globalThis as unknown as { window?: unknown };
  g.window = { addEventListener: () => {} };
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    calls.push({ url, method, body: typeof init?.body === "string" ? init.body : null });
    const a = answers[`${method} ${url}`];
    return new Response(JSON.stringify(a ?? { error: "no such route" }), { status: a ? 200 : 404, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  try {
    const both = await client.getLibrary({ hidden: true });
    check("I getLibrary({ hidden }) → ?hidden=1, its own cache key; the hidden card says so", [calls[0]?.url, both.builtins[0]?.hidden, both.count.hiddenBuiltins, cache.peek("wf:library:hidden") !== undefined, cache.peek("wf:library") === undefined], [
      "/api/workflows?hidden=1", true, 1, true, true,
    ]);
    await client.getLibrary();
    check("I getLibrary() → the plain route under wf:library", [calls[1]?.url, cache.peek("wf:library") !== undefined], ["/api/workflows", true]);
    const hid = await client.hideSystem("builtin:video");
    check("I hideSystem → DELETE builtin:<slug> → the route's words; the library read again after", [calls[2]?.method, calls[2]?.url, hid.note, cache.peek("wf:library"), cache.peek("wf:library:hidden")], [
      "DELETE", "/api/workflows/builtin%3Avideo", "Video · Wan 3.0 is hidden — Show system workflows brings it back.", undefined, undefined,
    ]);
    await client.getLibrary();
    const back = await client.restoreSystem("builtin:video");
    check("I restoreSystem → POST …/restore → { restored, name }; the library read again after", [calls[4]?.method, calls[4]?.url, back.restored, back.name, cache.peek("wf:library")], [
      "POST", "/api/workflows/builtin%3Avideo/restore", true, "Video · Wan 3.0", undefined,
    ]);
  } finally {
    globalThis.fetch = was;
    delete g.window;
  }
}

console.log(`${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);

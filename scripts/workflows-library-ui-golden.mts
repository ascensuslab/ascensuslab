// Workflows library golden (slice U1, 2026-10-07; the designer's handoff design/handoff-workflows-2026-10-07/CHANGES.md
// "Workflows library /workflows", the look Workflows Library.dc.html 2e / 2f): offline (fetch blocked), no browser. The
// library's pure parts (src/components/workflows/libraryView.ts) on the four REAL system workflows (BUILTINS — the TS
// modules, version 3 RAW), the real models snapshot and the real LLM catalog, and its components rendered to a string
// (react-dom/server — effects never run: what a row / the panel paints):
//   A  the step chips — model steps by the MODEL'S NAME (a model / GPU step's title kept when it agrees with the step's
//      model, else the model's own name without its task words; an LLM step's title is the step's, never shown),
//      consecutive LLM steps on one model folded ("Gemini 3.8 Flash × n"; the video has one call), a map "× n", a workflow-as-step outlined,
//      the free steps NOT shown (FR, 2026-10-07 — Daniel: "if it's free just don't display": no "+ 8 free", a
//      free-only workflow has no chips); never an id; the phone's chip line; the card's own steps (the route's model /
//      worker / workflow ids, no `with`) give the definition's chips — no GET per card
//   B  the kind seg — firstOutputKind (declared type → the producing model's kind → the output's words), filterRows by it
//   C  the words — workflowSub ("system", "v3 · saved 09:14", the agent's "yesterday"), presetSub ("Video · Wan 3.0 ·
//      20 of 25 saved"), the panel's status lines, savedWhen / agoWords, lastRunLine ("last run 2 h ago · 41 runs"),
//      runStats (exact counts only when the page holds every run), cardRunStat (the card's runs / lastRunAt first)
//   D  the search — matchesSearch / filterRows (name, sub, chips, description; every word), the Models group from
//      ModelPicker's curated set (modelRows: one chip, the lowest price, HOT or "one step", "+ N more")
//   E  the price — priceLine on the built-ins' real estimates ("$0.0612 / s · your key", "≈ $0.064 / picture · app") and
//      on the card alone (the one-model-step rows; needsEstimate: only the GPU built-in reads its estimate), an
//      LLM-only workflow ("$0.75 / M tokens · your key" — PK1), several paid steps ("≈ $1.55 / run"), nothing paid ("" — no price, FR)
//   F  the side panel's data — inputRows (the first 7 + "+ 7 more", types in words, a preset's empty inputs),
//      fieldRows (a model's inputs), givesLine, runMedia, firstPicture, copyName
//   (G the old library page's renders went with that page — Hairline U8, 2026-10-13)
//   H  the copy (the spec's strings verbatim; the system library's — S4b, RAW 2026-10-07: "System", "Show system
//      workflows · 2 hidden", Hide + its confirm, Restore, "… is back"; no "built-in" left), no provider name or model id
//      in any render, no <video> at rest, no old switch name in the sources
//   I  the client (src/lib/workflows/client.ts, fetch recorded): getLibrary({ hidden }) → ?hidden=1 under its own cache
//      key, hideSystem → DELETE builtin:<slug>, restoreSystem → POST …/restore, each read again after (invalidated)
//   K  Hairline (slice U3a, 2026-10-12 — design/handoff-agent-2026-10-12/CHANGES.md §8.2): the editor's sidebar is the
//      library now (Workflows | Nodes; /workflows opens its first workflow). editor/screenView.ts on the real system
//      workflows: the chain ("Gemini → Wan 3.0", "Gemini → Qwen 2.1", "BytePlus Video Upscaler", "Gemini → Nano
//      Banana 2 × n"), the price per output ("≈ $0.77 a clip", "under $0.01 a clip", none at $0), the noun, the payer,
//      the meta line; the Nodes tab's table verbatim, its search, the real catalog's prices ("from" the cheapest of a
//      kind), the legend; the Sidebar rendered (both tabs, a preset open, the footers)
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
  check("A video: Gemini 3.8 Flash → Wan 3.0 Prime (the one call; the seven free steps not shown — FR)", texts(v), ["Gemini 3.8 Flash", "Wan 3.0 Prime"]);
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
    ["LLM", "Wan 3.0 Prime"],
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
  check("A the phone's chip line (no free count)", lv.chipLine(v), "Gemini 3.8 Flash → Wan 3.0 Prime");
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
  check("C presetCounts: 25 inputs, the empty ones not counted (false counts — it is a value)", pc, { saved: 8, total: 25 });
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
  check("E an LLM-only card (no estimate): the default model's rate (PK1: on the user's key)", lv.priceLine({ steps: [{ key: "w", kind: "llm", paid: false }] }, null, NAMES), "$0.75 / M tokens · your key");
  const two = { steps: [{ key: "w", kind: "model", with: { model: "alibaba/wan-3.0-prime/reference-to-video" } }, { key: "u", kind: "model", with: { model: "byteplus/video/upscaler" } }] };
  check("E two paid steps: the run's estimate", lv.priceLine(two, { usd: 1.55, steps: [{ key: "w", kind: "model", usd: 1.3, paidBy: "key", text: "" }, { key: "u", kind: "model", usd: 0.25, paidBy: "key", text: "" }] }, NAMES), "≈ $1.55 / run");
  check("E a workflow as a step: the run's estimate", lv.priceLine({ steps: [{ key: "s", kind: "workflow", with: { workflow: "builtin:video" } }] }, { usd: 0.87, steps: [] }, NAMES), "≈ $0.87 / run");
  check("E an LLM-only workflow: the model's rate per M tokens, your key (PK1)", lv.priceLine({ steps: [{ key: "w", kind: "llm", with: { prompt: "x" } }] }, { usd: 0.0002, steps: [{ key: "w", kind: "llm", usd: 0.0002, paidBy: "key", text: "" }] }, NAMES), "$0.75 / M tokens · your key");
  check("E FR: nothing paid: no price", lv.priceLine({ steps: [{ key: "t", kind: "template", with: {} }] }, { usd: 0, steps: [{ key: "t", kind: "template", usd: 0, paidBy: "none", text: "free" }] }, NAMES), "");
  check("E FR: the copy has no \"free\" word left", Object.prototype.hasOwnProperty.call(lv.WORDS, "free"), false);
}

// ── F · the side panel's data ────────────────────────────────────────────────────────────────────────────────────────
{
  const ir = lv.inputRows(BI.video.inputs);
  check("F video inputs: N = 25, the first 7, + 18 more", [ir.n, ir.rows.length, ir.more, lv.moreInputs(ir.more)], [25, 7, 18, "+ 18 more"]);
  check("F video inputs: label · type in words · required", ir.rows.map((r) => `${r.label} · ${r.type}${r.required ? " · required" : ""}`), [
    "Clip · video · required", "People · character list · required", "Background · background", "Props · image list", "Notes · text", "Extra instruction · text", "Instructions for Gemini (this clip) · text",
  ]);
  const pr = lv.inputRows(BI.video.inputs, { characters: ["c1"], notes: "x", resolution: "480p", duration: "auto", ratio: "9:16", audio: true, analyze: true, describe: false, backgroundId: "b1", props: ["p"] });
  check("F a preset: only the empty inputs, \"· empty\"", pr.rows.map((r) => `${r.label} · ${r.type}`), ["Clip · video · empty", "Extra instruction · text · empty", "Instructions for Gemini (this clip) · text · empty", "Body sizes · choice · empty", "Bust · choice · empty", "Waist · choice · empty", "Hips · choice · empty"]);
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

// (G · the renders of the old library page — WorkflowRow, StepChip(s), WorkflowSidePanel, NewMenu — went with that page,
// retired in Hairline U8 2026-10-13: the editor's sidebar is the library, K)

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
  const src = ["libraryView.ts"]
    .map((n) => readFileSync(`src/components/workflows/${n}`, "utf8"))
    .join("\n");
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  check("H the library's strings never name a provider", [...code.matchAll(/["'`][^"'`\n]*(atlas|runpod|openrouter)[^"'`\n]*["'`]/gi)].map((m) => m[0]), []);
  check("H the library's code holds no <video> and no spinner", [count(code, /<video\b/), count(code, /spinner/i)], [0, 0]);
  // the grep gate (S4b): the old switch's name is nowhere in the library's sources (+ the client)
  const OLD = new RegExp(["prompt", "enhance"].join("[ -]"), "i");
  const lib = [...["libraryView.ts"].map((n) => `src/components/workflows/${n}`), "src/lib/workflows/client.ts"];
  check("H no old switch name in the library's sources", lib.filter((f) => OLD.test(readFileSync(f, "utf8"))), []);
  check("H no \"Built-in\" / \"built-in\" string in the library's code", [...code.matchAll(/["'`][^"'`\n]*built-in[^"'`\n]*["'`]/gi)].map((m) => m[0]), []);
}

// ── K · Hairline: the sidebar (§8.2) ─────────────────────────────────────────────────────────────────────────────────
{
  const noop = () => {};
  const sv = await import("@/components/workflows/editor/screenView");
  const SideMod = await import("@/components/workflows/editor/Sidebar");
  check("K chains: the paid steps by model, an LLM by its family, calls folded, a fan-out × n (definitions)", ["video", "image", "upscale", "carousel"].map((k) => sv.chainLine(BI[k].steps, NAMES)), [
    "Gemini → Wan 3.0 Prime", "Gemini → Qwen 2.1", "BytePlus Video Upscaler", "Gemini → Nano Banana 2 × n",
  ]);
  check("K chains from the cards alone (the library's steps: no `with`)", ["video", "image", "upscale", "carousel"].map((k) => sv.chainLine(cardSteps(BI[k]), NAMES)), [
    "Gemini → Wan 3.0 Prime", "Gemini → Qwen 2.1", "BytePlus Video Upscaler", "Gemini → Nano Banana 2 × n",
  ]);
  check("K a free-only workflow has no chain", sv.chainLine([{ key: "a", kind: "script" }, { key: "b", kind: "measure" }], NAMES), "");
  check("K the noun per output", ["video", "image", "upscale", "carousel"].map((k) => sv.outputNoun(BI[k], NAMES)), ["clip", "picture", "clip", "picture"]);
  const est = (usd: number, steps: { key: string; kind: string; usd: number; paidBy: "key" | "app" | "none"; text: string }[], paidUsd = 0, llmUsd = 0) => ({ usd, steps, paidUsd, llmUsd });
  const vEst = est(0.7712, [{ key: "video", kind: "model", usd: 0.7572, paidBy: "key", text: "480P · $0.0612 /s × 12.4 s ≈ $0.76 · your key" }, { key: "analysis", kind: "llm", usd: 0.014, paidBy: "app", text: "≈ $0.007 × 2" }], 0.7572, 0.014);
  const cEst = est(0.231, [{ key: "read", kind: "llm", usd: 0.007, paidBy: "app", text: "≈ $0.007" }, { key: "edit", kind: "model", usd: 0.224, paidBy: "key", text: "$0.028 /pic ≈ $0.03 · your key × 8" }], 0.224, 0.007);
  check("K per output", [
    sv.perOutput(vEst, BI.video.steps, "clip"),
    sv.perOutput(est(0.00344, []), BI.upscale.steps, "clip"),
    sv.perOutput(cEst, BI.carousel.steps, "picture"),
    sv.perOutput(est(0, []), BI.video.steps, "clip"),
    sv.perOutput(null, BI.video.steps, "clip"),
  ], ["≈ $0.77 a clip", "under $0.01 a clip", "≈ $0.03 a picture", null, null]);
  check("K the payer and the meta line", [sv.payerWords(vEst), sv.payerWords(est(0.07, [], 0, 0.07)), sv.payerWords(est(0, [])), sv.metaLine("≈ $0.77 a clip", "your key"), sv.metaLine("≈ $0.07 a picture", "app"), sv.metaLine(null, "app")], [
    "your key", "app", null, "≈ $0.77 a clip · your key", "≈ $0.07 a picture · app", null,
  ]);
  const W = sv.WF_WORDS;
  check("K the sidebar's copy (§8.2, verbatim)", [W.tabWorkflows, W.tabNodes, W.searchWorkflows, W.newTip, W.yours, W.system, W.presetRowTip, W.openTag, W.footWorkflows, W.searchNodes, W.nodeRowTip, W.footNodes], [
    "Workflows", "Nodes", "Search workflows", "New workflow · the agent drafts it", "Yours", "System", "Preset · this workflow with these values", "open",
    "System workflows are read-only. Your first edit makes a copy under Yours. A preset is a workflow with its values saved.",
    "Search nodes", "Drag onto the board, or click to add", "Only the default nodes. For anything else, add a Script and tell the agent what the step should do.",
  ]);
  check("K the node library's groups", sv.NODE_LIBRARY.map((g) => g.label), ["Inputs", "Character", "AI models", "Script", "Output"]);
  check("K the node library's rows (name · description)", sv.NODE_LIBRARY.flatMap((g) => g.items.map((i) => `${i.name} · ${i.desc}`)), [
    "Clip · A video to work from", "Picture · A picture, or a set", "Text · Notes, or a prompt", "Number · A whole or decimal number", "Toggle · On or off",
    "Character · Face, body, outfit and voice",
    "LLM · Gemini and others · text or JSON", "Image model · Qwen, Nano Banana, Flux", "Video model · Wan, Kling, Veo", "Audio model · ElevenLabs, MiniMax", "Upscale · BytePlus Video Upscaler",
    "Script · Any step: the agent writes it in JavaScript",
    "Save video · Keep the video", "Save pictures · Keep the pictures",
  ]);
  check("K the Nodes search: name + description, case-insensitive; an empty group hides", [
    sv.filterLibrary("VIDEO").map((g) => `${g.label}: ${g.items.map((i) => i.name).join(", ")}`),
    sv.filterLibrary("zzz"),
    sv.filterLibrary("").length,
  ], [["Inputs: Clip", "AI models: Video model, Upscale", "Output: Save video"], [], 5]);
  // the real prices: "from" the cheapest priced row of that kind's models (the upscalers — task tools — left out)
  const cheapest = (kind: string, unit?: RegExp) =>
    Math.min(...ALL.filter((e) => e.kind === kind && e.task !== "tools").flatMap((e) => e.price.rows.filter((r) => r.usd > 0 && (!unit || unit.test(r.unit.trim().toLowerCase()))).map((r) => r.usd)));
  const item = (id: string) => sv.NODE_LIBRARY.flatMap((g) => g.items).find((x) => x.id === id)!;
  const ctx = { catalog: ALL, llmCallUsd: 0.007 };
  check("K the node prices from the real catalog", ["llm", "image-model", "video-model", "audio-model", "upscale", "clip", "script", "save-video"].map((id) => sv.nodePrice(item(id), ctx)), [
    "≈ $0.007 / call", `from ${mv.fmtRate(cheapest("image"))}`, `from ${mv.fmtRate(cheapest("video", /^\/s/))} / s`, `from ${mv.fmtRate(cheapest("audio", /1k/))} / 1K`, "$0.00344 / min", null, null, null,
  ]);
  check("K no price before the catalog is read (an LLM's own call still has one)", [sv.nodePrice(item("image-model"), { catalog: null, llmCallUsd: null }), sv.nodePrice(item("llm"), { catalog: null, llmCallUsd: 0.004 })], [null, "≈ $0.004 / call"]);
  check("K the legend (§8.5's names, the type colours)", sv.LEGEND.map((t) => `${t.label} ${sv.TYPE_COLOR[t.t]}`), [
    "Video oklch(0.72 0.15 60)", "Picture oklch(0.64 0.13 250)", "Text oklch(0.66 0.14 150)", "JSON oklch(0.62 0.15 310)", "Number oklch(0.58 0.02 260)", "Sound oklch(0.64 0.17 15)",
  ]);
  // the Sidebar rendered: yours with a preset open, the four system workflows, the footers; the Nodes tab
  const sysCards = ["video", "image", "upscale", "carousel"].map((k) => ({ ref: `builtin:${k}`, id: null, slug: `builtin:${k}`, name: BI[k].name, version: 3, readOnly: true, description: null, inputs: [], steps: cardSteps(BI[k]), outputs: BI[k].outputs.map((o) => ({ key: o.key, type: o.type })), createdBy: "system" as const }));
  const mine = { ref: "w1", id: "w1", slug: "wan-one-call", name: "Wan 3.0 · one call", version: 2, readOnly: false, description: null, inputs: [], steps: cardSteps(BI.video), outputs: [{ key: "video" }], createdBy: "user" as const };
  const presets = [
    { id: "p1", name: "Elena · red tee · 720p", workflow: "w1", workflowId: "w1", workflowSlug: null, values: {}, characterId: null, createdAt: "", updatedAt: "" },
    { id: "p2", name: "Elena · gym set · 480p", workflow: "w1", workflowId: "w1", workflowSlug: null, values: {}, characterId: null, createdAt: "", updatedAt: "" },
  ];
  const libAns = { builtins: sysCards, workflows: [mine], presets, count: { builtins: 4, hiddenBuiltins: 0, workflows: 1, presets: 2 } };
  const sideProps = { setTab: noop, lib: libAns, openRef: "w1", presetId: "p1", names: NAMES, catalog: { all: ALL, curated: CURATED }, llmCallUsd: 0.007, onOpen: noop, onOpenPreset: noop, onRenamePreset: noop, onDeletePreset: noop, onAdd: noop, newMenu: { onBlank: noop, onModel: noop, onImport: noop } };
  const wf = render("Sidebar · Workflows", h(SideMod.default, { ...sideProps, tab: "wf" as const }));
  const t = text(wf);
  check("K the Workflows tab: tabs, search, Yours, the open row, its presets (open on the open one), System + the rows, the footer", [
    t.slice(0, 2), wf.includes('placeholder="Search workflows"'), wf.includes('title="New workflow · the agent drafts it"'),
    t.includes("Yours"), t.includes("Wan 3.0 · one call"), t.includes("Elena · red tee · 720p"), t.includes("Elena · gym set · 480p"), count(wf, ">open<"),
    t.includes("System"), ["Video · Wan 3.0 Prime", "Image · Qwen 2.1", "Upscale · BytePlus", "Carousel · Nano Banana"].every((n) => t.includes(n)),
    t.filter((x) => x === "Gemini → Wan 3.0 Prime").length, t.includes("Gemini → Nano Banana 2 × n"), t[t.length - 1],
  ], [["Workflows", "Nodes"], true, true, true, true, true, true, 1, true, true, 2, true, W.footWorkflows]);
  check("K the open row and the open preset are marked; a preset row's tooltip", [count(wf, 'class="hw-wfrow on"'), count(wf, 'class="hw-preset on"'), count(wf, `title="${W.presetRowTip}"`)], [1, 1, 2]);
  const nd = render("Sidebar · Nodes", h(SideMod.default, { ...sideProps, tab: "nodes" as const }));
  const tn = text(nd);
  check("K the Nodes tab: the search, the groups, the rows' tooltip, the legend, the footer", [
    nd.includes('placeholder="Search nodes"'), ["Inputs", "Character", "AI models", "Script", "Output"].every((g) => tn.includes(g)), count(nd, `title="${W.nodeRowTip}"`),
    ["Video", "Picture", "Text", "JSON", "Number", "Sound"].every((l) => tn.includes(l)), tn[tn.length - 1], count(nd, 'draggable="true"'),
  ], [true, true, 14, true, W.footNodes, 14]);
  check("K a free row shows no price; a paid one its price", [tn.includes("≈ $0.007 / call"), tn.includes("$0.00344 / min"), /\$0\.00(?![0-9])/.test(tn.join(" "))], [true, true, false]);

  // ── L · the phone's list (slice U3 phone, 2026-10-12 — design/handoff-phone-2026-10-12/CHANGES.md §5 "Workflows list") ──
  const PL = await import("@/components/workflows/editor/PhoneList");
  const ests = { w1: vEst, "builtin:video": vEst, "builtin:upscale": est(0.00344, []), "builtin:carousel": cEst };
  const pl = render("PhoneList", h(PL.PhoneListView, { lib: libAns, names: NAMES, estimates: ests, q: "", onQ: noop }));
  const tp = text(pl);
  check("L the list: the search (Search workflows) + New → a blank workflow (R2: the Agent tab went), Yours, the row, its presets nested, System + the lock, the footnote", [
    pl.includes('placeholder="Search workflows"'), pl.includes('href="/workflows/new"') && pl.includes('aria-label="New workflow"') && !pl.includes('href="/agent"'),
    tp[0], tp.includes("Wan 3.0 · one call"), count(pl, 'class="hw-plpreset"'), count(pl, 'class="hw-plsec sys"'), count(pl, 'class="hw-plrow"'), tp[tp.length - 1],
  ], [true, true, "Yours", true, 2, 1, 5, W.footWorkflows]);
  check("L a row: the name, the chain, the price per output; a row opens the editor, a preset row the editor with that preset", [
    pl.includes('href="/workflows/w1"'), pl.includes('href="/workflows/w1?preset=p1"'), pl.includes('href="/workflows/builtin%3Avideo"'),
    tp.filter((x) => x === "Gemini → Wan 3.0 Prime").length, tp.includes("≈ $0.77 a clip"), tp.includes("under $0.01 a clip"), tp.includes("≈ $0.03 a picture"),
    pl.includes('aria-label="Preset · Elena · red tee · 720p"'), count(pl, ">open<"),
  ], [true, true, true, 2, true, true, true, true, 0]);
  check("L a free-only price shows nothing (the image row has no estimate: no price)", tp.includes("$0.00"), false);
  const plq = (q: string) => text(render(`PhoneList · ${q}`, h(PL.PhoneListView, { lib: libAns, names: NAMES, estimates: ests, q, onQ: noop })));
  check("L the search: name + chain (case-insensitive, every word); a preset match keeps its workflow with only that preset; no match hides a section", [
    plq("NANO").filter((x) => ["Carousel · Nano Banana", "Wan 3.0 · one call", "Yours"].includes(x)),
    plq("gym").filter((x) => x.startsWith("Elena") || x === "Wan 3.0 · one call" || x === "System"),
    plq("zzz").filter((x) => x === "Yours" || x === "System"),
  ], [["Carousel · Nano Banana"], ["Wan 3.0 · one call", "Elena · gym set · 480p"], []]);
  check("L listMatch (the rule)", [
    sv.listMatch("", { name: "A", chain: "" }, [{ name: "p" }]),
    sv.listMatch("wan", { name: "Video", chain: "Gemini → Wan 3.0" }, [{ name: "p" }]),
    sv.listMatch("red 720", { name: "W", chain: "" }, [{ name: "Elena · red tee · 720p" }, { name: "Elena · gym set · 480p" }]),
    sv.listMatch("x", { name: "W", chain: "" }, [{ name: "p" }]).show,
  ], [{ show: true, presets: [{ name: "p" }] }, { show: true, presets: [{ name: "p" }] }, { show: true, presets: [{ name: "Elena · red tee · 720p" }] }, false]);
  check("L the preset row's accessible name", sv.presetRowAria("Elena · red tee · 720p"), "Preset · Elena · red tee · 720p");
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

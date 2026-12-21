// Models page golden (2026-10-07, docs/MODELS.md §5 "As built — F"; the designer's handoff design/handoff-agentic-2026-10-06
// CHANGES.md "Models", chosen 1a, phone 1c): offline (fetch blocked), no browser. The page's pure parts and its components
// rendered to a string (react-dom/server — effects never run: what a page paints first), on the saved schemas
// (scripts/fixtures/models/) normalised by slice A's normalizeSchema and the committed snapshot:
//   (A FieldRow and SchemaForm went with the old /models page and the Run sheet — U8)
//   B  the form's data — controlOf, initialValues (the defaults), valuesFrom (an example / a run → the form), inputsOf
//      (Wan's refers[{ url, type }], numbers, JSON, empties left out), missingOf (labels, in order), estimateInputs
//      (data: URIs left out), estimableInputs + slice A's validateInputs / estimateUsd (the estimate route's flow)
//   C  the run column's words — blockedReasons' order and words; costView's "≈ " / "≤ " rules and the note ("1080P · Sound
//      enabled · $0.143 / s × 5 s", smart length, characters, "per run"); tierRows ("4 price tiers", the matched one lit)
//   D  the picker — fmtRate / fmtCost, lowestPrice on the real catalog ("$0.0952 / s", "$0.028 / image", "$0.10 / 1K
//      chars"), pickerTag (HOT only), vendorName, pickerGroups (curated by default + "+ N more · search to find them", "Show all",
//      the search over every model, the kinds, "Nothing matches “q”"); ModelPicker rendered on the real lists
//   E  the runs' words — runStage / runWhen / runCostText / runAgent / runLength / runAspect / runTime
//   F  the shell and the routes — the strip's Playground tab → /playground (U4, 2026-10-12), fourth of seven (ST1: the
//      Studio sits second); /playground,
//      /playground/<id> and the old /models light it; the phone tab bar has a Playground tab (SP1b); History's Reuse on a run →
//      /playground?run=<id> → /playground/<model>?run=<id>; /models redirects
//   H  the catalogue (U4 — Hairline README §4): the capability of 10 known entries, the price units ("· your key" / "· app",
//      never a zero), the twins / names / versions, the ids shown (the provider's own as realstagram/…), the used counts,
//      the account's rows → models, the order, the filter counts over the 507, the filters, the sizes; CatalogView rendered
//      (grid, list, −, no match, the phone's toggles); VT3 (2026-10-26): the view toggle and − / + left the title row for
//      the corner control — CatalogTools rendered (the view glyph 17 / 1.6 · | · − · + 15 / 2, the ends dim, the list: the
//      glyph alone), Catalog mounts it with useViewTools on the desktop only, playground.css (no .pg-tool, 68 at the foot)
//   I  one model (U4 — README §5): Wan 3.0 Prime's panel from its schema (Prompt, Video + Images from refers, the Settings
//      rows, the Seed), the media edits, the counter, the footer's estimate and the cost note from the real tiers, the
//      tries and their status words, Next, the prefill / hand-off, Reset, the seed; InputsPanel rendered (desktop, phone)
//   (M  "Do manually" — slice M1 — moved with its layer to the Studio in ST1, 2026-10-17: scripts/studio-ui-golden.mts;
//      F pins the Playground's hand-off redirect to /studio)
//   J  AR4 (2026-10-24 — favourites + the important set + Others): important.json (the order, every id the catalog's or
//      the app's own, the two Nano Banana 2.1 ids the snapshot lacks yet), the twins' "for" line (the brief's words; none
//      for a model alone; how many tiles carry one), the app's own two models as rows (Qwen 2.1 BFS, Gemini 3.8 Flash:
//      words, hrefs, "· app" prices, the used badge, a swap's still), catalogSections (no favourites / with favourites:
//      the order, nothing twice, an unknown id skipped), favouritesFirst, pickerLead, modelMenuOptions (the Workflows
//      model menu: ★ first, the important set, the rest, the groups' words, the twins' line), the server's favourites
//      store on a fake database (read · star · unstar · the cap · the table missing → "not available", never a throw;
//      the id rule), CatalogView rendered in sections (the heads, Others collapsed / open, the ★ per tile, the meta, the
//      filters across sections, the list, the phone)
//   K  PV1 (2026-10-30 — one catalog over the providers; the Playground's Run is a one-step workflow run): oneStep.ts
//      modelDefinition (the advanced fields with `advanced`, Wan's refers [{ url, type }] and a sound slot as json — the
//      form's inputs pass presets.ts' run check as they are; the old list of files would strip refers to bare URLs),
//      inputFromField; jobs.ts adoptRunRows (the card ↔ the row by params.workflow.runId, either order, nothing to adopt
//      → the same list); tryOf's runId, runHistoryHref; K4 the one catalogue (step 4): the rows over listUnified (883 — the
//      curated order, a chat model's row / price / capability / display id / href, the worker's), the new filters (providers,
//      JSON answers, Free, the search words) and their counts, CatalogView with the Provider group, "Language models", the
//      search box on the Others head (a word opens the fold), a badge per tile / list row, the phone's toggles; K5 the
//      LLM page (step 5): llmPageFields on Gemini 3.8 Flash and a text-only model (from llmShapeFor — the node's own
//      ports), panelOf on them, llmEstimateLine / llmEstimateUsd, llmBlockedReasons, llmDefinition + the form's inputs
//      through presets.ts, llmTryOf, textFacts, stageText, TextStage / TextTryTile and LlmModelPage's first paint rendered
//   PC PC1 (2026-10-31 — the cards show input → output; opus5-changes/2026-10-31-playground-cards/BRIEF.md): familySlugOf /
//      modelSlugOf on the brief's examples, pictureOf's order (the model's file → its family's → the account's still → the
//      cover, on any `has`), every one of the 883 rows on a designed file, the 17 families = the catalog's 15 + chat +
//      face-swap, the manifest (sorted, unique, its bytes, = the public/models/*.webp listing; each file 1024 × 1024 ≤ 80 KB),
//      the grid / list / phone drawing /models/… as is (no thumb, no referrerpolicy); H, J3, J7, K4 repinned (the designed
//      files win; today's chain pinned on the same rows with no file). Part 2 (BRIEF-2.md — the logo cards): developerSlugOf
//      and its aliases, vendorFamilySlugOf, the rule's new step (the model → developer × family → family), every row on
//      one of the table's 80 developer slugs and on its developer × family file (183 pairs), no file named after a provider;
//      the 34 Wan models (Daniel's look at the live cards) on the developer slug "wan" (isWanId — Wan's mark; 6 files); no
//      own file today (the per-model step is for Daniel's files)
//   G  every render above: a provider named only inside the badge / the Provider filter / the crumb chip; no <video> at rest
//   npm run models:page-golden        exit 0 = N/N OK; otherwise the failures, exit 1
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { CatalogEntry, CatalogModel, ModelEstimate, RunParams } from "@/lib/models/types";
import type { Job } from "@/lib/jobs";
import * as nodeModule from "node:module";

// MS1 (2026-11-29): this golden pins the page over a FROZEN catalog (scripts/fixtures/models/page-golden.snapshot.json =
// the 2026-11-27 snapshot, 507 media models), not the live src/lib/models/catalog.snapshot.json — the daily models-sync
// Action rewrites the live one whenever the provider adds a model, and every count below (507 · 883 · the filter counts)
// would turn red each time. Every import of the live snapshot (catalog.ts's included) resolves to the frozen copy. The live
// snapshot is models:golden's (the drift gate, its shape). Refresh the frozen copy = copy the live one + repin, on purpose.
const FROZEN_SNAPSHOT = new URL("./fixtures/models/page-golden.snapshot.json", import.meta.url).href;
// MU1 (2026-12-11): the chat models and the workers are frozen the same way — the daily sync now rewrites the LLM snapshot
// too, and the krea2 worker (12-06) had already turned K4 red. The copies: llm.snapshot.json as of 16df423e (2026-10-07,
// 375 listable chat models — what K4 was pinned on) and runpod.json as of af27f07c (the face swap worker alone).
const FROZEN: Record<string, string> = {
  "/src/lib/models/catalog.snapshot.json": FROZEN_SNAPSHOT,
  "/src/lib/workflows/llm.snapshot.json": new URL("./fixtures/models/page-golden.llm.snapshot.json", import.meta.url).href,
  "/src/lib/workflows/runpod.json": new URL("./fixtures/models/page-golden.runpod.json", import.meta.url).href,
};
// module.registerHooks (Node ≥ 22.15; covers import and require) — typed here: the repo's @types/node predates it
type Resolved = { url: string } & Record<string, unknown>;
type ResolveHook = (specifier: string, context: unknown, next: (specifier: string, context: unknown) => Resolved) => Resolved;
const registerHooks = (nodeModule as unknown as { registerHooks?: (hooks: { resolve: ResolveHook }) => void }).registerHooks;
if (!registerHooks) throw new Error("models page golden: node:module registerHooks is missing — run it on Node ≥ 22.15");
registerHooks({
  resolve(specifier, context, next) {
    const r = next(specifier, context);
    const frozen = Object.entries(FROZEN).find(([live]) => r.url.endsWith(live));
    return frozen ? { ...r, url: frozen[1] } : r;
  },
});

process.env.CLOUDFLARE_R2_PUBLIC_URL = "https://storage.realstagram.ai";
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  throw new Error(`models page golden is offline: fetch ${url}`);
}) as typeof fetch;

const { normalizeSchema, exampleInputsFrom } = await import("@/lib/models/schema");
const { validateInputs, estimateUsd } = await import("@/lib/models/validate");
const view = await import("@/components/models/modelsView");
const ModelPickerMod = await import("@/components/models/ModelPicker");
// the Playground (slice U4, 2026-10-12): the catalogue and the one-model page
const cat = await import("@/components/playground/catalogView");
const pg = await import("@/components/playground/modelPageView");
const CatalogMod = await import("@/components/playground/Catalog");
const InputsPanelMod = await import("@/components/playground/InputsPanel");
const { STRIP_TABS } = await import("@/components/shell/Strip");
const { TAB_BAR } = await import("@/components/shell/TabBar");
const { destOf } = await import("@/components/shell/AppShell");
const snapshot = (await import("@/lib/models/catalog.snapshot.json")).default as unknown as { models: CatalogEntry[] };
const curatedJson = (await import("@/lib/models/curated.json")).default as unknown as Record<string, NonNullable<CatalogEntry["curated"]>>;

// tsx loads the .tsx components as CommonJS: a default import is then the whole module — take its `default`
type AnyComp = (props: never) => ReactElement | null;
const comp = (m: unknown): AnyComp => {
  const d = (m as { default?: unknown }).default;
  return (typeof d === "function" ? d : (d as { default: unknown }).default) as AnyComp;
};
const ModelPicker = comp(ModelPickerMod);
const named = (m: unknown, n: string): AnyComp => {
  const o = m as Record<string, unknown> & { default?: Record<string, unknown> };
  return (o[n] ?? o.default?.[n]) as AnyComp;
};
const CatalogView = named(CatalogMod, "CatalogView");
// PG1 (2026-11-29): the families (lib/models/families.ts) and the two views' limits (A: 12 versions then "Show all"; B: 4 cards)
const fam = await import("@/lib/models/families");
const famLib = fam; // where a block names its own `fam`
const Cat = { A_LIMIT: named(CatalogMod, "A_LIMIT") as unknown as number, B_LIMIT: named(CatalogMod, "B_LIMIT") as unknown as number };
const InputsPanel = comp(InputsPanelMod);

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}
const count = (html: string, needle: string | RegExp) =>
  typeof needle === "string" ? html.split(needle).length - 1 : (html.match(new RegExp(needle.source, "g")) ?? []).length;
/** the visible text of a render (tags out, entities back) */
const text = (html: string) =>
  html.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
// every render is kept: section G reads them all
const RENDERS: { name: string; html: string }[] = [];
const render = (name: string, el: ReactElement): string => {
  const html = renderToStaticMarkup(el);
  RENDERS.push({ name, html });
  return html;
};
const el = (C: AnyComp, props: Record<string, unknown>) => h(C as never, props as never);

// ── fixtures: the saved schemas through slice A's normaliser, the snapshot's entries ──────────────────────────────────
const S = "https://storage.realstagram.ai";
const USER = "9834611f-1c9d-4374-b6cb-e2c761cec2c4";
// PG1 (2026-11-29): the day each was added (src/lib/models/added.json), as catalog.ts sets it
const addedJson = (await import("@/lib/models/added.json")).default as unknown as Record<string, string>;
const ENTRIES = snapshot.models.map((m) => {
  const d = addedJson[m.id] ? { ...m, added: addedJson[m.id] } : m;
  return curatedJson[m.id] ? { ...d, curated: curatedJson[m.id] } : d;
});
const CURATED = Object.keys(curatedJson).flatMap((id) => ENTRIES.filter((e) => e.id === id));
const entryOf = (id: string) => ENTRIES.find((e) => e.id === id)!;
function modelOf(id: string, { frozen = false } = {}): CatalogModel {
  const slug = id.replaceAll("/", "-");
  const dir = `scripts/fixtures/models/${frozen ? "frozen/" : ""}`;
  const entry: CatalogEntry = frozen ? { ...entryOf(id), ...(JSON.parse(readFileSync(`${dir}records/${slug}.json`, "utf8")) as CatalogEntry) } : entryOf(id);
  const n = normalizeSchema(entry, JSON.parse(readFileSync(`${dir}schemas/${slug}.json`, "utf8")));
  let exampleInputs: Record<string, unknown> | null = null;
  try {
    exampleInputs = exampleInputsFrom(n.fields, JSON.parse(readFileSync(`${dir}examples/${slug}.json`, "utf8")));
  } catch {}
  return { ...entry, ...n, exampleInputs };
}
// Kling reads its FROZEN pre-sync record + schema + example (scripts/fixtures/models/frozen/, README there — 2026-11-27):
// B / C test the form's data and the run column's words on its 12 inputs and 1080P tiers, not the catalog of the day
const KLING = modelOf("kwaivgi/kling-v3.0-pro/image-to-video", { frozen: true });
const WAN = modelOf("alibaba/wan-3.0-prime/reference-to-video");
const NANO = modelOf("google/nano-banana-2/edit-developer");
const ELEVEN = modelOf("elevenlabs/v3/text-to-speech");
const field = (m: CatalogModel, name: string) => m.fields.find((f) => f.name === name)!;
const noop = () => {};

// (A · FieldRow per kind — the old Models page's / the Run sheet's field rows — went in U8, 2026-10-13, with SchemaForm: the
// Playground's InputsPanel draws its own rows, I)

// ── B · the form's data ──────────────────────────────────────────────────────────────────────────────────────────────
{
  check("controlOf: Kling", view.visibleFields(KLING.fields).map((f) => [f.name, view.controlOf(f)]), [
    ["prompt", "textarea"], ["negative_prompt", "textarea"], ["image", "upload"], ["end_image", "upload"], ["multi_shot", "toggle"],
    ["shot_type", "seg"], ["multi_prompt", "items"], ["elements", "items"], ["resolution", "seg"], ["duration", "dropdown"],
    ["cfg_scale", "slider"], ["sound", "toggle"],
  ]);
  const v0 = view.initialValues(KLING.fields);
  check("initialValues: the defaults prefilled", [v0.resolution, v0.duration, v0.cfg_scale, v0.sound, v0.multi_shot, v0.prompt, v0.image, v0.multi_prompt], ["1080P", 5, 0.5, true, false, "", "", []]);
  check("initialValues: hidden fields have none", "model" in v0, false);
  check("missingOf: Kling's empty form → Image", view.missingOf(KLING.fields, v0), ["Image"]);
  check("missingOf: Nano Banana → Images, Prompt (labels, in order)", view.missingOf(NANO.fields, view.initialValues(NANO.fields)), ["Images", "Prompt"]);
  const filled = { ...v0, prompt: "she waves", image: `${S}/uploads/${USER}/face.png`, multi_prompt: ['{"prompt":"a","duration":2}', "", "{bad"] };
  const got = view.inputsOf(KLING.fields, filled);
  check("inputsOf: empties left out, the rest typed", got.inputs, {
    prompt: "she waves", image: `${S}/uploads/${USER}/face.png`, multi_shot: false, multi_prompt: [{ prompt: "a", duration: 2 }], resolution: "1080P", duration: 5, cfg_scale: 0.5, sound: true,
  });
  check("inputsOf: a JSON element that does not parse → the local word", got.bad, { multi_prompt: "element 3 is not JSON yet — it is left out" });
  check("missingOf: filled → none", view.missingOf(KLING.fields, filled), []);
  const wanIn = view.inputsOf(WAN.fields, { ...view.initialValues(WAN.fields), prompt: "go", refers: [`${S}/uploads/${USER}/c.mp4`, `${S}/uploads/${USER}/f.png`, "data:audio/mpeg;base64,AAAA"], seed: "42" });
  check("inputsOf: Wan's refers → [{ url, type }] by the file's kind", wanIn.inputs.refers, [
    { url: `${S}/uploads/${USER}/c.mp4`, type: "video" }, { url: `${S}/uploads/${USER}/f.png`, type: "image" }, { url: "data:audio/mpeg;base64,AAAA", type: "audio" },
  ]);
  check("inputsOf: a seed as a number", wanIn.inputs.seed, 42);
  check("inputsOf: a number that is not one → the local word", view.inputsOf(WAN.fields, { seed: "4.5" }).bad, { seed: "a whole number" });
  check("estimateInputs: data: URIs left out (a refers item holding one too)", view.estimateInputs(wanIn.inputs).refers, [
    { url: `${S}/uploads/${USER}/c.mp4`, type: "video" }, { url: `${S}/uploads/${USER}/f.png`, type: "image" },
  ]);
  check("estimateInputs: a lone data: URI goes", view.estimateInputs({ a: "data:audio/mpeg;base64,AAAA", b: 1 }), { b: 1 });
  // valuesFrom: a run's inputs → the form (Reuse), and back
  const back = view.valuesFrom(WAN.fields, wanIn.inputs);
  check("valuesFrom: refers back to URLs, the seed as text", [back.refers, back.seed], [[`${S}/uploads/${USER}/c.mp4`, `${S}/uploads/${USER}/f.png`, "data:audio/mpeg;base64,AAAA"], "42"]);
  check("valuesFrom → inputsOf: the same inputs (Reuse is exact)", view.inputsOf(WAN.fields, back).inputs, wanIn.inputs);
  check("valuesFrom: an unknown key is left out", "nope" in view.valuesFrom(KLING.fields, { nope: 1 }), false);
  check("valuesFrom: the example fills (Kling's prompt, its sample image)", [typeof view.valuesFrom(KLING.fields, KLING.exampleInputs).prompt, KLING.exampleInputs ? "image" in KLING.exampleInputs : false], ["string", true]);

  // the estimate route's flow: validate → estimate; refused → priced on what no error names
  const half = view.inputsOf(KLING.fields, v0).inputs; // no image yet
  const v = validateInputs(KLING, half, { userId: USER });
  check("route: Kling without its image is refused (\"image\" required)", v.ok ? [] : v.errors, ['"image" is required']);
  const kept = view.estimableInputs(KLING, half, v.ok ? [] : v.errors);
  const e1 = estimateUsd(KLING, kept);
  check("route: still priced on the rest — 1080P · Sound enabled × 5 s", [e1.row, e1.usd, e1.units], ["1080P · Sound enabled", 0.714, 5]);
  check("estimableInputs: the keys an error names go, and hidden / unknown ones", view.estimableInputs(KLING, { prompt: "x", model: "m", nope: 1, sound: "loud" }, ['"sound" must be true or false']), { prompt: "x" });
  const ok = validateInputs(KLING, view.inputsOf(KLING.fields, filled).inputs, { userId: USER });
  check("route: the filled form passes", ok.ok, true);
  const foreign = validateInputs(KLING, { ...half, image: "https://cdn.provider.example/sample.jpg" }, { userId: USER });
  check("route: the example's sample URL is refused at Run with the server's words", foreign.ok ? "" : foreign.errors[0], '"image" must be one of your own files on our storage (presign_upload) or a data: URI');
}

// ── C · the run column ───────────────────────────────────────────────────────────────────────────────────────────────
// PV1 (2026-10-30): the missing key named (whose key to add — runSheetView.noProviderKey's words for Atlas Cloud)
const KEY_WORDS = "No Atlas Cloud key saved · add one in Settings › Keys";
{
  check("blocked: nothing picked, no key", view.blockedReasons({ picked: false, missing: [], keySaved: false }), ["Pick a model", KEY_WORDS]);
  check("blocked: the design's order", view.blockedReasons({ picked: true, missing: ["Prompt", "Images"], keySaved: false }), ["Fill in Prompt, Images", KEY_WORDS]);
  check("blocked: an upload still going (before the key)", view.blockedReasons({ picked: true, missing: [], uploading: true, keySaved: false }), ["Uploading · Run once it’s up", KEY_WORDS]);
  check("blocked: a model listed but not runnable", view.blockedReasons({ picked: true, unsupported: true, missing: [], keySaved: true }), ["Listed only · it can’t run here"]);
  check("blocked: the key unknown (outside the shell) does not block", view.blockedReasons({ picked: true, missing: [], keySaved: null }), []);
  check("not blocked", view.blockedReasons({ picked: true, missing: [], keySaved: true }), []);

  const vk = { ...view.initialValues(KLING.fields), image: `${S}/uploads/${USER}/face.png` };
  const ek = estimateUsd(KLING, view.inputsOf(KLING.fields, vk).inputs);
  check("costView (SZ1: the tier as 1080p): Kling 1080P · sound on · 5 s", view.costView(KLING, ek, vk), { big: "$0.71", note: "1080p · Sound enabled · $0.143 / s × 5 s" });
  const vk2 = { ...vk, sound: false, duration: 10 };
  check("costView: sound off, 10 s", view.costView(KLING, estimateUsd(KLING, view.inputsOf(KLING.fields, vk2).inputs), vk2), { big: "$0.95", note: "1080p · Sound disabled · $0.0952 / s × 10 s" });
  const vw = { ...view.initialValues(WAN.fields), prompt: "go", duration: -1 };
  const ew = estimateUsd(WAN, view.inputsOf(WAN.fields, vw).inputs);
  check("costView: a smart length → \"≤ \" (never \"≤ ≈ \"), the longest it may run", view.costView(WAN, ew, vw), { big: "≤ $7.56", note: "1080p · $0.252 / s × smart length (up to 30 s)" });
  const ve = { ...view.initialValues(ELEVEN.fields), text: "y".repeat(412) };
  const ee = estimateUsd(ELEVEN, view.inputsOf(ELEVEN.fields, ve).inputs);
  check("costView: an estimated tier → \"≈ \", characters counted", view.costView(ELEVEN, ee, ve), { big: "≈ $0.10", note: "Per 1k characters, for display only · $0.10 / 1K chars × 412 chars" });
  const vn = { ...view.initialValues(NANO.fields), resolution: "2k", enable_web_search: true };
  check("costView: per image", view.costView(NANO, estimateUsd(NANO, view.inputsOf(NANO.fields, vn).inputs), vn), { big: "$0.047", note: "2K + Web Search enabled · $0.0469 / image × 1 image" });
  // QP1 (2026-10-21): a QUOTED estimate (the estimate route asked the provider on the user's key): the rate is the quote's,
  // the note says "quoted on your key" (and "estimated from the clip" when the quote is partial)
  const kq: ModelEstimate = { ...ek, usd: 0.6435, quoted: true, discount: 0.9, estimated: false };
  check("costView (QP1): quoted — the account's own rate and \"· quoted on your key\"", view.costView(KLING, kq, vk), { big: "$0.64", note: "1080p · Sound enabled · $0.129 / s × 5 s · quoted on your key" });
  check("costView (QP1): a partial quote → ≈ and \"estimated from the clip\"", view.costView(KLING, { ...kq, estimated: true, partial: true }, vk), { big: "≈ $0.64", note: "1080p · Sound enabled · $0.129 / s × 5 s · quoted on your key · estimated from the clip" });
  check("costView (QP1): quoted: false → the list's words as before", view.costView(KLING, { ...ek, quoted: false }, vk), { big: "$0.71", note: "1080p · Sound enabled · $0.143 / s × 5 s" });
  const free: ModelEstimate = { usd: 0, row: "Calculated from inputs", unit: "/song", units: 1, estimated: true, text: "" };
  check("costView: a tier without a price → \"per run\"", view.costView(KLING, free, {}), { big: "per run", note: "Calculated from inputs · priced when it runs" });
  check("costView: nothing yet → \"—\"", [view.costView(null, ek, {}), view.costView(KLING, null, {})], [{ big: "—", note: "" }, { big: "—", note: "" }]);

  const tiers = view.tierRows(KLING, ek);
  check("tiers: \"4 price tiers\", one lit (the estimate's row)", [view.tierHead(tiers.length), tiers.filter((t) => t.on).map((t) => t.label)], ["4 price tiers", ["1080p · Sound enabled"]]);
  check("tiers: their prices", tiers.map((t) => t.price), ["$0.0952 / s", "$0.143 / s", "$0.135 / s", "$0.203 / s"]);
  check("tiers: one tier → \"Price\"", view.tierHead(1), "Price");
  check("tiers: an estimated tier says so on hover", view.tierRows(ELEVEN, ee)[0].full, "Per 1k characters, for display only · estimated");

  // (ModelRun — the old page's run column — went with the /models page in U4; the one-model page's footer is pinned in I)
}

// ── D · the picker ───────────────────────────────────────────────────────────────────────────────────────────────────
{
  check("fmtRate", [0.0952, 0.1428, 0.028, 0.1, 0.4, 0.00344333, 1.5, 0.06].map(view.fmtRate), ["$0.0952", "$0.143", "$0.028", "$0.10", "$0.40", "$0.00344", "$1.50", "$0.06"]);
  check("fmtCost", [0.714, 0.042, 0.0029196, 0.00029, 0, 7.56, 0.1].map(view.fmtCost), ["$0.71", "$0.042", "$0.003", "$0.00029", "$0", "$7.56", "$0.10"]);
  check("lowestPrice: the picker's words on the real catalog", [
    view.lowestPrice(entryOf("kwaivgi/kling-v3.0-pro/image-to-video")),
    view.lowestPrice(entryOf("google/nano-banana-2/edit-developer")),
    view.lowestPrice(entryOf("elevenlabs/v3/text-to-speech")),
  ], ["$0.0952 / s", "$0.028 / image", "$0.10 / 1K chars"]);
  check("lowestPrice: no priced tier → \"priced per run\"", view.lowestPrice({ price: { category: "x", label: "", lowestText: "", discount: 1, rows: [] } }), "priced per run");
  check("unitWord", ["/s", "/pic", "/image", "/1K chars", "/minute", "/generation", "/MP", "/s (estimated)", "/reference image"].map(view.unitWord), ["/ s", "/ image", "/ image", "/ 1K chars", "/ min", "/ run", "/ MP", "/ s", "/ reference image"]);
  check("pickerTag: HOT only (NEW is on most of the catalog — noise)", [view.pickerTag({ tags: ["NEW", "HOT"] }), view.pickerTag({ tags: ["NEW"] }), view.pickerTag({ tags: ["hot"] }), view.pickerTag({ tags: ["IMAGE-TO-VIDEO"] })], ["HOT", null, "HOT", null]);
  check("vendorName: the map, a blank stays blank, else the slug's words", [view.vendorName("kwaivgi"), view.vendorName(""), view.vendorName("black-forest-labs"), view.vendorName("acme-labs")], ["Kuaishou", "", "Black Forest Labs", "Acme Labs"]);
  check("vendorLine: \"Vendor · task\"", view.vendorLine(entryOf("kwaivgi/kling-v3.0-pro/image-to-video")), "Kuaishou · image-to-video");
  const blankVendor = ENTRIES.find((e) => e.vendor === "")!;
  check("vendorLine: a blank vendor → the task alone", view.vendorLine(blankVendor), blankVendor.task);

  const base = view.pickerGroups({ curated: CURATED, all: ENTRIES, kind: "all", q: "", showAll: false });
  const nCur = base.groups.reduce((s, g) => s + g.rows.length, 0);
  check("picker default: the curated set", nCur, CURATED.length);
  check("picker default: \"+ N more · search to find them\" (N = the rest of the catalog)", [base.more, view.moreLine(base.more)], [ENTRIES.length - CURATED.length, `+ ${ENTRIES.length - CURATED.length} more · search to find them`]);
  check("picker: the search placeholder and the total", [view.searchPlaceholder(base.total), view.searchPlaceholder(null)], [`Search ${ENTRIES.length} models`, "Search models"]);
  check("picker: groups in order", base.groups.map((g) => g.label).filter((l) => ["Video", "Image", "Audio", "Tools"].includes(l)), base.groups.map((g) => g.label));
  const all = view.pickerGroups({ curated: CURATED, all: ENTRIES, kind: "all", q: "", showAll: true });
  check("picker Show all: every model, no \"more\"", [all.groups.reduce((s, g) => s + g.rows.length, 0), all.more], [ENTRIES.length, 0]);
  const tools = view.pickerGroups({ curated: CURATED, all: ENTRIES, kind: "tools", q: "", showAll: true });
  check("picker Tools: the tools models only (task tools)", [tools.groups.map((g) => g.key), tools.groups[0]?.rows.length], [["tools"], ENTRIES.filter((e) => e.task === "tools").length]);
  const vids = view.pickerGroups({ curated: CURATED, all: ENTRIES, kind: "video", q: "", showAll: false });
  check("picker Video: \"more\" counts the kind's", vids.more, ENTRIES.filter((e) => view.groupOf(e) === "video").length - CURATED.filter((e) => view.groupOf(e) === "video").length);
  const search = view.pickerGroups({ curated: CURATED, all: ENTRIES, kind: "all", q: "kling", showAll: false });
  const found = search.groups.flatMap((g) => g.rows);
  check("picker search: over every model, curated first", [found.length > CURATED.filter((e) => /kling/i.test(e.name)).length, found[0].id.startsWith("kwaivgi/") && !!curatedJson[found[0].id], search.more], [true, true, 0]);
  check("picker search: by vendor name too (\"kuaishou\")", view.pickerGroups({ curated: CURATED, all: ENTRIES, kind: "all", q: "kuaishou", showAll: false }).groups.length > 0, true);
  const nope = view.pickerGroups({ curated: CURATED, all: ENTRIES, kind: "all", q: "zzqx", showAll: false });
  check("picker: \"Nothing matches “q”\"", [nope.noMatch, view.noMatchLine("zzqx ")], [true, "Nothing matches “zzqx”"]);
  check("picker before the catalog is read: the curated set, no count", view.pickerGroups({ curated: CURATED, all: null, kind: "all", q: "", showAll: false }).total, null);

  const pk = render("ModelPicker", el(ModelPicker, { curated: CURATED, all: ENTRIES, picked: "kwaivgi/kling-v3.0-pro/image-to-video", kind: "all", onKind: noop, q: "", onQ: noop, showAll: false, onShowAll: noop, onPick: noop }));
  check("ModelPicker: one row per curated model", count(pk, /class="md-row/), CURATED.length);
  check("ModelPicker: the picked row on", count(pk, /class="md-row on" aria-current="true"><span class="t"><span class="nm">Kling v3.0 Pro Image-to-Video</), 1);
  check("ModelPicker: name · \"Vendor · task\" · price", count(pk, '<span class="nm">Kling v3.0 Pro Image-to-Video</span><span class="sub">Kuaishou · image-to-video</span></span><span class="p"><span class="pr num">$0.0952 / s</span>'), 1);
  check("ModelPicker: the kinds seg", [...pk.matchAll(/aria-pressed="(?:true|false)">([A-Za-z]+)</g)].map((m) => m[1]), ["All", "Video", "Image", "Audio", "Tools"]);
  check("ModelPicker: \"Show all 507\" (a switch)", [text(pk).includes(`Show all ${ENTRIES.length}`), count(pk, /class="md-all" role="switch" aria-checked="false"/)], [true, 1]);
  const tags = [...pk.matchAll(/<span class="tag">([A-Z]+)<\/span>/g)].map((m) => m[1]);
  check("ModelPicker: the HOT tag only, on the HOT models", [tags.every((t) => t === "HOT"), tags.length], [true, CURATED.filter((e) => e.tags.includes("HOT")).length]);
  check("ModelPicker: no NEW anywhere", count(pk, ">NEW<"), 0);
  const pkAll = render("ModelPicker all", el(ModelPicker, { curated: CURATED, all: ENTRIES, picked: null, kind: "all", onKind: noop, q: "", onQ: noop, showAll: true, onShowAll: noop, onPick: noop }));
  check("ModelPicker Show all: every model", count(pkAll, /class="md-row/), ENTRIES.length);
  const pkSheet = render("ModelPicker sheet", el(ModelPicker, { curated: CURATED, all: ENTRIES, picked: null, kind: "all", onKind: noop, q: "zzqx", onQ: noop, showAll: false, onShowAll: noop, onPick: noop, sheet: true }));
  check("ModelPicker sheet: no switch, no tags; \"Nothing matches\"", [count(pkSheet, "md-all"), count(pkSheet, 'class="tag"'), text(pkSheet).includes("Nothing matches “zzqx”")], [0, 0, true]);
}

// ── E · the runs and the lightbox ────────────────────────────────────────────────────────────────────────────────────
const NOW = new Date(2026, 9, 7, 19, 0, 0).getTime();
const at = (h0: number, m: number, dayBack = 0) => new Date(2026, 9, 7 - dayBack, h0, m, 0).getTime();
const gid = (n: number) => `5d0f5c2a-aaaa-4bbb-8ccc-dddd0000000${n}`;
const estK = (usd: number): ModelEstimate => ({ usd, row: "1080P · Sound enabled", unit: "/s", units: 5, estimated: false, text: "" });
function runJob(n: number, over: Partial<Job>, run: Partial<RunParams> = {}, via?: string): Job {
  const r: RunParams = {
    model: KLING.id,
    name: KLING.name,
    kind: "video",
    task: "image-to-video",
    endpoint: "generateVideo",
    resultPath: "result",
    inputs: { prompt: "She waves at the camera.", image: `${S}/uploads/${USER}/gym-0${n}.jpg`, resolution: "1080P", duration: 5, sound: true },
    estimate: estK(0.714),
    note: null,
    characterId: null,
    vertical: ["influencer"],
    ...run,
  };
  return {
    id: gid(n),
    dbId: gid(n),
    seed: 0,
    prompt: "",
    width: 0,
    height: 0,
    status: "generating",
    startedAt: NOW - 30_000,
    mode: "model",
    model: r.model,
    params: { run: r, atlasUsd: r.estimate.usd, ...(via ? { via: { token: "t1", tokenName: via, at: "2026-10-07T17:00:00Z" } } : {}) },
    kind: r.kind,
    ...over,
  };
}
const OUT = (n: number, ext: string) => `${S}/generations/${USER}/${gid(n)}/output_0.${ext}`;
const queued = runJob(1, {}, {}, "mac");
const generating = runJob(2, { jobRef: "atlas:p2", startedAt: NOW - 90_000 }, {}, "mac");
const doneVid = runJob(3, { status: "done", jobRef: "atlas:p3", images: [OUT(3, "mp4")], startedAt: at(17, 41), completedAt: at(17, 43, 0) + 11_000 }, { note: "same look with sound off, for the reel that gets music later.", estimate: estK(0.48) }, "mac");
(doneVid.params as Record<string, unknown>).sent = { at: new Date(2026, 9, 6, 9, 5).toISOString(), by: "agent", name: "mac" };
const failed = runJob(4, { status: "error", jobRef: "atlas:p4", error: "image aspect ratio must be between 1:2.5 and 2.5:1", startedAt: at(16, 55) }, {});
const doneImg = runJob(5, { status: "done", images: [OUT(5, "png")], startedAt: at(21, 3, 1) }, { kind: "image", model: NANO.id, name: NANO.name, endpoint: "generateImage", inputs: { prompt: "p", images: [`${S}/uploads/${USER}/o.jpg`], aspect_ratio: "4:5" }, estimate: { usd: 0.042, row: "2K + Web Search disabled", unit: "/pic", units: 1, estimated: false, text: "" } });
const doneSnd = runJob(6, { status: "done", images: [OUT(6, "mp3")], startedAt: at(12, 0, 9) }, { kind: "audio", model: ELEVEN.id, name: ELEVEN.name, endpoint: "generateAudio", inputs: { text: "Okay, three looks." }, estimate: { usd: 0.1, row: "Per 1k characters, for display only", unit: "/1K chars", units: 1, estimated: true, text: "" } });
const sending = runJob(7, { status: "submitting", startedAt: NOW - 1000 });
{
  check("runStage", [sending, queued, generating, doneVid, failed].map(view.runStage), ["sending", "queued", "generating", "done", "failed"]);
  check("runAgent: the token's name, else you (null)", [view.runAgent(queued), view.runAgent(failed)], ["mac", null]);
  check("runWhen", [view.runWhen(NOW - 10_000, NOW), view.runWhen(NOW - 4 * 60_000, NOW), view.runWhen(at(17, 41), NOW), view.runWhen(at(21, 3, 1), NOW), view.runWhen(new Date(2026, 8, 26, 18, 52).getTime(), NOW)], ["just now", "4 min ago", "17:41", "yest. 21:03", "26 Sep 18:52"]);
  check("runCostText: done · failed · an estimated tier · working", [view.runCostText(doneVid), view.runCostText(failed), view.runCostText(doneSnd), view.runCostText(queued)], ["$0.48", "nothing charged", "≈ $0.10", "$0.71"]);
  check("runLength / runAspect / runTime", [view.runLength(doneVid), view.runAspect(doneImg), view.runTime(doneVid), view.runTime(queued)], ["0:05", "4:5", "131 s", null]);

  // (ModelRuns / ModelLightbox — the old page's runs grid and lightbox — went with the /models page in U4; the
  // Playground's tries are pinned in I)
}

// ── F · the shell and the routes (U0 2026-10-12: the strip; U4 2026-10-12: /models → /playground) ──────────────────────
{
  const labels = STRIP_TABS.map((t) => t.label);
  // round 11 (SR1, 2026-10-31 — CHANGES §1.1) REPIN: Workflows moved last, Playground third; LB1 (2026-11-04) REPIN: Library after Saved; 2026-11-27 REPIN: Edit after Studio; SP1 REPIN: Image Studio · Video Studio
  // DT1 REPIN (2026-12-01): the Edit tab removed with the Edit page (drawing is the Image Studio's Draw tool) — thirteen
  // CB1 REPIN (2026-12-01): no Carousels tab (the Carousel is an engine of the Image Studio) — ten
  // US1 REPIN (2026-12-05): Image Studio and Video Studio merged into one Studio tab — nine
  // TU3 REPIN (2026-12-15): Tutorials is a top tab again, after the Playground (the owner: "another tab next to playground") — ten
  check("strip: the ten tabs (TU3: Tutorials last; US1: one Studio tab; BK1: no Blueprints tab; CB1: no Carousels tab; TR1: Trash; DT1: no Edit tab; round 10 CHANGES §1: the Studio next to Feed, the Agent gone; SV1: Saved after Trending; no Workflows; LT1: the tab reads Trending Hub; LB1: Library after Saved)", labels, ["All generations", "Studio", "Playground", "Characters", "Trending Hub", "Saved", "Library", "History", "Trash", "Tutorials"]);
  check("strip: Playground → /playground (U4)", STRIP_TABS.find((t) => t.dest === "playground")?.href, "/playground");
  check("shell: /playground, /playground/<id> and the old /models light Playground", [destOf("/playground"), destOf("/playground/alibaba/wan-3.0-prime/text-to-video"), destOf("/models"), destOf("/history"), destOf("/")], ["playground", "playground", "playground", "history", null]);
  // NV1 (2026-11-05): the phone bar = Feed · Create · Media · Trending Hub — the Playground is a row of the Create sheet (the
  // Workflows | Models switch it was in is retired); the check's verdict unchanged
  check("phone tab bar: a Playground tab (SP1b 2026-11-27: Playground is its own top tab again, between Media and Trending Hub)", TAB_BAR.some((t) => t.href === "/playground"), true);
  // History's Reuse on a run → /playground?run=<generationId> → /playground/<model>?run=<id> (the page fills the form)
  const RID = "5d0f5c2a-aaaa-4bbb-8ccc-dddd00000009";
  check("runHref: the URL History's Reuse builds", view.runHref(RID), `/playground?run=${RID}`);
  check("readRunParam: the run asked for; junk and none → null", [view.readRunParam(`?run=${RID}`), view.readRunParam("?run=../x"), view.readRunParam("?model=a"), view.readRunParam("")], [RID, null, null, null]);
  check("withoutRunParam: the param consumed, the rest kept", [
    view.withoutRunParam(`https://www.realstagram.ai/playground/alibaba/wan-3.0-prime/text-to-video?run=${RID}`),
    view.withoutRunParam(`/playground?x=1&run=${RID}#top`),
  ], ["/playground/alibaba/wan-3.0-prime/text-to-video", "/playground?x=1#top"]);
  check("isRunId: a uuid only", [pg.isRunId(RID), pg.isRunId("../x"), pg.isRunId(null)], [true, false, false]);
  // U8 (2026-10-13): History's old Generations scope (its Reuse) went; /models is a redirect in next.config.ts (the query
  // rides along: /models?run=<id> → /playground?run=<id> → /playground/<model>?run=<id>)
  const nextCfg = readFileSync("next.config.ts", "utf8");
  check("/models redirects to /playground (next.config.ts — the query, ?run= too, is kept)", [/\{ source: "\/models", destination: "\/playground", permanent: false \}/.test(nextCfg)], [true]);
  // ST1 (2026-10-17): M1's hand-off into the Playground opens the Studio; the Playground is the raw catalogue again
  check("/playground/<model>?clip=&character= redirects to /studio/wan?reel=&for= (ST1; round 11 SR1 REPIN: the path)", [
    /source: "\/playground\/:model\*"/.test(nextCfg), /key: "clip", value: "\(\?<clip>\.\+\)"/.test(nextCfg), /key: "character", value: "\(\?<character>\.\+\)"/.test(nextCfg),
    /destination: "\/studio\/wan\?reel=:clip&for=:character"/.test(nextCfg),
  ], [true, true, true, true]);
  const mp = readFileSync("src/components/playground/ModelPage.tsx", "utf8") + readFileSync("src/components/playground/InputsPanel.tsx", "utf8");
  check("the Playground carries no Do manually layer any more (no useManual, no slot pickers, no Prepare)", [/useManual|manualView|SlotPicker|ManualParts|Prepare with/.test(mp)], [false]);
  const pgPage = readFileSync("src/app/(app)/playground/page.tsx", "utf8");
  // OP9 (v) 2026-12-13: the read moved to src/lib/models/playgroundRunTarget.ts (the `/?reuse=` route asks it too)
  const pgRun = readFileSync("src/lib/models/playgroundRunTarget.ts", "utf8");
  check("/playground?run=: the run's model read under RLS (mode model), then /playground/<model>?run=", [/\.eq\("mode", "model"\)/.test(pgRun), /redirect\(to\)/.test(pgPage) && pgPage.includes("const to = await playgroundRunTargetOf(await createClient(), run);"), /modelHref\(entry\)\}\?run=/.test(pgRun)], [true, true, true]);
  const onePage = readFileSync("src/app/(app)/playground/[...id]/page.tsx", "utf8");
  check("/playground/<id>: the entry + its versions from the snapshot; unknown → the catalogue; a provider-named id → the shown one", [/entryOfDisplayId\(shown, all\)/.test(onePage), /redirect\("\/playground"\)/.test(onePage), /redirect\(modelHref\(entry\)\)/.test(onePage), /versionsOf\(entry, all\)/.test(onePage)], [true, true, true, true]);
  for (const f of ["src/app/(app)/playground/page.tsx", "src/app/(app)/playground/[...id]/page.tsx"]) check(`${f}: loads playground.css`, readFileSync(f, "utf8").includes('import "@/components/playground/playground.css";'), true);
  const css = readFileSync("src/components/playground/playground.css", "utf8");
  check("playground.css: no new tokens (no custom property is defined)", /(^|[{;\s])--[a-z0-9-]+\s*:/m.test(css), false);
  const pairs = [...css.matchAll(/(-webkit-)?backdrop-filter:[^;}]+[;}]\s*(-webkit-)?backdrop-filter/g)].map((m) => (m[1] ? "webkit-first" : "plain-first"));
  check("playground.css: every glass pair writes -webkit-backdrop-filter FIRST (BRIEF-COMMON \"Glass order\")", [pairs.length > 0, pairs.every((x) => x === "webkit-first")], [true, true]);
}

// ── H · the catalogue (Hairline README §4; ModelCatalog.dc.html; the phone CHANGES §5 "Models") ─────────────────────────
const CAP_IDS: [string, string, string[], string][] = [
  ["alibaba/wan-3.0-prime/reference-to-video", "Reference to video", ["Video", "Image"], "Video"],
  ["alibaba/wan-3.0-prime/image-to-video", "Image to video", ["Image"], "Video"],
  ["alibaba/wan-3.0-prime/text-to-video", "Text to video", ["Text"], "Video"],
  ["google/nano-banana-2/edit-developer", "Image to image", ["Image"], "Image"],
  ["google/nano-banana-2/text-to-image-developer", "Text to image", ["Text"], "Image"],
  ["byteplus/video/upscaler", "Upscale video", ["Video"], "Video"],
  ["elevenlabs/v3/text-to-speech", "Text to audio", ["Text"], "Audio"],
  ["bytedance/seedance-2.0/reference-to-video", "Reference to video", ["Video", "Image"], "Video"],
  ["sync/lipsync-v3", "Video to video", ["Video"], "Video"],
  ["meshy-v7/text-to-3d", "Text to 3D", ["Text"], "3D"],
];
const ROWS_OPTS = {
  used: cat.usedCountsOf([
    { ref: "builtin:video", steps: [{ model: "google/gemini-3.8-flash" }, { model: "alibaba/wan-3.0-prime/reference-to-video" }] },
    { ref: "wf-1", steps: [{ model: "alibaba/wan-3.0-prime/reference-to-video" }, { model: "alibaba/wan-3.0-prime/reference-to-video" }] },
    { ref: "builtin:carousel", steps: [{ model: "google/nano-banana-2/edit-developer" }] },
    { ref: "builtin:upscale", steps: [{ model: "byteplus/video/upscaler" }, {}] },
  ]),
  stills: new Map([["alibaba/wan-3.0-prime/reference-to-video", { url: `${S}/generations/${USER}/abc/output_0.mp4`, video: true }]]),
  curatedOrder: CURATED.map((e) => e.id),
};
const ROWS = cat.catalogRows(ENTRIES, ROWS_OPTS);
// PC1 (2026-10-31): the same rows with no picture file — today's chain (the safety net for a family without a file)
const ROWS0 = cat.catalogRows(ENTRIES, { ...ROWS_OPTS, hasPicture: () => false });
{
  check("capabilities: 10 known catalog entries (input type(s) → output, the name)", CAP_IDS.map(([id]) => { const c = cat.capabilityOf(entryOf(id)); return [id, c.cap, c.ins, c.out]; }), CAP_IDS);
  check("capabilities: the provider's own upscalers", [cat.capabilityOf(entryOf("atlascloud/video-upscaler")).cap, cat.capabilityOf(entryOf("atlascloud/image-upscaler")).cap], ["Upscale video", "Upscale image"]);
  check("capabilities: the spec's seven names all occur in the catalog", ["Text to image", "Image to image", "Text to video", "Image to video", "Reference to video", "Text to audio", "Upscale video"].every((c) => ROWS.some((r) => r.cap.cap === c)), true);
  check("price units (README §4 \"$0.0612 / s · your key\")", ["alibaba/wan-3.0-prime/reference-to-video", "google/nano-banana-2/edit-developer", "byteplus/video/upscaler", "elevenlabs/v3/text-to-speech"].map((id) => cat.priceLine(cat.priceOf(entryOf(id)))), ["$0.0612 / s · your key", "$0.028 / image · your key", "$0.00344 / min · your key", "$0.10 / 1K characters · your key"]);
  // PV1 (2026-10-30): no row is billed by the app — "· app" is gone; a chat model per 1M in / out, a free one, the worker
  check("price (PV1): a chat model per 1M in · out, a free one, the GPU worker per image — every one \"· your key\"", [
    cat.priceLine(cat.llmPriceOf({ free: false, pricing: { prompt: 0.3, completion: 2.5 } })), cat.priceLine(cat.llmPriceOf({ free: true, pricing: { prompt: 0, completion: 0 } })),
    cat.priceLine(cat.gpuPriceOf({ usdPerImage: 0.064 })), cat.priceLine(cat.gpuPriceOf({ usdPerImage: 0 })), "app" in cat.CAT_COPY,
  ], ["$0.30 / 1M in · $2.50 / 1M out · your key", "free · your key", "≈ $0.064 / image · your key", "Price shown before it runs", false]);
  check("price: no priced tier → \"Price shown before it runs\" (a zero never shows)", cat.priceOf({ price: { category: "x", label: "", lowestText: "", discount: 1, rows: [{ label: "Calculated from inputs", unit: "/song", usd: 0, officialUsd: 0, discountText: "", estimated: true, quoteDefaults: null }] } }), { main: "", unit: "Price shown before it runs" });
  check("price: the main + unit split", cat.priceOf(entryOf("alibaba/wan-3.0-prime/reference-to-video")), { main: "$0.0612", unit: "/ s · your key" });
  check("unitOf", ["/s", "/pic", "/minute", "/1K chars", "/MP"].map(cat.unitOf), ["/ s", "/ image", "/ min", "/ 1K characters", "/ MP"]);
  check("twins: the key without the version", ["alibaba/wan-3.0-prime/reference-to-video", "qwen-image-3.0/edit", "black-forest-labs/flux-dev", "byteplus/video/upscaler"].map(cat.groupKeyOf), ["alibaba/wan-3.0-prime", "qwen-image-3.0", "black-forest-labs/flux-dev", "byteplus/video"]);
  check("names: the model without its version words", [cat.modelNameOf(entryOf("alibaba/wan-3.0-prime/reference-to-video")), cat.modelNameOf(entryOf("google/nano-banana-2/edit-developer")), cat.modelNameOf(entryOf("kwaivgi/kling-v3.0-pro/image-to-video")), cat.modelNameOf(entryOf("black-forest-labs/flux-dev")), cat.modelNameOf(entryOf("byteplus/video/upscaler"), false)], ["Wan 3.0 Prime", "Nano Banana 2", "Kling v3.0 Pro", "Flux Dev", "BytePlus Video Upscaler"]);
  check("versions: Wan 3.0 Prime's three, in the catalog's order", cat.versionsOf(entryOf("alibaba/wan-3.0-prime/reference-to-video"), ENTRIES).map((e) => cat.versionLabelOf(e.id)), ["Image to video", "Reference to video", "Text to video"]);
  check("versions: a model alone has itself only", cat.versionsOf(entryOf("black-forest-labs/flux-dev"), ENTRIES).length, 1);
  check("developer crumb", [cat.developerOf(entryOf("alibaba/wan-3.0-prime/reference-to-video")), cat.developerOf(entryOf("atlascloud/image-upscaler"))], ["Alibaba", "Realstagram"]);
  check("ids shown: the catalog's, the provider's own as realstagram/…", [cat.displayIdOf(entryOf("alibaba/wan-3.0-prime/reference-to-video")), cat.displayIdOf(entryOf("atlascloud/image-upscaler"))], ["alibaba/wan-3.0-prime/reference-to-video", "realstagram/image-upscaler"]);
  check("ids back: either spelling finds the entry; none → null", [cat.entryOfDisplayId("realstagram/image-upscaler", ENTRIES)?.id, cat.entryOfDisplayId("atlascloud/image-upscaler", ENTRIES)?.id, cat.entryOfDisplayId("/alibaba/wan-3.0-prime/text-to-video/", ENTRIES)?.id, cat.entryOfDisplayId("nope/x", ENTRIES)], ["atlascloud/image-upscaler", "atlascloud/image-upscaler", "alibaba/wan-3.0-prime/text-to-video", null]);
  check("modelHref", [cat.modelHref(entryOf("alibaba/wan-3.0-prime/reference-to-video")), cat.modelHref(entryOf("atlascloud/image-upscaler"))], ["/playground/alibaba/wan-3.0-prime/reference-to-video", "/playground/realstagram/image-upscaler"]);
  check("used: each workflow once per model (system + the account's own)", ROWS.filter((r) => r.used > 0).map((r) => [r.id, r.used]), [["alibaba/wan-3.0-prime/reference-to-video", 2], ["google/nano-banana-2/edit-developer", 1], ["byteplus/video/upscaler", 1]]);
  const known = (id: string) => ENTRIES.some((e) => e.id === id);
  check("the account's rows → their catalog model", [
    cat.catalogIdOfRow({ mode: "model", model: "x", runModel: "google/nano-banana-2/edit-developer" }, known),
    cat.catalogIdOfRow({ mode: "video", model: "wan3" }, known),
    cat.catalogIdOfRow({ mode: "upscale", model: "byteplus/video/upscaler" }, known),
    cat.catalogIdOfRow({ mode: "carousel", model: "google/nano-banana-2/edit-developer" }, known),
    // PV1: a GPU worker's row → its row key when the one catalog knows that worker ("worker:qwen21-bfs")
    cat.catalogIdOfRow({ mode: "swap", model: "qwen21-bfs" }, (id) => known(id) || id === "worker:qwen21-bfs"),
    cat.catalogIdOfRow({ mode: "swap", model: "qwen21-bfs" }, known),
    cat.catalogIdOfRow({ mode: "model", runModel: "gone/model" }, known),
    // AR4: a Qwen 2.1 swap row is the worker's (its tile's still) — before AR4 it was null
  ], ["google/nano-banana-2/edit-developer", "alibaba/wan-3.0-prime/reference-to-video", "byteplus/video/upscaler", "google/nano-banana-2/edit-developer", "worker:qwen21-bfs", null, null]);
  check("order: the used first (most used first), then the curated set", ROWS.slice(0, 4).map((r) => r.id), ["alibaba/wan-3.0-prime/reference-to-video", "google/nano-banana-2/edit-developer", "byteplus/video/upscaler", CURATED[0].id]);
  // PC1 (2026-10-31; repinned — was "pictures: the account's still, else the cover; audio none"; part 2 repinned again — the
  // family files → the developer × family files, the Wan models on Wan's: wan__<family>): the designed file wins over the
  // account's still, the cover and the waveform; with no file (ROWS0) the chain is today's, pinned as it was
  check("pictures (PC1): the developer × family file first — Wan's over the account's still (Wan 3.0 Prime), Google's over the cover (Nano Banana 2), ElevenLabs' over audio's waveform", [ROWS[0].picture, ROWS[0].designed, ROWS[0].own, ROWS[0].video, ROWS[1].picture, ROWS.find((r) => r.id === "elevenlabs/v3/text-to-speech")?.picture], ["/models/wan__reference-to-video.webp", true, false, false, "/models/google__image-to-image.webp", "/models/elevenlabs__text-to-audio.webp"]);
  check("pictures (PC1, no file): the account's still, else the cover; audio none", [ROWS0[0].picture, ROWS0[0].designed, ROWS0[0].own, ROWS0[0].video, ROWS0[1].picture === entryOf(ROWS0[1].id).coverUrl, ROWS0.find((r) => r.id === "elevenlabs/v3/text-to-speech")?.picture], [`${S}/generations/${USER}/abc/output_0.mp4`, false, true, true, true, null]);
  const counts = cat.filterCounts(ROWS);
  // PV1: + Text out (speech to text, video understanding), the providers, the chat models' JSON / Free (none among the 507)
  check("filter counts over the 507 (Input · Output · PV1: Provider, JSON, Free)", counts, { ins: { Text: 190, Image: 280, Video: 78, Audio: 10 }, outs: { Image: 173, Video: 278, Audio: 33, Text: 3 }, providers: { atlas: 507, openrouter: 0, runpod: 0 }, json: 0, free: 0 });
  const n = (f: Partial<{ ins: string[]; outs: string[]; used: boolean }>) => ROWS.filter((r) => cat.matchesFilters(r, { ...cat.NO_FILTERS, ...f } as never)).length;
  check("filters: any input on · the output on · used", [n({}), n({ ins: ["Video"] }), n({ ins: ["Video", "Audio"] }), n({ outs: ["Audio"] }), n({ ins: ["Text"], outs: ["Video"] }), n({ used: true }), n({ ins: ["Audio"], outs: ["Image"] })], [507, 78, 88, 33, ROWS.filter((r) => r.cap.ins.includes("Text") && r.cap.out === "Video").length, 3, 0]);
  // PG1 (2026-11-29; repinned — "grid sizes", "the tile's accessible name" and the list's usedCell went with the grid and the
  // list; the copy adds the families' words)
  check("the copy", [cat.CAT_COPY.title, cat.CAT_COPY.filters, cat.CAT_COPY.clear, cat.CAT_COPY.input, cat.CAT_COPY.output, cat.CAT_COPY.used, cat.CAT_COPY.empty, cat.CAT_COPY.meta(413, 16), cat.CAT_COPY.usedTitle(2)],
    ["Models", "Filters", "Clear", "Input", "Output", "Used in my workflows", "No model matches these filters.", "413 models · showing 16", "Used in 2 of your workflows"]);
  check("PG1 the copy: the meta, the views, the sections, the versions, Try, Show all, New", [cat.CAT_COPY.famMeta(507, 507, 9), cat.CAT_COPY.famMeta(507, 1, 1), cat.CAT_COPY.viewLabel, cat.CAT_COPY.viewFamilies, cat.CAT_COPY.viewSections, cat.CAT_COPY.featured, cat.CAT_COPY.allFamilies, cat.CAT_COPY.versions(1), cat.CAT_COPY.versions(3), cat.CAT_COPY.tryLabel("Wan 3.0 Prime", "Text to video"), cat.CAT_COPY.showAll(20), cat.CAT_COPY.showAllOf(9, "Kling"), cat.CAT_COPY.newTag, cat.CAT_COPY.newTitle("Added")],
    ["507 models · showing 507 in 9 families", "507 models · showing 1 in 1 family", "View", "Families list", "Family sections", "Featured", "All families", "1 version", "3 versions", "Try Wan 3.0 Prime · Text to video", "Show all 20", "Show all 9 Kling versions", "New", "Added in the last 14 days"]);

  // PG1 (2026-11-29; repinned — every grid / list / − / + / CatalogTools / tile-picture check below went with them: the
  // catalogue is by family, newest first, in two views — A · Families list (the default), B · Family sections —
  // docs/changes/2026-11-29-playground-families.md). The clock is pinned (the "New" tag: dated < 14 days before NOW).
  const NOW = Date.parse("2026-11-29T12:00:00Z");
  const FAMS = fam.groupFamilies(ROWS);
  const base = { total: ENTRIES.length, rows: ROWS, counts, filters: cat.NO_FILTERS, view: "families", phone: false, now: NOW, onIn: noop, onOut: noop, onUsed: noop, onClear: noop };
  const famKeys = (html: string) => [...html.matchAll(/<(?:div|section) class="pg-(?:fam|bsec)[^"]*"[^>]*data-family="([^"]+)"/g)].map((m) => m[1]);
  const heads = (html: string) => [...html.matchAll(/<div class="pg-sec" data-section="([a-z]+)"><span class="t">([^<]+)<\/span><span class="n">([\d,]+)<\/span>/g)].map((m) => [m[1], m[2], m[3]]);
  const a = render("Catalog A", el(CatalogView, base));
  check("PG1 A: the title row \"Models\" + \"507 models · showing 507 in N families\"", text(a).includes(`Models507 models · showing 507 in ${FAMS.length} families`), true);
  check("PG1 A: the title row — Models · the meta · the switch on the right (Families list on); no search box without onQuery", [
    /<div class="pg-title"><span class="t">Models<\/span><span class="meta">[^<]*<\/span><span class="sp"><\/span><a class="pg-qbtn pg-runsl" href="\/playground\/runs">Your runs<\/a><div class="hl-segc pg-vsw" role="group" aria-label="View">/.test(a),
    [...a.matchAll(/<button type="button"(?: class="on")? aria-pressed="(true|false)" aria-label="([^"]+)" title="[^"]+" data-view="([a-z]+)"/g)].map((m) => [m[3], m[2], m[1]]),
    count(a, /<input/),
  ], [true, [["families", "Families list", "true"], ["sections", "Family sections", "false"]], 0]);
  check("PG1 A: Featured (PLAYGROUND_FEATURED, in its order, those the catalog has) then All families — every family once", [
    heads(a).map((h) => h[0]), famKeys(a).slice(0, fam.PLAYGROUND_FEATURED.filter((k) => FAMS.some((f) => f.family.key === k)).length),
    famKeys(a).length, new Set(famKeys(a)).size, famKeys(a).join() === FAMS.map((f) => f.family.key).join(),
  ], [["featured", "families"], fam.PLAYGROUND_FEATURED.filter((k) => FAMS.some((f) => f.family.key === k)), FAMS.length, FAMS.length, true]);
  check("PG1 A: every family closed at first — a button (aria-expanded false), no version row drawn", [count(a, /<button type="button" class="pg-fhead" aria-expanded="false"/), count(a, 'class="pg-vrow"')], [FAMS.length, 0]);
  const seed = FAMS.find((f) => f.family.key === "seedance")!;
  const seedHead = a.split('data-family="seedance">')[1]?.split('</button>')[0] ?? "";
  check("PG1 A: a family's row — mark · name · \"maker · N versions\" · Newest <version> + its price + its date · the kinds", [
    count(seedHead, '<span class="pg-mk" aria-hidden="true"><img src="/studio/marks/seedance.svg"'),
    text(seedHead).startsWith(`SeedanceByteDance · ${seed.versions.length} versions` + `Newest${seed.versions[0].vname}`),
    text(seedHead).includes(cat.priceLine(seed.versions[0].price).replace(" ", "")) || text(seedHead).includes(`${seed.versions[0].price.main}${seed.versions[0].price.unit}`),
    text(seedHead).includes(`Added ${fam.dayLabel(seed.versions[0].date!.ymd)}`), [...seedHead.matchAll(/<span class="kind">(?:<[^>]+>)*([A-Za-z0-9]+)<\/span>/g)].map((m) => m[1]),
  ], [1, true, true, true, ["Video"]]);
  check("PG1 newest first: in each family the versions by rank (the plain build before -developer); Wan's newest is 3.0", [
    FAMS.every((f) => f.versions.every((v, i) => i === 0 || f.versions[i - 1].version.rank >= v.version.rank)), FAMS.find((f) => f.family.key === "wan")!.versions[0].vname.startsWith("Wan 3.0"),
  ], [true, true]);
  const wan = FAMS.find((f) => f.family.key === "wan")!;
  const aw = render("Catalog A, Wan open", el(CatalogView, { ...base, initialOpen: ["wan"] }));
  const wanRows = aw.split('data-family="wan"')[1]?.split('<div class="pg-fam')[0] ?? "";
  const shownW = wan.versions.length <= Cat.A_LIMIT + 2 ? wan.versions.length : Cat.A_LIMIT;
  check("PG1 A open: aria-expanded + aria-controls, the versions newest first (12 then \"Show all N\" past 14), each a name link · date · task · price + badge · ★ · Try", [
    count(aw, /<button type="button" class="pg-fhead" aria-expanded="true" aria-controls="pg-v-wan"/), count(wanRows, 'class="pg-vrow"'),
    [...wanRows.matchAll(/<div class="pg-vrow" data-model="([^"]+)"/g)].map((m) => m[1]).join() === wan.versions.slice(0, shownW).map((r) => r.shownId).join(),
    count(wanRows, /<span class="act"><button type="button" class="pg-vstar" aria-pressed="false" aria-label="Add to favourites"/), count(wanRows, /<a class="pg-try" aria-label="Try [^"]+" href="\/playground\/[^"]+">Try<\/a>/),
    count(wanRows, 'class="pg-more"') === (wan.versions.length > Cat.A_LIMIT + 2 ? 1 : 0), count(wanRows, /<span class="pg-prov" data-provider="atlas"/),
  ], [1, shownW, true, shownW, shownW, true, shownW]);
  const flare = ROWS.find((r) => r.id === "openai/gpt-image-2.6-flare/edit");
  check("PG1 dates: an Atlas model \"Added\" (added.json — the earliest Last-Modified of its cover / schema / readme), \"d MMM yyyy\"; New < 14 days", [
    flare?.date, fam.dayLabel("2026-11-05"), fam.dayLabel("2026-01-30"), fam.isRecent("2026-11-16", NOW), fam.isRecent("2026-11-15", NOW), fam.isRecent(undefined, NOW), fam.NEW_DAYS,
  ], [{ word: "Added", ymd: "2026-11-05" }, "5 Nov 2026", "30 Jan 2026", true, false, false, 14]);
  const one = (r: (typeof ROWS)[number], d: string | null) => ({ ...r, date: d ? { word: "Added" as const, ymd: d } : null });
  const two = [one(wan.versions[0], "2026-11-20"), one(wan.versions[1], null)];
  const tw = render("Catalog A, New tag", el(CatalogView, { ...base, rows: two, total: 2, initialOpen: ["wan"] }));
  check("PG1 New: the tag beside a version dated < 14 days (and on its family's Newest line); none undated — no date shown either", [
    count(tw, /<span class="pg-new" title="Added in the last 14 days">New<\/span>/), count(tw, /<span class="pg-when">Added 20 Nov 2026<\/span>/), count(tw, 'class="pg-when"'),
  ], [2, 2, 2]);
  check("PG1 A: the used badge (workflow icon + count) on the used versions' rows (Used in my workflows on, every family open)", [...render("Catalog A used, all open", el(CatalogView, { ...base, filters: { ...cat.NO_FILTERS, used: true }, initialOpen: FAMS.map((f) => f.family.key) })).matchAll(/<span class="pg-used" title="Used in (\d) of your workflows">/g)].map((m) => m[1]).sort(), ["1", "1", "2"]);
  check("PG1 A: the filters rail's rows (label + count; PV1: Output + Text)", [...a.matchAll(/<span class="nm">([A-Za-z ]+)<\/span>(?:<span class="n">(\d+)<\/span>)?/g)].map((m) => [m[1], m[2] ?? null]).slice(0, 9), [["Text", "190"], ["Image", "280"], ["Video", "78"], ["Audio", "10"], ["Image", "173"], ["Video", "278"], ["Audio", "33"], ["Text", "3"], ["Used in my workflows", null]]);
  const b = render("Catalog B", el(CatalogView, { ...base, view: "sections" }));
  const big = FAMS.filter((f) => f.versions.length > Cat.B_LIMIT);
  check("PG1 B: a section per family (the same order), 4 cards newest first then \"+N Show all\"; Family sections on", [
    count(b, 'class="pg-bsec"'), famKeys(b).join() === FAMS.map((f) => f.family.key).join(), count(b, 'class="pg-card"'), FAMS.reduce((n, f) => n + Math.min(f.versions.length, Cat.B_LIMIT), 0),
    count(b, 'class="pg-plus"'), big.length, count(b, `aria-label="Show all ${wan.versions.length} Wan versions"`), /aria-pressed="true" aria-label="Family sections"/.test(b),
  ], [FAMS.length, true, FAMS.reduce((n, f) => n + Math.min(f.versions.length, Cat.B_LIMIT), 0), FAMS.reduce((n, f) => n + Math.min(f.versions.length, Cat.B_LIMIT), 0), big.length, big.length, 1, true]);
  const card = b.split('<div class="pg-card" data-model="')[1] ?? "";
  check("PG1 B: a card = one link (task · name · date · price + badge) + the ★ beside it, never a button inside a link", [
    /^[^"]+"><a class="in" title="[^"]*" aria-label="[^"]+" href="\/playground\/[^"]+"><span class="task">/.test(card), count(b, /<\/a><button type="button" class="pg-cstar" aria-pressed="false"/), count(b, 'class="pg-card"'),
    count(b.replace(/<a [^>]*>[\s\S]*?<\/a>/g, (x) => (/<button/.test(x) ? "<<BAD>>" : "")), "<<BAD>>"),
  ], [true, count(b, 'class="pg-card"'), count(b, /<\/a><button type="button" class="pg-cstar"/), 0]);
  const empty = render("Catalog empty", el(CatalogView, { ...base, filters: { ...cat.NO_FILTERS, ins: ["Audio"], outs: ["Image"] } }));
  check("PG1 no match: the icon tile, \"No model matches these filters.\", Clear, showing 0 in 0 families, the boxes ticked", [text(empty).includes("No model matches these filters.Clear"), text(empty).includes("507 models · showing 0 in 0 families"), count(empty, 'class="box on"'), count(empty, 'class="pg-qbtn"'), count(empty, 'class="pg-fhead"')], [true, true, 2, 1, 0]);
  check("PG1 nothing loaded yet: no body (never the no-match words)", text(render("Catalog loading", el(CatalogView, { ...base, rows: [], total: 0 }))).includes("No model matches"), false);
  const ph = render("Catalog phone", el(CatalogView, { ...base, phone: true }));
  const frow = ph.split('class="pg-frow"')[1]?.split('class="pg-pmeta"')[0] ?? "";
  check("phone: the toggles row (Input 4 · Output 4 — PV1: + Text · Used), counts, no Clear while nothing is on", [count(ph, 'role="group" aria-label="Filters"'), count(frow, /<button type="button" aria-pressed="false"/), text(ph).includes("Clear"), text(ph).includes("Text190")], [1, 9, false, true]);
  check("PG1 phone: the meta, then the tools row — the 36 px switch (no search without onQuery); one column, no inline columns", [
    text(ph).includes(`507 models · showing 507 in ${FAMS.length} families`), /<div class="pg-ptools"><a class="pg-qbtn pg-runsl" href="\/playground\/runs">Your runs<\/a><div class="hl-segc pg-vsw s36" role="group" aria-label="View">/.test(ph), count(ph, "grid-template-columns"), count(ph, 'class="pg-fhead"'),
  ], [true, true, 0, FAMS.length]);
  const ph2 = render("Catalog phone filtered", el(CatalogView, { ...base, phone: true, filters: { ...cat.NO_FILTERS, ins: ["Video"] } }));
  check("phone: a toggle on (--m-btn), the meta, Clear shown", [count(ph2, 'aria-pressed="true" class="on"'), text(ph2).includes("507 models · showing 78 in "), text(ph2).includes("Clear")], [1, true, true]);
  // the page's wiring (source) and the sheet
  const csrc = readFileSync("src/components/playground/Catalog.tsx", "utf8");
  const pcss = readFileSync("src/components/playground/playground.css", "utf8");
  check("PG1 Catalog: the view remembered on this device (localStorage rs.playground.catalog { view }, read after mount, in try/catch; A by default); no corner control any more", [
    csrc.includes('const PREF_KEY = "rs.playground.catalog";'), /try \{\s*localStorage\.setItem\(PREF_KEY, JSON\.stringify\(\{ view: v \}\)\);\s*\} catch \{\}/.test(csrc),
    /raw\?\.view === "sections" \? "sections" : "families"/.test(csrc), /useState<CatView>\("families"\)/.test(csrc), /useViewTools|CatalogTools/.test(csrc),
  ], [true, true, true, true, false]);
  check("PG1 playground.css: no grid / tile / list rule left, no .pg-tool; the main column 68 at its foot; tokens only in the new rules", [
    /\.pg-(?:grid|tile|lrow|list|cell|osearch|pic|wave|glyph)\b/.test(pcss), pcss.includes(".pg-tool"), pcss.includes(".pg-main{position:fixed;left:220px;right:0;top:0;bottom:0;overflow-y:auto;overflow-x:hidden;padding:48px 0 68px;"), // OV1 (2026-12-11): never scrolls sideways
    /#[0-9a-f]{3,8}\b|rgba?\(/i.test(pcss.slice(pcss.indexOf("/* PG1"), pcss.indexOf("/* the model pages' head row"))),
  ], [false, false, true, false]);
}

// ── I · one model: Wan 3.0 Prime (README §5; Playground.dc.html; the phone CHANGES §5 "One model") ───────────────────────
{
  const v0 = view.initialValues(WAN.fields);
  const p0 = pg.panelOf(WAN, v0, "playground"); // SZ1c: the Playground's rule — every option of the schema
  check("Wan ref: the Prompt is the schema's prompt (required)", [p0.prompt?.name, p0.prompt?.required], ["prompt", true]);
  check("Wan ref: the media groups — refers split into Video + Images; the document slot", p0.media.map((g) => [g.label, g.kind, g.count, g.full]), [["Video", "video", "", false], ["Images", "image", "", false], ["File", "any", "", false]]);
  check("Wan ref: the Settings rows from its schema (a menu for the long enums, On / Off for the switches; SZ1c: the Playground's Resolution offers all 7, its 4 upscales too — the Studio's offers its 3 native sizes, SZ1b)", [...p0.settings.map((r) => [r.label, r.control, r.options.length]), pg.panelOf(WAN, v0).settings[0].options.map((o) => o.label), p0.settings[0].options.map((o) => (o.detail ? `${o.label} [${o.detail}]` : o.label))], [["Resolution", "menu", 7], ["Duration", "menu", 30], ["Ratio", "menu", 6], ["Sound", "seg", 2], ["Enable thinking", "seg", 2], ["Link", "line", 0], ["1080p", "720p", "480p"], ["1080p", "720p", "480p", "720p upscale [ESR]", "1080p upscale [ESR]", "1440p upscale [ESR]", "4K upscale [ESR]"]]);
  check("Wan ref: the defaults lit (1080p · 5 s · adaptive · Sound On)", p0.settings.slice(0, 4).map((r) => r.options.find((o) => o.on)?.label), ["1080p", "5 s", "adaptive", "On"]);
  check("Wan ref: Duration's hint; the others none", p0.settings.map((r) => r.hint), ["", "Smart = the model picks the length", "", "", "", ""]);
  check("Wan ref: the Seed (the dice)", p0.seed?.name, "seed");
  const refs = [`${S}/uploads/${USER}/clip.mp4`, `${S}/uploads/${USER}/face.jpg`, `${S}/uploads/${USER}/body.png`, `${S}/uploads/${USER}/sheet.webp`];
  const v1 = { ...v0, prompt: "Task: Reference @Video1.", refers: refs };
  const p1 = pg.panelOf(WAN, v1);
  check("Wan ref filled: @Video1 · @Image1 @Image2 @Image3, numbered per kind, \"3\" beside Images", [p1.media[0].items.map((i) => [i.n, i.tag, i.index]), p1.media[1].items.map((i) => [i.n, i.tag, i.index]), p1.media[1].count], [[[1, "@Video1", 0]], [[1, "@Image1", 1], [2, "@Image2", 2], [3, "@Image3", 3]], "3"]);
  check("Wan ref: the inputs it sends (refers as { url, type })", view.inputsOf(WAN.fields, v1).inputs.refers, refs.map((url, i) => ({ url, type: i === 0 ? "video" : "image" })));
  const img = pg.panelOf(WAN, v1).media[1];
  check("media: add · remove · room (the mixed list counts every kind, max 20)", [pg.withAdded(img, refs, ["x.png"]), pg.withRemoved(img, refs, 1), pg.roomOf(img, refs)], [[...refs, "x.png"], [refs[0], refs[2], refs[3]], 16]);
  const nanoImgs = pg.panelOf(NANO, view.initialValues(NANO.fields)).media[0];
  check("Nano: \"Images 0 / 14\" (a single-kind list with a max)", [nanoImgs.label, nanoImgs.count, nanoImgs.accept], ["Images", "0 / 14", "image/*"]);
  const upscaler = modelOf("byteplus/video/upscaler");
  const up = pg.panelOf(upscaler, view.initialValues(upscaler.fields));
  check("the upscaler: one \"Video\" slot (its \"Video URL\" label without URL); a segment shows the words before \" — \"; a wide enum is a menu", [up.media.map((g) => [g.label, g.many]), up.settings.find((r) => r.field.name === "tool_version")?.options.map((o) => o.label), up.settings.find((r) => r.field.name === "scene")?.control, up.prompt], [[["Video", false]], ["Standard", "Professional"], "menu", null]);
  check("a single slot: replaced on add, emptied on remove", [pg.withAdded(up.media[0], "a.mp4", ["b.mp4"]), pg.withRemoved(up.media[0], "a.mp4", 0)], ["b.mp4", ""]);
  check("Eleven: the Prompt is its Text (5,000 max) — the counter \"n / max\"; Wan's has no max: the count alone", [pg.promptFieldOf(ELEVEN.fields)?.name, pg.promptCounter(pg.promptFieldOf(ELEVEN.fields), "x".repeat(1234)), pg.promptCounter(p0.prompt, "y".repeat(231))], ["text", "1,234 / 5,000", "231"]);
  check("Settings label: the audio switch reads \"Sound\" (README §5)", pg.settingLabel(field(WAN, "audio")), "Sound");

  // the price: the footer's estimate and the Output card's note (from the real estimate)
  const vw = { ...v1, resolution: "480p", duration: 12 };
  const ew = estimateUsd(WAN, view.inputsOf(WAN.fields, vw).inputs);
  check("estimate: 480P × 12 s on the real tiers", [ew.row, ew.units, Number(ew.usd.toFixed(4))], ["480P", 12, 0.7344]);
  check("footer: \"≈ $0.73 a run\"", pg.estimateText(WAN, ew, vw), "≈ $0.73 a run");
  // PV1: the key named by its provider — "your Atlas Cloud key"
  check("note: \"A 12 s clip costs about $0.73 (12 × $0.0612). $16.34 left on your Atlas Cloud key: about 22 runs.\"", pg.costNote(WAN, ew, vw, { usd: 16.34, text: "$16.34" }), "A 12 s clip costs about $0.73 (12 × $0.0612). $16.34 left on your Atlas Cloud key: about 22 runs.");
  check("note: no balance read → the price alone", pg.costNote(WAN, ew, vw, null), "A 12 s clip costs about $0.73 (12 × $0.0612).");
  const vs = { ...vw, duration: -1 };
  const es = estimateUsd(WAN, view.inputsOf(WAN.fields, vs).inputs);
  check("a length the model picks: \"≤\" and \"at most\"", [pg.estimateText(WAN, es, vs), pg.costNote(WAN, es, vs, null)], ["≤ $1.84 a run", "A clip of up to 30 s costs at most $1.84 (30 × $0.0612)."]);
  const vn = view.initialValues(NANO.fields);
  const en = estimateUsd(NANO, view.inputsOf(NANO.fields, vn).inputs);
  check("note per image (the prototype's Nano words)", [pg.costNote(NANO, en, vn, { usd: 16.34, text: "$16.34" }), pg.costNote(NANO, en, vn, null)], ["$0.028 an image on your Atlas Cloud key: about 583 pictures with what’s left.", "$0.028 an image on your Atlas Cloud key."]);
  const free: ModelEstimate = { usd: 0, row: "Calculated from inputs", unit: "/song", units: 1, estimated: true, text: "" };
  check("a zero is never shown: no footer price, the prototype's note", [pg.estimateText(WAN, free, vw), pg.estimateText(WAN, null, vw), pg.costNote(WAN, free, vw, null)], [null, null, "The price for this model is shown before it runs."]);
  check("a balance that buys less than a run: no \"about 0 runs\"", pg.costNote(WAN, ew, vw, { usd: 0.5, text: "$0.50" }), "A 12 s clip costs about $0.73 (12 × $0.0612). $0.50 left on your Atlas Cloud key.");

  // the tries, the status, Next
  const tDone = pg.tryOf(doneVid, "video");
  check("a try: the run's first 4 hex, done, its output, 9:16", [tDone.id, tDone.state, tDone.url, Number(tDone.ar.toFixed(4))], [gid(3).slice(0, 4), "done", OUT(3, "mp4"), 0.5625]);
  const tRun = pg.tryOf(generating, "video");
  check("a running try: no output, its first input picture blurred (no %)", [tRun.state, tRun.url, tRun.preview], ["running", null, `${S}/uploads/${USER}/gym-02.jpg`]);
  check("a failed try; a picture at its asked 4:5; a sound square", [pg.tryOf(failed, "video").state, Number(pg.tryOf(doneImg, "image").ar.toFixed(2)), pg.tryOf(doneSnd, "audio").kind], ["failed", 0.8, "audio"]);
  check("an output of the app's own rows (a Wan bar clip) as a try", pg.tryOfOutput({ id: gid(8), url: OUT(8, "mp4"), video: true, createdAt: NOW }), { key: gid(8), id: gid(8).slice(0, 4), dbId: gid(8), state: "done", url: OUT(8, "mp4"), preview: null, kind: "video", ar: 9 / 16, startedAt: NOW, completedAt: NOW, inputs: null, runId: null });
  const st = (over: Partial<{ state: "running" | "done" | "failed"; completedAt: number | null; startedAt: number }>) => pg.statusOf({ state: "done", completedAt: null, startedAt: NOW, ...over }, NOW);
  check("status words (Idle / Generating / Finished just now / Finished · today …)", [pg.statusOf(null, NOW), st({ state: "running" }), st({ completedAt: NOW - 60_000 }), st({ completedAt: at(9, 0) }), st({ completedAt: at(9, 0, 1) }), st({ completedAt: new Date(2026, 9, 1, 9).getTime() }), st({ state: "failed" })],
    ["Idle", "Generating", "Finished just now", "Finished · today", "Finished · yesterday", "Finished · 1 Oct", "Failed"]);
  check("Next per output (desktop) · the phone keeps Upscale it only", [pg.nextChips("video").map((c) => c.label), pg.nextChips("image").map((c) => c.label), pg.nextChips("audio").map((c) => c.label), pg.nextChips("video", true).map((c) => c.label), pg.nextChips("image", true)], [["Upscale it"], ["Image to video"], [], ["Upscale it"], []]);
  // PV1: the same one-step definition the page's Run sends (its advanced fields too)
  check("prefill a file into the slot that takes it", [pg.prefillMedia(upscaler, OUT(3, "mp4")), pg.prefillMedia(modelOf("alibaba/wan-3.0-prime/image-to-video"), OUT(5, "png")), pg.prefillMedia(WAN, OUT(3, "mp4"))], [{ video_url: OUT(3, "mp4") }, { image: OUT(5, "png") }, { refers: [{ url: OUT(3, "mp4"), type: "video" }] }]);
  pg.handOff("m/x", { values: { prompt: "p" } });
  check("the hand-off: taken once, by its model only", [pg.takeHandoff("other"), pg.takeHandoff("m/x"), pg.takeHandoff("m/x")], [null, { values: { prompt: "p" } }, null]);
  check("Reset: the prompt and the settings back, the files kept", pg.resetValues(WAN, { ...vw, seed: "1234" }, v0), { ...v0, refers: refs });
  check("the seed: dice 4 digits, the box digits only, −1 reads Random", [pg.diceSeed(0), pg.diceSeed(0.5), pg.seedDigits("12a-3"), pg.seedShown("-1"), pg.seedShown(""), pg.seedShown("77")], ["1000", "5500", "123", "", "", "77"]);
  check("the copy", [pg.PG_COPY.versions, pg.PG_COPY.required, pg.PG_COPY.addFromUrl, pg.PG_COPY.seedHint, pg.PG_COPY.random, pg.PG_COPY.runKeys, pg.PG_COPY.output, pg.PG_COPY.nothingYet, pg.PG_COPY.fillIn, pg.PG_COPY.runsMeta(8), pg.PG_COPY.runsMeta(0), pg.PG_COPY.allInHistory, pg.PG_COPY.copyModelId, pg.PG_COPY.backToModels],
    ["Versions", "required", "Add from a URL", "Same seed, same settings: the same result", "Random", "⌘↵", "Output", "Nothing yet", "Fill in the inputs and press Run.", "8 with this version", "none yet", "All in History", "Copy the model id", "Back to Models"]);

  // the inputs panel rendered (desktop, then the phone)
  const props = { model: WAN, values: v1, phone: false, uploading: { "refers:image": 1 }, onValue: noop, onFiles: noop, onUrl: noop, onRemove: noop, onBadUrl: noop };
  const panel = render("InputsPanel Wan ref", el(InputsPanel, props));
  check("panel: Prompt · required (red on desktop) · the count; 8 rows; the placeholder", [count(panel, '<span class="l">Prompt</span><span class="req">required</span><span class="sp"></span><span class="c">24</span>'), count(panel, 'rows="8"'), count(panel, 'placeholder="Describe what you want"')], [1, 1, 1]);
  check("panel: the groups' heads, each with \"Add from a URL\"", [...panel.matchAll(/<span class="l">(Video|Images|File)<\/span>/g)].map((m) => m[1]).concat([String(count(panel, ">Add from a URL<"))]), ["Video", "Images", "File", "3"]);
  check("panel: the thumbs carry their tags; a clip is its still", [[...panel.matchAll(/data-tag="(@[A-Za-z]+\d)"/g)].map((m) => m[1]), count(panel, "<video")], [["@Video1", "@Image1", "@Image2", "@Image3"], 0]);
  check("panel: a file uploading is an empty tile (no spinner, no %)", [count(panel, 'class="pg-th image up"'), count(panel, /spinner|%<\/span>/)], [1, 0]);
  check("panel: the dashed add tiles", count(panel, /class="pg-add (video|image|any)"/), 3);
  check("panel: the Settings rows in order", [...panel.matchAll(/<div class="pg-row[^"]*" data-field="([a-z_]+)"/g)].map((m) => m[1]), ["resolution", "duration", "ratio", "audio", "enable_thinking", "link", "seed"]);
  check("panel: Sound On / Off, On lit; the menus show the current value (SZ1c: the Playground's Resolution, all 7 options, is a menu again)", [count(panel, '<div class="pg-seg" role="group" aria-label="Sound"><button type="button" aria-pressed="true" class="on">On</button><button type="button" aria-pressed="false">Off</button></div>'), [...panel.matchAll(/aria-haspopup="listbox" aria-expanded="false" aria-label="([A-Za-z]+)"><span>([^<]+)<\/span>/g)].map((m) => [m[1], m[2]])], [1, [["Resolution", "1080p"], ["Duration", "5 s"]]]);
  // PS1 (2026-11-27): a size / aspect ratio / ratio is shape rectangles with the ratio, not a menu of raw values
  // AR1 (2026-11-29): a video model's shapes most-used first — 9:16, 3:4, 1:1, 16:9, auto (adaptive), then the rest
  // AR2 (2026-11-30, repinned by MU1): the engine-picks tile (adaptive) always first
  check("panel: the Ratio as shapes (video: most-used first, adaptive dashed), adaptive lit", [count(panel, '<div class="st-shapes" role="group" aria-label="Ratio">'), [...panel.matchAll(/<span class="lb">([^<]+)<\/span>/g)].map((m) => m[1]), count(panel, /<button type="button" class="on" aria-pressed="true"[^>]*><span class="rc" aria-hidden="true"><span class="d"/)], [1, ["adaptive", "9:16", "3:4", "1:1", "16:9", "4:3"], 1]);
  check("panel: the Seed — \"Random\" + the dice", [count(panel, 'placeholder="Random"'), count(panel, 'aria-label="New seed"'), text(panel).includes("Same seed, same settings: the same result")], [1, 1, true]);
  const phonePanel = render("InputsPanel Wan ref phone", el(InputsPanel, { ...props, phone: true }));
  check("phone panel: 6 rows, the \"Settings\" label, native pickers for the long enums (SZ1c: Resolution's 7 options too)", [count(phonePanel, 'rows="6"'), count(phonePanel, '<div class="pg-slab">Settings</div>'), count(phonePanel, '<select class="pg-select"')], [1, 1, 2]);
}

// ── J · AR4 (2026-10-24): favourites first, the important set, Others; the twins' "for" line ───────────────────────────
{
  const fav = await import("@/lib/models/favourites");
  // PV1: the app's own list (appModels.ts) is gone — the GPU worker and the writer are rows of the one catalog
  const uni = await import("@/lib/models/unified");
  const importantJson = (await import("@/lib/models/important.json")).default as unknown as { ids: string[] };
  const twins = cat.twinCountsOf(ENTRIES);

  // J1 · the important set (data — src/lib/models/important.json; Daniel edits it)
  check("J1 important: the file's order (Fable's proposal, 2026-10-24; UX1 2026-11-21: Seedream v5.5, Seedance 2.5 Flash; GPT Image 2 and Grok out)", cat.IMPORTANT_IDS, [
    "alibaba/wan-3.0-prime/reference-to-video", "bytedance/seedance-2.5/reference-to-video", "bytedance/seedance-2.5-flash/image-to-video", "worker:qwen21-bfs",
    "google/nano-banana-2/edit-developer", "bytedance/seedream-v5.5/edit",
    "black-forest-labs/flux-2-pro/edit", "byteplus/video/upscaler", "llm:google/gemini-3.8-flash",
  ]);
  check("J1 important: catalogView reads the file as it is", cat.IMPORTANT_IDS, importantJson.ids);
  // the drift gate: every id in the file is a catalog model or one of the app's own (Daniel 2026-10-24: Nano Banana 2 stays, not 2.1)
  const knownU = (id: string) => !!uni.getUnifiedEntry(id);
  check("J1 important: the ids the one catalog does not hold yet (they show once it does)", cat.missingImportant(knownU), []);
  check("J1 important: every id is a row of the one catalog (PV1: a media model, the GPU worker, a chat model)", cat.IMPORTANT_IDS.filter((id) => !knownU(id)).length, 0);
  check("J1 important: the GPU worker and the writer as the one catalog has them (PV1)", ["worker:qwen21-bfs", "llm:google/gemini-3.8-flash"].map((id) => { const e = uni.getUnifiedEntry(id)!; return [e.id, e.name, e.provider]; }), [["worker:qwen21-bfs", "Face swap · Qwen 2.1", "runpod"], ["llm:google/gemini-3.8-flash", "Gemini 3.8 Flash", "openrouter"]]);

  // J2 · what a twin is for (the catalog's own version words + its developer flag)
  check("J2 twins' key: the developer tier folded in", ["openai/gpt-image-2-developer/edit", "openai/gpt-image-2/text-to-image", "google/nano-banana-2/edit-developer", "google/gemini-omni-flash/reference-to-video-developer", "byteplus/video/upscaler"].map(cat.twinKeyOf), ["openai/gpt-image-2", "openai/gpt-image-2", "google/nano-banana-2", "google/gemini-omni-flash", "byteplus/video"]);
  check("J2 for: the brief's words (edit · reference-to-image · text-to-image · developer)", [
    "google/nano-banana-2/edit", "google/nano-banana-2/reference-to-image", "google/nano-banana-2/text-to-image", "google/nano-banana-2/edit-developer", "google/nano-banana-2/reference-to-image-developer", "openai/gpt-image-2-developer/edit",
  ].map((id) => cat.forLineOf(entryOf(id), twins)), [
    "change a picture with a prompt", "make a new picture from references", "a new picture from words",
    "change a picture with a prompt · the cheaper tier, same model", "make a new picture from references · the cheaper tier, same model", "change a picture with a prompt · the cheaper tier, same model",
  ]);
  check("J2 for: the video ones likewise", ["alibaba/wan-3.0-prime/reference-to-video", "alibaba/wan-3.0-prime/image-to-video", "alibaba/wan-3.0-prime/text-to-video", "bytedance/seedance-2.5/reference-to-video", "google/gemini-omni-flash/image-to-video-developer"].map((id) => cat.forLineOf(entryOf(id), twins)), [
    "make a new video from references", "animate a picture", "a new video from words", "make a new video from references", "animate a picture · the cheaper tier, same model",
  ]);
  check("J2 for: a model with no twin has none (its capability says it)", ["byteplus/video/upscaler", "black-forest-labs/flux-dev", "elevenlabs/v3/text-to-speech"].map((id) => cat.forLineOf(entryOf(id), twins)), [null, null, null]);
  check("J2 for: the words without the twins' rule (forWordsOf)", [cat.forWordsOf(entryOf("byteplus/video/upscaler")), cat.forWordsOf(entryOf("elevenlabs/v3/text-to-speech")), cat.forWordsOf({ id: "x/y-developer/z-unknown", developer: true })], ["sharper and bigger", "a voice from words", "the cheaper tier, same model"]);
  check("J2 for: how many of the 507 tiles carry a line", ROWS.filter((r) => r.forLine).length, 394);
  check("J2 every media row: Atlas Cloud's, opens its own page (not external), its own id as the used key", ROWS.every((r) => r.provider === "atlas" && r.external === false && r.usedKey === r.id && r.kind !== "llm" && r.kind !== "gpu"), true);

  // J3 · the app's own models as rows
  const used = cat.usedCountsOf([
    { ref: "builtin:image", steps: [{ model: "google/gemini-3.8-flash" }, { worker: "qwen21-bfs" }] },
    { ref: "builtin:video", steps: [{ model: "google/gemini-3.8-flash" }, { model: "alibaba/wan-3.0-prime/reference-to-video" }] },
  ]);
  check("J3 used: a GPU step counts as worker:<id>, the writer by its id", [used.get("worker:qwen21-bfs"), used.get("google/gemini-3.8-flash"), used.get("alibaba/wan-3.0-prime/reference-to-video")], [1, 2, 1]);
  const SWAP_STILL = `${S}/characters/${USER}/c1/images/s1/output_0.png`;
  // PV1 (was AR4's app rows): the GPU worker (gpuRowOf) and the writer (llmRowOf) — rows of the one catalog
  const stillsJ = new Map([["worker:qwen21-bfs", { url: SWAP_STILL, video: false }]]);
  const APPS = [cat.rowOf(uni.getUnifiedEntry("worker:qwen21-bfs")!, { used, stills: stillsJ }), cat.rowOf(uni.getUnifiedEntry("llm:google/gemini-3.8-flash")!, { used, stills: stillsJ })];
  check("J3 the worker's and the writer's rows: name · capability · for · price (\"· your key\") · used · href · the id shown · external · provider · developer", APPS.map((r) => [r.name, r.cap.cap, r.cap.ins, r.cap.out, r.forLine, cat.priceLine(r.price), r.used, r.href, r.shownId, r.external, r.provider, r.developer]), [
    ["Face swap · Qwen 2.1", "Face swap", ["Image"], "Image", "puts your character into a photo", "≈ $0.064 / image · your key", 1, "/studio/image", "qwen21-bfs", true, "runpod", "Qwen"],
    ["Gemini 3.8 Flash", "Text, pictures, video and sound to text", ["Text", "Image", "Video", "Audio"], "Text", "The default: what the built-ins use. Reads pictures and video.", "$0.75 / 1M in · $3.75 / 1M out · your key", 2, "/playground/llm/google/gemini-3.8-flash", "google/gemini-3.8-flash", false, "openrouter", "Google"],
  ]);
  // PC1 (2026-10-31; repinned — was "J3 the account's swap still on the worker's tile; the writer has none (its glyph)"): the
  // face swap's and the chat family's files win (part 2: Qwen's and Google's developer × family files); with no file the swap
  // still and the glyph as before
  check("J3 PC1 the worker's tile: Qwen's face swap picture (over the account's swap still); the writer's: Google's chat picture", [APPS[0].picture, APPS[0].designed, APPS[0].own, APPS[1].picture, APPS[1].designed], ["/models/qwen__face-swap.webp", true, false, "/models/google__chat.webp", true]);
  const APPS0 = [cat.rowOf(uni.getUnifiedEntry("worker:qwen21-bfs")!, { used, stills: stillsJ, hasPicture: () => false }), cat.rowOf(uni.getUnifiedEntry("llm:google/gemini-3.8-flash")!, { used, stills: stillsJ, hasPicture: () => false })];
  check("J3 the account's swap still on the worker's tile; the writer has none (its glyph) — PC1: with no file", [APPS0[0].picture, APPS0[0].designed, APPS0[0].own, APPS0[1].picture, APPS0[1].designed], [SWAP_STILL, false, true, null, false]);
  check("J3 the worker with no price → \"Price shown before it runs\" (a zero never shows)", cat.priceLine(cat.gpuPriceOf({ usdPerImage: 0 })), "Price shown before it runs");

  // J4 · the sections
  // PV1: every row in one list (the worker's and the writer's among them) — no separate app rows
  const ROWS2 = [...ROWS, ...APPS];
  const none = cat.catalogSections(ROWS2, { favourites: null });
  check("J4 sections, no favourites: the important set in its order (the 2.1 ids skipped), Others = the rest", [none.favourites.length, none.important.map((r) => r.id), none.others.length], [0, [
    "alibaba/wan-3.0-prime/reference-to-video", "bytedance/seedance-2.5/reference-to-video", "bytedance/seedance-2.5-flash/image-to-video", "worker:qwen21-bfs",
    "google/nano-banana-2/edit-developer", "bytedance/seedream-v5.5/edit", "black-forest-labs/flux-2-pro/edit",
    "byteplus/video/upscaler", "llm:google/gemini-3.8-flash",
  ], 500]);
  check("J4 sections: Others keeps the catalogue's order (the used first); the two important non-media rows are not in it", [none.others[0].id, none.others.some((r) => r.kind === "llm" || r.kind === "gpu")], [ROWS.find((r) => !cat.IMPORTANT_IDS.includes(r.id))!.id, false]);
  const FAVS = ["kwaivgi/kling-v3.0-pro/image-to-video", "bytedance/seedance-2.5/reference-to-video", "worker:qwen21-bfs", "gone/model"];
  const withF = cat.catalogSections(ROWS2, { favourites: FAVS });
  check("J4 sections, favourites: the order starred, an unknown id skipped, nothing twice", [withF.favourites.map((r) => r.id), withF.important.length, withF.important.some((r) => FAVS.includes(r.id)), withF.others.length, withF.others.some((r) => FAVS.includes(r.id))], [
    ["kwaivgi/kling-v3.0-pro/image-to-video", "bytedance/seedance-2.5/reference-to-video", "worker:qwen21-bfs"], 7, false, 499, false,
  ]);
  check("J4 sections: every row exactly once across the three (507 media + the worker + the writer)", (() => { const ids = [...withF.favourites, ...withF.important, ...withF.others].map((r) => r.id); return [ids.length, new Set(ids).size]; })(), [509, 509]);

  // J5 · the pickers' order
  const SM = [{ key: "wan", model: "alibaba/wan-3.0-prime/reference-to-video" }, { key: "seedance", model: "bytedance/seedance-2.5/reference-to-video" }];
  check("J5 favouritesFirst: the Studio's switch (Seedance ★ → first; none → as it was)", [cat.favouritesFirst(SM, ["bytedance/seedance-2.5/reference-to-video"], (m) => m.model).map((m) => m.key), cat.favouritesFirst(SM, null, (m) => m.model).map((m) => m.key), cat.favouritesFirst(SM, ["x", "alibaba/wan-3.0-prime/reference-to-video"], (m) => m.model).map((m) => m.key)], [["seedance", "wan"], ["wan", "seedance"], ["wan", "seedance"]]);
  check("J5 favouritesFirst: stable, in the order starred", cat.favouritesFirst(["a", "b", "c", "d"], ["d", "b"], (x) => x), ["d", "b", "a", "c"]);
  check("J5 pickerLead (New from a model): favourites, the important set, the curated — each once, catalog entries only", cat.pickerLead(CURATED, ENTRIES, ["kwaivgi/kling-v2.6-pro/avatar", "worker:qwen21-bfs", "alibaba/wan-3.0/image-to-video"]).slice(0, 12).map((e) => e.id), [
    "kwaivgi/kling-v2.6-pro/avatar", "alibaba/wan-3.0/image-to-video", "alibaba/wan-3.0-prime/reference-to-video", "bytedance/seedance-2.5/reference-to-video",
    "bytedance/seedance-2.5-flash/image-to-video", "google/nano-banana-2/edit-developer", "bytedance/seedream-v5.5/edit",
    "black-forest-labs/flux-2-pro/edit", "byteplus/video/upscaler", "alibaba/wan-3.0-prime/image-to-video", "alibaba/wan-3.0-prime/text-to-video", "alibaba/wan-3.0/reference-to-video",
  ]);
  // MS2 (2026-12-19; was "= the curated set's size (the important ones are curated)"): a curated model the provider withdrew
  // leaves curated.json in the daily sync, while important.json (edited by hand) may still name it — the lead is the union
  check("J5 pickerLead: the important set + the curated set, each once, when nothing is starred",
    cat.pickerLead(CURATED, ENTRIES, null).length, new Set([...cat.IMPORTANT_IDS.filter((id) => ENTRIES.some((e) => e.id === id)), ...CURATED.map((e) => e.id)]).size);
  const VIDS = [...CURATED, ...ENTRIES].filter((e, i, a) => e.kind === "video" && e.task !== "tools" && a.findIndex((x) => x.id === e.id) === i);
  const label = (n: string) => n.replace(/([A-Za-z0-9])-(?=\d|[A-Z])/g, "$1 ");
  const menu = cat.modelMenuOptions(VIDS, { favourites: ["kwaivgi/kling-v3.0-pro/image-to-video"], twins, label });
  check("J5 the Workflows model menu: ★ first, then the important set, then the rest (each with its group's words, a twin's line)", menu.slice(0, 4), [
    // the label is the editor's own (unchanged): a hyphen before a digit or a capital reads as a space
    { value: "kwaivgi/kling-v3.0-pro/image-to-video", label: "Kling v3.0 Pro Image-to Video", sub: "animate a picture", star: true, group: "Favourites" },
    { value: "alibaba/wan-3.0-prime/reference-to-video", label: "Wan 3.0 Prime Reference-to-video", sub: "make a new video from references", group: "Important" },
    { value: "bytedance/seedance-2.5/reference-to-video", label: "Seedance 2.5 Reference-to Video", sub: "make a new video from references", group: "Important" },
    { value: "bytedance/seedance-2.5-flash/image-to-video", label: "Seedance 2.5 Flash Image-to Video", sub: "animate a picture", group: "Important" },
  ]);
  check("J5 the menu: every model once, the same count as the list", [menu.length, new Set(menu.map((o) => o.value)).size], [VIDS.length, VIDS.length]);
  const menu0 = cat.modelMenuOptions(VIDS, { favourites: [], twins, label });
  check("J5 the menu without favourites: the important set leads, no ★", [menu0[0].value, menu0[1].value, menu0.some((o) => o.star), [...new Set(menu0.map((o) => o.group))]], ["alibaba/wan-3.0-prime/reference-to-video", "bytedance/seedance-2.5/reference-to-video", false, ["Important", "Others"]]);
  const lone = cat.modelMenuOptions([entryOf("elevenlabs/v3/text-to-speech"), entryOf("minimax/speech-2.6-hd")], { favourites: null, twins });
  check("J5 the menu: one group only → no group words; a model alone → no line", lone, [{ value: "elevenlabs/v3/text-to-speech", label: "ElevenLabs v3" }, { value: "minimax/speech-2.6-hd", label: entryOf("minimax/speech-2.6-hd").name }].map((o) => ({ ...o, label: entryOf(o.value).name })));

  // J6 · the server's store (src/lib/models/favourites.ts) on a fake database
  type Row = { user_id: string; model_id: string };
  const fakeDb = (rows: Row[], missing = false) => {
    const miss = { code: "PGRST205", message: "Could not find the table 'public.model_favourites' in the schema cache" };
    return {
      rows,
      list: async (u: string) => (missing ? { data: null, error: miss } : { data: rows.filter((r) => r.user_id === u).map((r) => ({ model_id: r.model_id })), error: null }),
      insert: async (u: string, m: string) => {
        if (missing) return { error: miss };
        if (!rows.some((r) => r.user_id === u && r.model_id === m)) rows.push({ user_id: u, model_id: m });
        return { error: null };
      },
      remove: async (u: string, m: string) => {
        if (missing) return { error: miss };
        const i = rows.findIndex((r) => r.user_id === u && r.model_id === m);
        if (i >= 0) rows.splice(i, 1);
        return { error: null };
      },
    };
  };
  const db = fakeDb([{ user_id: "u2", model_id: "openai/gpt-image-2-developer/edit" }]);
  check("J6 store: read (nothing starred) · star · star again (no-op) · star an app model · unstar · another user's untouched", [
    await fav.readFavourites(db, "u1"),
    await fav.addFavourite(db, "u1", "bytedance/seedance-2.5/reference-to-video"),
    await fav.addFavourite(db, "u1", "bytedance/seedance-2.5/reference-to-video"),
    await fav.addFavourite(db, "u1", "worker:qwen21-bfs"),
    await fav.removeFavourite(db, "u1", "bytedance/seedance-2.5/reference-to-video"),
    await fav.readFavourites(db, "u2"),
  ], [
    { available: true, ids: [] },
    { available: true, ids: ["bytedance/seedance-2.5/reference-to-video"] },
    { available: true, ids: ["bytedance/seedance-2.5/reference-to-video"] },
    { available: true, ids: ["bytedance/seedance-2.5/reference-to-video", "worker:qwen21-bfs"] },
    { available: true, ids: ["worker:qwen21-bfs"] },
    { available: true, ids: ["openai/gpt-image-2-developer/edit"] },
  ]);
  const gone = fakeDb([], true);
  check("J6 store: the table missing (phase-bj not applied) → not available on every call, never a throw", [await fav.readFavourites(gone, "u1"), await fav.addFavourite(gone, "u1", "x"), await fav.removeFavourite(gone, "u1", "x")], [{ available: false, ids: [] }, { available: false, ids: [] }, { available: false, ids: [] }]);
  const full = fakeDb(Array.from({ length: fav.FAV_MAX }, (_, i) => ({ user_id: "u1", model_id: `m/${i}` })));
  const refused = await fav.addFavourite(full, "u1", "one/more").then(() => null, (e: Error) => [e.constructor.name, e.message, (e as { status?: number }).status]);
  check("J6 store: past 100 → refused with the words (400), nothing written", [refused, full.rows.length], [["FavouritesRefusal", "Up to 100 favourites — remove one first.", 400], 100]);
  const broken = { list: async () => ({ data: null, error: { code: "XX000", message: "boom" } }), insert: async () => ({ error: null }), remove: async () => ({ error: null }) };
  check("J6 store: another database error is an error (the route's 500)", await fav.readFavourites(broken, "u1").then(() => "no throw", (e: Error) => e.message), "model favourites read: boom");
  // PV1 (2026-10-30): the route's `known` is the one catalog's (unified.ts getUnifiedEntry) — any chat model (llm:<id>), the
  // GPU worker (worker:<id>), a media model; the app's own list (appModels.ts) is gone
  check("J6 the id rule: a catalog id · a chat model (curated or not) · the GPU worker · unknown (of each) · not a string / blank / too long", [
    fav.favouriteIdRefusal("bytedance/seedance-2.5/reference-to-video", knownU), fav.favouriteIdRefusal("llm:google/gemini-3.8-flash", knownU),
    fav.favouriteIdRefusal("llm:aion-labs/aion-2.0", knownU), fav.favouriteIdRefusal("worker:qwen21-bfs", knownU), fav.favouriteIdRefusal("llm:nope/nope", knownU),
    fav.favouriteIdRefusal("gone/model", knownU), fav.favouriteIdRefusal(7, knownU), fav.favouriteIdRefusal("  ", knownU), fav.favouriteIdRefusal("x".repeat(201), knownU),
  ], [null, null, null, null, "No model `llm:nope/nope` — star one from the Playground.", "No model `gone/model` — star one from the Playground.", fav.FAV_WORDS.badBody, fav.FAV_WORDS.badBody, fav.FAV_WORDS.badBody]);
  check("J6 the words: not available yet (the ★'s soft failure)", [fav.FAV_WORDS.unavailable, cat.CAT_COPY.starOff], ["Favourites aren’t available yet", "Favourites aren’t available yet"]);

  // J7 · CatalogView: the favourites (PG1, 2026-11-29; repinned — the Important / Others sections and their grid / list /
  // phone renders went: the catalogue is Favourites · Featured · All families, by family; catalogSections stays the pickers')
  const counts = cat.filterCounts(ROWS2);
  const NOW = Date.parse("2026-11-29T12:00:00Z");
  const base = { total: ROWS2.length, rows: ROWS2, counts, filters: cat.NO_FILTERS, view: "families", phone: false, now: NOW, onIn: noop, onOut: noop, onUsed: noop, onClear: noop, onStar: noop };
  const heads = (html: string) => [...html.matchAll(/<div class="pg-sec" data-section="([a-z]+)"><span class="t">([^<]+)<\/span><span class="n">([\d,]+)<\/span>/g)].map((m) => [m[1], m[2], m[3]]);
  const FAMS2 = fam.groupFamilies(ROWS2);
  const nf = FAMS2.filter((f) => fam.isFeatured(f.family.key)).length;
  const withA = render("Catalog favourites A", el(CatalogView, { ...base, favourites: FAVS }));
  check("J7 A: the heads — Favourites 3 (an unknown id skipped) · Featured · All families", heads(withA), [["favourites", "Favourites", "3"], ["featured", "Featured", String(nf)], ["families", "All families", String(FAMS2.length - nf)]]);
  const favBlock = withA.split('data-block="favourites"')[1]?.split('data-block="featured"')[0] ?? "";
  check("J7 A: the favourites lead as version rows, in the order starred, their ★ pressed", [[...favBlock.matchAll(/<div class="pg-vrow" data-model="([^"]+)"/g)].map((m) => m[1]), count(favBlock, /class="pg-vstar on" aria-pressed="true" aria-label="Remove from favourites"/)], [["kwaivgi/kling-v3.0-pro/image-to-video", "bytedance/seedance-2.5/reference-to-video", "qwen21-bfs"], 3]);
  check("J7 A: the worker opens where it runs (the Studio); the writer's family holds its own page (PV1: /playground/llm/…)", [count(favBlock, 'href="/studio/image"') > 0, FAMS2.some((f) => f.llm && f.versions.some((r) => r.href === "/playground/llm/google/gemini-3.8-flash"))], [true, true]);
  check("J7 A: the meta counts the families' versions (a favourite also stays in its family)", text(withA).includes(`509 models · showing 509 in ${FAMS2.length} families`), true);
  const withB = render("Catalog favourites B", el(CatalogView, { ...base, view: "sections", favourites: FAVS }));
  check("J7 B: the favourites as cards (all shown), ★ pressed, then the sections", [count(withB.split('data-block="favourites"')[1]?.split('data-block="featured"')[0] ?? "", 'class="pg-card"'), count(withB, /class="pg-cstar on" aria-pressed="true"/) >= 3, heads(withB).map((h) => h[0])], [3, true, ["favourites", "featured", "families"]]);
  const audio = render("Catalog favourites, Audio in", el(CatalogView, { ...base, favourites: FAVS, filters: { ...cat.NO_FILTERS, ins: ["Audio"] } }));
  check("J7 filters across: Audio in → no favourite hears audio (no head); the families that keep one (the writer's among them)", [heads(audio).map((h) => h[0]).includes("favourites"), text(audio).includes("509 models · showing 11 in "), audio.includes('data-model="google/gemini-3.8-flash"') || /data-family="[^"]*"[^>]*>[\s\S]*?Gemini/.test(audio)], [false, true, true]);
  const nothing = render("Catalog favourites, no match", el(CatalogView, { ...base, favourites: FAVS, filters: { ...cat.NO_FILTERS, ins: ["Audio"], outs: ["Image"] } }));
  check("J7 filters: nothing anywhere → \"No model matches these filters.\", no heads", [text(nothing).includes("No model matches these filters."), heads(nothing).length], [true, 0]);
  const phoneF = render("Catalog favourites phone", el(CatalogView, { ...base, phone: true, favourites: FAVS }));
  check("J7 phone: the same heads, a ★ on each favourite row", [heads(phoneF).map((h) => h[0]), count(phoneF, /class="pg-vstar on"/)], [["favourites", "featured", "families"], 3]);
}

// ── K · PV1 (2026-10-30): the one-step definitions, the card ↔ the row, the try's run ───────────────────────────────────
{
  const one = await import("@/lib/workflows/oneStep");
  const { presetValuesFor } = await import("@/lib/workflows/presets");
  const { adoptRunRows } = await import("@/lib/jobs");
  const v0 = view.initialValues(WAN.fields);
  const refs = [`${S}/uploads/${USER}/clip.mp4`, `${S}/uploads/${USER}/face.jpg`];
  const vals = { ...v0, prompt: "Task: Reference @Video1.", refers: refs, resolution: "480p", duration: 5 };
  const wanDef = one.modelDefinition(WAN, { advanced: true });
  const visible = WAN.fields.filter((x) => !x.hidden).map((x) => x.name);
  check("K1 modelDefinition(Wan, advanced): every visible field an input (in order), one Model step on the model, the video out",
    [wanDef.name, wanDef.inputs.map((i) => i.key), wanDef.steps.map((s) => [s.key, s.kind, s.title, s.with.model, s.with.refers]), wanDef.outputs],
    [WAN.name, visible, [["run", "model", `Model · ${WAN.name}`, WAN.id, "$inputs.refers"]], [{ key: "video", from: "$steps.run.outputs.video" }]]);
  check("K1 refers ([{ url, type }] — itemObject) is a json input; the document slot a file; the switches booleans with their defaults",
    [wanDef.inputs.find((i) => i.key === "refers")?.type, wanDef.inputs.find((i) => i.key === "file")?.type, wanDef.inputs.find((i) => i.key === "audio")?.type, wanDef.inputs.find((i) => i.key === "audio")?.default],
    ["json", "file", "boolean", true]);
  const formInputs = view.inputsOf(WAN.fields, vals).inputs;
  const pv = presetValuesFor(wanDef, formInputs, { mode: "run" });
  check("K1 the form's inputs pass the run's value check as they are (refers keeps { url, type }; the defaults filled)",
    pv.ok && JSON.stringify(pv.values.refers) === JSON.stringify(formInputs.refers) && pv.values.prompt === vals.prompt && pv.values.resolution === "480p", true);
  const oldDef = { ...wanDef, inputs: wanDef.inputs.map((i) => (i.key === "refers" ? { ...i, type: "list" as const, item: "file" as const } : i)) };
  const old = presetValuesFor(oldDef, formInputs, { mode: "run" });
  check("K1 … the old input (a list of files) would strip refers to bare URLs — the model would refuse them", old.ok && JSON.stringify(old.values.refers) === JSON.stringify(refs), true);
  const nanoAdv = one.modelDefinition(NANO, { advanced: true }).inputs.map((i) => [i.key, i.advanced === true]);
  const nanoPlain = one.modelDefinition(NANO).inputs.map((i) => i.key);
  check("K1 advanced: the schema's advanced fields (Nano: top_p, temperature, seed) only with `advanced`, flagged so the Run sheet folds them",
    [nanoAdv.filter(([, a]) => a).map(([k]) => k), nanoPlain.some((k) => ["top_p", "temperature", "seed"].includes(k)), nanoAdv.length - nanoPlain.length], [["top_p", "temperature", "seed"], false, 3]);
  const omni = modelOf("bytedance/avatar-omni-human-v1.5");
  const omniDef = one.modelDefinition(omni, { advanced: true });
  check("K1 a sound slot (OmniHuman's audio_url) is a json input — the app sends a sound as a data: URI, a file input would refuse it",
    [omniDef.inputs.find((i) => i.key === "audio_url")?.type, presetValuesFor(omniDef, { image_url: `${S}/uploads/${USER}/face.jpg`, audio_url: "data:audio/mpeg;base64,AAAA" }, { mode: "run" }).ok], ["json", true]);
  check("K1 inputFromField: an image list keeps its files (a list of image, its max); a label cut at 80",
    [one.inputFromField({ name: "images", label: "Images", description: "", kind: "uploads", required: false, accept: "image", maxItems: 4 }),
      one.inputFromField({ name: "x", label: "L".repeat(90), description: "", kind: "text", required: true })?.label?.length],
    [{ key: "images", label: "Images", type: "list", item: "image", maxItems: 4 }, 80]);

  // the card ↔ the row (jobs.ts adoptRunRows)
  const RUN = "f1000000-0000-4000-8000-000000000001";
  const GEN = "f2000000-0000-4000-8000-000000000002";
  const card: Job = { id: RUN, seed: 0, prompt: "x", width: 0, height: 0, status: "generating", startedAt: 1000, mode: "model", model: WAN.id, params: { run: { model: WAN.id } }, kind: "video" };
  const row: Job = { id: GEN, dbId: GEN, seed: 0, prompt: "x", width: 0, height: 0, status: "generating", startedAt: 1200, mode: "model", model: WAN.id, params: { run: { model: WAN.id }, workflow: { runId: RUN, stepId: "s1", key: "run", attempt: 1 } }, kind: "video" };
  const other: Job = { ...row, id: "f3000000-0000-4000-8000-000000000003", dbId: "f3000000-0000-4000-8000-000000000003", params: { run: { model: WAN.id } } };
  const lone = [card, other];
  check("K2 adoptRunRows: the row named by the card's run takes its place — the card first, or the row first",
    [adoptRunRows([card, row]).map((j) => j.id), adoptRunRows([row, card]).map((j) => j.id)], [[GEN], [GEN]]);
  check("K2 adoptRunRows: a card no row names yet stays (the very list back); another row is never touched; a row's own id is never dropped",
    [adoptRunRows(lone) === lone, adoptRunRows([other, row]).length, adoptRunRows([{ ...card, dbId: RUN }, row]).length], [true, 2, 2]);
  const tc = pg.tryOf(card, "video");
  const tr = pg.tryOf(row, "video");
  check("K3 the try's run: the card's own id, the row's params.workflow.runId; a row no workflow made → none; /history/<run>",
    [tc.runId, tr.runId, pg.tryOf(other, "video").runId, pg.tryOfOutput({ id: GEN, url: `${S}/x.mp4`, video: true, createdAt: 1 }).runId, pg.runHistoryHref(RUN), pg.PG_COPY.openInHistory],
    [RUN, RUN, null, null, `/history/${RUN}`, "Open in History"]);
}

// ── K4 · PV1 step 4: the one catalogue ────────────────────────────────────────────────────────────────────────────────────
// VX2 (2026-12-17; repinned — was 883 rows · 507 media · Others 874 · curated media 100): the catalog leaves VEED's three
// models out (catalog.ts isRemovedModel; the frozen snapshot still holds them, as the live one does) → 880 · 504 · 871,
// and veed/lipsync left curated.json → the media curation is counted, not typed
{
  const uni = await import("@/lib/models/unified");
  const ALL = uni.listUnified({ all: true });
  const CUR = uni.listUnified();
  const UROWS = cat.catalogRows(ALL, { curatedOrder: CUR.map((e) => e.id) });
  const byKind = (k: string) => UROWS.filter((r) => r.kind === k).length;
  check("K4 rows over the one catalog: 880 — 504 media (Atlas Cloud) + 375 chat models (OpenRouter) + the worker (RunPod), each its provider",
    [UROWS.length, UROWS.filter((r) => r.provider === "atlas").length, UROWS.filter((r) => r.provider === "openrouter").length, UROWS.filter((r) => r.provider === "runpod").length, byKind("llm"), byKind("gpu"), new Set(UROWS.map((r) => r.id)).size],
    [880, 504, 375, 1, 375, 1, 880]);
  const NM = CUR.filter((e) => e.kind !== "llm" && e.kind !== "gpu").length;
  // MS2 (2026-12-19; was 99, typed): the media curation = curated.json's ids the (frozen) catalog lists — the daily sync
  // takes a withdrawn one out of curated.json
  const NCUR = Object.keys(curatedJson).filter((id) => ALL.some((e) => e.id === id && e.kind !== "llm" && e.kind !== "gpu")).length;
  check("K4 the curated order: the media curation (curated.json's, counted), then the seven chat models, then the worker; then the rest",
    // MU1: the chat rows counted from the curated list (the frozen LLM snapshot lacks one curated id — DeepSeek, 12-03)
    [NM, UROWS.slice(0, NM).every((r) => r.provider === "atlas"), UROWS.slice(NM, NM + CUR.filter((e) => e.kind === "llm").length).map((r) => r.id), UROWS[NM + CUR.filter((e) => e.kind === "llm").length].id, UROWS[NM + 1 + CUR.filter((e) => e.kind === "llm").length].provider],
    [NCUR, true, CUR.filter((e) => e.kind === "llm").map((e) => e.id), "worker:qwen21-bfs", "atlas"]);
  const aion = UROWS.find((r) => r.id === "llm:aion-labs/aion-2.0")!;
  // PC1 (2026-10-31; repinned — was "…, the text glyph (no picture)" with picture null): its developer's chat picture (part 2)
  check("K4 a text-only chat model's row: Text to text, per 1M in / out, its developer, its own page, its facts, PC1 its developer's chat picture",
    [aion.cap, cat.priceLine(aion.price), aion.developer, aion.href, aion.shownId, aion.llm, aion.picture, aion.external, aion.usedKey],
    [{ cap: "Text to text", ins: ["Text"], out: "Text" }, "$0.80 / 1M in · $1.60 / 1M out · your key", "AionLabs", "/playground/llm/aion-labs/aion-2.0", "aion-labs/aion-2.0", { context: 131072, json: true, free: false, inPerM: 0.8, outPerM: 1.6 }, "/models/aionlabs__chat.webp", false, "aion-labs/aion-2.0"]);
  const vis = UROWS.find((r) => r.id === "llm:anthropic/claude-sonnet-5.5")!;
  check("K4 a picture-reading one: \"Text and pictures to text\" (the plan's words)", [vis.cap.cap, vis.cap.ins], ["Text and pictures to text", ["Text", "Image"]]);
  const freeRow = UROWS.find((r) => r.llm?.free)!;
  check("K4 a free one: \"free · your key\" (no number)", [freeRow.price.main, freeRow.price.unit], ["", "free · your key"]);
  check("K4 display ids and hrefs: a chat model's bare id, /playground/llm/<id> (each part encoded); the worker's bare id",
    [cat.displayIdOf({ id: "llm:google/gemini-3.8-flash", vendor: "Google" }), cat.modelHref({ id: "llm:google/gemini-3.8-flash", vendor: "Google" }), cat.llmHref("x-ai/grok:free"), cat.displayIdOf({ id: "worker:qwen21-bfs", vendor: "" })],
    ["google/gemini-3.8-flash", "/playground/llm/google/gemini-3.8-flash", "/playground/llm/x-ai/grok%3Afree", "qwen21-bfs"]);
  const n = (f: Partial<typeof cat.NO_FILTERS>) => UROWS.filter((r) => cat.matchesFilters(r, { ...cat.NO_FILTERS, ...f })).length;
  check("K4 filters: a provider (none = every one) · two · JSON answers · Free · JSON + Free · Text out",
    [n({}), n({ providers: ["openrouter"] }), n({ providers: ["runpod"] }), n({ providers: ["atlas", "runpod"] }), n({ json: true }), n({ free: true }), n({ json: true, free: true }) <= 19, n({ outs: ["Text"] })],
    [880, 375, 1, 505, 330, 19, true, 378]);
  const q = (s: string, more: Partial<typeof cat.NO_FILTERS> = {}) => UROWS.filter((r) => cat.matchesFilters(r, { ...cat.NO_FILTERS, ...more, q: s }));
  check("K4 search: every word in the name / id / developer / what it does — any case; with a provider",
    [q("gemini flash").some((r) => r.id === "llm:google/gemini-3.8-flash"), q("GEMINI FLASH").length === q("gemini flash").length, q("qwen").some((r) => r.id === "worker:qwen21-bfs"), q("qwen", { providers: ["runpod"] }).map((r) => r.id), q("zzz-none").length],
    [true, true, true, ["worker:qwen21-bfs"], 0]);
  const counts = cat.filterCounts(UROWS);
  check("K4 the counts over the one catalog: + the providers, Text out, JSON answers, Free", counts,
    { ins: { Text: 565, Image: 493, Video: 144, Audio: 38 }, outs: { Image: 174, Video: 275, Audio: 33, Text: 378 }, providers: { atlas: 504, openrouter: 375, runpod: 1 }, json: 330, free: 19 });

  const secs = cat.catalogSections(UROWS, { favourites: null });
  check("K4 sections: the important nine (the worker and the writer among them), Others the other 871", [secs.important.length, secs.important.some((r) => r.id === "worker:qwen21-bfs"), secs.important.some((r) => r.id === "llm:google/gemini-3.8-flash"), secs.others.length], [9, true, true, 871]);
  // PG1 (2026-11-29; repinned — the Others fold, its search box, the tiles and the list went: the search sits on the title
  // row beside the view switch, the families of the 883 rows — the chat models by maker, newest release first)
  const UF = fam.groupFamilies(UROWS);
  const ub = {
    total: UROWS.length, rows: UROWS, counts, filters: cat.NO_FILTERS, view: "families", phone: false, now: Date.parse("2026-11-29T12:00:00Z"), onIn: noop, onOut: noop, onUsed: noop, onClear: noop,
    onProvider: noop, onJson: noop, onFree: noop, onQuery: noop,
  };
  const g = render("Catalog one catalog", el(CatalogView, ub));
  const rail = g.split('<aside class="pg-filters"')[1]?.split("</aside>")[0] ?? "";
  check("K4 the rail: the Provider group — one row per provider with its count (data-provider, \"Served by …\")",
    [...rail.matchAll(/data-provider="([a-z]+)" title="Served by ([^"]+)"[^>]*>(?:<[^>]+>)*?<span class="nm">([^<]+)<\/span><span class="n">(\d+)<\/span>/g)].map((m) => [m[1], m[2], m[3], m[4]]),
    [["atlas", "Atlas Cloud", "Atlas Cloud", "504"], ["openrouter", "OpenRouter", "OpenRouter", "375"], ["runpod", "RunPod", "RunPod", "1"]]);
  check("K4 the rail: \"Language models\" — JSON answers 330 · Free 19 (shown while a chat model is in play)", [text(rail).includes("Language modelsJSON answers330Free19"), text(rail).includes("Provider")], [true, true]);
  const atlasOnly = render("Catalog one catalog, Atlas Cloud only", el(CatalogView, { ...ub, filters: { ...cat.NO_FILTERS, providers: ["atlas"] } }));
  check("K4 the rail: the Provider filter on Atlas Cloud alone → \"Language models\" hides; the meta counts what shows; no chat family", [text(atlasOnly).includes("Language models"), text(atlasOnly).includes("880 models · showing 504 in "), count(atlasOnly, 'data-provider="openrouter" title="Served by OpenRouter">OpenRouter</span>')], [false, true, 0]);
  check("PG1 K4 the title row: the switch, then the search box (desktop) — \"Search models\"", [
    /<span class="sp"><\/span><a class="pg-qbtn pg-runsl" href="\/playground\/runs">Your runs<\/a><div class="hl-segc pg-vsw" role="group" aria-label="View">[\s\S]*?<\/div><label class="pg-search"><svg[^>]*><path[^>]*><\/path><\/svg><input type="search" placeholder="Search models" title="Name, id or developer" aria-label="Search models"[^>]*value=""\/><\/label><\/div>/.test(g),
    count(g, '<input type="search"'),
  ], [true, 1]);
  check("PG1 K4 the families: the media ones, then the chat makers by their newest release (newest first), each version a chat model's", [
    UF.length, UF.filter((f) => f.llm).every((f, i, l) => i === 0 || l[i - 1].newest >= f.newest), UF.filter((f) => f.llm).every((f) => f.versions.every((r) => r.kind === "llm")),
    UF.findIndex((f) => f.llm) > UF.findIndex((f) => f.family.key === "face-swap"), UF.filter((f) => f.llm).reduce((n, f) => n + f.versions.length, 0),
  ], [UF.length, true, true, true, 375]);
  const gem = UROWS.find((r) => r.id === "llm:google/gemini-3.8-flash")!;
  check("PG1 K4 a chat model's date: \"Released\" + OpenRouter's created day (YYYY-MM-DD); every chat row dated, the worker not", [gem.date?.word, /^\d{4}-\d{2}-\d{2}$/.test(gem.date?.ymd ?? ""), UROWS.filter((r) => r.kind === "llm").every((r) => r.date?.word === "Released"), UROWS.find((r) => r.kind === "gpu")?.date], ["Released", true, true, null]);
  const openAll = render("Catalog one catalog, all open", el(CatalogView, { ...ub, initialOpen: UF.map((f) => f.family.key) }));
  check("K4 a quiet badge per version row, beside the price (the provider's short name, its title); the badges say who", [
    count(openAll, 'class="pg-vrow"') === count(openAll, /<span class="pp"><span class="pg-price">(?:(?!<\/span><span class="pg-prov").)*<\/span><span class="pg-prov" data-provider="(atlas|openrouter|runpod)" title="Served by [^"]+">(Atlas|OpenRouter|RunPod)<\/span>/g),
    count(openAll, 'data-provider="runpod" title="Served by RunPod">RunPod'), count(openAll, 'data-provider="openrouter" title="Served by OpenRouter">OpenRouter') > 0,
  ], [true, 1, true]);
  const searched = render("Catalog one catalog, searched", el(CatalogView, { ...ub, filters: { ...cat.NO_FILTERS, q: "claude" } }));
  const claude = UF.find((f) => f.family.name === "Claude")!;
  check("PG1 K4 a family's name searched: that family alone, closed, every version kept (\"N versions\"); the box keeps the word", [
    count(searched, 'value="claude"'), count(searched, 'class="pg-fhead"'), count(searched, /class="pg-fhead" aria-expanded="false"/), text(searched).includes(`${claude.family.maker} · ${claude.versions.length} versions`), text(searched).includes(`880 models · showing ${claude.versions.length} in 1 family`),
  ], [1, 1, 1, true, true]);
  const sonnet = render("Catalog one catalog, searched a version", el(CatalogView, { ...ub, filters: { ...cat.NO_FILTERS, q: "sonnet" } }));
  check("PG1 K4 a version's word searched: its families opened on the matching versions alone", [
    count(sonnet, 'class="pg-vrow"') === q("sonnet").length, q("sonnet").length > 0, count(sonnet, /class="pg-fhead" aria-expanded="true"/) === count(sonnet, 'class="pg-fhead"'), text(sonnet).includes(`880 models · showing ${q("sonnet").length} in `),
  ], [true, true, true, true]);
  const nothingQ = render("Catalog one catalog, no match", el(CatalogView, { ...ub, filters: { ...cat.NO_FILTERS, q: "zzz-none" } }));
  check("K4 a word that matches nothing: the box stays (the word can be taken back), no family, Clear", [count(nothingQ, 'class="pg-search"'), count(nothingQ, 'class="pg-fhead"'), count(nothingQ, 'class="pg-qbtn"')], [1, 0, 1]);
  const ph = render("Catalog one catalog phone", el(CatalogView, { ...ub, phone: true }));
  check("K4 phone: the toggles row adds the providers and the language models' two; PG1 the search + the switch under the meta",
    [count(ph, /<button type="button" aria-pressed="false" data-provider="(atlas|openrouter|runpod)">/), text(ph).includes("ProviderAtlas Cloud504OpenRouter375RunPod1Language modelsJSON answers330Free19"), /<div class="pg-ptools"><label class="pg-search">[\s\S]*?<\/label><a class="pg-qbtn pg-runsl" href="\/playground\/runs">Your runs<\/a><div class="hl-segc pg-vsw s36"/.test(ph)], [3, true, true]);
  check("K4 the copy (PV1)", [cat.CAT_COPY.provider, cat.CAT_COPY.providerTitle("OpenRouter"), cat.CAT_COPY.llms, cat.CAT_COPY.json, cat.CAT_COPY.free, cat.CAT_COPY.search, cat.CAT_COPY.searchHint],
    ["Provider", "Served by OpenRouter", "Language models", "JSON answers", "Free", "Search models", "Name, id or developer"]);
}

// ── K5 · PV1 step 5: the LLM page ─────────────────────────────────────────────────────────────────────────────────────
{
  const { llmShapeFor, LLM_INPUTS } = await import("@/lib/workflows/nodes/llm");
  const lv = await import("@/components/playground/llmPageView");
  const uni = await import("@/lib/models/unified");
  const one = await import("@/lib/workflows/oneStep");
  const { presetValuesFor } = await import("@/lib/workflows/presets");
  const { estimateLlmCall } = await import("@/lib/workflows/llmEstimate");
  const { AppRouterContext } = await import("next/dist/shared/lib/app-router-context.shared-runtime");
  const LlmPageMod = await import("@/components/playground/LlmModelPage");
  const LlmModelPage = comp(LlmPageMod);
  const TextStage = named(LlmPageMod, "TextStage");
  const TextTryTile = named(LlmPageMod, "TextTryTile");
  // the routes' listing draws the shape's ports less the hidden ones (handlers.ts shapedNode → portView)
  const portsOf = (model: string) => llmShapeFor({ model }).inputs.filter((f) => !f.hidden) as unknown as Record<string, unknown>[];
  const GEM = uni.getUnifiedEntry("llm:google/gemini-3.8-flash") as import("@/lib/models/types").LlmEntry;
  const AION = uni.getUnifiedEntry("llm:aion-labs/aion-2.0") as import("@/lib/models/types").LlmEntry;
  const gemF = lv.llmPageFields(portsOf(GEM.modelId));
  const aionF = lv.llmPageFields(portsOf(AION.modelId));
  check("K5 llmPageFields (Gemini 3.8 Flash — reads pictures, watches video, hears audio, answers to a schema): the node's ports less model / parts / vars / usdOnRow, in order",
    gemF.map((f) => f.name), ["system", "user", "images", "video", "audio", "maxSeconds", "temperature", "max_tokens", "seed", "reasoning", "response_format"]);
  check("K5 … every port of the node is a page field or one the page hides (nothing lost)",
    LLM_INPUTS.filter((f) => f.name !== "*").map((f) => f.name).filter((n) => !gemF.some((f) => f.name === n) && !lv.LLM_PAGE_HIDDEN.includes(n)), []);
  check("K5 llmPageFields (Aion 2.0 — text only, answers to a schema): no pictures / clip / sound, no clip cap",
    aionF.map((f) => f.name), ["system", "user", "temperature", "max_tokens", "seed", "reasoning", "response_format"]);
  check("K5 the fields are plain FieldSpecs (no widget, no dependsOn); user required, the pictures ≤ 10",
    [gemF.some((f) => "widget" in f || "dependsOn" in f), gemF.find((f) => f.name === "user")?.required, gemF.find((f) => f.name === "images")?.maxItems], [false, true, 10]);
  const v0 = view.initialValues(gemF);
  const panel = pg.panelOf({ fields: gemF }, v0);
  check("K5 panelOf on the page's fields: user = the Prompt slot, pictures / clip / sound the media groups, System the first Settings row, the Seed slot",
    [panel.prompt?.name, panel.media.map((g) => [g.field.name, g.label, g.kind, g.many]), panel.settings.map((r) => [r.field.name, r.control]), panel.seed?.name],
    ["user", [["images", "Pictures", "image", true], ["video", "Clip", "video", false], ["audio", "Audio", "audio", false]], [["system", "text"], ["response_format", "json"], ["maxSeconds", "number"], ["temperature", "number"], ["max_tokens", "number"], ["reasoning", "seg"]], "seed"]);
  const aionPanel = pg.panelOf({ fields: aionF }, view.initialValues(aionF));
  check("K5 panelOf on a text-only one: no media groups", [aionPanel.prompt?.name, aionPanel.media.length], ["user", 0]);
  // DR1 (2026-12-02): a schema range is a slider + its number box, never a bare box (MAGI 2's Duration 4–30 was one)
  const rangeSchema = (duration: Record<string, unknown>) => ({ components: { schemas: { Input: { type: "object", properties: { duration } } } }, paths: {} });
  const magiF = normalizeSchema({ id: "sand-ai/magi-2/reference-to-video", kind: "video" }, rangeSchema({ type: "integer", default: 5, minimum: 4, maximum: 30, step: 1, "x-ui-component": "slider" })).fields.find((f) => f.name === "duration")!;
  const vegaF = normalizeSchema({ id: "tencent/vega-video-1.0-pro/image-to-video", kind: "video" }, rangeSchema({ type: "integer", default: 5, step: 1, "x-ui-component": "slider", oneOf: [{ const: -1 }, { minimum: 4, maximum: 15 }] })).fields.find((f) => f.name === "duration")!;
  const grokF = normalizeSchema({ id: "xai/grok-imagine-video/image-to-video", kind: "video" }, rangeSchema({ type: "integer", default: 8, minimum: 1, maximum: 15 })).fields.find((f) => f.name === "duration")!;
  check("DR1 a range's schema: MAGI 2 4–30 · Tencent's oneOf range 4–15 · a plain min / max (Grok) — all sliders",
    [magiF, vegaF, grokF].map((f) => [f.kind, f.min, f.max]), [["slider", 4, 30], ["slider", 4, 15], ["slider", 1, 15]]);
  check("DR1 panelOf: a range row is \"range\"; a slider with an enum stays a menu / segment",
    [pg.panelOf({ kind: "video", fields: [magiF] }, {}).settings[0].control, pg.panelOf({ kind: "video", fields: [{ ...magiF, options: [{ value: 5, label: "5" }, { value: 10, label: "10" }] }] }, {}).settings[0].control], ["range", "seg"]);
  check("DR1 rangeValue: snapped to the step, clamped, the fallback for text",
    [pg.rangeValue(magiF, 40, 5), pg.rangeValue(magiF, "2", 5), pg.rangeValue(magiF, "7.6", 5), pg.rangeValue(magiF, "abc", 5), pg.rangeValue({ min: 0, max: 1, step: 0.05 }, 0.333, 0)], [30, 4, 8, 5, 0.35]);
  const vals = { ...v0, system: "Be brief.", user: "x".repeat(400), images: [`${S}/uploads/${USER}/a.jpg`, `${S}/uploads/${USER}/b.jpg`], max_tokens: "200" };
  const want = estimateLlmCall(GEM, { promptChars: 409, images: 2, maxTokens: 200 }).usd;
  check("K5 llmEstimateLine: the node's rule on the form's values — \"≈ $… a call · on your OpenRouter key\"; a free model \"free · on your OpenRouter key\"",
    [lv.llmEstimateLine(GEM, vals), lv.llmEstimateUsd(GEM, vals) === want, lv.llmEstimateLine({ ...GEM, free: true }, vals)],
    [`≈ ${view.fmtCost(want)} a call · on your OpenRouter key`, true, "free · on your OpenRouter key"]);
  check("K5 llmBlockedReasons: Fill in · Uploading · No OpenRouter key saved (null = not known, not blocked)",
    [lv.llmBlockedReasons({ missing: ["User"], uploading: true, keySaved: false }), lv.llmBlockedReasons({ missing: [], keySaved: null })],
    [["Fill in User", "Uploading · Run once it’s up", "No OpenRouter key saved · add one in Settings › Keys"], []]);
  // the one-step definition (oneStep.ts llmDefinition) and the form's inputs through the run's value check
  const def = one.llmDefinition(GEM, gemF);
  check("K5 llmDefinition: the model's name, every page field an input, one LLM step on the model (each field by reference), text + json out",
    [def.name, def.inputs.map((i) => i.key), def.steps.map((s) => [s.key, s.kind, s.title, s.with.model, s.with.user, s.with.images]), def.outputs],
    ["Gemini 3.8 Flash", gemF.map((f) => f.name), [["run", "llm", "LLM · Gemini 3.8 Flash", "google/gemini-3.8-flash", "$inputs.user", "$inputs.images"]], [{ key: "text", from: "$steps.run.outputs.text" }, { key: "json", from: "$steps.run.outputs.json" }]]);
  const form = view.inputsOf(gemF, { ...vals, response_format: '{"type":"json_schema","json_schema":{"name":"x","schema":{"type":"object"}}}' }).inputs;
  const pv = presetValuesFor(def, form, { mode: "run" });
  check("K5 the form's inputs pass the run's value check (the pictures as files, the schema as JSON, the defaults filled)",
    pv.ok && JSON.stringify(pv.values.images) === JSON.stringify(vals.images) && (pv.values.response_format as { type?: string }).type === "json_schema" && pv.values.temperature === 0.7 && pv.values.max_tokens === 200, true);
  check("K5 the sound slot is json (the app sends no sound file — the node takes one of your files or a clip's sound)", def.inputs.find((i) => i.key === "audio")?.type, "json");

  // a run as a try, the stage, the facts
  const RID = "f4000000-0000-4000-8000-000000000004";
  const run = { id: RID, status: "done", created_at: "2026-10-30T10:00:00Z", finished_at: "2026-10-30T10:00:04Z", inputs: { user: "hi", images: [`${S}/uploads/${USER}/a.jpg`] }, error: null, params: { source: "playground", model: GEM.modelId, provider: "openrouter" } };
  const step = {
    run_id: RID, key: "run", status: "done", usd: 0.0042, error: null, finished_at: "2026-10-30T10:00:04Z",
    outputs: { text: "{\"ok\":true}", json: { ok: true }, tokens: { in: 1210, out: 14 }, request: { model: GEM.modelId, messages: [{ role: "user", content: "hi" }] }, response: { content: "{\"ok\":true}", finish_reason: "stop", model: GEM.modelId, usage: { prompt_tokens: 1210, completion_tokens: 14, cost: 0.0042 } } },
  };
  const t = lv.llmTryOf(run, step);
  check("K5 llmTryOf: a done run — text, the parsed JSON, the tokens, the step's cost, the finish; its run id; a picture it read as the preview",
    [t.key, t.kind, t.state, t.text, t.json, t.tokens, t.usd, t.finish, t.runId, t.preview, t.error], [RID, "text", "done", "{\"ok\":true}", { ok: true }, { in: 1210, out: 14 }, 0.0042, "stop", RID, `${S}/uploads/${USER}/a.jpg`, null]);
  const tr = lv.llmTryOf({ ...run, status: "running", finished_at: null }, null);
  const tf = lv.llmTryOf({ ...run, status: "failed" }, { ...step, status: "failed", error: "No OpenRouter key on this account — add one in Settings › Keys.", outputs: null });
  check("K5 llmTryOf: running (no text yet) · failed (the step's words)", [tr.state, tr.text, tf.state, tf.error], ["running", null, "failed", "No OpenRouter key on this account — add one in Settings › Keys."]);
  check("K5 textFacts: callView's line (finish · tokens · cost); nothing before an answer", [lv.textFacts(step), lv.textFacts(null)], ["finish stop · 1210 → 14 tokens · $0.0042", ""]);
  check("K5 stageText: the parsed JSON pretty (mono), else the text as it came", [lv.stageText(t), lv.stageText({ text: "Hello\nthere", json: null })], [{ body: "{\n  \"ok\": true\n}", mono: true }, { body: "Hello\nthere", mono: false }]);
  const st = render("TextStage done", el(TextStage, { t, facts: lv.textFacts(step), copied: false, onCopy: noop }));
  check("K5 TextStage: the answer in a mono pre, the facts line, Copy", [count(st, '<pre class="mono">'), text(st).includes("finish stop · 1210 → 14 tokens · $0.0042"), text(st).includes("Copy")], [1, true, true]);
  const plain = render("TextStage text", el(TextStage, { t: { ...t, json: null, text: "Two lines\nof text" }, facts: "", copied: true, onCopy: noop }));
  check("K5 TextStage: a plain answer in a pre (pre-wrap — its own lines), \"Copied\"", [count(plain, "<pre>Two lines\nof text</pre>"), text(plain).includes("Copied")], [1, true]);
  check("K5 TextStage: running → \"Writing\"; failed → its words; none → \"Nothing yet\"", [
    text(render("TextStage running", el(TextStage, { t: tr, facts: "", copied: false, onCopy: noop }))),
    text(render("TextStage failed", el(TextStage, { t: tf, facts: "", copied: false, onCopy: noop }))).startsWith("Failed"),
    text(render("TextStage none", el(TextStage, { t: null, facts: "", copied: false, onCopy: noop }))),
  ], ["Writing", true, "Nothing yetWrite the prompt and press Run."]);
  const tile = render("TextTryTile", el(TextTryTile, { t, on: true, onPick: noop }));
  check("K5 TextTryTile: a text tile (pressed), the answer's start in mono, the picture it read dim behind", [count(tile, /class="pg-try text done on" aria-label="Open [0-9a-f]{4}" aria-pressed="true"/), count(tile, 'class="tx mono"'), count(tile, 'class="pg-tm pv"')], [1, 1, 1]);
  // the page itself (its first paint: the fields are read in an effect)
  const router = { push: noop, replace: noop, refresh: noop, back: noop, forward: noop, prefetch: noop } as never;
  const page = render("LlmModelPage", h(AppRouterContext.Provider, { value: router }, el(LlmModelPage, { entry: GEM })));
  check("K5 LlmModelPage: the crumb (Models › Google › Gemini 3.8 Flash ★ › the id) with the OpenRouter chip; no Use in a workflow; nothing yet",
    [text(page.split('class="pg-crumb"')[1]?.split("</div>")[0] ?? "").replace(/\s+/g, " ").includes("ModelsGoogleGemini 3.8 Flashgoogle/gemini-3.8-flashOpenRouter"),
      count(page, '<span class="pg-cprov" data-provider="openrouter" title="Served by OpenRouter">OpenRouter</span>'), text(page).includes("Use in a workflow"), text(page).includes("Nothing yet")],
    [true, 1, false, true]);
  check("K5 LlmModelPage: the run is blocked while the inputs are read (aria-disabled), the price line under the stage",
    [count(page, /class="run" aria-disabled="true" title="Reading the model’s inputs"/), text(page).includes("$0.75/ 1M in · $3.75 / 1M out · your key") || text(page).includes("$0.75 / 1M in · $3.75 / 1M out · your key")], [1, true]);
}

// ── PC · PC1 (2026-10-31): the cards' pictures — input → output; part 2 the logos (docs/MODELS.md "The cards' pictures") ─
{
  const uni = await import("@/lib/models/unified");
  const mp = await import("@/components/playground/modelPictures");
  const { BRAND } = await import("@/lib/brand");
  const sharp = (await import("sharp")).default;
  // decision 3: the 17 family slugs — the catalog's 15 media families + the chat models + the face swap (2026-11-27: + audio-to-audio,
  // the first voice-to-voice model, Kling v4.0 custom voice)
  const FAMILIES = [
    "audio-to-audio", "audio-to-text", "audio-to-video", "chat", "face-swap", "image-to-3d", "image-to-image", "image-to-video", "reference-to-video",
    "text-to-3d", "text-to-audio", "text-to-image", "text-to-video", "upscale-image", "upscale-video", "video-to-text", "video-to-video",
  ];
  type FamRow = Parameters<typeof cat.familySlugOf>[0];
  const capRow = (cap: string, kind: FamRow["kind"] = "image"): FamRow => ({ kind, cap: { cap, ins: [], out: "Image" } });
  check("PC1 familySlugOf: the capability's words lower-cased, spaces → -; a chat model → chat, the GPU worker → face-swap (decision 3)", [
    cat.familySlugOf(capRow("Text to image")), cat.familySlugOf(capRow("Image to 3D")), cat.familySlugOf(capRow("Upscale video", "video")),
    cat.familySlugOf(capRow("Text and pictures to text", "llm")), cat.familySlugOf(capRow("Face swap", "gpu")),
  ], ["text-to-image", "image-to-3d", "upscale-video", "chat", "face-swap"]);
  check("PC1 modelSlugOf: lower case, every character outside [a-z0-9.] → -, the runs collapsed, the ends trimmed (decision 3)", [
    cat.modelSlugOf("alibaba/wan-3.0-prime/reference-to-video"), cat.modelSlugOf("llm:google/gemini-3.8-flash"), cat.modelSlugOf("worker:qwen21-bfs"),
    cat.modelSlugOf("/X-AI/Grok:free--v2_/"),
  ], ["alibaba-wan-3.0-prime-reference-to-video", "llm-google-gemini-3.8-flash", "worker-qwen21-bfs", "x-ai-grok-free-v2"]);

  // part 2 (BRIEF-2.md): the developer's slug — the words, then the aliases (one maker named several ways → its canonical slug)
  const ALIASES: [string, string][] = [
    ["ByteDance", "bytedance"], ["ByteDance Seed", "bytedance"], ["BytePlus", "bytedance"], ["Mistral", "mistral"], ["Mistralai", "mistral"],
    ["xAI", "xai"], ["SpaceXAI", "xai"], ["x-ai", "xai"], ["MoonshotAI", "moonshot"], ["Z.ai", "zai"], ["z-ai", "zai"], ["Arcee AI", "arcee"],
    ["LiquidAI", "liquid"], ["Rekaai", "reka"], ["kwaivgi", "kling"], ["Kuaishou", "kling"], ["LTX", "lightricks"], ["ltx-2.3-quality", "lightricks"],
    ["meshy-v7", "meshy"], ["tripo-h3.1", "tripo"], ["krea-2-turbo", "krea"], ["qwen-image-3.0", "qwen"], ["qwen-image-3.0-pro", "qwen"],
    ["hidream-o1-1.5", "hidream"], ["NousResearch", "nous"], ["inclusionAI", "inclusionai"], ["Sync.so", "sync"], ["Black Forest Labs", "black-forest-labs"],
    ["Dots Studio", "dots-studio"], ["OpenAI", "openai"], ["Qwen", "qwen"], ["TheDrummer", "thedrummer"], ["Inference.net", "inference-net"], ["  Thinking  Machines ", "thinking-machines"],
  ];
  check("PC1 developerSlugOf: lower case, every run outside [a-z0-9] → -, trimmed, then the aliases (BRIEF-2's table)", ALIASES.map(([w]) => [w, cat.developerSlugOf(w)]), ALIASES);
  check("PC1 developerSlugOf: the brand's own name (the provider's own models, shown as the app's) → ascensus-lab; the golden runs on the default brand", [
    BRAND.name, cat.developerSlugOf(BRAND.name), cat.developerSlugOf("Ascensus Lab"), cat.developerOf(entryOf("atlascloud/image-upscaler")),
  ], ["Realstagram", "ascensus-lab", "ascensus-lab", "Realstagram"]);
  const U = (id: string) => uni.getUnifiedEntry(id)!;
  const WAN_ID = "alibaba/wan-3.0-prime/reference-to-video";
  const WAN_E = entryOf(WAN_ID);
  const gem = cat.rowOf(U("llm:google/gemini-3.8-flash"));
  check("PC1 isWanId (on the id the product shows): alibaba/wan-… and the provider's own wan-… (\"<brand>/wan-…\"); not HappyHorse, not another own model, not the catalog's own spelling", [
    cat.isWanId("alibaba/wan-3.0-prime/reference-to-video"), cat.isWanId(cat.displayIdOf({ id: "atlascloud/wan-2.2/image-to-video", vendor: "" })), cat.isWanId("realstagram/wan-2.2-turbo/image-to-video"),
    cat.isWanId("alibaba/happyhorse-1.0/image-to-video"), cat.isWanId("realstagram/image-upscaler"), cat.isWanId("atlascloud/wan-2.2/image-to-video"), cat.isWanId("wan-video/x"),
  ], [true, true, true, false, false, false, false]);
  check("PC1 vendorFamilySlugOf: \"<developer>__<family>\" (two underscores — a model slug never has one); a Wan model's developer slug is wan (its developer word stays Alibaba / the brand)", [
    cat.vendorFamilySlugOf(cat.rowOf(U(WAN_ID))), cat.vendorFamilySlugOf(cat.rowOf(U("atlascloud/wan-2.2/image-to-video"))), [cat.rowOf(U(WAN_ID)).developer, cat.rowOf(U("atlascloud/wan-2.2/image-to-video")).developer],
    cat.vendorFamilySlugOf(cat.rowOf(U("alibaba/happyhorse-1.0/image-to-video"))), cat.vendorFamilySlugOf(gem), cat.vendorFamilySlugOf(cat.rowOf(U("worker:qwen21-bfs"))),
    cat.vendorFamilySlugOf(cat.rowOf(U("atlascloud/image-upscaler"))), cat.vendorFamilySlugOf(cat.rowOf(U("byteplus/video/upscaler"))), cat.vendorFamilySlugOf(cat.rowOf(U("kwaivgi/kling-v3.0-pro/image-to-video"))),
  ], ["wan__reference-to-video", "wan__image-to-video", ["Alibaba", "Realstagram"], "alibaba__image-to-video", "google__chat", "qwen__face-swap", "ascensus-lab__upscale-image", "bytedance__upscale-video", "kling__image-to-video"]);

  // the rule's order (decision 1 + part 2), on any set of files
  const STILL = { url: `${S}/generations/${USER}/abc/output_0.mp4`, video: true };
  const setOf = (...slugs: string[]) => (slug: string) => slugs.includes(slug);
  const wanWith = (has: (slug: string) => boolean, stills = new Map([[WAN_ID, STILL]])) => {
    const r = cat.mediaRowOf(WAN_E, { stills, hasPicture: has });
    return [r.picture, r.designed, r.own, r.video];
  };
  check("PC1 the rule's order (Wan 3.0 Prime with the account's still and a cover): its own file → its developer × family file → its family's → the still → the cover; another developer's or family's file is not its", [
    wanWith(setOf("alibaba-wan-3.0-prime-reference-to-video", "wan__reference-to-video", "reference-to-video")), wanWith(setOf("wan__reference-to-video", "reference-to-video")),
    wanWith(setOf("reference-to-video", "alibaba__reference-to-video", "wan__image-to-video")), wanWith(setOf("alibaba__reference-to-video", "image-to-video")), wanWith(setOf(), new Map()),
  ], [
    ["/models/alibaba-wan-3.0-prime-reference-to-video.webp", true, false, false], ["/models/wan__reference-to-video.webp", true, false, false],
    ["/models/reference-to-video.webp", true, false, false], [STILL.url, false, true, true], [WAN_E.coverUrl, false, false, false],
  ]);
  check("PC1 pictureOf: the model's file → the developer × family file → the family's → null (the chain); the default `has` = the manifest", [
    cat.pictureOf(gem, setOf("llm-google-gemini-3.8-flash", "google__chat", "chat")), cat.pictureOf(gem, setOf("google__chat", "chat")), cat.pictureOf(gem, setOf("openai__chat", "chat")), cat.pictureOf(gem, setOf()),
    cat.pictureOf(gem), cat.pictureOf({ id: WAN_ID, shownId: WAN_ID, kind: "video", cap: cat.capabilityOf(WAN_E), developer: cat.developerOf(WAN_E) }),
    [cat.hasModelPicture("chat"), cat.hasModelPicture("google__chat"), cat.hasModelPicture("llm-google-gemini-3.8-flash")],
  ], ["/models/llm-google-gemini-3.8-flash.webp", "/models/google__chat.webp", "/models/chat.webp", null, "/models/google__chat.webp", "/models/wan__reference-to-video.webp", [true, true, false]]);
  const SWAP = { url: `${S}/characters/${USER}/c1/images/s1/output_0.png`, video: false };
  const noFile = (id: string, stills?: ReadonlyMap<string, { url: string; video: boolean }>) => {
    const r = cat.rowOf(U(id), { stills, hasPicture: setOf() });
    return [r.picture, r.designed, r.own];
  };
  check("PC1 no file: an audio model has none (its waveform), a chat model none (its glyph), the worker the account's swap, else none (its glyph)", [
    noFile("elevenlabs/v3/text-to-speech"), noFile("llm:google/gemini-3.8-flash"), noFile("worker:qwen21-bfs", new Map([["worker:qwen21-bfs", SWAP]])), noFile("worker:qwen21-bfs"),
  ], [[null, false, false], [null, false, false], [SWAP.url, false, true], [null, false, false]]);
  const pic = (id: string) => cat.rowOf(U(id)).picture;
  check("PC1 twins share their developer × family picture (a developer tier, the versions of one model — HappyHorse on Alibaba's, Wan on Wan's)", [
    pic("google/nano-banana-2/edit"), pic("google/nano-banana-2/edit-developer"), pic("alibaba/happyhorse-1.0/image-to-video"), pic("alibaba/happyhorse-1.0/text-to-video"),
    pic("alibaba/wan-3.0-prime/image-to-video"), pic("alibaba/wan-3.0-prime/text-to-video"), pic(WAN_ID),
  ], [
    "/models/google__image-to-image.webp", "/models/google__image-to-image.webp", "/models/alibaba__image-to-video.webp", "/models/alibaba__text-to-video.webp",
    "/models/wan__image-to-video.webp", "/models/wan__text-to-video.webp", "/models/wan__reference-to-video.webp",
  ]);

  // the one catalog (880 rows since VX2 — VEED's three left out; was 883) on the real manifest
  const UROWS = cat.catalogRows(uni.listUnified({ all: true }), { curatedOrder: uni.listUnified().map((e) => e.id) });
  // BRIEF-2's table: the 54 developers with a logo (ascensus-lab = the app's own mark) and the 26 drawn as a monogram (2026-11-27:
  // + bria, depth-anything, heygen, midjourney, mirelo, sand-ai, sonilo, video-rebirth — no logo file, the generator's monogram;
  // youchuan left the catalog). One of
  // them is read from its OpenRouter id, never spelled: brand-golden's D (AN1) allows no other line to name that vendor
  const AN1_DEV = cat.developerSlugOf(cat.rowOf(U("llm:anthropic/claude-sonnet-5.5")).developer);
  const LOGO_DEVS = [
    "aionlabs", "alibaba", "amazon", AN1_DEV, "arcee", "ascensus-lab", "baidu", "black-forest-labs", "bytedance", "cohere", "deepseek", "dots-studio",
    "elevenlabs", "fireworks", "google", "ibm", "ideogram", "inception", "inclusionai", "kling", "krea", "kwaipilot", "lightricks", "liquid", "luma", "meshy",
    "meta", "microsoft", "minimax", "mistral", "moonshot", "morph", "nous", "nvidia", "openai", "perceptron", "perplexity", "pixverse", "poolside", "qwen",
    "reka", "relace", "sakana", "stepfun", "suno", "sync", "tencent", "tripo", "upstage", "venice", "vidu", "xai", "xiaomi", "zai",
  ];
  const MONOGRAM_DEVS = [
    "anthracite-org", "apodex", "gryphe", "hi3d", "hidream", "inference-net", "mancer", "meituan", "nex-agi", "prismml", "sao10k", "thedrummer",
    "thinking-machines", "undi95", "unbiased", "writer", "z-image", // VX2: veed left (its models are out of the catalog)
    "bria", "depth-anything", "heygen", "midjourney", "mirelo", "sand-ai", "sonilo", "video-rebirth",
  ];
  const devs = [...new Set(UROWS.map((r) => cat.developerSlugOf(r.developer)))].sort();
  check("PC1 every one of the 880 rows lands on a developer slug of BRIEF-2's table — the 54 with a logo, the 25 monograms; none else", [
    devs.filter((d) => !LOGO_DEVS.includes(d) && !MONOGRAM_DEVS.includes(d)), LOGO_DEVS.filter((d) => !devs.includes(d)), MONOGRAM_DEVS.filter((d) => !devs.includes(d)), devs.length,
  ], [[], [], [], 79]);
  const PAIRS = [...new Set(UROWS.map((r) => cat.vendorFamilySlugOf(r)))].sort();
  // 2026-11-27: 183 = the Meshy v7.1 rows on meshy__… (they read "meshy-v7-1" until developerSlugOf aliases it — see the table check above)
  // VX2: 181 — veed__audio-to-video and veed__video-to-video left with VEED's models
  check("PC1 the developer × family pairs the two catalogs contain: 181 — 175 + Wan's 6 (the generator makes one file each)", PAIRS.length, 181);
  // the Wan models (Daniel, 2026-10-31, on the live cards — Fable's option (b)): Wan's mark through the developer slug "wan"
  // (isWanId on the shown id) — their developer WORD stays Alibaba / the brand, so the alias table cannot carry it; no per-model
  // file (that step stays for Daniel's own), no served path names a provider
  const WAN_RE = /^(alibaba|atlascloud)\/wan-/;
  const WAN_ROWS = UROWS.filter((r) => WAN_RE.test(r.id));
  check("PC1 the Wan models: 34 rows (29 alibaba/wan-…, 5 of the provider's own wan-…); isWanId(shownId) picks exactly them", [
    WAN_ROWS.length, WAN_ROWS.filter((r) => r.id.startsWith("alibaba/")).length, WAN_ROWS.filter((r) => !r.id.startsWith("alibaba/")).length, UROWS.filter((r) => cat.isWanId(r.shownId) !== WAN_RE.test(r.id)).map((r) => r.id),
  ], [34, 29, 5, []]);
  const wanFam = new Map<string, number>();
  for (const r of WAN_ROWS) wanFam.set(cat.vendorFamilySlugOf(r), (wanFam.get(cat.vendorFamilySlugOf(r)) ?? 0) + 1);
  check("PC1 the Wan rows resolve to wan__<family> — the exact set (6 files) and their sizes", [Object.fromEntries([...wanFam].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))), WAN_ROWS.filter((r) => r.picture !== `/models/${cat.vendorFamilySlugOf(r)}.webp`).map((r) => r.id)], [
    { "wan__image-to-video": 14, "wan__text-to-video": 7, "wan__image-to-image": 4, "wan__text-to-image": 4, "wan__reference-to-video": 3, "wan__video-to-video": 2 }, [],
  ]);
  check("PC1 every one of the 880 rows resolves to its developer × family file (the real manifest) — none to an own file, none to a plain family file; no still, no cover, no hotlink", [
    UROWS.length, UROWS.filter((r) => r.designed && r.picture === `/models/${cat.vendorFamilySlugOf(r)}.webp` && !r.own && !r.video).length,
  ], [880, 880]);
  check("PC1 the own files: none today — no row's model slug is in the manifest (the per-model step is for Daniel's files)", UROWS.filter((r) => cat.hasModelPicture(cat.modelSlugOf(r.id))).map((r) => r.id), []);
  const fam = new Map<string, number>();
  for (const r of UROWS) fam.set(cat.familySlugOf(r), (fam.get(cat.familySlugOf(r)) ?? 0) + 1);
  check("PC1 the 17 family slugs = the families of the 504 media models (15) + chat + face-swap", [...fam.keys()].sort(), FAMILIES);
  check("PC1 the families' sizes over the one catalog (504 media in 15 · 375 chat · 1 face swap)", Object.fromEntries([...fam].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))), {
    chat: 375, "image-to-video": 117, "image-to-image": 94, "text-to-image": 77, "text-to-video": 76, "reference-to-video": 44, "text-to-audio": 32, "video-to-video": 28,
    "image-to-3d": 15, "audio-to-video": 6, "text-to-3d": 5, "upscale-video": 4, "audio-to-text": 2, "upscale-image": 2, "audio-to-audio": 1, "face-swap": 1, "video-to-text": 1,
  });
  const mslugs = UROWS.map((r) => cat.modelSlugOf(r.id));
  check("PC1 the model slugs: one per row (880 distinct — two models never share a file), none a family's, none with \"__\" (a model's file never stands in for a family or a developer × family)", [new Set(mslugs).size, mslugs.filter((m) => FAMILIES.includes(m)), mslugs.filter((m) => m.includes("__"))], [880, [], []]);

  // the manifest (decision 4) and the folder it lists (Agent B's generated files; Daniel's replace them under the same names)
  const LIST = [...mp.MODEL_PICTURES];
  check("PC1 the manifest (modelPictures.ts): sorted (plain string order), unique, the set = the list; every family kept (the fallback for a new developer) and every developer × family pair (Wan's six among them) in it — nothing else", [
    LIST.join(" ") === [...LIST].sort().join(" "), new Set(LIST).size === LIST.length, [...mp.MODEL_PICTURE_SET].join(" ") === LIST.join(" "), FAMILIES.filter((f) => !mp.MODEL_PICTURE_SET.has(f)), PAIRS.filter((p) => !mp.MODEL_PICTURE_SET.has(p)),
    // VX2: VEED's two pair files stay in public/models/ (generated art; no model of VEED's is listed any more)
    LIST.filter((x) => !FAMILIES.includes(x) && !PAIRS.includes(x) && !x.startsWith("veed__")), LIST.length,
  ], [true, true, true, [], [], [], 200]);
  const MANIFEST_SRC = [
    "// GENERATED by scripts/models-pictures.mts (`npm run models:pictures`) — do not edit. The pictures under public/models/",
    "// (their slugs, no extension), sorted: the per-model files (modelSlugOf) and the family files (familySlugOf).",
    "export const MODEL_PICTURES: readonly string[] = [",
    ...LIST.map((m) => `  "${m}",`),
    "];",
    "export const MODEL_PICTURE_SET: ReadonlySet<string> = new Set(MODEL_PICTURES);",
    "",
  ].join("\n");
  check("PC1 the manifest module's bytes: decision 4's form for its list (the generator writes the same)", readFileSync("src/components/playground/modelPictures.ts", "utf8") === MANIFEST_SRC, true);
  const DIR = "public/models";
  const onDisk = existsSync(DIR) ? readdirSync(DIR).filter((f) => f.endsWith(".webp")).map((f) => f.slice(0, -".webp".length)).sort() : [];
  check("PC1 the manifest = the public/models/*.webp listing", onDisk, LIST);
  // ≤ 80 KB = 80 × 1024 bytes (decision 5)
  const wrong: unknown[] = [];
  for (const m of onDisk) {
    const file = `${DIR}/${m}.webp`;
    const meta = await sharp(file).metadata();
    const bytes = statSync(file).size;
    if (meta.format !== "webp" || meta.width !== 1024 || meta.height !== 1024 || bytes > 80 * 1024) wrong.push([m, meta.format, meta.width, meta.height, bytes]);
  }
  check("PC1 every picture on disk: a 1024 × 1024 WebP ≤ 80 KB (decision 5), one per manifest slug", [onDisk.length, wrong], [LIST.length, []]);
  // part 2: the provider's mark is pixels inside a picture — never a served path's words (the logo sources live under scripts/)
  check("PC1 no file under public/models names a provider", (existsSync(DIR) ? readdirSync(DIR) : []).filter((f) => /atlas|openrouter|runpod/i.test(f)), []);
  check("PC1 the middleware leaves a .webp alone (its matcher skips it — the pictures are served untouched)", /\|webp\|/.test(readFileSync("src/middleware.ts", "utf8")), true);

  // PG1 (2026-11-29; repinned — the grid / list / phone picture renders went: the catalogue draws a family's mark, not the
  // rows' pictures; the rows keep `picture` for the model pages, Trending and Saved, pinned above). Every family's mark is a
  // file under public/studio/marks/, and a family with none draws its monogram.
  const UF = famLib.groupFamilies(UROWS);
  const marks = [...new Set(UF.map((f) => f.family.mark).filter((m): m is string => !!m))];
  check("PG1 every family mark is on disk (public/studio/marks/<file>); the rest draw a monogram", [marks.filter((m) => !existsSync(`public/studio/marks/${m}`)), UF.length > marks.length], [[], true]);
  const g = render("Catalog PG1 marks", el(CatalogView, { total: UROWS.length, rows: UROWS, counts: cat.filterCounts(UROWS), filters: cat.NO_FILTERS, view: "families", phone: false, now: 0, onIn: noop, onOut: noop, onUsed: noop, onClear: noop }));
  check("PG1 A: one mark per family (an <img> or the monogram), no row picture, no thumb, no hotlink", [
    count(g, /<span class="pg-mk(?: mg)?" aria-hidden="true">/), UF.length, count(g, "/models/"), count(g, "static.atlascloud.ai"), count(g, /referrerpolicy/i), count(g, "rs-vstill"),
    count(g, /<span class="pg-mk mg" aria-hidden="true">[^<]{1,3}<\/span>/) === UF.filter((f) => !f.family.mark).length,
  ], [UF.length, UF.length, 0, 0, 0, 0, true]);
}

// ── G · every render: a provider named only as data (PV1), no <video> at rest ──────────────────────────────────────────
{
  // a catalogue tile's cover is the model's own picture on the catalog's host (the entry's coverUrl — docs/MODELS.md
  // "Decided" (1)): an <img src>, never a word. PV1 (2026-10-30 — Daniel: "it needs to show if it's from OpenRouter or from
  // Atlas … not necessarily always visible"): a provider is named ONLY inside the quiet badge (`.pg-prov`, its
  // `data-provider`), the Provider filter's rows (`data-provider`), the model page's crumb chip (`.pg-cprov`) and the
  // missing key's words ("No Atlas Cloud key saved …" — whose key to add); everything else must not name one
  const PROV_RE = /atlas|openrouter|runpod/i;
  const { NO_KEYS_TEXT_RE } = await import("@/lib/providers");
  const strip = (html: string) =>
    html
      .replace(/<img [^>]*src="https:\/\/static\.atlascloud\.ai\/[^"]*"[^>]*>/g, "<img>")
      .replace(/<span class="pg-(?:prov|cprov)"[^>]*>[^<]*<\/span>/g, "<span>")
      .replace(/<(button|div|label|span)( [^>]*)? data-provider="[a-z]+"[^>]*>[\s\S]*?<\/\1>/g, "<x>")
      .replace(/ data-provider="[a-z]+"/g, "")
      .replace(/No (?:Atlas Cloud|OpenRouter|RunPod) key saved · add one in Settings › Keys/g, "")
      // the engine's missing-key sentence (PK1 — providers.ts noKeysText), as a failed run's words show it
      .replace(NO_KEYS_TEXT_RE, "")
      // the key the run is paid on, named (the cost note — PV1: "your Atlas Cloud key"; "Atlas key" before)
      .replace(/Atlas (?:Cloud )?key/g, "");
  const named = RENDERS.filter((r) => PROV_RE.test(strip(r.html))).map((r) => r.name);
  check(`a provider named only inside the badge / the Provider filter / the crumb chip in each of the ${RENDERS.length} renders (markup and text; the covers' src aside)`, named, []);
  const videos = RENDERS.filter((r) => count(r.html, "<video") > 0).map((r) => r.name);
  check("no <video> at rest in any render", videos, []);
  const files = [
    "src/components/models/ModelPicker.tsx", "src/components/models/modelsView.ts",
    "src/components/playground/Catalog.tsx", "src/components/playground/ModelPage.tsx", "src/components/playground/InputsPanel.tsx", "src/components/playground/catalogView.ts",
    "src/components/playground/modelPageView.ts", "src/components/playground/useModelRuns.ts", "src/components/playground/usePlaygroundData.ts",
    // AR4
    "src/components/playground/Star.tsx", "src/components/playground/useFavourites.ts", "src/lib/models/favourites.ts",
    // PV1 (appModels.ts went): the one catalog; the LLM page
    "src/lib/models/unified.ts", "src/components/playground/llmPageView.ts", "src/components/playground/LlmModelPage.tsx", "src/components/playground/usePlaygroundRuns.ts",
    "src/lib/models/important.json",
    // PG1: the families
    "src/lib/models/families.ts",
  ];
  const code = files.map((f) => readFileSync(f, "utf8")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  check("the code's <video>: only the stage's player (after a click on the still)", count(code, /<video\b/), 1);
  // PV1: the provider ids as data ("atlas" · "openrouter" · "runpod" — a row's `provider`, the registry's keys) and the
  // missing key's words are the strings that may name one; the names themselves come from src/lib/providers.ts
  check("the strings never name a provider but as data (\"Atlas key\" is the key's name — Daniel 2026-10-07; PV1: the ids, the missing key's words)",
    [...code.matchAll(/["'`][^"'`\n]*(?:atlas|openrouter|runpod)[^"'`\n]*["'`]/gi)].map((m) => m[0]).filter((s) =>
      !/^["'`]atlas:/.test(s) && !/Atlas (?:Cloud )?key/.test(s) && !/^["'`]@\//.test(s) && !/^["'`](?:atlas|openrouter|runpod)["'`]$/.test(s) && !/^["'`]No (?:Atlas Cloud|OpenRouter) key saved · add one in Settings › Keys["'`]$/.test(s) && !/^["'`]on your OpenRouter key["'`]$/.test(s) && !/src\/lib\/workflows\/runpod\.json/.test(s)), []);
}

// OP11 (2026-12-08): Playground › Your runs reads only runs it can draw — a model named, not an LLM run — so a first
// page of unstamped run-definition runs (labelled "playground" with no model) no longer draws "0 runs+"
{
  const h = readFileSync("src/components/playground/usePlaygroundHistory.ts", "utf8");
  const read = /async function readPage[\s\S]*?\.limit\(PAGE\)/.exec(h)?.[0] ?? "";
  check("OP11 the page read: source playground, a model, not openrouter (null provider kept), top-level runs", [
    read.includes('.eq("params->>source", "playground")'),
    read.includes('.not("params->>model", "is", null)'),
    read.includes('.or("params->>provider.is.null,params->>provider.neq.openrouter")'),
    read.includes('.is("parent_run_id", null)'),
  ], [true, true, true, true]);
}

console.log(`${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);

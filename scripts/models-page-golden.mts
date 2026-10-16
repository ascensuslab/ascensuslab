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
//   F  the shell and the routes — the strip's Playground tab → /playground (U4, 2026-10-12), third of seven; /playground,
//      /playground/<id> and the old /models light it; the phone tab bar has no Playground tab; History's Reuse on a run →
//      /playground?run=<id> → /playground/<model>?run=<id>; /models redirects; RunHandoff hands a model's Run to the page
//   H  the catalogue (U4 — Hairline README §4): the capability of 10 known entries, the price units ("· your key" / "· app",
//      never a zero), the twins / names / versions, the ids shown (the provider's own as realstagram/…), the used counts,
//      the account's rows → models, the order, the filter counts over the 413, the filters, the sizes; CatalogView rendered
//      (grid, list, −, no match, the phone's toggles)
//   I  one model (U4 — README §5): Wan 3.0 Prime's panel from its schema (Prompt, Video + Images from refers, the Settings
//      rows, the Seed), the media edits, the counter, the footer's estimate and the cost note from the real tiers, the
//      tries and their status words, Next, the prefill / hand-off, Reset, the seed; InputsPanel rendered (desktop, phone)
//   M  "Do manually" (slice M1, 2026-10-16): the hand-off address and its reader; the two models pinned to the built-ins'
//      model steps; the slots' defaults per role per model (pickAsset: tagged with the model → "video" → the ★ default) in
//      each workflow's order; the prefill (Wan's refers, Seedance's three lists) through the real schemas; the per-slot
//      picker's data and markup (★, the for_use tag, Library…, Upload; the clip's option); the Outfit row's list; the
//      Prepare menu's enablement and markup; the prepare request; the answer → the form (the prompt, the settings, the
//      references in the workflow's order, the seed back to Random), the trimmed-clip note, the reel not sent to Seedance,
//      a replaced picture; the prepared line; prepareStopOf on the real built-ins (Wan `prompt`, Seedance `settings`)
//   G  every render above: no provider name in any string; no <video> at rest
//   npm run models:page-golden        exit 0 = N/N OK; otherwise the failures, exit 1
import { readFileSync } from "node:fs";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { CatalogEntry, CatalogModel, ModelEstimate, RunParams } from "@/lib/models/types";
import type { Job } from "@/lib/jobs";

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
const ENTRIES = snapshot.models.map((m) => (curatedJson[m.id] ? { ...m, curated: curatedJson[m.id] } : m));
const CURATED = Object.keys(curatedJson).flatMap((id) => ENTRIES.filter((e) => e.id === id));
const entryOf = (id: string) => ENTRIES.find((e) => e.id === id)!;
function modelOf(id: string): CatalogModel {
  const slug = id.replaceAll("/", "-");
  const entry = entryOf(id);
  const n = normalizeSchema(entry, JSON.parse(readFileSync(`scripts/fixtures/models/schemas/${slug}.json`, "utf8")));
  let exampleInputs: Record<string, unknown> | null = null;
  try {
    exampleInputs = exampleInputsFrom(n.fields, JSON.parse(readFileSync(`scripts/fixtures/models/examples/${slug}.json`, "utf8")));
  } catch {}
  return { ...entry, ...n, exampleInputs };
}
const KLING = modelOf("kwaivgi/kling-v3.0-pro/image-to-video");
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
const KEY_WORDS = "No key saved · add one in Costs › Keys";
{
  check("blocked: nothing picked, no key", view.blockedReasons({ picked: false, missing: [], keySaved: false }), ["Pick a model", KEY_WORDS]);
  check("blocked: the design's order", view.blockedReasons({ picked: true, missing: ["Prompt", "Images"], keySaved: false }), ["Fill in Prompt, Images", KEY_WORDS]);
  check("blocked: an upload still going (before the key)", view.blockedReasons({ picked: true, missing: [], uploading: true, keySaved: false }), ["Uploading · Run once it’s up", KEY_WORDS]);
  check("blocked: a model listed but not runnable", view.blockedReasons({ picked: true, unsupported: true, missing: [], keySaved: true }), ["Listed only · it can’t run here"]);
  check("blocked: the key unknown (outside the shell) does not block", view.blockedReasons({ picked: true, missing: [], keySaved: null }), []);
  check("not blocked", view.blockedReasons({ picked: true, missing: [], keySaved: true }), []);

  const vk = { ...view.initialValues(KLING.fields), image: `${S}/uploads/${USER}/face.png` };
  const ek = estimateUsd(KLING, view.inputsOf(KLING.fields, vk).inputs);
  check("costView: Kling 1080P · sound on · 5 s", view.costView(KLING, ek, vk), { big: "$0.71", note: "1080P · Sound enabled · $0.143 / s × 5 s" });
  const vk2 = { ...vk, sound: false, duration: 10 };
  check("costView: sound off, 10 s", view.costView(KLING, estimateUsd(KLING, view.inputsOf(KLING.fields, vk2).inputs), vk2), { big: "$0.95", note: "1080P · Sound disabled · $0.0952 / s × 10 s" });
  const vw = { ...view.initialValues(WAN.fields), prompt: "go", duration: -1 };
  const ew = estimateUsd(WAN, view.inputsOf(WAN.fields, vw).inputs);
  check("costView: a smart length → \"≤ \" (never \"≤ ≈ \"), the longest it may run", view.costView(WAN, ew, vw), { big: "≤ $7.56", note: "1080P · $0.252 / s × smart length (up to 30 s)" });
  const ve = { ...view.initialValues(ELEVEN.fields), text: "y".repeat(412) };
  const ee = estimateUsd(ELEVEN, view.inputsOf(ELEVEN.fields, ve).inputs);
  check("costView: an estimated tier → \"≈ \", characters counted", view.costView(ELEVEN, ee, ve), { big: "≈ $0.10", note: "Per 1k characters, for display only · $0.10 / 1K chars × 412 chars" });
  const vn = { ...view.initialValues(NANO.fields), resolution: "2k", enable_web_search: true };
  check("costView: per image", view.costView(NANO, estimateUsd(NANO, view.inputsOf(NANO.fields, vn).inputs), vn), { big: "$0.047", note: "2K + Web Search enabled · $0.0469 / image × 1 image" });
  const free: ModelEstimate = { usd: 0, row: "Calculated from inputs", unit: "/song", units: 1, estimated: true, text: "" };
  check("costView: a tier without a price → \"per run\"", view.costView(KLING, free, {}), { big: "per run", note: "Calculated from inputs · priced when it runs" });
  check("costView: nothing yet → \"—\"", [view.costView(null, ek, {}), view.costView(KLING, null, {})], [{ big: "—", note: "" }, { big: "—", note: "" }]);

  const tiers = view.tierRows(KLING, ek);
  check("tiers: \"4 price tiers\", one lit (the estimate's row)", [view.tierHead(tiers.length), tiers.filter((t) => t.on).map((t) => t.label)], ["4 price tiers", ["1080P · Sound enabled"]]);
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
  check("ModelPicker: \"Show all 413\" (a switch)", [text(pk).includes(`Show all ${ENTRIES.length}`), count(pk, /class="md-all" role="switch" aria-checked="false"/)], [true, 1]);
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
  check("strip: the seven tabs, Playground third (Hairline README / CHANGES §1)", labels, ["Feed", "Workflows", "Playground", "Characters", "Trending", "History", "Agent"]);
  check("strip: Playground → /playground (U4)", STRIP_TABS.find((t) => t.dest === "playground")?.href, "/playground");
  check("shell: /playground, /playground/<id> and the old /models light Playground", [destOf("/playground"), destOf("/playground/alibaba/wan-3.0-prime/text-to-video"), destOf("/models"), destOf("/history"), destOf("/")], ["playground", "playground", "playground", "history", null]);
  check("phone tab bar: no Playground tab (Models is the Workflows | Models switch)", TAB_BAR.some((t) => t.href === "/models" || t.href === "/playground"), false);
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
  const pgPage = readFileSync("src/app/(app)/playground/page.tsx", "utf8");
  check("/playground?run=: the run's model read under RLS (mode model), then /playground/<model>?run=", [/\.eq\("mode", "model"\)/.test(pgPage), /redirect\(to\)/.test(pgPage), /modelHref\(entry\)\}\?run=/.test(pgPage)], [true, true, true]);
  const onePage = readFileSync("src/app/(app)/playground/[...id]/page.tsx", "utf8");
  check("/playground/<id>: the entry + its versions from the snapshot; unknown → the catalogue; a provider-named id → the shown one", [/entryOfDisplayId\(shown, all\)/.test(onePage), /redirect\("\/playground"\)/.test(onePage), /redirect\(modelHref\(entry\)\)/.test(onePage), /versionsOf\(entry, all\)/.test(onePage)], [true, true, true, true]);
  const sheet = readFileSync("src/components/run/RunHandoff.tsx", "utf8");
  const { playgroundHrefOf } = await import("@/components/run/RunHandoff");
  check("RunHandoff: a model's Run hands its values to /playground/<id> and closes (nothing runs from it)", [/handOff\(modelId, \{ values: request\.values \}\)/.test(sheet), /router\.push\(playgroundHrefOf\(modelId\)\)/.test(sheet), /\/api\/models\/run/.test(sheet), playgroundHrefOf("alibaba/wan-3.0-prime/text-to-video")], [true, true, false, "/playground/alibaba/wan-3.0-prime/text-to-video"]);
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
const ROWS = cat.catalogRows(ENTRIES, {
  used: cat.usedCountsOf([
    { ref: "builtin:video", steps: [{ model: "google/gemini-3.8-flash" }, { model: "alibaba/wan-3.0-prime/reference-to-video" }] },
    { ref: "wf-1", steps: [{ model: "alibaba/wan-3.0-prime/reference-to-video" }, { model: "alibaba/wan-3.0-prime/reference-to-video" }] },
    { ref: "builtin:carousel", steps: [{ model: "google/nano-banana-2/edit-developer" }] },
    { ref: "builtin:upscale", steps: [{ model: "byteplus/video/upscaler" }, {}] },
  ]),
  stills: new Map([["alibaba/wan-3.0-prime/reference-to-video", { url: `${S}/generations/${USER}/abc/output_0.mp4`, video: true }]]),
  curatedOrder: CURATED.map((e) => e.id),
});
{
  check("capabilities: 10 known catalog entries (input type(s) → output, the name)", CAP_IDS.map(([id]) => { const c = cat.capabilityOf(entryOf(id)); return [id, c.cap, c.ins, c.out]; }), CAP_IDS);
  check("capabilities: the provider's own upscalers", [cat.capabilityOf(entryOf("atlascloud/video-upscaler")).cap, cat.capabilityOf(entryOf("atlascloud/image-upscaler")).cap], ["Upscale video", "Upscale image"]);
  check("capabilities: the spec's seven names all occur in the catalog", ["Text to image", "Image to image", "Text to video", "Image to video", "Reference to video", "Text to audio", "Upscale video"].every((c) => ROWS.some((r) => r.cap.cap === c)), true);
  check("price units (README §4 \"$0.0612 / s · your key\")", ["alibaba/wan-3.0-prime/reference-to-video", "google/nano-banana-2/edit-developer", "byteplus/video/upscaler", "elevenlabs/v3/text-to-speech"].map((id) => cat.priceLine(cat.priceOf(entryOf(id)))), ["$0.0612 / s · your key", "$0.028 / image · your key", "$0.00344 / min · your key", "$0.10 / 1K characters · your key"]);
  check("price: the app's unit word", cat.priceLine(cat.priceOf(entryOf("google/nano-banana-2/edit-developer"), "app")), "$0.028 / image · app");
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
    cat.catalogIdOfRow({ mode: "swap", model: "qwen21-bfs" }, known),
    cat.catalogIdOfRow({ mode: "model", runModel: "gone/model" }, known),
  ], ["google/nano-banana-2/edit-developer", "alibaba/wan-3.0-prime/reference-to-video", "byteplus/video/upscaler", "google/nano-banana-2/edit-developer", null, null]);
  check("order: the used first (most used first), then the curated set", ROWS.slice(0, 4).map((r) => r.id), ["alibaba/wan-3.0-prime/reference-to-video", "google/nano-banana-2/edit-developer", "byteplus/video/upscaler", CURATED[0].id]);
  check("pictures: the account's still, else the cover; audio none", [ROWS[0].picture, ROWS[0].own, ROWS[0].video, ROWS[1].picture === entryOf(ROWS[1].id).coverUrl, ROWS.find((r) => r.id === "elevenlabs/v3/text-to-speech")?.picture], [`${S}/generations/${USER}/abc/output_0.mp4`, true, true, true, null]);
  const counts = cat.filterCounts(ROWS);
  check("filter counts over the 413 (Input · Output)", counts, { ins: { Text: 148, Image: 238, Video: 55, Audio: 9 }, outs: { Image: 143, Video: 239, Audio: 14 } });
  const n = (f: Partial<{ ins: string[]; outs: string[]; used: boolean }>) => ROWS.filter((r) => cat.matchesFilters(r, { ...cat.NO_FILTERS, ...f } as never)).length;
  check("filters: any input on · the output on · used", [n({}), n({ ins: ["Video"] }), n({ ins: ["Video", "Audio"] }), n({ outs: ["Audio"] }), n({ ins: ["Text"], outs: ["Video"] }), n({ used: true }), n({ ins: ["Audio"], outs: ["Image"] })], [413, 55, 64, 14, ROWS.filter((r) => r.cap.ins.includes("Text") && r.cap.out === "Video").length, 3, 0]);
  check("grid sizes: N [9, 7, 6, 5], default 7, clamped", [cat.COLS, cat.COLS[cat.DEFAULT_Z], cat.clampZ(-3), cat.clampZ(9), cat.clampZ(Number.NaN)], [[9, 7, 6, 5], 7, 0, 3, 1]);
  check("the tile's accessible name", cat.tileLabel(ROWS[0]), "Wan 3.0 Prime · Reference to video · $0.0612 / s · your key");
  check("the copy", [cat.CAT_COPY.title, cat.CAT_COPY.filters, cat.CAT_COPY.clear, cat.CAT_COPY.input, cat.CAT_COPY.output, cat.CAT_COPY.used, cat.CAT_COPY.empty, cat.CAT_COPY.meta(413, 16), cat.CAT_COPY.usedTitle(2), cat.CAT_COPY.usedCell(2), cat.CAT_COPY.usedCell(1), cat.CAT_COPY.usedCell(0)],
    ["Models", "Filters", "Clear", "Input", "Output", "Used in my workflows", "No model matches these filters.", "413 models · showing 16", "Used in 2 of your workflows", "2 workflows", "1 workflow", "—"]);

  const base = { total: ENTRIES.length, rows: ROWS, counts, filters: cat.NO_FILTERS, layout: "grid", z: 1, phone: false, onIn: noop, onOut: noop, onUsed: noop, onClear: noop, onLayout: noop, onZ: noop };
  const grid = render("Catalog grid", el(CatalogView, base));
  check("grid: the title row \"Models\" + \"413 models · showing 413\"", [text(grid).includes("Models413 models · showing 413")], [true]);
  check("grid: no search box (README §4)", count(grid, /<input/), 0);
  check("grid: 7 across by default", count(grid, 'grid-template-columns:repeat(7,minmax(0,1fr))'), 1);
  check("grid: one tile per model, each a link to /playground/<id>", [count(grid, 'class="pg-tile"'), count(grid, /class="pg-tile" title="[^"]+" aria-label="[^"]+" data-model="[^"]+" href="\/playground\//) || count(grid, /href="\/playground\/[^"]+" class="pg-tile"/)], [413, 413]);
  check("grid: the used badge (workflow icon + count) on the three used models", [...grid.matchAll(/<span class="used" title="Used in (\d) of your workflows">/g)].map((m) => m[1]), ["2", "1", "1"]);
  check("grid: the first tile's caption", text(grid.split('class="pg-tile"')[1]).includes("Reference to videoWan 3.0 Prime$0.0612/ s · your key"), true);
  check("grid: the filters rail's rows (label + count)", [...grid.matchAll(/<span class="nm">([A-Za-z ]+)<\/span>(?:<span class="n">(\d+)<\/span>)?/g)].map((m) => [m[1], m[2] ?? null]).slice(0, 8), [["Text", "148"], ["Image", "238"], ["Video", "55"], ["Audio", "9"], ["Image", "143"], ["Video", "239"], ["Audio", "14"], ["Used in my workflows", null]]);
  check("grid: the tools — the view toggle's title, Smaller, Bigger", [...grid.matchAll(/data-tool="([a-z]+)" title="([^"]+)"/g)].map((m) => [m[1], m[2]]), [["view", "Grid · switch to list"], ["smaller", "Smaller"], ["bigger", "Bigger"]]);
  check("grid: an audio model is a waveform (22 bars)", count(grid.split('class="pg-tile"').find((t) => t.includes("Text to audio")) ?? "", /<span style="height:\d+%"><\/span>/), 22);
  check("grid: the account's clip is its still (VideoStill), never a <video>", [count(grid, "<video"), count(grid, "rs-vstill pg-pic") > 0 || count(grid, "pg-pic rs-vstill") > 0], [0, true]);
  check("grid: a cover goes without a Referer (its host refuses another site's)", count(grid, 'referrerPolicy="no-referrer"') + count(grid, 'referrerpolicy="no-referrer"'), ROWS.filter((r) => r.picture && !r.own).length);
  const list = render("Catalog list", el(CatalogView, { ...base, layout: "list" }));
  check("list: the head (Model · What it does · Price · Used in), no − / +", [text(list.split('<div class="pg-list">')[1] ?? "").startsWith("ModelWhat it doesPriceUsed in"), count(list, 'data-tool="smaller"'), [...list.matchAll(/data-tool="view" title="([^"]+)"/g)].map((m) => m[1])], [true, 0, ["List · switch to grid"]]);
  check("list: a row = thumb + name + the id in mono · chips → the output chip · price · used", text(list.split('<div class="pg-list">')[1] ?? "").startsWith("ModelWhat it doesPriceUsed in" + "Wan 3.0 Primealibaba/wan-3.0-prime/reference-to-videoVideoImageVideo$0.0612 / s · your key2 workflows"), true);
  const z0 = render("Catalog smaller", el(CatalogView, { ...base, z: 0 }));
  check("− → 9 across", count(z0, "repeat(9,minmax(0,1fr))"), 1);
  const empty = render("Catalog empty", el(CatalogView, { ...base, filters: { ins: ["Audio"], outs: ["Image"], used: false } }));
  check("no match: \"No model matches these filters.\", showing 0, the boxes ticked", [text(empty).includes("No model matches these filters."), text(empty).includes("413 models · showing 0"), count(empty, 'class="box on"')], [true, true, 2]);
  const ph = render("Catalog phone", el(CatalogView, { ...base, phone: true }));
  check("phone: the toggles row (Input 4 · Output 3 · Used), counts, no Clear while nothing is on", [count(ph, 'role="group" aria-label="Filters"'), count(ph, /<button type="button" aria-pressed="false"/), text(ph).includes("Clear"), text(ph).includes("Text148")], [1, 8, false, true]);
  check("phone: two across (no inline columns), no list toggle, no − / +", [count(ph, "grid-template-columns"), count(ph, "data-tool")], [0, 0]);
  const ph2 = render("Catalog phone filtered", el(CatalogView, { ...base, phone: true, filters: { ins: ["Video"], outs: [], used: false } }));
  check("phone: a toggle on (--m-btn), the meta, Clear shown", [count(ph2, 'aria-pressed="true" class="on"'), text(ph2).includes("413 models · showing 55"), text(ph2).includes("Clear")], [1, true, true]);
}

// ── I · one model: Wan 3.0 Prime (README §5; Playground.dc.html; the phone CHANGES §5 "One model") ───────────────────────
{
  const v0 = view.initialValues(WAN.fields);
  const p0 = pg.panelOf(WAN, v0);
  check("Wan ref: the Prompt is the schema's prompt (required)", [p0.prompt?.name, p0.prompt?.required], ["prompt", true]);
  check("Wan ref: the media groups — refers split into Video + Images; the document slot", p0.media.map((g) => [g.label, g.kind, g.count, g.full]), [["Video", "video", "", false], ["Images", "image", "", false], ["File", "any", "", false]]);
  check("Wan ref: the Settings rows from its schema (a menu for the long enums, On / Off for the switches)", p0.settings.map((r) => [r.label, r.control, r.options.length]), [["Resolution", "menu", 7], ["Duration", "menu", 30], ["Ratio", "menu", 6], ["Sound", "seg", 2], ["Enable thinking", "seg", 2], ["Link", "line", 0]]);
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
  check("note: \"A 12 s clip costs about $0.73 (12 × $0.0612). $16.34 left on your Atlas key: about 22 runs.\"", pg.costNote(WAN, ew, vw, { usd: 16.34, text: "$16.34" }), "A 12 s clip costs about $0.73 (12 × $0.0612). $16.34 left on your Atlas key: about 22 runs.");
  check("note: no balance read → the price alone", pg.costNote(WAN, ew, vw, null), "A 12 s clip costs about $0.73 (12 × $0.0612).");
  const vs = { ...vw, duration: -1 };
  const es = estimateUsd(WAN, view.inputsOf(WAN.fields, vs).inputs);
  check("a length the model picks: \"≤\" and \"at most\"", [pg.estimateText(WAN, es, vs), pg.costNote(WAN, es, vs, null)], ["≤ $1.84 a run", "A clip of up to 30 s costs at most $1.84 (30 × $0.0612)."]);
  const vn = view.initialValues(NANO.fields);
  const en = estimateUsd(NANO, view.inputsOf(NANO.fields, vn).inputs);
  check("note per image (the prototype's Nano words)", [pg.costNote(NANO, en, vn, { usd: 16.34, text: "$16.34" }), pg.costNote(NANO, en, vn, null)], ["$0.028 an image on your Atlas key: about 583 pictures with what’s left.", "$0.028 an image on your Atlas key."]);
  const free: ModelEstimate = { usd: 0, row: "Calculated from inputs", unit: "/song", units: 1, estimated: true, text: "" };
  check("a zero is never shown: no footer price, the prototype's note", [pg.estimateText(WAN, free, vw), pg.estimateText(WAN, null, vw), pg.costNote(WAN, free, vw, null)], [null, null, "The price for this model is shown before it runs."]);
  check("a balance that buys less than a run: no \"about 0 runs\"", pg.costNote(WAN, ew, vw, { usd: 0.5, text: "$0.50" }), "A 12 s clip costs about $0.73 (12 × $0.0612). $0.50 left on your Atlas key.");

  // the tries, the status, Next
  const tDone = pg.tryOf(doneVid, "video");
  check("a try: the run's first 4 hex, done, its output, 9:16", [tDone.id, tDone.state, tDone.url, Number(tDone.ar.toFixed(4))], [gid(3).slice(0, 4), "done", OUT(3, "mp4"), 0.5625]);
  const tRun = pg.tryOf(generating, "video");
  check("a running try: no output, its first input picture blurred (no %)", [tRun.state, tRun.url, tRun.preview], ["running", null, `${S}/uploads/${USER}/gym-02.jpg`]);
  check("a failed try; a picture at its asked 4:5; a sound square", [pg.tryOf(failed, "video").state, Number(pg.tryOf(doneImg, "image").ar.toFixed(2)), pg.tryOf(doneSnd, "audio").kind], ["failed", 0.8, "audio"]);
  check("an output of the app's own rows (a Wan bar clip) as a try", pg.tryOfOutput({ id: gid(8), url: OUT(8, "mp4"), video: true, createdAt: NOW }), { key: gid(8), id: gid(8).slice(0, 4), dbId: gid(8), state: "done", url: OUT(8, "mp4"), preview: null, kind: "video", ar: 9 / 16, startedAt: NOW, completedAt: NOW, inputs: null });
  const st = (over: Partial<{ state: "running" | "done" | "failed"; completedAt: number | null; startedAt: number }>) => pg.statusOf({ state: "done", completedAt: null, startedAt: NOW, ...over }, NOW);
  check("status words (Idle / Generating / Finished just now / Finished · today …)", [pg.statusOf(null, NOW), st({ state: "running" }), st({ completedAt: NOW - 60_000 }), st({ completedAt: at(9, 0) }), st({ completedAt: at(9, 0, 1) }), st({ completedAt: new Date(2026, 9, 1, 9).getTime() }), st({ state: "failed" })],
    ["Idle", "Generating", "Finished just now", "Finished · today", "Finished · yesterday", "Finished · 1 Oct", "Failed"]);
  check("Next per output (desktop) · the phone keeps Upscale it only", [pg.nextChips("video").map((c) => c.label), pg.nextChips("image").map((c) => c.label), pg.nextChips("audio").map((c) => c.label), pg.nextChips("video", true).map((c) => c.label), pg.nextChips("image", true)], [["Upscale it", "Use in a workflow"], ["Image to video", "Use in a workflow"], ["Use in a workflow"], ["Upscale it"], []]);
  check("Use in a workflow → a new one-step workflow", pg.workflowFromModelHref("alibaba/wan-3.0-prime/reference-to-video"), "/workflows/new?model=alibaba%2Fwan-3.0-prime%2Freference-to-video");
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
  check("panel: Sound On / Off, On lit; the menus show the current value", [count(panel, '<div class="pg-seg" role="group" aria-label="Sound"><button type="button" aria-pressed="true" class="on">On</button><button type="button" aria-pressed="false">Off</button></div>'), [...panel.matchAll(/aria-haspopup="listbox" aria-expanded="false" aria-label="([A-Za-z]+)"><span>([^<]+)<\/span>/g)].map((m) => [m[1], m[2]])], [1, [["Resolution", "1080p"], ["Duration", "5 s"], ["Ratio", "adaptive"]]]);
  check("panel: the Seed — \"Random\" + the dice", [count(panel, 'placeholder="Random"'), count(panel, 'aria-label="New seed"'), text(panel).includes("Same seed, same settings: the same result")], [1, 1, true]);
  const phonePanel = render("InputsPanel Wan ref phone", el(InputsPanel, { ...props, phone: true }));
  check("phone panel: 6 rows, the \"Settings\" label, native pickers for the long enums", [count(phonePanel, 'rows="6"'), count(phonePanel, '<div class="pg-slab">Settings</div>'), count(phonePanel, '<select class="pg-select"')], [1, 1, 3]);
}

// ── M · "Do manually" (slice M1, 2026-10-16) ──────────────────────────────────────────────────────────────────────────
{
  const MV = await import("@/components/playground/manualView");
  const SlotMod = await import("@/components/playground/SlotPicker");
  const PartsMod = await import("@/components/playground/ManualParts");
  const { definition: VIDEO_DEF } = await import("@/lib/workflows/builtins/video");
  const { definition: SEED_DEF, SEEDANCE_MODEL } = await import("@/lib/workflows/builtins/seedance");
  const SlotMenuView = named(SlotMod, "SlotMenuView");
  const ManualHeadView = named(PartsMod, "ManualHeadView");
  const PrepareMenuView = named(PartsMod, "PrepareMenuView");
  const PrepareLineView = named(PartsMod, "PrepareLineView");
  const OutfitRowView = named(PartsMod, "OutfitRowView");
  const SEED = modelOf("bytedance/seedance-2.5/reference-to-video");
  const [WANM, SEEDM] = MV.MANUAL_MODELS;
  const CH = "c0000000-0000-4000-8000-00000000000e";
  const REEL = "-1004285810078:3095";

  // the address
  const href = MV.manualHref("wan", REEL, CH);
  check("M the hand-off address = the model's page (modelHref) + ?clip=<reel id>&character=<id>", [href, href.split("?")[0] === cat.modelHref(entryOf(WANM.model)), MV.manualHref("seedance", REEL, CH).split("?")[0] === cat.modelHref(entryOf(SEEDM.model))], [
    `/playground/alibaba/wan-3.0-prime/reference-to-video?clip=${encodeURIComponent(REEL)}&character=${CH}`, true, true,
  ]);
  check("M the reader: the address back; a bad id / a missing character / a URL as the clip → none", [
    MV.readManualParams(href.split("?")[1]), MV.readManualParams(`clip=${encodeURIComponent(REEL)}&character=nope`), MV.readManualParams(`character=${CH}`),
    MV.readManualParams(`clip=${encodeURIComponent("https://x.y/z.mp4")}&character=${CH}`),
  ], [{ clip: REEL, character: CH }, null, null, null]);
  // the two models = the built-ins' model steps
  const modelStep = (d: { steps: readonly { kind: string; with?: Record<string, unknown> }[] }) => d.steps.find((x) => x.kind === "model")?.with?.model;
  check("M the two models are the built-ins' model steps (Wan 3.0 Prime / Seedance 2.5 reference-to-video) and their workflows", [
    WANM.model === modelStep(VIDEO_DEF), SEEDM.model === SEEDANCE_MODEL && SEEDM.model === modelStep(SEED_DEF), WANM.workflow, SEEDM.workflow, WANM.order, SEEDM.order,
  ], [true, true, "builtin:video", "builtin:seedance", ["face", "body", "expressions", "outfit"], ["face", "expressions", "body", "outfit"]]);
  check("M the stop: after the prompt (Wan's `settings` reads only the clip's length — the engine would pause before the prompt), after the checked prompt (Seedance)", [
    MV.prepareStopOf(VIDEO_DEF), MV.prepareStopOf(SEED_DEF),
  ], ["prompt", "settings"]);

  // her pictures (E2 tags: the picker's rule)
  const pic = (id: string, role: string, url: string, o: Record<string, unknown> = {}) => ({
    id, character_id: CH, role, url: `${S}/characters/${USER}/${CH}/${url}`, name: null, width: null, height: null, is_default: false, sort: 0, created_at: `2026-10-0${id.slice(-1)}T00:00:00Z`, for_use: "any", label: null, ...o,
  });
  const OUT = { id: "o0000000-0000-4000-8000-000000000001", user_id: USER, kind: "outfit", folder: "outfits", url: `${S}/wardrobe/${USER}/outfit/red.png`, name: "red.png", width: null, height: null, sort: 0, created_at: "", description: "red satin slip dress · going out" };
  const ELENA = {
    id: CH, user_id: USER, name: "Elena", gender: "woman", template_id: null, notes: "", extra: "", settings: {}, default_outfit_id: OUT.id, avatar_url: null, created_at: "", updated_at: "",
    default_outfit: OUT,
    assets: {
      face: [pic("f1", "face", "face-a.png", { is_default: true, label: "studio" }), pic("f2", "face", "face-b.png", { for_use: "alibaba/wan-3.0-prime", sort: 1, label: "Wan face" })],
      body: [pic("b1", "body", "body-a.png", { is_default: true }), pic("b2", "body", "body-b.png", { for_use: "video", sort: 1 })],
      expressions: [pic("e1", "expressions", "sheet-img.png", { is_default: true, for_use: "image", label: "28 Sep sheet" }), pic("e2", "expressions", "sheet-vid.png", { sort: 1 })],
    },
  } as never;
  const W = MV.defaultPicks(ELENA, WANM.model);
  const SD = MV.defaultPicks(ELENA, SEEDM.model);
  const u = (p: { url: string } | undefined) => p?.url.split("/").pop();
  check("M the slots' defaults per role — Wan: the face tagged with Wan 3.0 Prime, the body tagged video, the untagged sheet (the ★ one is for pictures)", [u(W.face), W.face?.rule, u(W.body), W.body?.rule, u(W.expressions), W.expressions?.rule], ["face-b.png", "model", "body-b.png", "kind", "sheet-vid.png", "default"]);
  check("M … Seedance: the ★ face (the Wan-tagged one is not for it), the video body, the untagged sheet", [u(SD.face), SD.face?.rule, u(SD.body), u(SD.expressions)], ["face-a.png", "default", "body-b.png", "sheet-vid.png"]);
  const outfit = MV.outfitOf(ELENA, { mode: "default" });
  check("M the outfit: her default (absent = default); None / Own clothes = no picture, outfit_id null; a pick → its id", [outfit?.id, MV.outfitOf(ELENA, { mode: "none" }), MV.outfitIdOf(ELENA, { mode: "own" }), MV.outfitIdOf(ELENA, { mode: "default" }), MV.outfitIdOf(null, { mode: "pick", id: null, url: "https://x/u.png", name: null })], [OUT.id, null, null, OUT.id, "https://x/u.png"]);
  const wanPics = MV.picturesInOrder(WANM, W, outfit!.url);
  const sdPics = MV.picturesInOrder(SEEDM, SD, outfit!.url);
  check("M the workflow's order — Wan: face @Image1 · body @Image2 · expressions @Image3 · outfit @Image4; Seedance: face · expressions · body · outfit", [wanPics.map((p) => p.role), sdPics.map((p) => p.role)], [["face", "body", "expressions", "outfit"], ["face", "expressions", "body", "outfit"]]);
  const CLIPU = `${S}/trending/instagram/${REEL}/0.mp4`;
  const wanIn = MV.manualInputs(WANM, { clip: CLIPU, images: wanPics.map((p) => p.url) });
  const sdIn = MV.manualInputs(SEEDM, { clip: CLIPU, images: sdPics.map((p) => p.url), audio: null });
  check("M the prefill — Wan's refers: the pictures in @Image order, then the clip; Seedance: reference_images · the clip in its video slot · no voice", [
    (wanIn.refers as { url: string; type: string }[]).map((r) => [r.url.split("/").pop(), r.type]), (sdIn.reference_images as string[]).map((x) => x.split("/").pop()), sdIn.reference_videos, sdIn.reference_audios,
  ], [[["face-b.png", "image"], ["body-b.png", "image"], ["sheet-vid.png", "image"], ["red.png", "image"], ["0.mp4", "video"]], ["face-a.png", "sheet-vid.png", "body-b.png", "red.png"], [CLIPU], []]);
  const wv0 = view.initialValues(WAN.fields);
  const wv = MV.mergeValues(WAN.fields, { ...wv0, prompt: "kept" }, wanIn);
  const wp = pg.panelOf(WAN, wv);
  check("M the form after the hand-off (Wan): the prompt kept, @Video1 = the clip, @Image1…4 = face, body, sheet, outfit; the settings untouched", [
    wv.prompt, wp.media[0].items.map((i) => [i.tag, i.url.split("/").pop()]), wp.media[1].items.map((i) => [i.tag, i.url.split("/").pop()]), wv.resolution, view.inputsOf(WAN.fields, wv).inputs.refers,
  ], ["kept", [["@Video1", "0.mp4"]], [["@Image1", "face-b.png"], ["@Image2", "body-b.png"], ["@Image3", "sheet-vid.png"], ["@Image4", "red.png"]], wv0.resolution, wanIn.refers]);
  const sv = MV.mergeValues(SEED.fields, view.initialValues(SEED.fields), sdIn);
  const sp = pg.panelOf(SEED, sv);
  check("M the form after the hand-off (Seedance): its three slots — Reference images 4, Reference videos the clip, Reference audios empty", [sp.media.map((g) => [g.field.name, g.items.length]), MV.clipInForm(SEEDM, sv) === CLIPU, MV.clipInForm(WANM, wv) === CLIPU], [[["reference_images", 4], ["reference_videos", 1], ["reference_audios", 0]], true, true]);

  // the per-slot picker
  const roleByUrl = Object.fromEntries(wanPics.map((p) => [p.url, p.role])) as Record<string, "face" | "body" | "expressions" | "outfit">;
  const ctx = { character: ELENA, roleByUrl, outfitNames: { [outfit!.url]: "red satin slip dress · going out" }, clip: { url: CLIPU, handle: "@lena.moves" } };
  const faceSlot = MV.slotInfoOf(ctx, { url: W.face!.url, kind: "image" });
  check("M the face slot: her two faces (★ the default, the alternative with its for_use tag), the current lit, its name; Library… and Upload", [
    faceSlot.role, faceSlot.label, faceSlot.name, faceSlot.options.map((o) => [o.label, o.star, o.tag, o.on]), faceSlot.library, faceSlot.upload,
  ], ["face", "Face", "Wan face", [["studio", true, null, false], ["Wan face", false, "alibaba/wan-3.0-prime", true]], true, true]);
  const sheetSlot = MV.slotInfoOf(ctx, { url: W.expressions!.url, kind: "image" });
  check("M the sheet slot: an unlabelled picture reads \"Expressions 2\"; the ★ one tagged image", sheetSlot.options.map((o) => [o.label, o.star, o.tag]), [["28 Sep sheet", true, "image"], ["Expressions 2", false, null]]);
  const vidSlot = MV.slotInfoOf(ctx, { url: CLIPU, kind: "video" });
  const outSlot = MV.slotInfoOf(ctx, { url: outfit!.url, kind: "image" });
  const fileSlot = MV.slotInfoOf(ctx, { url: `${S}/uploads/${USER}/prop.png`, kind: "image" });
  check("M the clip slot: the reel's clip (Upload, no Library — it holds pictures); the outfit: its name, Library… + Upload; another file: its name", [
    [vidSlot.role, vidSlot.name, vidSlot.options.map((o) => [o.label, o.on]), vidSlot.library, vidSlot.upload], [outSlot.role, outSlot.name, outSlot.options.length, outSlot.library], [fileSlot.role, fileSlot.name],
  ], [["video", "@lena.moves", [["The clip · @lena.moves", true]], false, true], ["outfit", "red satin slip dress · going out", 0, true], ["file", "prop.png"]]);
  const menu = render("M SlotMenuView face", el(SlotMenuView, { slot: faceSlot, onPick: noop, onLibrary: noop, onUpload: noop }));
  check("M the picker's markup: 2 options (one selected), ★ her default, the tag in mono, then Library… · Upload", [
    count(menu, 'role="option"'), count(menu, 'aria-selected="true"'), text(menu).includes("★ her default"), count(menu, '<span class="tag">alibaba/wan-3.0-prime</span>'), count(menu, 'class="sep"'), /data-slot-library="true">Library…</.test(menu), /data-slot-upload="true">Upload</.test(menu),
  ], [2, 1, true, 1, 1, true, true]);
  const phoneMenu = render("M SlotMenuView phone", el(SlotMenuView, { slot: vidSlot, phone: true, onPick: noop, onLibrary: noop, onUpload: noop }));
  check("M the clip's picker (phone): the clip, Upload, no Library…", [count(phoneMenu, 'class="pg-slotlist phone"'), count(phoneMenu, "data-slot-library"), count(phoneMenu, "data-slot-upload")], [1, 0, 1]);
  const withSlots = render("InputsPanel Wan · Do manually", el(InputsPanel, {
    model: WAN, values: wv, phone: false, uploading: {}, onValue: noop, onFiles: noop, onUrl: noop, onRemove: noop, onBadUrl: noop,
    slotOf: (_g: unknown, it: { url: string; kind: "image" | "video" }) => MV.slotInfoOf(ctx, it),
    slotActions: () => ({ onPick: noop, onLibrary: noop, onUpload: noop }),
    head: el(ManualHeadView, { character: { name: "Elena", avatar: null }, clip: null, error: null, outfit: null, note: "", onNote: noop, phone: false }),
  }));
  check("M the panel with the hand-off: the block first, then the prompt; every file in a slot with its picker (1 clip + 4 pictures), the roles' words, the names", [
    withSlots.indexOf("data-manual") < withSlots.indexOf("pg-prompt"), count(withSlots, 'class="pg-slot video"'), count(withSlots, 'class="pg-slot image"'),
    [...withSlots.matchAll(/data-slot="([a-z]+)"><span class="r">([A-Za-z]+)<\/span>/g)].map((m) => [m[1], m[2]]),
    [...withSlots.matchAll(/<span class="pg-slotnm" title="[^"]*">([^<]+)<\/span>/g)].map((m) => m[1]), text(withSlots).includes("Preparing the clip…"),
  ], [true, 1, 4, [["video", "Clip"], ["face", "Face"], ["body", "Body"], ["expressions", "Expressions"], ["outfit", "Outfit"]], ["@lena.moves", "Wan face", "Body 2", "Expressions 2", "red satin slip dress · going out"], true]);
  const plain = render("InputsPanel Wan · no hand-off", el(InputsPanel, { model: WAN, values: wv, phone: false, uploading: {}, onValue: noop, onFiles: noop, onUrl: noop, onRemove: noop, onBadUrl: noop }));
  check("M without the hand-off the panel is as before (no slots, no block)", [count(plain, "pg-slot"), count(plain, "data-manual")], [0, 0]);
  const row = (o: Record<string, unknown>) => ({ mode: "auto", auto: { kind: "pick", pick: null }, byHand: null, onMode: noop, onTryAgain: noop, onLibrary: noop, phone: false, ...o });
  const RED = { id: OUT.id, url: OUT.url, name: "red satin slip dress · going out" };
  const head = render("M ManualHeadView", el(ManualHeadView, { character: { name: "Elena", avatar: null }, clip: { handle: "@lena.moves", seconds: 11.2 }, error: null, outfit: row({ auto: { kind: "default", outfit: RED } }), note: "", onNote: noop, phone: false }));
  check("M the block: Do manually · Elena · @lena.moves · 0:11; the Outfit row (her ★ default under Auto); the note", [text(head).includes("Do manually"), text(head).includes("@lena.moves · 0:11"), count(head, 'data-field="outfit"'), text(head).includes("Auto · red satin slip dress · going out"), text(head).includes("★ her default"), count(head, 'aria-label="Note to the agent"')], [true, true, 1, true, true, 1]);
  // the Outfit row = the Copy sheet's control (Daniel: "it should be a selection, it should open the wardrobe")
  const longName = "x".repeat(70);
  const picked = render("M OutfitRowView auto picked", el(OutfitRowView, row({ auto: { kind: "pick", pick: { kind: "picked", pickId: "p1", outfit: { id: "o2", url: `${S}/wardrobe/${USER}/outfit/jeans.png`, name: longName }, reason: "Jeans for the street scene.", frames: [] } } })));
  check("M the Outfit row: Auto · Pick… · Own clothes · None (Auto lit); the pick as its value (cut at 60), the reason, Try again, \"Outfit pick · Haiku 5.5 · under $0.01\"; no list, no menu", [
    [...picked.matchAll(/data-mode="([a-z]+)">([^<]+)</g)].map((m) => [m[1], m[2]]), /aria-checked="true" class="on" data-mode="auto"/.test(picked),
    text(picked).includes(`Auto · ${"x".repeat(59)}…`), text(picked).includes("Jeans for the street scene."), /data-try-again="true">Try again</.test(picked), text(picked).includes("Outfit pick · Haiku 5.5 · under $0.01"),
    count(picked, "<img"), count(picked, "pg-menu") + count(picked, 'role="listbox"') + count(picked, 'role="option"'),
  ], [[["auto", "Auto"], ["pick", "Pick…"], ["own", "Own clothes"], ["none", "None"]], true, true, true, true, true, 1, 0]);
  const reading = render("M OutfitRowView auto reading", el(OutfitRowView, row({ auto: { kind: "pick", pick: { kind: "reading" } } })));
  const failedPick = render("M OutfitRowView auto failed", el(OutfitRowView, row({ auto: { kind: "pick", pick: { kind: "failed", reason: "Haiku 5.5 didn't pick one — try again or pick by hand." } } })));
  check("M … reading: \"Haiku 5.5 is reading 6 frames\" (Try again off); failed: the server's words (the slot falls back to None)", [
    text(reading).includes("Haiku 5.5 is reading 6 frames"), /<button type="button" class="cs-ol" disabled=""/.test(reading), text(failedPick).includes("Haiku 5.5 didn't pick one — try again or pick by hand."),
  ], [true, true, true]);
  const pickNone = render("M OutfitRowView pick", el(OutfitRowView, row({ mode: "pick" })));
  const pickHand = render("M OutfitRowView pick hand", el(OutfitRowView, row({ mode: "pick", byHand: RED })));
  const own = render("M OutfitRowView own", el(OutfitRowView, row({ mode: "own", phone: true })));
  const none = render("M OutfitRowView none", el(OutfitRowView, row({ mode: "none" })));
  check("M … Pick…: the wardrobe in the Library (Open the Library), then \"Picked · <name>\" with its thumb; Own clothes / None: the sheet's words; the phone's labels", [
    text(pickNone).includes("Pick from her wardrobe in the Library."), /data-open-library="true">Open the Library</.test(pickNone), text(pickHand).includes("Picked · red satin slip dress · going out"), count(pickHand, "<img"),
    text(own).includes("She keeps the clothes from the reel."), /data-mode="own">Own</.test(own), text(none).includes("No outfit reference. Wan follows the prompt."),
  ], [true, true, true, 1, true, true, true]);
  const autoP = { kind: "picked" as const, outfit: { id: "o2", url: "j.png", name: "jeans" } };
  check("M Auto's rule: her ★ default wins (no call); else the pick (asked once when none yet); a failed pick → no outfit (None)", [
    MV.autoUrlOf(MV.autoOutfitOf(RED, autoP)), MV.autoNeedsPickOf(MV.autoOutfitOf(RED, null)), MV.autoNeedsPickOf(MV.autoOutfitOf(null, null)), MV.autoUrlOf(MV.autoOutfitOf(null, autoP)),
    MV.autoUrlOf(MV.autoOutfitOf(null, { kind: "failed", reason: "x" })), MV.autoUrlOf(MV.autoOutfitOf(null, { kind: "reading" })),
  ], [RED.url, false, true, "j.png", null, null]);
  // the scroll invariant: the hand-off's block is inside the panel's body, the one scroller of the desktop panel
  const css = readFileSync("src/components/playground/playground.css", "utf8");
  check("M the panel's body scrolls (flex 1 · min-height 0 · overflow auto) and the block is rendered by InputsPanel inside it", [
    /\.pg-inputs \.body\{flex:1;min-height:0;overflow:auto/.test(css), /<div className="body">[\s\S]*?\{panel\}[\s\S]*?<\/div>/.test(readFileSync("src/components/playground/ModelPage.tsx", "utf8")),
  ], [true, true]);
  check("M the outfit in the list: put after her pictures, replaced in place, taken out", [
    MV.withOutfit(["c.mp4", "f.png", "b.png"], null, "o.png", { "f.png": "face", "b.png": "body" }), MV.withOutfit(["f.png", "o.png", "c.mp4"], "o.png", "p.png", {}), MV.withOutfit(["f.png", "o.png", "c.mp4"], "o.png", null, {}),
  ], [["c.mp4", "f.png", "b.png", "o.png"], ["f.png", "p.png", "c.mp4"], ["f.png", "c.mp4"]]);
  check("M a slot's file replaced in place (a list keeps its order; a single slot is the value)", [MV.withReplaced(true, ["a", "b", "c"], 1, "x"), MV.withReplaced(false, "a", 0, "x")], [["a", "x", "c"], "x"]);

  // Prepare: the menu
  const onWan = MV.prepareMenuOf(WANM.model);
  const onSeed = MV.prepareMenuOf(SEEDM.model);
  check("M the Prepare menu: only the page's model's workflow enabled; the other greyed \"switch the model first\"; another model: none", [
    onWan.map((i) => [i.label, i.enabled, i.hint]), onSeed.map((i) => i.enabled), MV.prepareMenuOf("alibaba/wan-3.0/reference-to-video").some((i) => i.enabled),
  ], [[["Wan 3.0", true, null], ["Seedance 2.5", false, "switch the model first"]], [false, true], false]);
  const pm = render("M PrepareMenuView", el(PrepareMenuView, { items: onWan, busy: false, onPick: noop }));
  check("M the menu's markup: Wan 3.0 · Seedance 2.5 (aria-disabled, its hint)", [[...pm.matchAll(/data-prepare="([a-z]+)"/g)].map((m) => m[1]), count(pm, 'aria-disabled="true"'), count(pm, '<span class="h">switch the model first</span>')], [["wan", "seedance"], 1, 1]);
  check("M the request: the slots' pictures per role, the outfit's id (null = none), the note → extra; the voice only for Seedance", [
    MV.prepareBodyOf(WANM, { clip: CLIPU, characterId: CH, picks: W, outfitId: OUT.id, voice: "v.mp3", note: "  slower   turn " }),
    MV.prepareBodyOf(SEEDM, { clip: CLIPU, characterId: CH, picks: SD, outfitId: null, voice: "v.mp3" }).voice,
  ], [{ workflow: "builtin:video", clip: CLIPU, character_id: CH, outfit_id: OUT.id, pictures: { face: W.face!.url, body: W.body!.url, expressions: W.expressions!.url }, extra: "slower turn" }, "v.mp3"]);

  // the answer → the form
  const TRIM = `${S}/uploads/${USER}/trims/0-14.mp4`;
  const RUN = "5e35aa00-0000-4000-8000-000000000001";
  const wanView = {
    id: RUN, status: "paused", inputs: { clip: TRIM }, cost: { llmUsd: 0.0049, paidUsd: 0 },
    steps: [
      { key: "measure", title: "Measure the clip", status: "done", usd: 0, outputs: { seconds: 14.0 } },
      { key: "who", title: "Characters", status: "done", usd: 0, outputs: { references: { face: { url: W.face!.url }, body: { url: `${S}/x/other-body.png` }, expressions: { url: W.expressions!.url }, outfit: { url: OUT.url } } } },
      { key: "analysis", title: "Who is who", status: "done", usd: 0.0049, outputs: {} },
      { key: "prompt", title: "Assemble the Wan prompt", status: "done", usd: 0, outputs: { promptWire: "Task: replace the woman in @Video1 with @Image1.", prompt: "Task: …\n", refers: [{ url: W.face!.url, type: "image" }, { url: `${S}/x/other-body.png`, type: "image" }, { url: W.expressions!.url, type: "image" }, { url: OUT.url, type: "image" }, { url: TRIM, type: "video" }] } },
      { key: "settings", title: "Video settings", status: "done", usd: 0, outputs: { settings: { resolution: "480p", duration: 14, ratio: "adaptive", audio: true, enable_thinking: false } } },
      { key: "video", title: "Wan 3.0", status: "pending", usd: 0, outputs: null },
    ],
  };
  const wanAns = MV.preparedInputsOf(WANM, wanView);
  check("M the paused run → Wan's inputs: promptWire, the refers as the workflow sends them (the trimmed clip), the settings", wanAns, {
    prompt: "Task: replace the woman in @Video1 with @Image1.", refers: wanView.steps[3].outputs!.refers, resolution: "480p", duration: 14, ratio: "adaptive", audio: true, enable_thinking: false,
  });
  const notes = MV.preparedNotesOf(WANM, wanView, { clip: CLIPU, pictures: { face: W.face!.url, body: W.body!.url, expressions: W.expressions!.url }, outfitUrl: OUT.url });
  check("M the notes: the clip trimmed to 14 s; the body picture is the one the workflow picked", notes, ["The clip was trimmed to 14 s.", "The body picture is the one the workflow picked."]);
  const filled = MV.preparedValues(WAN.fields, { ...wv, seed: "4242", prompt: "" }, { inputs: wanAns });
  const fp = pg.panelOf(WAN, filled);
  check("M … into the form: the prompt (editable text), the settings lit, the seed back to Random, @Video1 = the trimmed clip, the pictures in the workflow's order", [
    filled.prompt, filled.resolution, filled.duration, filled.audio, filled.enable_thinking, pg.seedShown(filled.seed), fp.media[0].items.map((i) => i.url === TRIM), fp.media[1].items.map((i) => i.url.split("/").pop()),
  ], ["Task: replace the woman in @Video1 with @Image1.", "480p", 14, true, false, "", [true], ["face-b.png", "other-body.png", "sheet-vid.png", "red.png"]]);
  const prep = MV.preparedOf(wanView);
  check("M the prepared block + its line: \"Prepared with Wan 3.0 · run 5e35 · $0.0049\" (a zero cost never shown)", [prep.run_id, prep.cost_usd, prep.steps.map((x) => x.key), MV.preparedLine(WANM, prep), MV.preparedLine(WANM, { ...prep, cost_usd: 0 })], [
    RUN, 0.0049, ["measure", "who", "analysis", "prompt", "settings"], "Prepared with Wan 3.0 · run 5e35 · $0.0049", "Prepared with Wan 3.0 · run 5e35",
  ]);
  const onRow = MV.preparedOf({ ...wanView, cost: { llmUsd: 0, paidUsd: 0 }, steps: wanView.steps.map((x) => (x.key === "analysis" ? { ...x, usd: 0, outputs: { usd: 0.005071 } } : x)) });
  check("M Wan's \"Who is who\" carries its cost onto the video's row (the step and the run read $0 while paused): the answer's own usd counts", [onRow.cost_usd, MV.preparedLine(WANM, onRow)], [0.005071, "Prepared with Wan 3.0 · run 5e35 · $0.0051"]);
  const sdView = {
    id: RUN, status: "paused", inputs: { clip: CLIPU }, cost: { llmUsd: 0.021, paidUsd: 0 },
    steps: [
      { key: "measure", title: "Measure the clip", status: "done", outputs: { seconds: 11.2 } },
      { key: "who", title: "Character", status: "done", outputs: { references: { face: { url: SD.face!.url } } } },
      { key: "settings", title: "Video settings", status: "done", outputs: { prompt: "She steps forward… @Image1", images: sdIn.reference_images, audios: null, settings: { resolution: "720p", duration: 11, ratio: "9:16", generate_audio: true, watermark: false, output_format: "mp4" } } },
    ],
  };
  const sdAns = MV.preparedInputsOf(SEEDM, sdView);
  const sdFilled = MV.preparedValues(SEED.fields, sv, { inputs: sdAns });
  check("M Seedance: the checked prompt, the images in citation order, NO video (the reel is never sent), the settings; the note says so", [
    sdAns.prompt, (sdAns.reference_images as string[]).length, sdAns.reference_videos, sdAns.reference_audios, sdFilled.resolution, sdFilled.duration, sdFilled.ratio, (sdFilled.reference_videos as string[]).length,
    MV.preparedNotesOf(SEEDM, sdView, { clip: CLIPU, pictures: { face: SD.face!.url } }),
  ], ["She steps forward… @Image1", 4, [], [], "720p", 11, "9:16", 0, ["The clip is not sent to Seedance 2.5 — Gemini watched it and wrote the prompt."]]);
  const failed = { id: RUN, status: "failed", error: "Step check: failed", steps: [{ key: "check", title: "Check the prompt", status: "failed", error: "the prompt cites @Image5, which is not sent" }] };
  check("M a failed preparation: the step's title and words", MV.preparedErrorOf(failed), "Check the prompt: the prompt cites @Image5, which is not sent");
  const line = render("M PrepareLineView done", el(PrepareLineView, { s: { state: "done", line: MV.preparedLine(WANM, prep), runId: RUN, notes } }));
  const lineFail = render("M PrepareLineView failed", el(PrepareLineView, { s: { state: "failed", error: MV.preparedErrorOf(failed), runId: RUN } }));
  const lineRun = render("M PrepareLineView running", el(PrepareLineView, { s: { state: "running", label: MV.MANUAL_COPY.preparing("Wan 3.0") } }));
  check("M the line: the words + Open the run (History), the notes; a failure's words; \"Preparing with Wan 3.0…\" (counts only, no spinner)", [
    text(line).startsWith("Prepared with Wan 3.0 · run 5e35 · $0.0049Open the run"), /href="\/history\?run=5e35aa00-0000-4000-8000-000000000001"/.test(line), count(line, 'class="nt"'),
    text(lineFail), text(lineRun), /spinner|%/.test(lineRun),
  ], [true, true, 2, "Not prepared — Check the prompt: the prompt cites @Image5, which is not sent" + "Open the run", "Preparing with Wan 3.0…", false]);
}

// ── G · every render: no provider name, no <video> at rest ───────────────────────────────────────────────────────────
{
  // a catalogue tile's cover is the model's own picture on the catalog's host (the entry's coverUrl — docs/MODELS.md
  // "Decided" (1)): an <img src>, never a word; everything else must not name the provider
  const strip = (html: string) => html.replace(/<img [^>]*src="https:\/\/static\.atlascloud\.ai\/[^"]*"[^>]*>/g, "<img>");
  const named = RENDERS.filter((r) => /atlas/i.test(strip(r.html).replace(/Atlas key/g, ""))).map((r) => r.name);
  check(`no provider name in any of the ${RENDERS.length} renders (markup and text; the covers' src aside)`, named, []);
  const videos = RENDERS.filter((r) => count(r.html, "<video") > 0).map((r) => r.name);
  check("no <video> at rest in any render", videos, []);
  const files = [
    "src/components/models/ModelPicker.tsx", "src/components/models/modelsView.ts",
    "src/components/playground/Catalog.tsx", "src/components/playground/ModelPage.tsx", "src/components/playground/InputsPanel.tsx", "src/components/playground/catalogView.ts",
    "src/components/playground/modelPageView.ts", "src/components/playground/useModelRuns.ts", "src/components/playground/usePlaygroundData.ts",
    // M1 (2026-10-16)
    "src/components/playground/manualView.ts", "src/components/playground/ManualParts.tsx", "src/components/playground/SlotPicker.tsx", "src/components/playground/useManual.ts",
  ];
  const code = files.map((f) => readFileSync(f, "utf8")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  check("the code's <video>: only the stage's player (after a click on the still)", count(code, /<video\b/), 1);
  check("the strings never name the provider (\"Atlas key\" is the key's name — Daniel 2026-10-07)", [...code.matchAll(/["'`][^"'`\n]*atlas[^"'`\n]*["'`]/gi)].map((m) => m[0]).filter((s) => !/^["'`]atlas:/.test(s) && !/Atlas key/.test(s) && !/^["'`]@\//.test(s)), []);
}

console.log(`${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);

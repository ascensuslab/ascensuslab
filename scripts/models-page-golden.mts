// Models page golden (2026-10-07, docs/MODELS.md §5 "As built — F"; the designer's handoff design/handoff-agentic-2026-10-06
// CHANGES.md "Models", chosen 1a, phone 1c): offline (fetch blocked), no browser. The page's pure parts and its components
// rendered to a string (react-dom/server — effects never run: what a page paints first), on the saved schemas
// (scripts/fixtures/models/) normalised by slice A's normalizeSchema and the committed snapshot:
//   A  FieldRow per kind — a textarea with its "412 / 2,500" counter, a seg (≤ 5 options; numbers in mono), a dropdown
//      (> 5; a duration's "5 s", "Smart" kept; a slider that keeps its enum), a toggle "on" / "off", a slider + its mono
//      box, a number (a seed's "random each run"), an upload ("Drop an image · or click", the accept, filled: a picture
//      through thumbUrl, a video as its still, a sound as the glyph), uploads ("1 / 14", the add slot, none at the
//      maximum), a json list ("+ Add an element · 0 / 6"), one JSON value, "required", the description's clamp + title;
//      SchemaForm — hidden fields never rendered, the "Advanced N" fold closed by default, its fields under it when open
//   B  the form's data — controlOf, initialValues (the defaults), valuesFrom (an example / a run → the form), inputsOf
//      (Wan's refers[{ url, type }], numbers, JSON, empties left out), missingOf (labels, in order), estimateInputs
//      (data: URIs left out), estimableInputs + slice A's validateInputs / estimateUsd (the estimate route's flow)
//   C  the run column — blockedReasons' order and words; costView's "≈ " / "≤ " rules and the note ("1080P · Sound
//      enabled · $0.143 / s × 5 s", smart length, characters, "per run"); tierRows ("4 price tiers", the matched one
//      lit); ModelRun rendered: the reasons replace the note, Run at aria-disabled, "Run ⌘⏎" last; the phone bar
//   D  the picker — fmtRate / fmtCost, lowestPrice on the real catalog ("$0.0952 / s", "$0.028 / image", "$0.10 / 1K
//      chars"), pickerTag (HOT only), vendorName, pickerGroups (curated by default + "+ N more · search to find them", "Show all",
//      the search over every model, the kinds, "Nothing matches “q”"); ModelPicker rendered on the real lists
//   E  the runs — runStage / runWhen / runCostText / runAgent; ModelRuns rendered (queued, generating: the blurred
//      input + the tint, done video / image / sound, failed "failed · nothing charged" + the reason verbatim, the
//      agent's plug + "mac"), the empty states' exact strings; the lightbox's rail (Cost "$0.48 · on your key", Time,
//      Length, Why, Inputs sent N, Reuse · Download)
//   F  the shell — the dock's Models item between Batch monitor and Trending, its title; destOf("/models"); the
//      Account sheet's phone-only Models row; History's Reuse on a run → /models?run=<id> (runHref, canReuse /
//      reuseHref) and the page consuming the param (readRunParam / withoutRunParam); ModelsNext's first paint
//   G  every render above: no provider name in any string; no <video> at rest (the lightbox's stage is the one)
//   npm run models:page-golden        exit 0 = N/N OK; otherwise the failures, exit 1
import { readFileSync } from "node:fs";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { CatalogEntry, CatalogModel, FieldSpec, ModelEstimate, RunParams } from "@/lib/models/types";
import type { Job } from "@/lib/jobs";

process.env.CLOUDFLARE_R2_PUBLIC_URL = "https://storage.realstagram.ai";
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  throw new Error(`models page golden is offline: fetch ${url}`);
}) as typeof fetch;

const { normalizeSchema, exampleInputsFrom } = await import("@/lib/models/schema");
const { validateInputs, estimateUsd } = await import("@/lib/models/validate");
const view = await import("@/components/models/modelsView");
const FieldRowMod = await import("@/components/models/FieldRow");
const SchemaFormMod = await import("@/components/models/SchemaForm");
const ModelRunMod = await import("@/components/models/ModelRun");
const ModelRunsMod = await import("@/components/models/ModelRuns");
const ModelPickerMod = await import("@/components/models/ModelPicker");
const ModelLightboxMod = await import("@/components/models/ModelLightbox");
const ModelsNextMod = await import("@/components/models/ModelsNext");
const { dockItems } = await import("@/components/rail/Dock");
const { destOf } = await import("@/components/rail/AppShell");
const snapshot = (await import("@/lib/models/catalog.snapshot.json")).default as unknown as { models: CatalogEntry[] };
const curatedJson = (await import("@/lib/models/curated.json")).default as unknown as Record<string, NonNullable<CatalogEntry["curated"]>>;

// tsx loads the .tsx components as CommonJS: a default import is then the whole module — take its `default`
type AnyComp = (props: never) => ReactElement | null;
const comp = (m: unknown): AnyComp => {
  const d = (m as { default?: unknown }).default;
  return (typeof d === "function" ? d : (d as { default: unknown }).default) as AnyComp;
};
const FieldRow = comp(FieldRowMod);
const SchemaForm = comp(SchemaFormMod);
const ModelRun = comp(ModelRunMod);
const ModelRuns = comp(ModelRunsMod);
const ModelPicker = comp(ModelPickerMod);
const ModelLightbox = comp(ModelLightboxMod);
const ModelsNext = comp(ModelsNextMod);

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
const imgSrcs = (html: string) => [...html.matchAll(/<img [^>]*src="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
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
const SEEDANCE = modelOf("bytedance/seedance-2.5/image-to-video");
const field = (m: CatalogModel, name: string) => m.fields.find((f) => f.name === name)!;
const noop = () => {};
const row = (f: FieldSpec, value: unknown, extra: Record<string, unknown> = {}) =>
  render(`FieldRow ${f.name}`, el(FieldRow, { f, value, onChange: noop, onFiles: noop, ...extra }));

// ── A · FieldRow per kind ──────────────────────────────────────────────────────────────────────────────────────────
{
  const prompt = field(KLING, "prompt");
  check("fixture: Kling's prompt is a textarea with a 2,500 maximum", [prompt.kind, prompt.maxLength], ["textarea", 2500]);
  const ta = row(prompt, "x".repeat(412));
  check("textarea: the Textarea (rs-textarea md-ta)", count(ta, /<textarea class="rs-textarea md-ta"/), 1);
  check("textarea: the counter \"412 / 2,500\" in mono", count(ta, '<span class="c num">412 / 2,500</span>'), 1);
  check("textarea: the label", count(ta, '<span class="l">Prompt</span>'), 1);
  check("textarea: not required → no \"required\"", count(ta, ">required<"), 0);
  check("textarea: the description clamped, all of it on hover", count(ta, /<span class="md-f-desc" title="The positive prompt[^"]*">/), 1);
  const noMax = row(field(KLING, "negative_prompt"), "");
  check("textarea without a maximum: no counter", count(noMax, 'class="c num"'), 0);
  const req = row(field(WAN, "prompt"), "");
  check("required: \"required\" in the head", count(req, '<span class="r">required</span>'), 1);

  const res = row(field(KLING, "resolution"), "1080P");
  check("select ≤ 5: the seg (.st-seg md-seg), one radio per option", [count(res, 'class="st-seg md-seg"'), count(res, 'role="radio"')], [1, 2]);
  check("select ≤ 5: the value is on", count(res, /aria-checked="true" class="on">1080P</), 1);
  const nums = row(field(NANO, "resolution"), "2k");
  check("select ≤ 5: string values are not mono", count(nums, 'class="num"'), 0);
  const numSeg: FieldSpec = { name: "num_images", label: "Num images", description: "", kind: "select", required: false, options: [1, 2, 3, 4].map((n) => ({ value: n, label: String(n) })) };
  const ns = row(numSeg, 2);
  check("select ≤ 5: number values in mono, the value on", [count(ns, 'class="num"'), count(ns, 'class="on num">2<')], [3, 1]);

  const dur = row(field(KLING, "duration"), 5);
  check("select > 5: a dropdown", [count(dur, "<select"), count(dur, "<option")], [1, 13]);
  check("dropdown: a numeric duration reads \"5 s\"", count(dur, '<option value="5" selected="">5 s</option>'), 1);
  check("dropdown: the chevron is drawn in the tokens (an svg, not a data: URL)", count(dur, 'class="md-chev"'), 1);
  const wanDur = row(field(WAN, "duration"), -1);
  check("dropdown: Wan's -1 keeps its label \"Smart\"", count(wanDur, '<option value="-1" selected="">Smart</option>'), 1);
  const empty = row(field(NANO, "aspect_ratio"), "");
  check("dropdown with no value: \"Select\" first", count(empty, '<option value="" selected="">Select</option>'), 1);
  const sd = field(SEEDANCE, "duration");
  check("fixture: Seedance's duration is a slider that keeps its enum", [sd.kind, (sd.options?.length ?? 0) > 5], ["slider", true]);
  check("a slider with an enum is a dropdown", view.controlOf(sd), "dropdown");

  const snd = row(field(KLING, "sound"), true);
  check("boolean on: .st-toggle on + \"on\"", [count(snd, '<span class="st-toggle on" aria-hidden="true"></span>on'), count(snd, 'role="switch"')], [1, 1]);
  const off = row(field(KLING, "multi_shot"), false);
  check("boolean off: .st-toggle + \"off\"", count(off, '<span class="st-toggle" aria-hidden="true"></span>off'), 1);

  const cfg = row(field(KLING, "cfg_scale"), 0.5);
  check("slider: the range + its value in a mono box", [count(cfg, 'type="range"'), count(cfg, '<span class="md-rbox num">0.50</span>')], [1, 1]);
  check("slider: the step's decimals", [FieldRowMod.sliderText(0.5, 0.01), FieldRowMod.sliderText(3, 1), FieldRowMod.sliderText(3, undefined)], ["0.50", "3", "3"]);

  const seed = row(field(WAN, "seed"), "");
  check("integer seed: a mono field, \"random each run\" when empty", count(seed, /<input class="md-num" inputMode="numeric" placeholder="random each run" aria-label="Seed" value=""\/>/), 1);
  const steps: FieldSpec = { name: "steps", label: "Steps", description: "", kind: "integer", required: false };
  check("another integer: no placeholder", count(row(steps, "30"), "placeholder"), 0);

  const img = field(KLING, "image");
  const up0 = row(img, "");
  check("upload empty: the 104×140 .st-dash", count(up0, 'class="st-dash md-drop"'), 1);
  check("upload empty: \"Drop an image · or click\"", text(up0).includes("+Drop an imageor click"), true);
  check("upload: the accept from f.accept", count(up0, 'accept="image/*"'), 1);
  check("upload: a video slot says \"Drop a video\"", FieldRowMod.dropWord("video"), "Drop a video");
  check("upload: any → \"Drop a file\", no accept", [FieldRowMod.dropWord("any"), count(row(field(WAN, "file"), ""), "accept=")], ["Drop a file", 0]);
  check("upload busy: \"Uploading\", no spinner", text(row(img, "", { uploading: 1 })).includes("Uploading"), true);
  const upImg = row(img, `${S}/uploads/${USER}/face.png`);
  check("upload filled: the picture through thumbUrl (200) + a ✕", [imgSrcs(upImg), count(upImg, 'class="st-x"')], [[`${S}/cdn-cgi/image/width=200,quality=78,format=auto/uploads/${USER}/face.png`], 1]);
  const upVid = row({ ...img, accept: "video" }, `${S}/uploads/${USER}/clip.mp4`);
  check("upload filled with a video: its poster still, no <video>", [imgSrcs(upVid), count(upVid, "<video")], [[`${S}/cdn-cgi/image/width=200,quality=78,format=auto/uploads/${USER}/clip.mp4.poster.jpg`], 0]);
  const upSnd = row({ ...img, accept: "audio" }, "data:audio/mpeg;base64,AAAA");
  check("upload filled with a sound (data: URI): the speaker glyph", [count(upSnd, 'data-glyph="audio"'), count(upSnd, "<img")], [1, 0]);

  const images = field(NANO, "images");
  check("fixture: Nano Banana's images take 14", [images.kind, images.maxItems], ["uploads", 14]);
  const ups = row(images, [`${S}/uploads/${USER}/a.jpg`]);
  check("uploads: 72×96 thumbs + the add slot + \"1 / 14\"", [count(ups, 'class="md-upi"'), count(ups, 'class="st-dash md-upadd"'), count(ups, '<span class="md-upn num">1 / 14</span>')], [1, 1, 1]);
  check("uploads: the add slot's word", text(ups).includes("+image"), true);
  const full = row(images, Array.from({ length: 14 }, (_, i) => `${S}/uploads/${USER}/${i}.jpg`));
  check("uploads at the maximum: no add slot, \"14 / 14\"", [count(full, "md-upadd"), count(full, ">14 / 14<")], [0, 1]);
  const refers = row(field(WAN, "refers"), [`${S}/uploads/${USER}/clip.mp4`, `${S}/uploads/${USER}/face.png`]);
  check("uploads (any): a video's still + a picture, \"2 / 20\", no <video>", [imgSrcs(refers).length, count(refers, ">2 / 20<"), count(refers, "<video")], [2, 1, 0]);

  const mp = field(KLING, "multi_prompt");
  check("fixture: Kling's multi_prompt is a json list of 6", [mp.kind, mp.maxItems], ["json", 6]);
  const items = row(mp, []);
  check("json list: \"+ Add an element · 0 / 6\"", text(items).includes("+ Add an element · 0 / 6"), true);
  const items2 = row(mp, ['{"prompt":"a"}', "{oops"], { bad: "element 2 is not JSON yet — it is left out" });
  check("json list: an element each (a JSON text), the local word", [count(items2, 'class="md-item"'), count(items2, 'class="md-json"'), text(items2).includes("Element 2"), count(items2, 'class="md-hint"')], [2, 2, true, 1]);
  const whole: FieldSpec = { name: "voice_ids", label: "Voice ids", description: "", kind: "json", required: false };
  check("one JSON value: a mono JSON text", count(row(whole, '["a"]'), 'class="md-json solo"'), 1);
  const line = row(field(WAN, "link"), "");
  check("text: a one-line field (a link: \"https://\")", count(line, /<input class="md-line" placeholder="https:\/\/" aria-label="Link" value=""\/>/), 1);

  // SchemaForm: hidden never, the fold
  const sf = (m: CatalogModel, advOpen: boolean) =>
    render(`SchemaForm ${m.id} ${advOpen}`, el(SchemaForm, { model: m, values: view.initialValues(m.fields), onChange: noop, advOpen, onAdvToggle: noop }));
  const nb = sf(NANO, false);
  check("SchemaForm: hidden fields never rendered (model, the sync / base64 switches)", [count(nb, 'data-field="model"'), count(nb, 'data-field="enable_sync_mode"'), count(nb, 'data-field="enable_base64_output"')], [0, 0, 0]);
  check("SchemaForm: the fields in the server's order", [...nb.matchAll(/data-field="([^"]+)"/g)].map((m) => m[1]), ["images", "prompt", "aspect_ratio", "resolution", "thinking_level", "enable_web_search"]);
  check("SchemaForm: \"Advanced 3\" folded, closed by default", [text(nb).includes("Advanced 3"), count(nb, 'aria-expanded="false"'), count(nb, 'data-field="top_p"')], [true, 1, 0]);
  const nbOpen = sf(NANO, true);
  check("SchemaForm: open → its fields under it, in order", [...nbOpen.matchAll(/data-field="([^"]+)"/g)].map((m) => m[1]).slice(-3), ["top_p", "temperature", "seed"]);
  check("SchemaForm: no fold when nothing is advanced", count(sf(KLING, false), "md-fold"), 0);
}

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

  const blocked = render("ModelRun blocked", el(ModelRun, { model: NANO, picked: true, estimate: null, values: view.initialValues(NANO.fields), reasons: view.blockedReasons({ picked: true, missing: ["Images", "Prompt"], keySaved: false }), onRun: noop, onReason: noop }));
  check("ModelRun blocked: the reasons replace the note, in order", [...blocked.matchAll(/<button type="button" class="why">([^<]+)<\/button>/g)].map((m) => m[1].replace(/&amp;/g, "&")), ["Fill in Images, Prompt", KEY_WORDS]);
  check("ModelRun blocked: no note, no \"on your key\"", text(blocked).includes("on your key"), false);
  check("ModelRun blocked: Run at .45 (aria-disabled)", count(blocked, /class="st-primary md-go" aria-disabled="true"/), 1);
  check("ModelRun: \"6 price tiers\"", text(blocked).includes("6 price tiers"), true);
  check("ModelRun: Run ⌘⏎ is the column's last element", /Run <span class="k">⌘⏎<\/span><\/button><\/div>$/.test(blocked), true);
  const open = render("ModelRun open", el(ModelRun, { model: KLING, picked: true, estimate: ek, values: vk, reasons: [], onRun: noop, onReason: noop }));
  check("ModelRun open: the cost in mono, the note, \"on your key\"", [count(open, '<span class="md-cost num">$0.71</span>'), text(open).includes("1080P · Sound enabled · $0.143 / s × 5 s"), count(open, '<span class="k">on your key</span>')], [1, true, 1]);
  check("ModelRun open: the matched tier lit", count(open, /class="md-tier on" title="1080P · Sound enabled" aria-current="true"/), 1);
  check("ModelRun open: Run is live", count(open, "aria-disabled"), 0);
  const none = render("ModelRun none", el(ModelRun, { model: null, picked: false, estimate: null, values: {}, reasons: ["Pick a model"], onRun: noop, onReason: noop }));
  check("ModelRun nothing picked: \"—\", \"Pick a model\", no tiers", [count(none, '<span class="md-cost num">—</span>'), text(none).includes("Pick a model"), count(none, "md-tierh")], [1, true, 0]);
  const ph = render("ModelRun phone", el(ModelRun, { model: KLING, picked: true, estimate: ek, values: vk, reasons: ["Fill in Image", KEY_WORDS], onRun: noop, onReason: noop, phone: true }));
  check("ModelRun phone: pinned — the cost, the FIRST reason, Run", [count(ph, 'class="md-pbar"'), text(ph).includes("Fill in Image"), text(ph).includes("No key saved"), count(ph, /md-pgo" aria-disabled="true"[^>]*>Run</)], [1, true, false, 1]);
  const ph2 = render("ModelRun phone open", el(ModelRun, { model: KLING, picked: true, estimate: ek, values: vk, reasons: [], onRun: noop, onReason: noop, phone: true }));
  check("ModelRun phone: the note · on your key", text(ph2).includes("1080P · Sound enabled · $0.143 / s × 5 s · on your key"), true);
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

  const none = render("ModelRuns empty", el(ModelRuns, { runs: [], now: NOW, onOpen: noop }));
  check("runs empty: the exact words", text(none).includes("No runs yet — the agent’s and yours will show here"), true);
  check("runs empty: \"Runs 0 · this model · newest first\"", count(none, '<b>Runs</b><span class="n num">0</span><span class="s">this model · newest first</span>'), 1);
  const grid = render("ModelRuns", el(ModelRuns, { runs: [sending, queued, generating, doneVid, failed, doneImg, doneSnd], now: NOW, onOpen: noop }));
  const tile = (n: number) => grid.split('class="md-tile"')[n] ?? "";
  check("runs: one tile each, \"Runs 7\"", [count(grid, 'class="md-tile"'), count(grid, '<span class="n num">7</span>')], [7, 1]);
  check("runs sending / queued / generating: the stage's word top-left", [1, 2, 3].map((n) => /<span class="md-chip tl">([a-z]+)<\/span>/.exec(tile(n))?.[1]), ["sending", "queued", "generating"]);
  check("runs working: the first input blurred + the tint, no spinner", [count(tile(2), '<img class="blur"'), count(tile(2), 'class="st-vtint"'), count(grid, /spinner|rs-spin/)], [1, 1, 0]);
  check("runs working: the input through thumbUrl (400)", imgSrcs(tile(2)), [`${S}/cdn-cgi/image/width=400,quality=78,format=auto/uploads/${USER}/gym-01.jpg`]);
  check("runs: the agent's plug + \"mac\"", count(tile(2), /<span class="md-chip tr" title="started by the agent · token mac"><svg[^>]*>.*?<\/svg>mac<\/span>/), 1);
  check("runs: yours carry no agent chip", count(tile(5), "md-chip tr"), 0);
  check("runs done video: its poster still, \"▶ 0:05\", the cost", [imgSrcs(tile(4)), count(tile(4), '<span class="md-chip tl num">▶ 0:05</span>'), count(tile(4), '<span class="md-chip bl num">$0.48</span>')], [[`${S}/cdn-cgi/image/width=400,quality=78,format=auto/generations/${USER}/${gid(3)}/output_0.mp4.poster.jpg`], 1, 1]);
  check("runs failed: \"failed · nothing charged\" + the reason verbatim", count(tile(5), '<span class="md-fail"><b>failed · nothing charged</b><span>image aspect ratio must be between 1:2.5 and 2.5:1</span></span>'), 1);
  check("runs done image: the output through thumbUrl, its aspect, contain", [imgSrcs(tile(6))[0], count(tile(6), '<span class="md-chip tl num">4:5</span>'), count(tile(6), 'class="fit"')], [`${S}/cdn-cgi/image/width=400,quality=78,format=auto/generations/${USER}/${gid(5)}/output_0.png`, 1, 1]);
  check("runs done sound: the speaker glyph, no <img>", [count(tile(7), 'data-glyph="audio"'), count(tile(7), "<img")], [1, 0]);
  check("runs: when under the tile", [...grid.matchAll(/<span class="md-when num">([^<]+)<\/span>/g)].map((m) => m[1]), ["just now", "just now", "1 min ago", "17:41", "16:55", "yest. 21:03", "28 Sep 12:00"]);

  // the lightbox
  const lb = render("ModelLightbox", el(ModelLightbox, { runs: [doneVid, failed], openId: doneVid.id, onOpen: noop, model: KLING, now: NOW, onReuse: noop }));
  check("lightbox: the stage plays the video with sound (controls, not muted) — the only <video>", [count(lb, "<video"), count(lb, "controls"), count(lb, "muted")], [1, 1, 0]);
  check("lightbox rail: the name, \"status · when · who\"", [text(lb).includes("Kling v3.0 Pro Image-to-Video"), text(lb).includes("done · 17:41 · agent · mac")], [true, true]);
  check("lightbox rail: Cost \"$0.48 · on your key\", Time, Length", [...lb.matchAll(/<div><span>([A-Za-z]+)<\/span><b class="num">([^<]+)<\/b><\/div>/g)].map((m) => [m[1], m[2]]), [["Cost", "$0.48 · on your key"], ["Time", "131 s"], ["Length", "0:05"]]);
  check("lightbox rail: the Why fold is slice G's (WhyFold over jobNotes — closed, the author before the note)", [count(lb, /<details class="st-lbwritten st-why" data-why="true">/), text(lb).includes("Why: mac: same look with sound off"), count(lb, '<span class="by">agent · mac</span>')], [1, true, 1]);
  check("lightbox rail: the sent mark as History's dim line", count(lb, '<span class="sent" data-run-sent="true">↗ sent · agent · mac · 6 Oct 09:05</span>'), 1);
  check("lightbox rail: no Mark button on the Models page", /Mark sent|Unmark/.test(lb), false);
  check("lightbox rail: \"Inputs sent 5\" (closed)", [count(lb, /class="md-insbtn" aria-expanded="false"/), text(lb).includes("Inputs sent 5")], [1, true]);
  check("lightbox rail: Reuse · Download (the rail's foot)", count(lb, /<div class="md-lbgo"><button type="button" class="reuse"[^>]*>Reuse<\/button><button type="button" class="dl"[^>]*>Download<\/button><\/div>/), 1);
  const lbFail = render("ModelLightbox failed", el(ModelLightbox, { runs: [doneVid, failed], openId: failed.id, onOpen: noop, model: KLING, now: NOW, onReuse: noop }));
  check("lightbox failed: the stage says so with the reason; Cost \"$0 · nothing charged\"", [count(lbFail, /md-lbfail" data-run-stage="failed"><b>failed · nothing charged<\/b><span>image aspect ratio/), text(lbFail).includes("Cost$0 · nothing charged")], [1, true]);
  check("lightbox failed: no Why fold when there is no note; no sent line; you", [count(lbFail, "data-why"), count(lbFail, "data-run-sent"), text(lbFail).includes("16:55 · you")], [0, 0, true]);
  const rail = render("RunRail inputs", h(() => {
    const R = ModelLightboxMod.RunRail;
    return h(R, { j: doneVid, model: KLING, now: NOW });
  }));
  check("RunRail: the inputs' labels come from the model's fields", rail.includes("Inputs sent"), true);
  check("runOutputs: every output", ModelLightboxMod.runOutputs({ ...doneImg, images: [OUT(5, "png"), OUT(5, "png").replace("output_0", "output_1")] }).length, 2);
  check("runItemOf: a working run is its word", ModelLightboxMod.runItemOf(queued), { id: queued.id, statusWord: "queued" });
  check("runItemOf: a done video is output 0 with its poster", ModelLightboxMod.runItemOf(doneVid), { id: doneVid.id, url: OUT(3, "mp4"), video: true, poster: `${OUT(3, "mp4")}.poster.jpg` });
  check("runStatusLine", ModelLightboxMod.runStatusLine(failed, NOW), "failed · nothing charged · 16:55 · you");
}

const estK0: ModelEstimate = { usd: 0.714, row: "1080P · Sound enabled", unit: "/s", units: 5, estimated: false, text: "" };
// ── F · the shell ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const items = dockItems("/bulk/b1");
  const labels = items.map((i) => i.label);
  // the Workflows UI (2026-10-08): Feed · Workflows · Runs joined the dock; the old items stay until Daniel retires them
  check("dock: Models between Batch monitor and Trending (the dock with Feed / Workflows / Runs added, 2026-10-08)", labels, ["Feed", "Studio", "Characters", "Workflows", "Runs", "Bulk", "Batch monitor", "Models", "Trending", "Agent", "History"]);
  check("dock: Models → /models, its title", items.find((i) => i.dest === "models")?.title, "Models — the models the agent can run");
  check("dock: the Models href", items.find((i) => i.dest === "models")?.href, "/models");
  const dockSrc = readFileSync("src/components/rail/Dock.tsx", "utf8");
  check("dock: the icon is three stacked layers in the 24 grid", dockSrc.includes('models: "M12 3.5l8 4.5-8 4.5-8-4.5z M4 12.5l8 4.5 8-4.5 M4 16.5l8 4.5 8-4.5"'), true);
  check("shell: /models lights Models", [destOf("/models"), destOf("/history"), destOf("/")], ["models", "history", "studio"]);
  const tabSrc = dockSrc.slice(dockSrc.indexOf("function TabBar"), dockSrc.indexOf("export default function Dock"));
  check("phone tab bar unchanged (no Models tab)", [tabSrc.includes('"models"'), tabSrc.includes("/models")], [false, false]);
  const acct = readFileSync("src/components/rail/AccountPopover.tsx", "utf8");
  check("Account sheet: a phone-only \"Models\" row → /models", /\{phone && \(\s*<Link href="\/models" className="act" onClick=\{onClose\}>\s*Models\s*<\/Link>/.test(acct), true);
  // History's Reuse on a run → /models?run=<generationId>; the page reads it once and takes it out of the address
  const RID = "5d0f5c2a-aaaa-4bbb-8ccc-dddd00000009";
  check("runHref: the URL History's Reuse builds", view.runHref(RID), `/models?run=${RID}`);
  check("readRunParam: the run asked for; junk and none → null", [view.readRunParam(`?run=${RID}`), view.readRunParam("?run=../x"), view.readRunParam("?model=a"), view.readRunParam("")], [RID, null, null, null]);
  check("withoutRunParam: the param consumed, the rest kept", [
    view.withoutRunParam(`https://www.realstagram.ai/models?run=${RID}`),
    view.withoutRunParam(`/models?x=1&run=${RID}#top`),
    view.withoutRunParam("/models"),
  ], ["/models", "/models?x=1#top", "/models"]);
  const nextSrc = readFileSync("src/components/models/ModelsNext.tsx", "utf8");
  check("the page consumes ?run= at mount: replaceState, then the same Reuse", [
    /readRunParam\(window\.location\.search\)/.test(nextSrc),
    /window\.history\.replaceState\(window\.history\.state, "", withoutRunParam\(window\.location\.href\)\)/.test(nextSrc),
    /reuseRef\.current\(j\)/.test(nextSrc),
  ], [true, true, true]);
  const { canReuse, reuseHref } = await import("@/components/history/GenerationsScope");
  const histRow = (over: Record<string, unknown>) => ({ id: RID, provider_job_id: null, status: "completed", prompt: "", params: {}, image_urls: [], error: null, created_at: "2026-10-07T10:00:00Z", completed_at: null, ...over }) as never;
  const runRow = histRow({ mode: "model", params: { run: { model: KLING.id, name: KLING.name, kind: "video", task: "image-to-video", endpoint: "generateVideo", resultPath: "result", inputs: { prompt: "p" }, estimate: estK0, note: null, characterId: null, vertical: [] } } });
  const wanRow = histRow({ mode: "video", params: { prompt: "x" } });
  check("History: a model run's Reuse is on and opens the Models page with it", [canReuse(runRow), reuseHref(runRow)], [true, `/models?run=${RID}`]);
  check("History: a Wan row's Reuse still goes to the Studio", [canReuse(wanRow), reuseHref(wanRow)], [true, `/?reuse=${RID}`]);
  check("History: a failed run is reusable too (its inputs)", canReuse(histRow({ ...(runRow as object), status: "failed" })), true);

  const first = render("ModelsNext first paint", el(ModelsNext, {}));
  check("page first paint: the head's words", [text(first).includes("Models"), text(first).includes("the models the agent can run · priced on your key")], [true, true]);
  check("page first paint: \"Pick a model\" + its line; Run blocked", [count(first, '<div class="md-empty"><b>Pick a model</b><span>The form is made from the model’s own inputs.</span></div>'), count(first, 'aria-disabled="true"')], [1, 1]);
  check("page desktop: picker · form · run column, side by side", /<div class="md-body"><div class="md-pick">.*<div class="md-main">.*<div class="st-run md-run">/.test(first), true);
  const layout = readFileSync("src/app/(app)/layout.tsx", "utf8");
  check("the page stylesheet is loaded by the (app) layout", layout.includes('import "@/components/models/models.css";'), true);
  const css = readFileSync("src/components/models/models.css", "utf8");
  check("models.css: no new tokens (no custom property is defined)", /(^|[{;\s])--[a-z0-9-]+\s*:/m.test(css), false);
}

// ── G · every render: no provider name, no <video> at rest ───────────────────────────────────────────────────────────
{
  const named = RENDERS.filter((r) => /atlas/i.test(r.html)).map((r) => r.name);
  check(`no provider name in any of the ${RENDERS.length} renders (markup and text)`, named, []);
  const videos = RENDERS.filter((r) => count(r.html, "<video") > 0).map((r) => r.name);
  check("no <video> at rest: only the lightbox's stage", videos, ["ModelLightbox"]);
  const src = ["ModelsNext", "ModelPicker", "SchemaForm", "FieldRow", "ModelRun", "ModelRuns", "ModelLightbox", "useModelRuns", "modelsView"]
    .map((n) => readFileSync(`src/components/models/${n}.${n === "useModelRuns" || n === "modelsView" ? "ts" : "tsx"}`, "utf8"))
    .join("\n");
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  check("the page's code holds no <video> (VideoStill / the lightbox only)", count(code, /<video\b/), 0);
  check("the page's strings never name the provider (only the transport's identifiers)", [...code.matchAll(/["'`][^"'`\n]*atlas[^"'`\n]*["'`]/gi)].map((m) => m[0]).filter((s) => !/^["'`]atlas:/.test(s)), []);
}

console.log(`${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);

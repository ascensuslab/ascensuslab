// Models golden (docs/MODELS.md §3 A, 2026-10-06) — the catalog slice, offline and free: `fetch` is blocked (every
// call is recorded and throws; only the getModel / readme fallback checks expect one), everything is read from the
// saved fixtures (scripts/fixtures/models/, written by `npm run models:sync`) and the committed snapshot.
// Kling v3.0 Pro image-to-video and Seedance 2.5 image-to-video read their FROZEN pre-sync record + schema + example
// (scripts/fixtures/models/frozen/, README there — 2026-11-27): A–C test our code on them, not the catalog of the day.
// So does Flux 2 Pro edit (MS2, 2026-12-19: the provider withdrew it; its x-hidden size check reads the frozen copy).
//   A  normalizeSchema on five saved schemas — Wan 3.0 Prime reference-to-video (/prediction, refers[{url,type}]),
//      Kling v3.0 Pro image-to-video (/result), Nano Banana 2 edit-developer (the sync / base64 switches hidden,
//      forced false), MiniMax Speech 2.6 HD (generateAudio; the provider-named default dropped), OmniHuman 1.5
//      (image + audio components): endpoint, result path, every field's kind / required / accept / options /
//      range / items / default / hidden-forced, in order; + nullable (ElevenLabs), x-hidden kept visible (Flux 2
//      Pro), a schema without `model` (GPT Image 2 developer), the unsupported paths, the name scrub
//   B  validateInputs: the five happy bodies, key order deep-equal to scripts/fixtures/models/bodies/<slug>.json;
//      every refusal (unknown / hidden key, required, type, enum, the numeric-string rule, min / max, items,
//      null, every file rule) and all of them collected at once
//   C  estimateUsd on every billing category: output_duration (5 / the default / -1), composite (Nano Banana 2K +
//      web search), image_count × 3, character (2,345 chars), input_media_duration (14 s measured / unmeasured;
//      the upscaler's per-second "/minute" row), video_token_postpaid, fixed_request (a price / none), an unknown
//      category, no tier matching, case-insensitive tiers
//   D  the catalog: listCatalog (curated in order, all, kind, tools, vertical, query), the drift gate (every
//      curated id is in the snapshot), the snapshot's shape, getModel's fixture fallback + cache, the readme cut
//   E  PV1 (2026-10-30 — one catalog over the providers, src/lib/models/unified.ts): `provider: "atlas"` on every media
//      entry (set at load; the snapshot file without it), listUnified (the curated default 100 + 7 + 1, all = the snapshot's + 375 + 1 —
//      the llm node's listable models, the 10 image-output ones of the 385 never listed —, the order media → chat models
//      → workers, the keys unique, each row's provider = providerOfKey(its key), providers / kind / vertical / query),
//      readProvidersParam, the adapters (llmEntryOf on Gemini 3.8 Flash, gpuEntryOf on qwen21-bfs), getUnifiedEntry × 3 +
//      unknowns
//   npm run models:golden                     exit 0 = all passed; otherwise the failures, exit 1
//   npm run models:golden -- --write-bodies   (re)write the body fixtures from this run — review them by eye
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { CatalogEntry, CatalogModel, FieldSpec, SnapshotEntry } from "@/lib/models/types";

process.env.CLOUDFLARE_R2_PUBLIC_URL = "https://storage.realstagram.ai";

// ── fetch is blocked ───────────────────────────────────────────────────────────────────────────────────────────
const fetchCalls: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  fetchCalls.push(url);
  throw new Error(`models golden is offline: fetch ${url}`);
}) as typeof fetch;

const { normalizeSchema, scrubProvider, scrubProviderName, namesProvider, humanize, exampleInputsFrom } = await import("@/lib/models/schema");
const { validateInputs, estimateUsd, NOT_OWN_FILE, DATA_URI_MAX_BYTES } = await import("@/lib/models/validate");
const cat = await import("@/lib/models/catalog");
const { buildInputs } = await import("@/lib/blueprints/model");

let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail = ""): void {
  if (ok) pass++;
  else fails.push(`${name}${detail ? ` — ${detail}` : ""}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? ` — ${detail}` : ""}`);
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const show = (v: unknown) => JSON.stringify(v)?.slice(0, 400);

const FIX = fileURLToPath(new URL("./fixtures/models/", import.meta.url));
const slug = (id: string) => id.replaceAll("/", "-");
const fixture = (dir: string, id: string): unknown => JSON.parse(readFileSync(`${FIX}${dir}/${slug(id)}.json`, "utf8"));
const entryOf = (id: string): CatalogEntry => {
  const e = cat.getCatalogEntry(id);
  if (!e) throw new Error(`${id} is not in the snapshot`);
  return e;
};
/** the ids whose checks read the frozen pre-sync record + schema + example (fixtures/models/frozen/README.md): the
 *  checks on them test the normaliser / validator / estimate, not the catalog of the day */
const FROZEN = new Set(["kwaivgi/kling-v3.0-pro/image-to-video", "bytedance/seedance-2.5/image-to-video", "black-forest-labs/flux-2-pro/edit"]);
/** the CatalogModel getModel would build, from the fixtures (no fetch). MS2 (2026-12-19): a frozen id needs no live
 *  entry — Flux 2 Pro left the provider's list on 12-13 and its checks still test the normaliser on its schema */
function modelOf(id: string): CatalogModel {
  const frozen = FROZEN.has(id);
  const dir = frozen ? "frozen/" : "";
  const e: CatalogEntry = frozen ? { provider: "atlas", ...cat.getCatalogEntry(id), ...(fixture("frozen/records", id) as SnapshotEntry) } : entryOf(id);
  const n = normalizeSchema(e, fixture(`${dir}schemas`, id));
  const ex = existsSync(`${FIX}${dir}examples/${slug(id)}.json`) ? fixture(`${dir}examples`, id) : null;
  return { ...e, endpoint: n.endpoint, resultPath: n.resultPath, fields: n.fields, exampleInputs: exampleInputsFrom(n.fields, ex), ...(n.unsupported ? { unsupported: n.unsupported } : {}) };
}
/** one field as a line: name kind [req] [accept=] [opts=] [range=] [items=] [obj=] [default=] [nullable] [hidden forced=] */
const sig = (f: FieldSpec) => {
  const o = f.options
    ? f.options.length <= 12
      ? `opts=${f.options.map((x) => (x.label !== String(x.value) ? `${x.value}:${x.label}` : x.value)).join("|")}`
      : `opts×${f.options.length}=${f.options[0].value}…${f.options[f.options.length - 1].value}`
    : "";
  return [
    f.name,
    f.kind,
    f.required ? "req" : "",
    f.accept ? `accept=${f.accept}` : "",
    o,
    f.min !== undefined || f.max !== undefined ? `range=${f.min ?? ""}..${f.max ?? ""}${f.step !== undefined ? `/${f.step}` : ""}` : "",
    f.minItems !== undefined || f.maxItems !== undefined ? `items=${f.minItems ?? ""}..${f.maxItems ?? ""}` : "",
    f.itemObject ? `obj=${f.itemObject.urlKey}${f.itemObject.typeKey ? "+" + f.itemObject.typeKey : ""}` : "",
    f.default !== undefined ? `default=${JSON.stringify(f.default)}` : "",
    f.nullable ? "nullable" : "",
    f.hidden ? `hidden forced=${JSON.stringify(f.forced)}` : "",
  ].filter(Boolean).join(" ");
};

const WAN = "alibaba/wan-3.0-prime/reference-to-video";
const KLING = "kwaivgi/kling-v3.0-pro/image-to-video";
const NANO = "google/nano-banana-2/edit-developer";
const SPEECH = "minimax/speech-2.6-hd";
const OMNI = "bytedance/avatar-omni-human-v1.5";

// ── A. the normaliser ──────────────────────────────────────────────────────────────────────────────────────────
const EXPECT: Record<string, { endpoint: string; resultPath: string; fields: string[] }> = {
  [WAN]: {
    endpoint: "generateVideo",
    resultPath: "prediction",
    fields: [
      `model text req hidden forced="${WAN}"`,
      "prompt textarea req",
      "refers uploads accept=any items=..20 obj=url+type",
      'resolution select opts=1080p|720p|480p|720p-esr|1080p-esr|1440p-esr|4k-esr default="1080p"',
      "duration select opts×30=-1…30 default=5",
      'ratio select opts=adaptive|16:9|4:3|1:1|3:4|9:16 default="adaptive"',
      "audio boolean default=true",
      "enable_thinking boolean default=true",
      "file upload accept=any",
      "link text",
      "seed integer",
    ],
  },
  [KLING]: {
    endpoint: "generateVideo",
    resultPath: "result",
    fields: [
      `model text req hidden forced="${KLING}"`,
      "prompt textarea",
      "negative_prompt textarea",
      "image upload req accept=image",
      "end_image upload accept=image",
      "multi_shot boolean default=false",
      "shot_type select opts=customize|intelligence",
      "multi_prompt json items=1..6",
      "elements json items=..6",
      'resolution select opts=1080P|1440P-SR default="1080P"',
      "duration select opts×13=3…15 default=5",
      "cfg_scale slider range=0..1/0.01 default=0.5",
      "sound boolean default=true",
    ],
  },
  [NANO]: {
    endpoint: "generateImage",
    resultPath: "prediction",
    fields: [
      `model text req hidden forced="${NANO}"`,
      "images uploads req accept=image items=1..14",
      "prompt textarea req",
      "aspect_ratio select opts=1:1|3:2|2:3|3:4|4:3|4:5|5:4|9:16|16:9|21:9",
      'resolution select opts=1k|2k|4k default="1k"',
      'thinking_level select opts=default|high|minimal default="default"',
      "enable_web_search boolean default=false",
      "top_p slider range=0..1/0.01 default=0.95",
      "temperature slider range=0..1/0.01 default=1",
      "seed integer default=-1",
      "enable_sync_mode boolean default=false hidden forced=false",
      "enable_base64_output boolean default=false hidden forced=false",
    ],
  },
  [SPEECH]: {
    endpoint: "generateAudio",
    resultPath: "prediction",
    fields: [
      `model text req hidden forced="${SPEECH}"`,
      "text textarea req",
      'voice select opts×15=English_expressive_narrator…English_ReservedYoungMan default="English_expressive_narrator"',
      "speed slider range=0.5..2/0.01 default=1",
      "vol slider range=0..10/0.01 default=1",
      "pitch slider range=-12..12/1 default=0",
      'emotion select opts=auto|happy|sad|angry|fearful|disgusted|surprised|calm|fluent|neutral default="auto"',
      'language_boost select opts×16=auto…Vietnamese default="auto"',
      'format select opts=mp3|wav|flac default="mp3"',
      "sample_rate select opts=8000|16000|22050|24000|32000|44100 default=32000",
      "bitrate select opts=32000|64000|128000|256000 default=128000",
    ],
  },
  [OMNI]: {
    endpoint: "generateVideo",
    resultPath: "result",
    fields: [
      `model text req hidden forced="${OMNI}"`,
      "prompt textarea",
      "image_url upload req accept=image",
      "audio_url upload req accept=audio",
      "output_resolution select opts=720|1080 default=1080",
      "seed integer default=-1",
    ],
  },
};
const models: Record<string, CatalogModel> = {};
for (const [id, want] of Object.entries(EXPECT)) {
  const m = (models[id] = modelOf(id));
  check(`A ${id}: endpoint ${want.endpoint}`, m.endpoint === want.endpoint, m.endpoint);
  check(`A ${id}: result path /${want.resultPath}`, m.resultPath === want.resultPath, m.resultPath);
  check(`A ${id}: supported`, m.unsupported === undefined, m.unsupported);
  const got = m.fields.map(sig);
  check(`A ${id}: ${want.fields.length} fields, in order, each as expected`, eq(got, want.fields), got.filter((g, i) => g !== want.fields[i]).join(" | ") || `${got.length} fields`);
  check(`A ${id}: model first, hidden, forced = the id`, m.fields[0].name === "model" && m.fields[0].hidden === true && m.fields[0].forced === id);
}
{
  const wan = models[WAN];
  const dur = wan.fields.find((f) => f.name === "duration")!;
  check("A Wan duration: x-enum-labels → -1 reads Smart", dur.options?.[0].value === -1 && dur.options?.[0].label === "Smart", show(dur.options?.[0]));
  check("A Wan link (x-ui input, a URL in its words) stays text, not an upload", wan.fields.find((f) => f.name === "link")?.kind === "text");
  check("A labels: aspect_ratio → Aspect ratio · image_url → Image URL", humanize("aspect_ratio") === "Aspect ratio" && humanize("image_url") === "Image URL");
  check("A label: a file field drops its URL word (Grok edit image_urls → Images; the humanized name keeps it)",
    modelOf("xai/grok-imagine-image-2.0-developer/edit").fields.find((f) => f.name === "image_urls")?.label === "Images");
  check("A label: the schema's title wins (Flux Kontext dev size → Image Size)", modelOf("black-forest-labs/flux-kontext-dev").fields.find((f) => f.name === "size")?.label === "Image Size");
  const speech = models[SPEECH];
  check("A MiniMax text: the provider-named default is dropped", speech.fields.find((f) => f.name === "text")?.default === undefined);
  const el = modelOf("elevenlabs/v3/text-to-speech");
  const lc = el.fields.find((f) => f.name === "language_code");
  check("A ElevenLabs language_code: anyOf [string, null] → text, nullable, default null", lc?.kind === "text" && lc.nullable === true && lc.default === null, show(lc));
  // VG1: against the saved schema, not a voice's name — the provider replaces its voices
  const voice = el.fields.find((f) => f.name === "voice");
  const rawVoice = (fixture("schemas", el.id) as { components: { schemas: { Input: { properties: { voice: { enum: string[]; "x-enum-options": Record<string, { name: string }> } } } } } }).components.schemas.Input.properties.voice;
  check("A ElevenLabs voice: a select, the schema's voices in order, every label from x-enum-options",
    voice?.kind === "select" && !!voice.options?.length && eq(voice.options.map((o) => o.value), rawVoice.enum)
      && voice.options.every((o) => o.label === rawVoice["x-enum-options"][String(o.value)]?.name && o.label !== o.value), show(voice?.options));
  const flux = modelOf("black-forest-labs/flux-2-pro/edit");
  check("A Flux 2 Pro size (x-hidden) stays a visible input", flux.fields.some((f) => f.name === "size" && !f.hidden && f.kind === "text"));
  const gpt = modelOf("openai/gpt-image-2-developer/edit");
  check("A GPT Image 2 developer: no `model` in its schema → added first, forced", gpt.fields[0].name === "model" && gpt.fields[0].forced === "openai/gpt-image-2-developer/edit" && gpt.endpoint === "generateImage" && gpt.resultPath === "result");
  const sd = modelOf("bytedance/seedance-2.5/reference-to-video");
  check("A Seedance 2.5 reference: `disabled` input dropped", !sd.fields.some((f) => f.name === "omni_reference_task_type"));
  check("A Seedance 2.5 reference: arrays of strings → uploads by name (image / video / audio)",
    eq(sd.fields.filter((f) => f.kind === "uploads").map((f) => `${f.name}:${f.accept}`), ["reference_images:image", "reference_videos:video", "reference_audios:audio"]));
  // HW-ACC: its pictures list names ".heif" too; that once made it "any", so a video went in with the pictures (refused)
  const hw = modelOf("alibaba/happywan/reference-to-video");
  check("A HappyWan: pictures take pictures, videos videos (an ending we don't know beside known ones doesn't make it any)",
    eq(hw.fields.filter((f) => f.kind === "uploads").map((f) => `${f.name}:${f.accept}`), ["reference_images:image", "reference_videos:video", "reference_audios:audio"]));
  check("A HappyWan: a video sent from the Studio goes to reference_videos", (() => {
    const b = buildInputs(hw.fields, { prompt: "x", settings: {} }, [{ url: "https://a/b.png", kind: "image" }, { url: "https://a/c.mp4", kind: "video" }], null);
    return b.ok && eq(b.inputs.reference_images, ["https://a/b.png"]) && eq(b.inputs.reference_videos, ["https://a/c.mp4"]);
  })());
  check("A Seedance duration: the slider keeps the enum (-1 … 30)", (() => {
    const d = sd.fields.find((f) => f.name === "duration");
    return d?.kind === "slider" && d.min === -1 && d.max === 30 && d.options?.length === 28;
  })());
  check("A Grok video reference: voice_ids (array of enum strings) → json, not uploads", modelOf("xai/grok-imagine-video-v1.5-developer/reference-to-video").fields.find((f) => f.name === "voice_ids")?.kind === "json");
  const wanJson = fixture("schemas", WAN) as Record<string, unknown>;
  const third = normalizeSchema(entryOf(WAN), { ...wanJson, paths: { "/api/v1/model/generateVideo": { post: {} }, "/api/v1/model/status/{id}": { get: {} } } });
  check("A a third result path → unsupported, fields still normalised", /status/.test(third.unsupported ?? "") && third.fields.length === EXPECT[WAN].fields.length, third.unsupported);
  const otherEndpoint = normalizeSchema(entryOf(WAN), { ...wanJson, paths: { "/api/v1/model/generate3D": { post: {} }, "/api/v1/model/prediction/{id}": { get: {} } } });
  check("A an unknown submit endpoint → unsupported", /generate3D/.test(otherEndpoint.unsupported ?? ""), otherEndpoint.unsupported);
  const noPaths = normalizeSchema(entryOf(WAN), { ...wanJson, paths: undefined });
  check("A no paths → unsupported", !!noPaths.unsupported && noPaths.endpoint === "generateVideo");
  const typo = normalizeSchema(entryOf(WAN), { ...wanJson, paths: { "/api/v1/model/generateVideo": { post: {} }, "/api/v1/model/prediction{request_id}": { get: {} } } });
  check('A "prediction{id}" (one schema\'s typo) reads as /prediction', typo.resultPath === "prediction" && !typo.unsupported);
  check("A no Input → unsupported, model only", (() => {
    const n = normalizeSchema(entryOf(WAN), { paths: wanJson.paths });
    return !!n.unsupported && n.fields.length === 1;
  })());
  // MU2 (2026-12-11): HappyWan Prime's duration — a 2–45 slider whose default (-1) is an `x-special-values` "Smart"
  const withInput = (props: Record<string, unknown>) => normalizeSchema(entryOf(WAN), { ...wanJson, components: { schemas: { Input: { type: "object", properties: props } } } });
  const smart = withInput({ duration: { type: "integer", default: -1, minimum: 2, maximum: 45, step: 1, "x-ui-component": "slider", "x-special-values": { "-1": "Smart" } } }).fields.find((f) => f.name === "duration");
  check("A MU2 special values on a range → a select: Smart (-1) first, then 2…45; the default -1 kept",
    smart?.kind === "select" && smart.options?.length === 45 && eq(smart.options?.[0], { value: -1, label: "Smart" }) && smart.options?.[1]?.value === 2 && smart.options?.[44]?.value === 45 && smart.default === -1, show(smart));
  const outside = withInput({ steps: { type: "integer", default: 0, minimum: 1, maximum: 50, "x-ui-component": "slider" } }).fields.find((f) => f.name === "steps");
  check("A MU2 a number default outside its range (no special value) is dropped; the range stays a slider", outside?.kind === "slider" && outside.min === 1 && outside.max === 50 && outside.default === undefined, show(outside));
  const tencent = withInput({ duration: { type: "integer", default: 5, step: 1, "x-ui-component": "slider", oneOf: [{ const: -1 }, { minimum: 4, maximum: 15 }] } }).fields.find((f) => f.name === "duration");
  check("A MU2 an in-range default stays (oneOf range: Tencent's 4–15, default 5)", tencent?.default === 5 && tencent.kind === "slider", show(tencent));
  check("A scrub: names", scrubProviderName("AtlasCloud Image Upscaler") === "Image Upscaler" && scrubProviderName("Kling v3.0 Pro") === "Kling v3.0 Pro");
  check("A scrub: descriptions, URLs and the Atlas voice label untouched",
    scrubProvider("Subject references (Atlas naming; Atlas Cloud wrapper) https://static.atlascloud.ai/x.png · Atlas — Confident") ===
      "Subject references (the service naming; the service wrapper) https://static.atlascloud.ai/x.png · Atlas — Confident",
    scrubProvider("Subject references (Atlas naming; Atlas Cloud wrapper) https://static.atlascloud.ai/x.png · Atlas — Confident"));
  check("A the example keeps only visible inputs (no model / sync switches)", (() => {
    const ex = models[NANO].exampleInputs ?? {};
    return !("model" in ex) && !("enable_sync_mode" in ex) && "prompt" in ex;
  })(), show(models[NANO].exampleInputs));
}

// ── B. validateInputs ──────────────────────────────────────────────────────────────────────────────────────────
const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const OWN = (p: string, root = "uploads", user = USER) => `https://storage.realstagram.ai/${root}/${user}/${p}`;
const dataUri = (type: string, bytes: number) => `data:${type};base64,${Buffer.alloc(bytes, 7).toString("base64")}`;
const PNG_1PX = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const MP3 = "data:audio/mpeg;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMAAAAAAAAAAAAAAA";
const v = (id: string, inputs: unknown) => validateInputs(models[id] ?? modelOf(id), inputs, { userId: USER });
const errorsOf = (id: string, inputs: unknown): string[] => {
  const r = v(id, inputs);
  return r.ok ? [] : r.errors;
};
const refused = (name: string, id: string, inputs: unknown, re: RegExp) => {
  const errs = errorsOf(id, inputs);
  check(`B refused: ${name}`, errs.length === 1 && re.test(errs[0]), show(errs));
};

const HAPPY: Record<string, Record<string, unknown>> = {
  [WAN]: {
    seed: 42,
    prompt: "She waves at the camera, then laughs",
    refers: [{ url: OWN("anna/face.jpg"), type: "image" }, { url: OWN("clips/walk.mp4", "generations"), type: "video" }],
    duration: "10",
    resolution: "720p",
    ratio: "9:16",
    audio: true,
  },
  [KLING]: { sound: false, duration: 5, image: OWN("face.png", "characters"), prompt: "A slow push-in, she smiles", cfg_scale: 0.5 },
  [NANO]: { resolution: "2k", prompt: "Put her in a red coat", images: [OWN("anna/1.jpg"), PNG_1PX], enable_web_search: true },
  [SPEECH]: { emotion: "happy", speed: 1.2, text: "Hey, it's me again.", voice: "English_radiant_girl" },
  [OMNI]: { output_resolution: "720", audio_url: MP3, image_url: OWN("portrait.webp", "wardrobe") },
};
const WRITE = process.argv.includes("--write-bodies");
if (WRITE) mkdirSync(`${FIX}bodies`, { recursive: true });
for (const [id, inputs] of Object.entries(HAPPY)) {
  const r = v(id, inputs);
  check(`B ${id}: the happy inputs pass`, r.ok, r.ok ? "" : show(r.errors));
  if (!r.ok) continue;
  const file = `${FIX}bodies/${slug(id)}.json`;
  const text = JSON.stringify(r.body, null, 2) + "\n";
  if (WRITE) writeFileSync(file, text);
  check(`B ${id}: the body (key order included) = bodies/${slug(id)}.json`, existsSync(file) && readFileSync(file, "utf8") === text, existsSync(file) ? text : "missing — run with --write-bodies and review it");
  check(`B ${id}: model first`, Object.keys(r.body)[0] === "model");
}
{
  const r = v(WAN, HAPPY[WAN]);
  check("B Wan: the numeric string \"10\" for the numeric duration select → 10", r.ok && r.body.duration === 10);
  check("B Wan: uploads lists every file (index, accept any)", r.ok && eq(r.uploads, [
    { field: "refers", index: 0, url: OWN("anna/face.jpg"), accept: "any" },
    { field: "refers", index: 1, url: OWN("clips/walk.mp4", "generations"), accept: "any" },
  ]), r.ok ? show(r.uploads) : "");
  const n = v(NANO, HAPPY[NANO]);
  check("B Nano: the sync / base64 switches are sent false", n.ok && n.body.enable_sync_mode === false && n.body.enable_base64_output === false);
  check("B Nano: a data: URI is an upload too", n.ok && n.uploads.length === 2 && n.uploads[1].url === PNG_1PX && n.uploads[1].index === 1);
  const o = v(OMNI, HAPPY[OMNI]);
  check("B Omni: \"720\" → 720 (numeric select)", o.ok && o.body.output_resolution === 720);
  const h3 = v("minimax/h3-developer/image-to-video", { prompt: "She turns around" });
  check("B H3: required inputs left out with a schema default are sent with it (768P, 8)", h3.ok && h3.body.resolution === "768P" && h3.body.duration === 8 && !("ratio" in h3.body), h3.ok ? show(h3.body) : show(h3.errors));
  const el = validateInputs(modelOf("elevenlabs/v3/text-to-speech"), { text: "hi", language_code: null }, { userId: USER });
  check("B ElevenLabs: null for a nullable input passes", el.ok && el.body.language_code === null);
}
refused("not an object", WAN, ["prompt"], /must be an object/);
refused("an unknown key", WAN, { prompt: "x", colour: "red" }, /"colour" is not an input/);
refused("a hidden key (model)", WAN, { prompt: "x", model: WAN }, /"model" is set for you/);
refused("a hidden key (enable_sync_mode)", NANO, { prompt: "x", images: [OWN("a.jpg")], enable_sync_mode: true }, /"enable_sync_mode" is set for you/);
refused("required missing", WAN, { seed: 1 }, /"prompt" is required/);
refused("required but empty", WAN, { prompt: "   " }, /"prompt" is required \(it is empty\)/);
refused("type: boolean", WAN, { prompt: "x", audio: "yes" }, /"audio" must be true or false/);
refused("type: integer", WAN, { prompt: "x", seed: "42" }, /"seed" must be a whole number/);
refused("type: integer (a fraction)", WAN, { prompt: "x", seed: 4.2 }, /"seed" must be a whole number/);
refused("type: text", WAN, { prompt: 42 }, /"prompt" must be text/);
refused("enum", WAN, { prompt: "x", resolution: "8k" }, /"resolution" must be one of: "1080p", "720p"/);
refused("enum: no coercion for a string select", OMNI, { image_url: OWN("a.jpg"), audio_url: MP3, output_resolution: "720p" }, /"output_resolution" must be one of: 720, 1080/);
refused("enum: a numeric string the enum lacks", WAN, { prompt: "x", duration: "11.5" }, /"duration" must be one of/);
refused("enum: a number where the enum holds strings", KLING, { image: OWN("a.jpg"), resolution: 1080 }, /"resolution" must be one of/);
refused("max (slider)", KLING, { image: OWN("a.jpg"), cfg_scale: 1.5 }, /"cfg_scale" must be at most 1/);
refused("min (slider)", SPEECH, { text: "x", pitch: -20 }, /"pitch" must be at least -12/);
refused("a whole-step slider takes whole numbers", SPEECH, { text: "x", pitch: 1.5 }, /"pitch" must be a whole number/);
refused("a slider with an enum", "bytedance/seedance-2.5/image-to-video", { image: OWN("a.jpg"), duration: 3 }, /"duration" must be one of: -1, 4, 5/);
refused("minItems", NANO, { prompt: "x", images: [] }, /"images" takes at least 1 file/);
refused("maxItems", NANO, { prompt: "x", images: Array.from({ length: 15 }, (_, i) => OWN(`${i}.jpg`)) }, /"images" takes at most 14 files/);
refused("uploads must be a list", NANO, { prompt: "x", images: OWN("a.jpg") }, /"images" must be a list/);
refused("json items (Kling multi_prompt) minItems", KLING, { image: OWN("a.jpg"), multi_prompt: [] }, /"multi_prompt" takes at least 1 item/);
refused("null where not nullable", WAN, { prompt: "x", seed: null }, /"seed" cannot be null/);
refused("a file elsewhere on the internet", KLING, { image: "https://example.com/a.jpg" }, new RegExp(`"image" ${NOT_OWN_FILE.replace(/[().:]/g, "\\$&")}`));
refused("a file in ANOTHER user's folder", KLING, { image: OWN("a.jpg", "uploads", OTHER) }, /"image" must be one of your own files on our storage \(presign_upload\) or a data: URI/);
{
  // OF1 (2026-11-05): opts.ownerIds = the account's owner-id set (a file moved into the account keeps its former owner's id)
  const withSet = (inputs: unknown, ownerIds: string[]) => validateInputs(models[KLING] ?? modelOf(KLING), inputs, { userId: USER, ownerIds });
  const moved = withSet({ image: OWN("a.jpg", "uploads", OTHER) }, [USER, OTHER]);
  const narrow = withSet({ image: OWN("a.jpg", "uploads", OTHER) }, [USER]);
  const empty = withSet({ image: OWN("a.jpg") }, []);
  check("B OF1 ownerIds [me, the former owner]: the former owner's file is taken (the URL as given); [me] alone refuses it in the same words; an empty set refuses even my own",
    moved.ok && (moved.body as Record<string, unknown>).image === OWN("a.jpg", "uploads", OTHER) && !narrow.ok && /"image" must be one of your own files/.test(narrow.errors[0]) &&
      !empty.ok && /"image" must be one of your own files/.test(empty.errors[0]), show([moved, narrow, empty]));
}
refused("our storage, but outside the user folders", KLING, { image: `https://storage.realstagram.ai/public/${USER}/a.jpg` }, /own files/);
refused("our storage with a query string", KLING, { image: `${OWN("a.jpg")}?x=1` }, /own files/);
refused("a file of the wrong kind (URL extension)", KLING, { image: OWN("clip.mp4") }, /"image" takes an image \(that file is a video\)/);
refused("a data: URI of the wrong kind", OMNI, { image_url: OWN("a.jpg"), audio_url: PNG_1PX }, /"audio_url" takes audio \(got image\/png\)/);
refused("a data: URI that is not base64", KLING, { image: "data:image/png,hello" }, /is not a base64 data: URI/);
refused("a data: URI over 3 MB", KLING, { image: dataUri("image/png", DATA_URI_MAX_BYTES + 1) }, /may hold at most 3 MB \(this one is 3\.0 MB\)/);
refused("data: URIs over 3 MB together", NANO, { prompt: "x", images: [dataUri("image/png", 2 * 1024 * 1024), dataUri("image/jpeg", 2 * 1024 * 1024)] }, /the data: URIs hold 4\.0 MB together/);
refused("an itemObject with a stray key", WAN, { prompt: "x", refers: [{ url: OWN("a.jpg"), kind: "image" }] }, /"refers"\[0\] must be \{ url: <file>, type\?: "image" \| "video" \| "audio" \}/);
refused("an itemObject with a bad type", WAN, { prompt: "x", refers: [{ url: OWN("a.jpg"), type: "doc" }] }, /"refers"\[0\]\.type must be "image", "video" or "audio"/);
refused("an itemObject's url not ours", WAN, { prompt: "x", refers: [{ url: "https://cdn.example.com/a.jpg" }] }, /"refers"\[0\]\.url must be one of your own files/);
{
  const errs = errorsOf(WAN, { colour: "red", model: WAN, audio: "yes", resolution: "8k", seed: null, refers: [{ url: "https://x.y/a.jpg" }] });
  check("B every error at once (7: unknown, hidden, required, type, enum, null, a file)", errs.length === 7, show(errs));
  const none = v(WAN, { prompt: "x", refers: [{ url: "https://x.y/a.jpg" }, { url: OWN("ok.jpg") }] });
  check("B nothing partial: one bad file → no body", !none.ok);
}

const { priceFromRecord } = await import("@/lib/models/pricingList");
// ── C. estimateUsd ─────────────────────────────────────────────────────────────────────────────────────────────
// VG1 (2026-12-30): the tiers are pinned (fixtures/models/price-shapes.json) in the list's two shapes, for the provider
// rewords and reprices them: "combinations" = our snapshot's records of 12-22 (a row per combination of options), "star" =
// the list's raw records of 12-30 (a base row + one row per changed option). The day's own list is checked below, on its
// own figures.
const shapes = JSON.parse(readFileSync(`${FIX}price-shapes.json`, "utf8")) as { combinations: Record<string, CatalogModel["price"]>; star: Record<string, Record<string, unknown>> };
const est = (id: string, body: Record<string, unknown>, extra?: { inputSeconds?: number }) => {
  const m = models[id] ?? modelOf(id);
  return estimateUsd(shapes.combinations[id] ? { ...m, price: shapes.combinations[id] } : m, body, extra);
};
{
  const k = est(KLING, { model: KLING, image: "x", duration: 5, sound: false });
  check("C output_duration, duration 5: the page's own line", k.text === "1080P · Sound disabled · $0.0952 /s × 5 s ≈ $0.48" && k.usd === 0.476 && k.units === 5 && !k.estimated, show(k));
  const kd = est(KLING, { model: KLING, image: "x" });
  check("C output_duration, the default (5 s, sound on by default)", kd.row === "1080P · Sound enabled" && kd.units === 5 && kd.usd === 0.714 && !kd.estimated, show(kd));
  const h3 = est("minimax/h3-developer/image-to-video", { model: "minimax/h3-developer/image-to-video", prompt: "x" });
  check("C output_duration: the field's default (8 s) wins over the row's quote (5 s)", h3.units === 8 && h3.row === "Prompt Expansion disabled" && h3.usd === 0.96, show(h3));
  const auto = est(WAN, { model: WAN, prompt: "x", duration: -1, resolution: "720p" });
  check("C output_duration, -1 → the longest the field allows (30 s), estimated", auto.units === 30 && auto.usd === 3.78 && auto.estimated && /auto length/.test(auto.text), show(auto));
  const caseless = est(KLING, { model: KLING, resolution: "1080p", sound: true, duration: 10 });
  check('C tiers match case-insensitively ("1080p" = "1080P")', caseless.row === "1080P · Sound enabled" && caseless.usd === 1.428, show(caseless));
  const none = est(WAN, { model: WAN, prompt: "x", resolution: "999p" });
  check("C no tier matches → the cheapest, estimated", none.row === "480P" && none.usd === 0.306 && none.estimated, show(none));
  const nano = est(NANO, { model: NANO, prompt: "x", images: ["a"], resolution: "2k", enable_web_search: true });
  check("C composite: Nano Banana 2K + web search", nano.row === "2K + Web Search enabled" && nano.usd === 0.0469 && nano.units === 1 && nano.text === "2K + Web Search enabled · $0.0469 /pic × 1 image ≈ $0.047", show(nano));
  const nano1k = est(NANO, { model: NANO, prompt: "x", images: ["a"] });
  check("C composite: the defaults (1K, no web search)", nano1k.row === "1K + Web Search disabled" && nano1k.usd === 0.028, show(nano1k));
  const nanoRef = est("google/nano-banana-2/reference-to-image-developer", { prompt: "x", video_clips: ["v"], resolution: "1k" });
  check("C composite: an array selects by its emptiness (one video clip)", nanoRef.row === "1K + Web Search disabled + 1 applied video clip" && nanoRef.usd === 0.0525, show(nanoRef));
  const GROK = "xai/grok-imagine-image-2.0-developer/text-to-image";
  const grok = est(GROK, { model: GROK, prompt: "x", num_images: 3, quality: "medium", resolution: "2k" });
  check("C image_count: num_images 3 × the Medium · 2K tier", grok.row === "Medium · 2K" && grok.units === 3 && grok.usd === 0.084 && grok.text === "Medium · 2K · $0.028 /pic × 3 images ≈ $0.084", show(grok));
  const speech = est(SPEECH, { model: SPEECH, text: "a".repeat(2345) });
  check("C character: 2,345 chars → 3 × the 1K rate, estimated", speech.units === 3 && speech.usd === 0.24 && speech.estimated && speech.text === "Per 1k characters, for display only · $0.08 /1K chars × 3 (2,345 chars) ≈ $0.24", show(speech));
  const omni = est(OMNI, { model: OMNI }, { inputSeconds: 14 });
  check("C input_media_duration: 14 s measured", omni.units === 14 && omni.usd === 1.68 && omni.text === "Per second · $0.12 /s × 14 s ≈ $1.68", show(omni));
  const omniUnmeasured = est(OMNI, { model: OMNI });
  check("C input_media_duration unmeasured → 1 s, estimated", omniUnmeasured.units === 1 && omniUnmeasured.estimated, show(omniUnmeasured));
  const up = est("byteplus/video/upscaler", { model: "byteplus/video/upscaler" }, { inputSeconds: 10 });
  check('C input_media_duration: a "/minute" row whose label says per second counts seconds', up.units === 10 && up.usd === 0.034433, show(up));
  const sd = est("bytedance/seedance-2.5/image-to-video", { duration: 10, resolution: "1080p" });
  check("C video_token_postpaid: /s (estimated) × 10 s, estimated", sd.row === "1080p" && sd.units === 10 && sd.usd === 5.913646 && sd.estimated, show(sd));
  const base = modelOf(OMNI);
  const fixed: CatalogModel = { ...base, price: { category: "fixed_request", label: "Billed per request", lowestText: "", discount: 1, rows: [{ label: "Per video", unit: "/video", usd: 0.3, officialUsd: 0.3, discountText: "0%", estimated: false, quoteDefaults: null }] } };
  const f = estimateUsd(fixed, { model: OMNI, duration: 12 });
  check("C fixed_request: one price per request", f.usd === 0.3 && f.units === 1 && !f.estimated && f.text === "Per video · $0.3 /video ≈ $0.30", show(f));
  // MU1 (2026-12-11): a made-up model, not a live one — the provider priced Seed Audio 1.0 on 12-10 and the daily sync went red
  const unpriced: CatalogModel = { ...base, price: { category: "fixed_request", label: "Calculated from inputs", lowestText: "", discount: 1, rows: [{ label: "Calculated from inputs", unit: "", usd: 0, officialUsd: 0, discountText: "0%", estimated: false, quoteDefaults: null }] } };
  const seedAudio = estimateUsd(unpriced, { model: OMNI });
  check("C fixed_request without a price (Calculated from inputs) → $0, estimated, priced when it runs", seedAudio.usd === 0 && seedAudio.estimated && /priced when it runs/.test(seedAudio.text), show(seedAudio));
  const odd: CatalogModel = { ...base, price: { category: "per_vibe", label: "?", lowestText: "", discount: 1, rows: [{ label: "Per thing", unit: "/thing", usd: 0.05, officialUsd: 0.05, discountText: "0%", estimated: false, quoteDefaults: null }] } };
  const o = estimateUsd(odd, { model: OMNI, duration: 9, num_images: 4 });
  check("C an unknown category → 1 unit, estimated", o.usd === 0.05 && o.units === 1 && o.estimated, show(o));
  const empty: CatalogModel = { ...base, price: { category: "output_duration", label: "", lowestText: "", discount: 1, rows: [] } };
  check("C no price rows → $0, estimated", (() => {
    const e = estimateUsd(empty, {});
    return e.usd === 0 && e.estimated;
  })());
}

// VG1: the star shape — several options changed at once have no row of their own
{
  const star = (id: string, body: Record<string, unknown>) => estimateUsd({ ...(models[id] ?? modelOf(id)), fields: [], price: priceFromRecord(shapes.star[id]) }, body);
  const near = (a: number, b: number) => Math.abs(a - b) < 2e-6;
  const n0 = star(NANO, { resolution: "1k", enable_web_search: false });
  check("C star: the base row, exact", n0.usd === 0.028 && !n0.estimated, show(n0));
  const n2 = star(NANO, { resolution: "2K", enable_web_search: false });
  check("C star: one option changed → its own row, exact", n2.usd === 0.042 && !n2.estimated, show(n2));
  const nw = star(NANO, { resolution: "2k", enable_web_search: true });
  check("C star: 2K + web search = base + each option's difference ($0.0469, the combination row's own price), estimated", nw.usd === 0.0469 && nw.usd === est(NANO, { resolution: "2k", enable_web_search: true }).usd && nw.estimated && /resolution 2k/.test(nw.row) && /web search on/.test(nw.row), show(nw));
  const nx = star(NANO, { resolution: "999p", enable_web_search: true });
  check("C star: a value with no row → that option's cheapest, the other option still counted, estimated", nx.usd === 0.0329 && nx.estimated, show(nx));
  const SDI = "bytedance/seedance-2.5/image-to-video";
  const s7 = star(SDI, { resolution: "720p", draft: false, ratio: "adaptive", duration: 7 });
  check("C star: the fixed fee is added once, discounted ($0.28345 × 7 + $0.015743 × 0.75), never taken for the price", near(s7.usd, 0.28345257 * 7 + 0.015743 * 0.75) && / × 7 s \+ \$0\.012 fixed ≈ \$2\.00$/.test(s7.text), show(s7));
  const sd = star(SDI, { resolution: "480p", draft: true, ratio: "adaptive", duration: 5 });
  check("C star: per second, the options scale the rate (two cheaper options never go under $0)", Math.abs(sd.usd - (0.13098003 / 0.28345257) ** 2 * (0.28345257 * 5 + 0.015743 * 0.75)) < 2e-5, show(sd));
  const h = star("minimax/h3-developer/image-to-video", { resolution: "480P", prompt_expansion: true, ratio: "adaptive", duration: 5 });
  check("C star: an option that only adds a fixed fee ($0.015 × 5 + $0.117 × 0.3)", near(h.usd, 0.015 * 5 + 0.117 * 0.3), show(h));
  const GPT = "openai/gpt-image-2.6-flare/text-to-image";
  const g = star(GPT, { size: "1536x1024", quality: "medium" });
  check('C star: a "(+1 more)" size named in the explanation reads that row ($0.025324)', g.usd === 0.025324, show(g));
  const gh = star(GPT, { size: "1536x1024", quality: "high" });
  check("C star: … and with a quality on top; never a per-token row", near(gh.usd, 0.025324 + 0.037492 - 0.0315055) && gh.unit === "/generation", show(gh));
  const p3 = priceFromRecord(shapes.star["google/nano-banana-3/reference-to-image"]);
  check("C star: add-ons (each extra image) are explained, not tiers", p3.rows.every((r) => r.unit !== "/item") && !!p3.explanation?.some((l) => /video clips.*\$0\.15 \/item/i.test(l)), show(p3.explanation));
  check("C the older shape carries none of the star's fields", Object.values(shapes.combinations).every((p) => p.rows.every((r) => r.base === undefined && r.fixedUsd === undefined && r.also === undefined)));
}
// VG1: the day's list, on its own figures — asked for exactly what a tier lists, the estimate is that tier's price
{
  const day = (JSON.parse(readFileSync(fileURLToPath(new URL("../src/lib/models/catalog.snapshot.json", import.meta.url)), "utf8")) as { models: CatalogEntry[] }).models;
  let asked = 0;
  const wrong: string[] = [];
  for (const m of day) {
    for (const r of m.price.rows) {
      if (!r.quoteDefaults || !Object.keys(r.quoteDefaults).length || !(r.usd > 0)) continue;
      asked++;
      const e = estimateUsd({ ...m, endpoint: "generateVideo", resultPath: "prediction", fields: [], exampleInputs: null } as unknown as CatalogModel, r.quoteDefaults);
      const got = m.price.rows.filter((x) => x.label === e.row);
      if (!got.some((x) => x.usd === r.usd && x.unit === r.unit) && !e.estimated) wrong.push(`${m.id} · ${r.label} → ${e.row}`);
      else if (e.row !== r.label && !got.length) wrong.push(`${m.id} · ${r.label} → ${e.row}`);
    }
  }
  check(`C the day's list: each of its ${asked} selectable tiers answers its own settings`, asked > 500 && !wrong.length, `${wrong.length}: ${wrong.slice(0, 8).join(" | ")}`);
}

check("A–C made no network call", fetchCalls.length === 0, show(fetchCalls));

// ── D. the catalog ─────────────────────────────────────────────────────────────────────────────────────────────
const snapshot = JSON.parse(readFileSync(fileURLToPath(new URL("../src/lib/models/catalog.snapshot.json", import.meta.url)), "utf8")) as { syncedAt: string; models: CatalogEntry[] };
const curated = JSON.parse(readFileSync(fileURLToPath(new URL("../src/lib/models/curated.json", import.meta.url)), "utf8")) as Record<string, { vertical: string[] }>;
const snapIds = new Set(snapshot.models.map((m) => m.id));
// VX2 (2026-12-17): VEED's models stay in the snapshot but are left out of the catalog (cat.isRemovedModel)
const listed = snapshot.models.filter((m) => !cat.isRemovedModel(m.id));
{
  const missing = Object.keys(curated).filter((id) => !snapIds.has(id));
  check(`D the drift gate: every curated id (${Object.keys(curated).length}) is in the snapshot`, missing.length === 0, missing.join(", "));
  const def = cat.listCatalog();
  check("D listCatalog(): the curated set, in curated.json's order", eq(def.map((e) => e.id), Object.keys(curated).filter((id) => snapIds.has(id))), `${def.length}`);
  check("D listCatalog(): each carries its curation", def.every((e) => Array.isArray(e.curated?.vertical)));
  const all = cat.listCatalog({ all: true });
  check(`D listCatalog({ all }): the whole snapshot (${snapshot.models.length}) less VEED's ${snapshot.models.length - listed.length} (VX2)`, all.length === listed.length && listed.length > 0 && listed.length < snapshot.models.length && eq(all.map((e) => e.id), listed.map((m) => m.id)));
  check("D VX2: no VEED model in the catalog, none found by id", all.every((e) => !/^veed\//.test(e.id)) && cat.getCatalogEntry("veed/lipsync") === null && cat.isRemovedModel("veed/fabric-1.0/image-to-video") && !cat.isRemovedModel("sync/lipsync-v3"));
  const vids = cat.listCatalog({ kind: "video" });
  check("D kind video: curated videos only", vids.length > 0 && vids.every((e) => e.kind === "video" && e.curated) && vids.length === def.filter((e) => e.kind === "video").length, `${vids.length}`);
  const audio = cat.listCatalog({ all: true, kind: "audio" });
  check("D kind audio (all): every audio model", audio.length === snapshot.models.filter((m) => m.kind === "audio").length && audio.every((e) => e.kind === "audio"), `${audio.length}`);
  const tools = cat.listCatalog({ all: true, kind: "tools" });
  check("D kind tools: the task tools (upscalers, cleanup …)", tools.length > 0 && tools.every((e) => e.task === "tools") && tools.some((e) => e.id === "byteplus/video/upscaler"), tools.map((e) => e.id).join(", "));
  check("D vertical influencer = the curated set; an unknown vertical = none", cat.listCatalog({ vertical: "Influencer" }).length === def.length && cat.listCatalog({ vertical: "ecommerce" }).length === 0 && cat.listCatalog({ all: true, vertical: "influencer" }).length === def.length);
  const q = cat.listCatalog({ all: true, query: "KLING  v3" });
  check("D query: every word, any case, over id / name / family / tags", q.length > 0 && q.every((e) => /kling/i.test(`${e.id} ${e.name} ${e.family} ${e.tags.join(" ")}`) && /v3/i.test(`${e.id} ${e.name} ${e.family} ${e.tags.join(" ")}`)), `${q.length}`);
  check("D query by tag (REFERENCE-TO-VIDEO, curated)", cat.listCatalog({ query: "reference-to-video" }).length >= 5);
  check("D getCatalogEntry: known / unknown", cat.getCatalogEntry(KLING)?.name === "Kling v3.0 Pro Image-to-Video" && cat.getCatalogEntry("nope/nope") === null);
  check("D snapshotSyncedAt: an ISO time", cat.snapshotSyncedAt() === snapshot.syncedAt && !Number.isNaN(Date.parse(snapshot.syncedAt)));
  // PG1 (2026-11-29): when each was added — src/lib/models/added.json (the earliest Last-Modified of the model's cover /
  // schema / readme; scripts/models-added-lib.mts): one id per line, sorted, a real day, every id the snapshot's, set on the
  // entry at load (never in the snapshot); an id with no date is absent (the first snapshot's with no header)
  const addedRaw = readFileSync(fileURLToPath(new URL("../src/lib/models/added.json", import.meta.url)), "utf8");
  const added = JSON.parse(addedRaw) as Record<string, string>;
  const addedIds = Object.keys(added);
  check("D added.json: sorted, one id per line, YYYY-MM-DD days (none after the snapshot's sync)",
    addedIds.join() === [...addedIds].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)).join() && addedRaw.split("\n").length === addedIds.length + 3 &&
      addedIds.every((id) => /^\d{4}-\d{2}-\d{2}$/.test(added[id]) && !Number.isNaN(Date.parse(added[id])) && added[id] <= snapshot.syncedAt.slice(0, 10)));
  check("D added.json: every id a snapshot model's", addedIds.every((id) => snapIds.has(id)), addedIds.filter((id) => !snapIds.has(id)).join(", "));
  check("D added: on the entry at load (GPT Image 2.6 Flare Edit 2026-11-05), absent when unknown, never in the snapshot",
    cat.getCatalogEntry("openai/gpt-image-2.6-flare/edit")?.added === "2026-11-05" && snapshot.models.every((m) => !("added" in m)) &&
      cat.listCatalog({ all: true }).every((e) => e.added === added[e.id]),
    `${cat.getCatalogEntry("openai/gpt-image-2.6-flare/edit")?.added}`);
}
{
  const bad: string[] = [];
  const KINDS = ["video", "image", "audio"];
  let prev = "";
  for (const m of snapshot.models) {
    const why: string[] = [];
    if (typeof m.id !== "string" || !m.id) why.push("id");
    if (m.id <= prev) why.push("not sorted / duplicate");
    prev = m.id;
    if (typeof m.name !== "string" || !m.name) why.push("name");
    if (!KINDS.includes(m.kind)) why.push(`kind ${m.kind}`);
    if (typeof m.task !== "string" || !m.task) why.push("task");
    if (!Array.isArray(m.tags)) why.push("tags");
    if (m.developer !== m.id.includes("developer")) why.push("developer");
    if (typeof m.schemaUrl !== "string" || !m.schemaUrl.startsWith("https://")) why.push("schemaUrl");
    if (!(m.exampleUrl === null || typeof m.exampleUrl === "string")) why.push("exampleUrl");
    if (!(m.readmeUrl === null || typeof m.readmeUrl === "string")) why.push("readmeUrl");
    if (!(m.coverUrl === null || typeof m.coverUrl === "string")) why.push("coverUrl");
    const p = m.price;
    if (!p || typeof p.category !== "string" || typeof p.label !== "string" || typeof p.lowestText !== "string" || !Number.isFinite(p.discount) || !Array.isArray(p.rows)) why.push("price");
    else for (const r of p.rows) {
      if (typeof r.label !== "string" || typeof r.unit !== "string" || !Number.isFinite(r.usd) || r.usd < 0 || !Number.isFinite(r.officialUsd) || typeof r.discountText !== "string" || typeof r.estimated !== "boolean" || !(r.quoteDefaults === null || (typeof r.quoteDefaults === "object" && !Array.isArray(r.quoteDefaults)))) why.push(`row ${r.label}`);
    }
    if (!!m.curated !== m.id in curated && !cat.isRemovedModel(m.id)) why.push("curated flag");
    if (namesProvider(m.name) || namesProvider(m.vendor) || namesProvider(m.profile) || /atlas\s?cloud/i.test(`${m.name} ${m.vendor}`)) why.push("names the provider");
    if (why.length) bad.push(`${m.id}: ${why.join(", ")}`);
  }
  check(`D the snapshot's shape (${snapshot.models.length} models: id, name, kind, task, price rows, URLs, curated, sorted, no provider name)`, bad.length === 0 && snapshot.models.length > 300, bad.slice(0, 5).join(" | "));
  check("D the snapshot holds no Text models and every kind", ["video", "image", "audio"].every((k) => snapshot.models.some((m) => m.kind === k)));
}
{
  // getModel offline: the schema + example fetches fail → the saved fixtures stand in (cached 5 min) — the only
  // fetches this golden expects
  cat.clearModelCache();
  fetchCalls.length = 0;
  const warn = console.warn;
  const warned: string[] = [];
  console.warn = (...a: unknown[]) => void warned.push(a.join(" "));
  try {
    const m = await cat.getModel(WAN);
    check("D getModel: a failed fetch → the saved fixture", !!m && eq(m.fields, models[WAN].fields) && m.endpoint === "generateVideo" && eq(m.exampleInputs, models[WAN].exampleInputs), show(m?.fields.length));
    check("D getModel: tried the schema and the example (2 fetches, 10 s each)", fetchCalls.length === 2 && fetchCalls.every((u) => u.startsWith("https://static.")), show(fetchCalls));
    await cat.getModel(WAN);
    check("D getModel: cached (no second fetch)", fetchCalls.length === 2);
    const unknown = await cat.getModel("nope/nope");
    check("D getModel: an unknown id → null, no fetch", unknown === null && fetchCalls.length === 2);
    const noFixture = await cat.getModel("atlascloud/relight");
    check("D getModel: unreadable and not saved → null, one logged line", noFixture === null && warned.length === 1 && /atlascloud\/relight/.test(warned[0]), show(warned));
    const readme = await cat.getModelReadme(WAN);
    check("D getModelReadme: unreadable → null", readme === null);
    // curated.json's own `example` wins over the provider's (2026-10-06, slice G): ElevenLabs' sample text names the provider
    const EL = "elevenlabs/v3/text-to-speech";
    const own = (JSON.parse(readFileSync(new URL("../src/lib/models/curated.json", import.meta.url), "utf8")) as Record<string, { example?: Record<string, unknown> }>)[EL]?.example;
    const elm = await cat.getModel(EL);
    check("D getModel: curated.json's example wins over the provider's (ElevenLabs: our own two sentences, no provider name)",
      !!own && typeof own.text === "string" && !!elm && elm.exampleInputs?.text === own.text && elm.exampleInputs?.voice === "Bella" &&
        !/atlas/i.test(JSON.stringify(elm.exampleInputs)) && /atlas/i.test(JSON.stringify(fixture("examples", EL))),
      show(elm?.exampleInputs));
    check("D getModel: a model without its own example keeps the provider's", !!(await cat.getModel(WAN)) && eq((await cat.getModel(WAN))!.exampleInputs, models[WAN].exampleInputs));
  } finally {
    console.warn = warn;
  }
  const long = `# Title\n\n${"A line of the readme about Atlas Cloud.\n".repeat(120)}`;
  const cut = cat.trimReadme(scrubProvider(long))!;
  check("D the readme: ≤ 2,000 chars, cut on a line end, scrubbed", cut.length <= cat.README_MAX_CHARS && cut.endsWith("\n…") && !/Atlas/.test(cut), `${cut.length}`);
  check("D the readme: a short one stays whole", cat.trimReadme("  # Hi\n\nShort.  ") === "# Hi\n\nShort.");
}

// ── E. PV1 (2026-10-30): one catalog over the providers ────────────────────────────────────────────────────────
{
  fetchCalls.length = 0;
  const uni = await import("@/lib/models/unified");
  const { providerOfKey } = await import("@/lib/providers");
  const { listLlmModels, getLlmModel } = await import("@/lib/workflows/llmCatalog");
  const { estSwapUsd } = await import("@/lib/pricing");
  const llmSnap = JSON.parse(readFileSync(fileURLToPath(new URL("../src/lib/workflows/llm.snapshot.json", import.meta.url)), "utf8")) as { models: { id: string; imageOutput: boolean; modalities: { output: string[] } }[] };
  const media = cat.listCatalog();
  const mediaAll = cat.listCatalog({ all: true });
  check("E every media entry carries provider \"atlas\" (set at load); the snapshot file has no provider",
    mediaAll.every((e) => e.provider === "atlas") && media.every((e) => e.provider === "atlas") && cat.getCatalogEntry(WAN)?.provider === "atlas" &&
      snapshot.models.every((m) => !("provider" in m)), `${mediaAll.filter((e) => e.provider !== "atlas").length}`);
  // MU1 (2026-12-11): the counts are read from the files (llm-curated.json, runpod.json, llm.snapshot.json), not pinned —
  // the daily sync adds chat models and a worker was added (krea2), and every pinned count turned the sync red
  const nLlm = listLlmModels().length;
  const nGpu = Object.keys(JSON.parse(readFileSync(fileURLToPath(new URL("../src/lib/workflows/runpod.json", import.meta.url)), "utf8"))).length;
  const def = uni.listUnified();
  const kinds = (list: { kind: string }[]) => list.map((e) => (e.kind === "llm" || e.kind === "gpu" ? e.kind : "media"));
  check(`E listUnified(): the curated set of each — ${media.length} media + the ${nLlm} chat models + ${nGpu} workers, media → llm → gpu`,
    def.length === media.length + nLlm + nGpu && media.length === cat.listCatalog().length && eq(kinds(def), [...media.map(() => "media"), ...Array(nLlm).fill("llm"), ...Array(nGpu).fill("gpu")]) &&
      eq(def.filter((e) => e.kind === "llm").map((e) => (e as { modelId: string }).modelId), listLlmModels().map((m) => m.id)), `${def.length}`);
  const all = uni.listUnified({ all: true });
  const listable = llmSnap.models.filter((m) => !m.imageOutput && m.modalities.output.includes("text")).length;
  // MS1 (2026-11-29): the media count is the live snapshot's (the daily models-sync Action adds models); MU1: the chat count too
  check(`E listUnified({ all }): the snapshot's ${listed.length} (less VEED's, VX2) + every listable chat model (${listable} of ${llmSnap.models.length}) + ${nGpu} = ${listed.length + listable + nGpu}`,
    all.length === listed.length + listable + nGpu && all.filter((e) => e.kind === "llm").length === listable && listLlmModels({ all: true }).length === listable, `${all.length} (${listable})`);
  check("E the keys are unique across the providers (a media id · llm:<id> · worker:<id>)", new Set(all.map((e) => e.id)).size === all.length);
  check("E every row carries its provider = providerOfKey(its key)", all.every((e) => !!e.provider && e.provider === providerOfKey(e.id)), all.filter((e) => e.provider !== providerOfKey(e.id)).slice(0, 3).map((e) => e.id).join(", "));
  check(`E providers: openrouter → the ${nLlm} (all → ${listable}) · runpod → ${nGpu} · atlas → listCatalog · "all" = absent`,
    uni.listUnified({ providers: ["openrouter"] }).length === nLlm && uni.listUnified({ providers: ["openrouter"], all: true }).length === listable &&
      uni.listUnified({ providers: ["runpod"] }).length === nGpu && eq(uni.listUnified({ providers: ["atlas"] }).map((e) => e.id), media.map((e) => e.id)) &&
      uni.listUnified({ providers: "all" }).length === def.length);
  check("E kind: llm → the chat models only · gpu → the workers · video → media videos only · tools → the media task",
    uni.listUnified({ kind: "llm" }).every((e) => e.kind === "llm") && uni.listUnified({ kind: "llm" }).length === nLlm &&
      uni.listUnified({ kind: "gpu" }).length === nGpu && uni.listUnified({ kind: "gpu" }).some((e) => e.id === "worker:qwen21-bfs") &&
      eq(uni.listUnified({ kind: "video" }).map((e) => e.id), cat.listCatalog({ kind: "video" }).map((e) => e.id)) &&
      eq(uni.listUnified({ all: true, kind: "tools" }).map((e) => e.id), cat.listCatalog({ all: true, kind: "tools" }).map((e) => e.id)));
  check("E vertical (the media curation's): influencer → the media rows only", eq(uni.listUnified({ vertical: "influencer" }).map((e) => e.id), cat.listCatalog({ vertical: "influencer" }).map((e) => e.id)));
  const q = uni.listUnified({ all: true, query: "gemini flash" });
  check("E query: every word over id / name / vendor / tags — media and chat models alike",
    q.some((e) => e.id === "llm:google/gemini-3.8-flash") && q.every((e) => /gemini/i.test(JSON.stringify(e)) && /flash/i.test(JSON.stringify(e))) &&
      uni.listUnified({ all: true, query: "free" }).filter((e) => e.kind === "llm").every((e) => (e as { free: boolean }).free) &&
      uni.listUnified({ query: "swap" }).some((e) => e.id === "worker:qwen21-bfs"), `${q.length}`);
  const gem = uni.getUnifiedEntry("llm:google/gemini-3.8-flash");
  // PG1 (2026-11-29, repinned): + `released`, the model's OpenRouter `created` day
  check("E llmEntryOf (Gemini 3.8 Flash): the key, the id, the name, the vendor, the context, reads pictures / video / audio, JSON, priced per 1M, curated, released, tags",
    eq(gem, {
      provider: "openrouter", kind: "llm", id: "llm:google/gemini-3.8-flash", modelId: "google/gemini-3.8-flash", name: "Gemini 3.8 Flash", vendor: "Google",
      context: 1048576, vision: true, video: true, audio: true, structuredOutputs: true, free: false,
      // MU1 (2026-12-11): the price is the snapshot's (the provider moves it — 0.75 → 0.825 on 12-11 turned the sync red)
      pricing: getLlmModel("google/gemini-3.8-flash")!.pricing, curated: { note: getLlmModel("google/gemini-3.8-flash")!.curated!.note },
      released: getLlmModel("google/gemini-3.8-flash")!.createdAt.slice(0, 10),
      tags: ["text", "image", "video", "audio", "json"],
    }), show(gem));
  const gpu = uni.getUnifiedEntry("worker:qwen21-bfs");
  check("E gpuEntryOf (qwen21-bfs): \"Face swap · Qwen 2.1\", an image, opens the Studio's Image, one picture at its 80 steps",
    eq(gpu, { provider: "runpod", kind: "gpu", id: "worker:qwen21-bfs", workerId: "qwen21-bfs", name: "Face swap · Qwen 2.1", out: "image", href: "/studio/image", usdPerImage: Math.round(estSwapUsd(80, 1) * 1e6) / 1e6 }) &&
      (gpu as { usdPerImage: number }).usdPerImage > 0, show(gpu));
  check("E getUnifiedEntry × 3 (a media id · llm: · worker:) and the unknowns of each → null",
    uni.getUnifiedEntry(WAN)?.provider === "atlas" && uni.getUnifiedEntry(WAN)?.id === WAN && gem?.provider === "openrouter" && gpu?.provider === "runpod" &&
      uni.getUnifiedEntry("nope/nope") === null && uni.getUnifiedEntry("llm:nope/nope") === null && uni.getUnifiedEntry("worker:flux-9000") === null && uni.getUnifiedEntry("") === null &&
      // a chat model that makes pictures is never listed, so never a row either
      uni.getUnifiedEntry(`llm:${llmSnap.models.find((m) => m.imageOutput)!.id}`) === null);
  check("E readProvidersParam: all / empty → the three · a comma list → registry order · an unknown word → null",
    eq(uni.readProvidersParam("all"), ["atlas", "openrouter", "runpod"]) && eq(uni.readProvidersParam(""), ["atlas", "openrouter", "runpod"]) &&
      eq(uni.readProvidersParam("openrouter, ATLAS"), ["atlas", "openrouter"]) && uni.readProvidersParam("atlas,nope") === null);
  check("E unifiedSyncedAt: each snapshot's time", eq(uni.unifiedSyncedAt(), { media: cat.snapshotSyncedAt(), llm: (await import("@/lib/workflows/llmCatalog")).llmSnapshotSyncedAt() }));
  check("E listUnified made no network call", fetchCalls.length === 0, show(fetchCalls));
}

// ── F. MU1 (2026-12-11): Settings › Models — the check's keep rules and its diff (src/lib/models/updates.ts; pure parts) ──
{
  const up = await import("@/lib/models/updates");
  check("F isMediaRecord: a Video / Image / Audio record with an id; Text and an unknown type are not",
    up.isMediaRecord({ model: "a/b", type: "Video" }) && up.isMediaRecord({ model: "a/c", type: "Audio" }) && !up.isMediaRecord({ model: "a/d", type: "Text" }) &&
      !up.isMediaRecord({ model: "a/e", type: "3D" }) && !up.isMediaRecord({ type: "Image" }));
  check("F isLlmRecord: the sync's drops — :batch, a negative price, the router's own ids; a plain model kept",
    up.isLlmRecord({ id: "google/x", pricing: { prompt: "0.1", completion: "0.2" } }) && !up.isLlmRecord({ id: "google/x:batch" }) &&
      !up.isLlmRecord({ id: "a/router", pricing: { prompt: "-1" } }) && !up.isLlmRecord({ id: "openrouter/auto" }) && !up.isLlmRecord({ id: "" }));
  const d = up.diffIds([{ id: "b" }, { id: "c" }, { id: "a" }], new Set(["a", "z", "y"]));
  check("F diffIds: new in the list's order, gone sorted", eq(d, { added: [{ id: "b" }, { id: "c" }], gone: ["y", "z"] }), show(d));
  // every model this deploy holds passes the keep rule of its own record shape (the snapshot is what the rule kept)
  check("F every held media model's kind is one the check keeps", snapshot.models.every((m) => ["video", "image", "audio"].includes(m.kind)));
}

// ── G. wave 4 A2 (2026-12-12): who may start the models sync — the agency's owners only, and never blind ─────────────
// Every solo account is its own "owner" (apiRoute: role owner when the account is the person's own), so `role` gated
// nothing: any client account could start models-sync.yml (GitHub minutes; a bot commit + deploy when there is drift).
{
  const read = (p: string) => readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), "utf8");
  const route = read("src/app/api/models/updates/route.ts");
  const post = route.slice(route.indexOf("export async function POST"));
  check("G POST /api/models/updates: gated on the person's agency owner seat (voice/ownerGate.ts agencyOwner), not on the session's role",
    // repinned wave 4 A13: the POST reads the seat fresh (agencyOwner keeps an answer a minute for the pages)
    /if \(!\(await agencyOwner\(user\.actorId, \{ fresh: true \}\)\)\) return NextResponse\.json\(\{ ok: false, error: UPDATES_WORDS\.ownerOnly \}, \{ status: 403/.test(post) && !/user\.role/.test(post),
    post.slice(0, 400));
  const gate = read("src/lib/voice/ownerGate.ts");
  check("G agencyOwner: exported, a live owner seat on the agency's team account (or that account), failing closed",
    // repinned wave 4 A13: the agency account from agencyAccountId(), the answer kept unless `fresh` (owner-gate-golden)
    /export async function agencyOwner\(personId: string, o: \{ fresh\?: boolean \} = \{\}\): Promise<boolean>/.test(gate) && /if \(id === agency\) return true;/.test(gate) &&
      /\.eq\("account_id", agency\)\s*\.eq\("member_user_id", id\)/.test(gate) && /const yes = isOwnerSeat\(/.test(gate) && /return false;\s*\}\s*\}/.test(gate));
  const page = read("src/app/(app)/playground/page.tsx");
  const catalog = read("src/components/playground/Catalog.tsx");
  const button = read("src/components/playground/NewModels.tsx");
  check("G the New models button: only for the agency's owners — the page's seat read (not awaited) → Catalog → the button under Suspense; no team-role check",
    /return sub \? await agencyOwner\(sub\) : false;/.test(page) && /<Catalog canSync=\{canSyncModels\(\)\} \/>/.test(page) &&
      /<Suspense fallback=\{null\}>\s*<NewModelsButton phone=\{phone\} canSync=\{canSync\} \/>\s*<\/Suspense>/.test(catalog) &&
      /const allowed = use\(canSync\);/.test(button) && /if \(!allowed\) return null;/.test(button) && !/team\.role/.test(button));

  // startSync on a GitHub that cannot say whether a run is going: refused (it used to read last = null and dispatch)
  const up = await import("@/lib/models/updates");
  const was = { fetch: globalThis.fetch, token: process.env.GITHUB_SYNC_TOKEN };
  const seen: string[] = [];
  process.env.GITHUB_SYNC_TOKEN = "golden-token";
  try {
    for (const [label, answer] of [["HTTP 500", () => new Response("{}", { status: 500 })], ["unreachable", () => { throw new TypeError("fetch failed"); }]] as const) {
      seen.length = 0;
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        seen.push(`${init?.method ?? "GET"} ${url}`);
        if (url.endsWith("/dispatches")) return new Response(null, { status: 204 });
        return answer();
      }) as typeof fetch;
      const r = await up.startSync();
      check(`G startSync, the last run unreadable (${label}): refused 503 with GitHub's words, NOTHING dispatched`,
        !r.ok && r.status === 503 && !seen.some((s) => s.startsWith("POST ")), JSON.stringify({ r, seen }));
    }
    seen.length = 0;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      seen.push(`${init?.method ?? "GET"} ${url}`);
      if (url.endsWith("/dispatches")) return new Response(null, { status: 204 });
      return Response.json({ workflow_runs: [] });
    }) as typeof fetch;
    const fresh = await up.startSync();
    check("G startSync, GitHub readable with no run yet: dispatched once (ok)", fresh.ok && seen.filter((s) => s.startsWith("POST ") && s.endsWith("/dispatches")).length === 1, JSON.stringify({ fresh, seen }));
  } finally {
    globalThis.fetch = was.fetch;
    if (was.token === undefined) delete process.env.GITHUB_SYNC_TOKEN;
    else process.env.GITHUB_SYNC_TOKEN = was.token;
  }
}

// ── H. wave 4 A9 (2026-12-12): the bot commit's subject counts the language models it updated ─────────────────────────
// The diff step writes llm_changed, but the commit step never read it: a sync that only updated language models said
// "+0 new, −0 removed · language models +0 new, −0 removed". The commit step's own lines run here in bash, its env
// filled from the diff step's outputs the way its `env:` block maps them.
{
  const { spawnSync } = await import("node:child_process");
  const yml = readFileSync(fileURLToPath(new URL("../.github/workflows/models-sync.yml", import.meta.url)), "utf8");
  const from = yml.indexOf("- name: Commit + push (bot)");
  const block = from < 0 ? "" : yml.slice(from, yml.indexOf("- name:", from + 10));
  const envOf = (outputs: Record<string, string>) =>
    Object.fromEntries([...block.matchAll(/^\s+([A-Z_]+): \$\{\{ steps\.diff\.outputs\.([a-z_]+) \}\}$/gm)].map((m) => [m[1], outputs[m[2]] ?? ""]));
  const lines = block.split("\n").map((l) => l.trim()).filter((l) => /^MSG=/.test(l) || (/^if \[/.test(l) && /MSG=/.test(l)));
  const subject = (outputs: Record<string, string>) => {
    const r = spawnSync("bash", ["-c", `${lines.join("\n")}\nprintf '%s' "$MSG"`], { env: { PATH: process.env.PATH ?? "", ...envOf(outputs) } as unknown as NodeJS.ProcessEnv, encoding: "utf8" });
    return r.stdout.replace(/^models · catalog sync \d{4}-\d{2}-\d{2}: /, "");
  };
  const zero = { added: "0", removed: "0", changed: "0", llm_added: "0", llm_removed: "0", llm_changed: "0" };
  check("H the commit step builds its subject from the diff's outputs (found, ran)", lines.length >= 3 && subject(zero).length > 0, show({ lines, s: subject(zero) }));
  check("H only language models updated: the subject says so", subject({ ...zero, llm_changed: "5" }) === "+0 new, −0 removed · language models +0 new, −0 removed, 5 updated", subject({ ...zero, llm_changed: "5" }));
  check("H both updated: each count after its own kind", subject({ ...zero, added: "2", changed: "3", llm_removed: "1", llm_changed: "4" }) === "+2 new, −0 removed, 3 updated · language models +0 new, −1 removed, 4 updated", subject({ ...zero, added: "2", changed: "3", llm_removed: "1", llm_changed: "4" }));
  check("H nothing updated: no \"updated\" (the subject as before)", subject({ ...zero, added: "1" }) === "+1 new, −0 removed · language models +0 new, −0 removed", subject({ ...zero, added: "1" }));
}

console.log(`\n${fails.length ? `FAILED ${fails.length}` : "OK"} — ${pass}/${pass + fails.length} passed`);
if (fails.length) {
  fails.forEach((f) => console.log(`  ✗ ${f}`));
  process.exit(1);
}

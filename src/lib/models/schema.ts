// Models — a model's input schema (the provider's OpenAPI 3 file: components.schemas.Input + paths) normalised to
// FieldSpec[], the endpoint and the result path (docs/MODELS.md; zero code per model). Pure and client-safe (types
// only): the catalog (getModel), the sync's drift report and the golden call it. The rules, in the order they apply:
//   model                                  → hidden, forced = the catalog id, required, ALWAYS first (added when
//                                            the schema leaves it out — gpt-image-2-developer does)
//   enable_base64_output / enable_sync_mode → hidden, forced false (we read a URL, asynchronously), even when
//                                            the schema marks them `disabled` (the carousel body sends both false)
//   `disabled`                             → dropped (not an input: validate refuses it)
//   anyOf [T, null] / type [T, "null"]      → T, nullable; any other anyOf → json
//   the schema's x-ui-component wins        switch → boolean · select → select (when it has an enum) · slider →
//                                            slider (min/max from the schema, else the enum's extremes; the enum
//                                            stays as options) · textarea → textarea · input → plain (never an
//                                            upload) · uploader / uploaders → upload (string) or uploads (array) ·
//                                            image | audio | video (+ the image-upload / video-upload /
//                                            file-upload aliases) → upload with that accept
//   then by type: boolean → boolean · enum → select (labels from x-enum-labels / x-enum-options[v].name) ·
//                 integer / number with min AND max → slider (step from `step`, else 1 / 0.01), else integer /
//                 number · array of strings → uploads when the name / description says image|video|audio|refer|
//                 url|file (and the items have no enum), else json · array of objects with a `url` property →
//                 uploads + itemObject { urlKey: "url", typeKey: "type" when the item has one } · other arrays /
//                 objects → json · string named …image|video|audio|file|url(s) / …_url, or described with
//                 "URL" → upload · prompt / text (…_prompt, …_text) or a long description (> 300 chars) or
//                 maxLength ≥ 500 → textarea · else text
//   accept: x-accept / x-accepted-formats / x-format first, then the NAME's words (video|clip → video ·
//           audio|voice|speech|sound|music → audio · image|img|photo|picture|frame|face|portrait → image),
//           then the description's (one kind named → it; several → any; none → image)
//   order:  x-order-properties, then the rest alphabetical; label = the schema's `title`, else the name in words
// A third result path, an unknown submit endpoint, or no paths → `unsupported: "<why>"` (listed, never run); the
// fields are still normalised. The provider's own name never reaches a description, a default or a readme
// (scrubProvider).
// A default the field cannot hold is dropped (MU2 for numbers; OW1 for any value outside a field's options — GPT Image 2.6
// Flare Edit's schema says size "1024x1024" while its own list leaves it out, so every run was refused before it started).
// OW1: a setting that only matters with another's value (ONLY_WITH) carries `onlyWith` when the model has that other
// setting with that value among its options.
// `x-hidden` is NOT hidden here: the provider's form hides e.g. flux's `size`, but the agent gets full access and
// nothing forces a value. Input-level allOf / oneOf / not (conditional requirements) are left to the provider's own
// validation.

import type { CatalogEntry, FieldSpec, ModelEndpoint, ResultPath } from "./types";
import { OWN_TIER_MODELS } from "./sizeClass";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

export type NormalizedSchema = {
  endpoint: ModelEndpoint;
  resultPath: ResultPath;
  fields: FieldSpec[];
  /** why it cannot be run (listed, never run) */
  unsupported?: string;
};

/** The x-ui-component values the normaliser maps (anything else falls through to the type rules — the sync lists them). */
export const KNOWN_UI = new Set([
  "switch",
  "select",
  "slider",
  "textarea",
  "input",
  "uploader",
  "uploaders",
  "image",
  "audio",
  "video",
  "image-upload",
  "video-upload",
  "file-upload",
]);

const ENDPOINTS: readonly ModelEndpoint[] = ["generateVideo", "generateImage", "generateAudio"];
const DEFAULT_ENDPOINT: Record<CatalogEntry["kind"], ModelEndpoint> = {
  video: "generateVideo",
  image: "generateImage",
  audio: "generateAudio",
};
/** the provider's sync / base64 switches: we always want an async job with a URL output */
export const FORCED_FALSE = new Set(["enable_base64_output", "enable_sync_mode"]);

// ── the provider's name stays out of the product ────────────────────────────────────────────────────────────
// Names ("AtlasCloud Image Upscaler"), descriptions ("Subject references (Atlas naming …"), defaults ("Welcome to
// Atlas Cloud — …") and readmes. URLs (static.atlascloud.ai …) are left alone: lookbehind on "." "/" "-" and no
// ".tld" after. A capitalised "Atlas" followed by " —" is a voice's label (grok's voice list), not the provider.
const PROVIDER_FULL = /(?<![\w./-])Atlas\s?Cloud(?!\.\w)/gi;
const PROVIDER_SHORT = /(?<![\w./-])Atlas(?![\w.-]|\s+—|\.\w)/g;
/** true when the text names the provider (outside a URL) */
export const namesProvider = (s: string): boolean => {
  PROVIDER_FULL.lastIndex = 0;
  PROVIDER_SHORT.lastIndex = 0;
  return PROVIDER_FULL.test(s) || PROVIDER_SHORT.test(s);
};
/** descriptions / readmes: the provider's name → "the service" */
export const scrubProvider = (s: string): string =>
  s
    .replace(PROVIDER_FULL, "the service")
    .replace(PROVIDER_SHORT, "the service")
    // "the Atlas Cloud …" → "the the service" → "the service"
    .replace(/\b(the)\s+the service\b/gi, "$1 service");
/** a product name: "AtlasCloud Image Upscaler" → "Image Upscaler" (the word dropped, not replaced) */
export const scrubProviderName = (s: string): string =>
  s.replace(PROVIDER_FULL, " ").replace(PROVIDER_SHORT, " ").replace(/\s{2,}/g, " ").trim() || s;

// ── small helpers ───────────────────────────────────────────────────────────────────────────────────────────
const ACRONYMS: Record<string, string> = { url: "URL", urls: "URLs", id: "ID", ids: "IDs", fps: "FPS", cfg: "CFG", bgm: "BGM", tts: "TTS" };
/** "aspect_ratio" → "Aspect ratio" · "image_url" → "Image URL" · "numImages" → "Num images" */
export function humanize(name: string): string {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[\s_\-.]+/)
    .filter(Boolean)
    .map((w) => ACRONYMS[w.toLowerCase()] ?? w.toLowerCase());
  if (!words.length) return name;
  const first = words[0];
  words[0] = first === first.toUpperCase() ? first : first[0].toUpperCase() + first.slice(1);
  return words.join(" ");
}

type Accept = NonNullable<FieldSpec["accept"]>;
const KIND_WORDS: [Accept, RegExp][] = [
  ["video", /video|clip|\.mp4|\.mov|\.webm/i],
  ["audio", /audio|voice|speech|sound|music|\.mp3|\.wav/i],
  ["image", /image|img|photo|picture|frame|face|portrait|\.jpe?g|\.png|\.webp/i],
];
const EXT_KIND: Record<string, Accept> = {
  jpg: "image", jpeg: "image", png: "image", webp: "image", gif: "image", bmp: "image", tiff: "image", tif: "image", avif: "image", heic: "image",
  heif: "image", jfif: "image",
  mp4: "video", mov: "video", webm: "video", m4v: "video", mkv: "video", avi: "video",
  mp3: "audio", wav: "audio", m4a: "audio", aac: "audio", ogg: "audio", flac: "audio",
};

/** x-accept "image/*" · ".docx,.pdf" · x-accepted-formats ["mp4", "mov"] · x-format "video" → the slot's kind */
// HW-ACC (2026-12-13): an ending we don't know beside ones we do no longer makes the slot "any" — HappyWan's pictures list
// (".jpeg … .heic,.heif,.tiff,.gif") read as "any" for ".heif", so the Studio put a video into reference_images and the
// provider refused the request. Only a list of endings we know none of (".docx,.pdf") stays "any".
function acceptFromHints(p: Obj): Accept | null {
  const kinds = new Set<Accept>();
  let unknown = false;
  const add = (token: string) => {
    const t = token.trim().toLowerCase().replace(/^\./, "");
    if (!t) return;
    const mime = /^(image|video|audio)\//.exec(t);
    const k = mime ? (mime[1] as Accept) : EXT_KIND[t];
    if (k) kinds.add(k);
    else unknown = true;
  };
  if (typeof p["x-accept"] === "string") p["x-accept"].split(",").forEach(add);
  if (Array.isArray(p["x-accepted-formats"])) p["x-accepted-formats"].forEach((t) => typeof t === "string" && add(t));
  if (!kinds.size && unknown) return "any";
  if (!kinds.size && typeof p["x-format"] === "string" && ["image", "video", "audio"].includes(p["x-format"])) kinds.add(p["x-format"] as Accept);
  if (!kinds.size) return null;
  return kinds.size === 1 ? [...kinds][0] : "any";
}

/** what an upload slot takes: the schema's hints, then the name's words, then the description's */
export function acceptFor(name: string, p: Obj, description: string): Accept {
  const hinted = acceptFromHints(p);
  if (hinted) return hinted;
  const byName = KIND_WORDS.filter(([, re]) => re.test(name)).map(([k]) => k);
  if (byName.length === 1) return byName[0];
  const byText = KIND_WORDS.filter(([, re]) => re.test(description)).map(([k]) => k);
  if (byText.length === 1) return byText[0];
  return byText.length > 1 ? "any" : "image";
}

const UPLOAD_NAME = /(image|video|audio|file|url)s?$|_url$/i;
const ARRAY_UPLOAD_WORDS = /image|video|audio|refer|url|file/i;
const TEXTAREA_NAME = /(^|_)(prompt|text)$/i;

function enumOptions(p: Obj): FieldSpec["options"] | undefined {
  if (!Array.isArray(p.enum)) return undefined;
  const labels = isObj(p["x-enum-labels"]) ? p["x-enum-labels"] : {};
  const opts = isObj(p["x-enum-options"]) ? p["x-enum-options"] : {};
  const out: NonNullable<FieldSpec["options"]> = [];
  for (const v of p.enum) {
    if (typeof v !== "string" && typeof v !== "number") continue;
    const key = String(v);
    const fromOpts = isObj(opts[key]) ? (opts[key] as Obj).name ?? (opts[key] as Obj).label : undefined;
    const label = typeof labels[key] === "string" ? (labels[key] as string) : typeof fromOpts === "string" ? fromOpts : key;
    out.push({ value: v, label });
  }
  return out.length ? out : undefined;
}

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** MU2: the most steps a range with special values is spelled out as a select */
const SPECIAL_RANGE_MAX = 100;

/** MU2: `x-special-values` (a number → its name) on a stepped number range → the select's options: the named values, then
 *  each step of the range; null when there are none, the range is open, or it has more than SPECIAL_RANGE_MAX steps */
function specialSelect(p: Obj): FieldSpec["options"] | null {
  const named = isObj(p["x-special-values"]) ? p["x-special-values"] : null;
  const min = num(p.minimum);
  const max = num(p.maximum);
  const step = num(p.step) ?? (p.type === "integer" ? 1 : undefined);
  if (!named || min === undefined || max === undefined || !step || step <= 0 || max < min) return null;
  const specials = Object.entries(named)
    .map(([k, v]) => ({ value: Number(k), label: typeof v === "string" && v.trim() ? v.trim() : k }))
    .filter((o) => Number.isFinite(o.value) && (o.value < min || o.value > max));
  const steps = Math.round((max - min) / step);
  if (!specials.length || steps > SPECIAL_RANGE_MAX) return null;
  const range = Array.from({ length: steps + 1 }, (_, i) => Number((min + i * step).toPrecision(12)));
  return [...specials, ...range.map((v) => ({ value: v, label: String(v) }))];
}

/** MU2: a number default the field can hold — one of its options when it has them, else inside its range */
function defaultFits(d: number, p: Obj, options: FieldSpec["options"] | undefined): boolean {
  if (options?.length) return options.some((o) => o.value === d);
  const ranged = Array.isArray(p.oneOf) ? p.oneOf.filter(isObj).find((m) => num(m.minimum) !== undefined && num(m.maximum) !== undefined) : undefined;
  const min = num(p.minimum) ?? num(ranged?.minimum);
  const max = num(p.maximum) ?? num(ranged?.maximum);
  return (min === undefined || d >= min) && (max === undefined || d <= max);
}

/** anyOf [T, null] / type [T, "null"] → T + nullable; several non-null members → null (json) */
function unwrap(raw: Obj): { p: Obj; nullable: boolean; mixed: boolean } {
  if (Array.isArray(raw.anyOf)) {
    const members = raw.anyOf.filter(isObj);
    const nullable = members.some((m) => m.type === "null");
    const rest = members.filter((m) => m.type !== "null");
    const { anyOf: _drop, ...outer } = raw;
    void _drop;
    if (rest.length === 1) return { p: { ...rest[0], ...outer }, nullable, mixed: false };
    return { p: outer, nullable, mixed: rest.length > 1 };
  }
  if (Array.isArray(raw.type)) {
    const types = raw.type.filter((t): t is string => typeof t === "string");
    const nonNull = types.filter((t) => t !== "null");
    return { p: { ...raw, type: nonNull.length === 1 ? nonNull[0] : undefined }, nullable: types.includes("null"), mixed: nonNull.length > 1 };
  }
  return { p: raw, nullable: false, mixed: false };
}

/** one property → its FieldSpec, or null when it is dropped (`disabled`) */
function toField(entryId: string, name: string, raw: Obj, required: boolean): FieldSpec | null {
  const description = typeof raw.description === "string" ? scrubProvider(raw.description) : "";
  const titled = typeof raw.title === "string" && !!raw.title.trim();
  const label = titled ? (raw.title as string).trim() : humanize(name);
  if (name === "model") return { name, label: "Model", description: "", kind: "text", required: true, hidden: true, forced: entryId };
  if (FORCED_FALSE.has(name)) return { name, label, description, kind: "boolean", required: false, default: false, hidden: true, forced: false };
  if (raw.disabled === true) return null;

  const { p, nullable, mixed } = unwrap(raw);
  const f: FieldSpec = { name, label, description, kind: "json", required };
  // x-advanced fields fold under "Advanced N"; a text field's maxLength drives its counter
  if (p["x-advanced"] === true) f.advanced = true;
  if (typeof p.maxLength === "number" && p.maxLength > 0 && (p.type === "string" || p.type === undefined || (Array.isArray(p.type) && p.type.includes("string")))) f.maxLength = p.maxLength;
  if (p.default !== undefined && !(typeof p.default === "string" && namesProvider(p.default))) f.default = p.default;
  if (nullable) f.nullable = true;
  if (mixed) return f;

  const type = typeof p.type === "string" ? p.type : undefined;
  const numeric = type === "integer" || type === "number";
  // MU2 (2026-12-11): a number range with named values outside it — HappyWan Prime's duration 2–45 with
  // `x-special-values { "-1": "Smart" }` (its default) — reads as its sister model's select: the named values first, then
  // every step of the range (≤ SPECIAL_RANGE_MAX of them). A longer range stays a slider without its special values.
  const special = numeric ? specialSelect(p) : null;
  const ui = special ? "select" : typeof p["x-ui-component"] === "string" ? p["x-ui-component"] : undefined;
  const options = special ?? enumOptions(p);
  // a number default the field cannot hold (outside its range, not one of its values) is dropped: the form starts on its
  // own fallback and a run that leaves the field out gets the provider's default — never a default the workflow refuses
  if (numeric && typeof f.default === "number" && !defaultFits(f.default, p, options)) delete f.default;
  // OW1 (2026-12-14): the same for any default outside the field's options (GPT Image 2.6 Flare Edit's size "1024x1024")
  if (f.default !== undefined && options?.length && !options.some((o) => o.value === f.default)) delete f.default;
  const isArray = type === "array";
  const items = isObj(p.items) ? p.items : undefined;
  const asUpload = (accept: Accept): FieldSpec => {
    if (isArray) {
      f.kind = "uploads";
      const min = num(p.minItems);
      const max = num(p.maxItems) ?? num(p["x-max-items"]);
      if (min !== undefined) f.minItems = min;
      if (max !== undefined) f.maxItems = max;
      if (items && isObj(items.properties) && isObj(items.properties.url)) {
        f.itemObject = { urlKey: "url", ...(isObj(items.properties.type) ? { typeKey: "type" } : {}) };
      }
    } else f.kind = "upload";
    f.accept = accept;
    // a file field is filled by picking or uploading, so its name's "url" word is not shown ("image_urls" → "Images")
    const bare = name.replace(/[_-]?(urls?)$/i, (_m, u: string) => (u.toLowerCase() === "urls" ? "s" : ""));
    if (!titled && bare !== name && bare.length > 1) f.label = humanize(bare);
    return f;
  };
  // a range given as oneOf [{ const: -1 }, { minimum, maximum }] (Tencent's "Smart duration" or 4–15) reads as its range;
  // the const is not offered
  const ranged = Array.isArray(p.oneOf) ? p.oneOf.filter(isObj).find((m) => num(m.minimum) !== undefined && num(m.maximum) !== undefined) : undefined;
  const minimum = num(p.minimum) ?? num(ranged?.minimum);
  const maximum = num(p.maximum) ?? num(ranged?.maximum);
  const asSlider = (): FieldSpec => {
    f.kind = "slider";
    const vals = (options ?? []).map((o) => o.value).filter((v): v is number => typeof v === "number");
    const min = minimum ?? (vals.length ? Math.min(...vals) : undefined);
    const max = maximum ?? (vals.length ? Math.max(...vals) : undefined);
    if (min !== undefined) f.min = min;
    if (max !== undefined) f.max = max;
    f.step = num(p.step) ?? (type === "integer" ? 1 : 0.01);
    if (options) f.options = options;
    return f;
  };
  const asNumber = (): FieldSpec => {
    const min = minimum;
    const max = maximum;
    if (min !== undefined && max !== undefined) return asSlider();
    f.kind = type === "integer" ? "integer" : "number";
    if (min !== undefined) f.min = min;
    if (max !== undefined) f.max = max;
    return f;
  };
  const asText = (allowUpload: boolean): FieldSpec => {
    if (allowUpload && (UPLOAD_NAME.test(name) || description.includes("URL"))) return asUpload(acceptFor(name, p, description));
    const maxLength = num(p.maxLength);
    f.kind = TEXTAREA_NAME.test(name) || description.length > 300 || (maxLength !== undefined && maxLength >= 500) ? "textarea" : "text";
    return f;
  };

  // the schema's own UI hint wins
  switch (ui) {
    case "switch":
      f.kind = "boolean";
      return f;
    case "select":
      if (options) {
        f.kind = "select";
        f.options = options;
        return f;
      }
      break;
    case "slider":
      if (numeric) return asSlider();
      break;
    case "textarea":
      if (!isArray) {
        f.kind = "textarea";
        return f;
      }
      break;
    case "input":
      if (numeric) return asNumber();
      if (type === "string" || type === undefined) return asText(false);
      break;
    case "uploader":
    case "uploaders":
      return asUpload(acceptFor(name, p, description));
    case "image":
    case "audio":
    case "video":
      return asUpload(acceptFromHints(p) ?? (ui as Accept));
    case "image-upload":
    case "video-upload":
      return asUpload(ui === "image-upload" ? "image" : "video");
    case "file-upload":
      return asUpload(acceptFor(name, p, description));
  }

  // then by type
  if (type === "boolean") {
    f.kind = "boolean";
    return f;
  }
  if (options && !isArray) {
    f.kind = "select";
    f.options = options;
    return f;
  }
  if (numeric) return asNumber();
  if (isArray) {
    if (items && (items.type === "string" || items.type === undefined) && !Array.isArray(items.enum) && !isObj(items.properties)) {
      if (ARRAY_UPLOAD_WORDS.test(name) || ARRAY_UPLOAD_WORDS.test(description)) return asUpload(acceptFor(name, p, description));
    }
    if (items && isObj(items.properties) && isObj(items.properties.url)) return asUpload(acceptFor(name, p, description));
    const min = num(p.minItems);
    const max = num(p.maxItems);
    if (min !== undefined) f.minItems = min;
    if (max !== undefined) f.maxItems = max;
    return f; // json
  }
  if (type === "string" || (type === undefined && !isObj(p.properties))) return asText(true);
  return f; // object → json
}

/** the submit endpoint and the result path the schema's `paths` name, or why we cannot run it */
function readPaths(kind: CatalogEntry["kind"], paths: unknown): { endpoint: ModelEndpoint; resultPath: ResultPath; unsupported?: string } {
  const fallback = { endpoint: DEFAULT_ENDPOINT[kind], resultPath: "prediction" as ResultPath };
  if (!isObj(paths) || !Object.keys(paths).length) return { ...fallback, unsupported: "the schema names no endpoint" };
  const posts = new Set<string>();
  const gets = new Set<string>();
  for (const [path, ops] of Object.entries(paths)) {
    if (!isObj(ops)) continue;
    if (ops.post) posts.add(path.replace(/\/+$/, "").split("/").pop() ?? path);
    if (ops.get) gets.add(path);
  }
  const why: string[] = [];
  let endpoint = fallback.endpoint;
  if (!posts.size) why.push("no submit endpoint");
  else if (posts.size > 1) why.push(`two submit endpoints (${[...posts].join(", ")})`);
  else {
    const seg = [...posts][0];
    if ((ENDPOINTS as readonly string[]).includes(seg)) endpoint = seg as ModelEndpoint;
    else why.push(`submit endpoint "${seg}" is not one we run`);
  }
  let resultPath: ResultPath = "prediction";
  const results = new Set<ResultPath>();
  const others: string[] = [];
  for (const g of gets) {
    // "/api/v1/model/prediction/{id}" · "/api/v1/model/result/{id}" (one schema writes "prediction{id}")
    const m = /\/model\/(prediction|result)\/?\{[^}]*\}\/?$/.exec(g);
    if (m) results.add(m[1] as ResultPath);
    else others.push(g);
  }
  if (others.length) why.push(`result path ${others.join(", ")} is not one we read`);
  else if (!results.size) why.push("no result path");
  else if (results.size > 1) why.push("two result paths");
  else resultPath = [...results][0];
  return { endpoint, resultPath, ...(why.length ? { unsupported: why.join("; ") } : {}) };
}

/** The schema file → the endpoint, the result path and the inputs as FieldSpec[] (model first). Pure. */
export function normalizeSchema(entry: Pick<CatalogEntry, "id" | "kind">, json: unknown): NormalizedSchema {
  const root = isObj(json) ? json : {};
  const paths = readPaths(entry.kind, root.paths);
  const components = isObj(root.components) ? root.components : {};
  const schemas = isObj(components.schemas) ? components.schemas : {};
  const input = isObj(schemas.Input) ? schemas.Input : null;
  const modelField = toField(entry.id, "model", {}, true)!;
  if (!input) {
    return { ...paths, fields: [modelField], unsupported: [paths.unsupported, "the schema has no inputs"].filter(Boolean).join("; ") };
  }
  const props = isObj(input.properties) ? input.properties : {};
  const required = new Set(Array.isArray(input.required) ? input.required.filter((r): r is string => typeof r === "string") : []);
  const ordered = Array.isArray(input["x-order-properties"])
    ? input["x-order-properties"].filter((n): n is string => typeof n === "string" && n in props)
    : [];
  const seen = new Set(ordered);
  const names = [...new Set(ordered), ...Object.keys(props).filter((n) => !seen.has(n)).sort()];
  const fields: FieldSpec[] = [modelField];
  for (const name of names) {
    if (name === "model") continue;
    const raw = props[name];
    if (!isObj(raw)) continue;
    const f = toField(entry.id, name, raw, required.has(name));
    if (f) fields.push(f);
  }
  markOnlyWith(fields);
  markOwnTiers(entry.id, fields);
  return { endpoint: paths.endpoint, resultPath: paths.resultPath, fields, ...(paths.unsupported ? { unsupported: paths.unsupported } : {}) };
}

/** OW1 (2026-12-14, Bartolic: "remove it then when gif is not selected"): settings that do something only while another
 *  holds one value — the schema's own words for GPT Image 2.6: "Only with output_format gif … Ignored for any other output
 *  format". By name, so every model with the pair behaves the same. */
const ONLY_WITH: Readonly<Record<string, { field: string; value: string }>> = {
  frame_count: { field: "output_format", value: "gif" },
  frame_duration_ms: { field: "output_format", value: "gif" },
};

/** PL3 (2026-12-15, Bartolic: "like everywhere where seedream is used it must show all of this ffs, … does atlas not
 *  offer this??" — it does: Seedream 5.5's size lists its 2K, 1.5K and 1K presets and its largest per shape): a Seedream
 *  model's size field keeps its own tiers (FieldSpec.ownTiers) */
function markOwnTiers(id: string, fields: FieldSpec[]): void {
  if (!OWN_TIER_MODELS.test(id)) return;
  for (const f of fields) if (f.name === "size" && f.options?.length) f.ownTiers = true;
}

/** OW1: `onlyWith` on each ONLY_WITH setting whose other setting is there and offers that value */
function markOnlyWith(fields: FieldSpec[]): void {
  for (const f of fields) {
    const rule = ONLY_WITH[f.name];
    if (!rule) continue;
    const other = fields.find((x) => x.name === rule.field);
    if (other?.options?.some((o) => o.value === rule.value)) f.onlyWith = { field: rule.field, value: rule.value };
  }
}

/** every x-ui-component value the schema uses that KNOWN_UI does not map (the sync's drift report) */
export function unknownUiComponents(json: unknown): string[] {
  const root = isObj(json) ? json : {};
  const props = (root.components as Obj | undefined)?.schemas as Obj | undefined;
  const input = props && isObj(props.Input) ? props.Input : null;
  const out = new Set<string>();
  const walk = (o: unknown) => {
    if (!isObj(o)) return;
    const ui = o["x-ui-component"];
    if (typeof ui === "string" && !KNOWN_UI.has(ui)) out.add(ui);
    if (isObj(o.properties)) Object.values(o.properties).forEach(walk);
    if (isObj(o.items)) walk(o.items);
  };
  if (input && isObj(input.properties)) Object.values(input.properties).forEach(walk);
  return [...out];
}

/** the example file ({ examples: [{ inputs }] }) → its first inputs, kept to the model's visible fields (so an
 *  example is valid input as it stands, but for the provider's sample URLs) — or null */
export function exampleInputsFrom(fields: FieldSpec[], json: unknown): Record<string, unknown> | null {
  const ex = isObj(json) && Array.isArray(json.examples) ? json.examples.find((e) => isObj(e) && isObj(e.inputs)) : undefined;
  if (!isObj(ex) || !isObj(ex.inputs)) return null;
  const visible = new Set(fields.filter((f) => !f.hidden).map((f) => f.name));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(ex.inputs)) {
    if (!visible.has(k)) continue;
    out[k] = typeof v === "string" && namesProvider(v) ? scrubProvider(v) : v;
  }
  return Object.keys(out).length ? out : null;
}

// Models — a run's inputs checked against the model's normalised schema, and its expected price (docs/MODELS.md).
// SERVER: validateInputs reuses upscaleStart's own-storage rule (ownStoragePathError), which brings that module's server
// imports with it; estimateUsd and everything else here is pure.
//
// validateInputs(model, inputs, { userId }) → { ok, body, uploads } | { ok: false, errors } — EVERY error at once,
// nothing partial: an unknown key (the hidden ones too — "model" is set for you), a required input missing, the type
// per kind (no coercion but one: "10" for a numeric select whose enum holds 10), the enum, min / max, minItems /
// maxItems, null where it is not nullable, and every file: one of the caller's own files on our storage or a data: URI
// (base64, ≤ 3 MB each and ≤ 3 MB together); a file whose type is another kind than the slot takes is refused too. A
// data: URI's type must be on the media allowlist (lib/mediaTypes — an "any" slot takes pictures, videos and sound only;
// SVG, HTML, XML, octet-stream or no type → refused), since run.ts stores it on our storage (served on the app's site)
// before the provider call. `body` = the forced values + the given ones in FieldSpec order, `model` first; a REQUIRED
// input left out that has a schema default is sent with that default. The run core appends webhook_url. `uploads` lists
// every file value for the run core to carry to the provider.
//
// estimateUsd(model, body, { inputSeconds }) → ModelEstimate: the price tier whose quoteDefaults match the body (values
// = the body's, else the field's default). Only the keys whose values DIFFER between the model's rows select a tier —
// the rest are the pricing page's quoting placeholders (duration 5, prompt "", []), not choices. Every selecting key of
// the row equal (compared as lower-cased text: "1080P" = "1080p"; an array = its emptiness; "images.#" = the images'
// count; a key with no value is neutral) → a candidate; the most matched keys wins, a tie goes to the page's order (and
// is marked estimated when the tied rows price differently); no candidate → the cheapest row, estimated.
// VG1 (2026-12-30): with a base row (one row per single changed option), a body that changes several has no row: the
// options' rows are put together, estimated — a per-second rate is scaled (× each option's row / the base), any other
// price is added up (+ each option's row − the base). A tier's fixed fee (fixedUsd) is added once. Units by the
// row's unit within the billing category:
//   /s (output_duration · video_token_postpaid · composite) → the duration: the body's, else the field's default (what
//      the provider will run), else the row's quote, else 1 (estimated); -1 ("smart") → the largest allowed, estimated
//   input_media_duration → extra.inputSeconds, else the row's quoted duration, else 1 — estimated unless measured
//      (/minute rows count minutes unless the row's label says "per second")
//   /pic · /image → num_images ?? n ?? 1 · /1K chars → ⌈characters of text|prompt / 1000⌉ · /MP → the output's
//      megapixels from size "W*H" / "WxH" (else 1, estimated) · /request · /generation · /task · /video · /clip ·
//      /song → 1 · tokens (/1M …) → 1, estimated
//   fixed_request → 1 · image_token / text_token / llm_token → matched as above, always estimated · an unknown category
//   → 1, estimated · a row without a price → $0, estimated, "priced when it runs".
// `text` is the page's phrasing: "1080P · Sound disabled · $0.0952 /s × 5 s ≈ $0.48".

import { MEDIA_FAMILIES, mediaTypeRefusal } from "@/lib/mediaTypes";
import { ownStoragePathError } from "@/lib/upscaleStart";
import { WAN27_RULE, isWan27ImageEdit } from "@/lib/studio/freeSize";
import { offByOther } from "./onlyWith";
import type { CatalogModel, FieldSpec, ModelEstimate, PriceRow } from "./types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** a data: URI may hold this much, and all of a run's data: URIs together */
export const DATA_URI_MAX_BYTES = 3 * 1024 * 1024;
export const NOT_OWN_FILE = "must be one of your own files on our storage (presign_upload) or a data: URI";

export type UploadRef = { field: string; index?: number; url: string; accept: NonNullable<FieldSpec["accept"]> };
export type ValidateResult =
  | { ok: true; body: Record<string, unknown>; uploads: UploadRef[] }
  | { ok: false; errors: string[] };

const DATA_URI_RE = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+)?((?:;[a-z0-9.+-]+=[^;,]*)*);base64,([a-z0-9+/\s]*={0,2}\s*)$/i;
const MEDIA_KIND = (type: string): "image" | "video" | "audio" | null => {
  const m = /^(image|video|audio)\//i.exec(type);
  return m ? (m[1].toLowerCase() as "image" | "video" | "audio") : null;
};
const EXT_KIND: Record<string, "image" | "video" | "audio"> = {
  jpg: "image", jpeg: "image", png: "image", webp: "image", gif: "image", bmp: "image", avif: "image", heic: "image",
  mp4: "video", mov: "video", webm: "video", m4v: "video", mkv: "video",
  mp3: "audio", wav: "audio", m4a: "audio", aac: "audio", ogg: "audio", flac: "audio",
};
const kindOfUrl = (url: string): "image" | "video" | "audio" | null => {
  const m = /\.([a-z0-9]{2,5})$/i.exec(url);
  return m ? EXT_KIND[m[1].toLowerCase()] ?? null : null;
};
const mb = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
const article = (accept: string) => (accept === "image" ? "an image" : accept === "audio" ? "audio" : `a ${accept}`);

/** a data: URI's decoded size and media type, or null when it is not a base64 data: URI */
export function readDataUri(s: string): { type: string; bytes: number } | null {
  const m = DATA_URI_RE.exec(s);
  if (!m) return null;
  const b64 = m[3].replace(/\s+/g, "");
  const pad = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return { type: (m[1] ?? "").toLowerCase(), bytes: Math.max(0, Math.floor((b64.length * 3) / 4) - pad) };
}

const listOf = (opts: NonNullable<FieldSpec["options"]>) => {
  const vals = opts.map((o) => (typeof o.value === "string" ? `"${o.value}"` : String(o.value)));
  return vals.length > 20 ? `${vals.slice(0, 20).join(", ")} … (+${vals.length - 20} more)` : vals.join(", ");
};

/** The caller's inputs → the provider's body, or every reason it cannot be sent. `opts.ownerIds` = the account's
 *  owner-id set the file values are checked against (storageOwners.ts); absent = userId alone. */
// FM2: Wan 2.7 / 2.7 Pro image-edit's `size` also takes a pixel size "W*H" (Alibaba's upstream rule: total pixels
// 768*768–2048*2048, ratio 1:8–8:1) on top of Atlas's "1K" / "2K" — what the Image Studio sends (lib/studio/freeSize
// WAN27_RULE). Verified on Atlas 2026-11-30 with wan-2.7-pro image-edit "1536*2720" (a 1536×2720 picture back); plain
// wan-2.7 image-edit not tested, same upstream rule. Every other model and field: the enum only.
export function wan27PixelSize(modelId: string | undefined, field: string, v: unknown): boolean {
  if (field !== "size" || !modelId || !isWan27ImageEdit(modelId) || typeof v !== "string") return false;
  const m = /^(\d+)\*(\d+)$/.exec(v);
  if (!m) return false;
  const w = Number(m[1]);
  const h = Number(m[2]);
  if (!w || !h) return false;
  const area = w * h;
  const r = w / h;
  return area >= WAN27_RULE.area[0] && area <= WAN27_RULE.area[1] && r >= WAN27_RULE.ratio[0] && r <= WAN27_RULE.ratio[1];
}

export function validateInputs(model: CatalogModel, inputs: unknown, opts: { userId: string; ownerIds?: readonly string[] }): ValidateResult {
  const errors: string[] = [];
  const uploads: UploadRef[] = [];
  if (!isObj(inputs)) return { ok: false, errors: ["inputs must be an object: { <input name>: value, … } (model_info lists them)"] };
  const byName = new Map(model.fields.map((f) => [f.name, f]));
  for (const key of Object.keys(inputs)) {
    const f = byName.get(key);
    if (!f) errors.push(`"${key}" is not an input of this model`);
    else if (f.hidden) errors.push(`"${key}" is set for you — leave it out`);
  }

  let dataBytes = 0;
  /** one file value: own storage or a data: URI; null = refused (the error is recorded) */
  const checkFile = (f: FieldSpec, value: unknown, where: string, index?: number): string | null => {
    const accept = f.accept ?? "any";
    if (typeof value !== "string" || !value) {
      errors.push(`${where} ${NOT_OWN_FILE}`);
      return null;
    }
    if (value.startsWith("data:")) {
      const d = readDataUri(value);
      if (!d) {
        errors.push(`${where} is not a base64 data: URI (data:<type>;base64,…)`);
        return null;
      }
      if (d.bytes > DATA_URI_MAX_BYTES) {
        errors.push(`${where}: a data: URI may hold at most 3 MB (this one is ${mb(d.bytes)}) — upload bigger files with presign_upload`);
        return null;
      }
      const k = MEDIA_KIND(d.type);
      if (accept !== "any" && k && k !== accept) {
        errors.push(`${where} takes ${article(accept)} (got ${d.type})`);
        return null;
      }
      // the bytes are stored on our storage before the provider sees them — only the media allowlist (no SVG / HTML / XML /
      // octet-stream / no type), an "any" slot included
      const refused = mediaTypeRefusal(d.type, accept === "any" ? MEDIA_FAMILIES : [accept]);
      if (refused) {
        errors.push(`${where}: ${refused}`);
        return null;
      }
      dataBytes += d.bytes;
    } else {
      if (ownStoragePathError(value, opts.ownerIds ?? opts.userId)) {
        errors.push(`${where} ${NOT_OWN_FILE}`);
        return null;
      }
      const k = kindOfUrl(value);
      if (accept !== "any" && k && k !== accept) {
        errors.push(`${where} takes ${article(accept)} (that file is ${article(k)})`);
        return null;
      }
    }
    uploads.push({ field: f.name, ...(index !== undefined ? { index } : {}), url: value, accept });
    return value;
  };

  const given = new Map<string, unknown>();
  for (const f of model.fields) {
    if (f.hidden) continue;
    const q = `"${f.name}"`;
    if (!(f.name in inputs) || inputs[f.name] === undefined) {
      if (f.required && f.default === undefined) errors.push(`${q} is required`);
      continue;
    }
    let v = inputs[f.name];
    if (v === null) {
      if (f.nullable) given.set(f.name, null);
      else errors.push(`${q} cannot be null`);
      continue;
    }
    const range = (n: number) => {
      if (f.min !== undefined && n < f.min) errors.push(`${q} must be at least ${f.min}`);
      if (f.max !== undefined && n > f.max) errors.push(`${q} must be at most ${f.max}`);
    };
    switch (f.kind) {
      case "text":
      case "textarea":
        if (typeof v !== "string") errors.push(`${q} must be text`);
        else if (f.required && !v.trim()) errors.push(`${q} is required (it is empty)`);
        else given.set(f.name, v);
        break;
      case "boolean":
        if (typeof v !== "boolean") errors.push(`${q} must be true or false`);
        else given.set(f.name, v);
        break;
      case "integer":
        if (typeof v !== "number" || !Number.isInteger(v)) errors.push(`${q} must be a whole number`);
        else {
          range(v);
          given.set(f.name, v);
        }
        break;
      case "number":
        if (typeof v !== "number" || !Number.isFinite(v)) errors.push(`${q} must be a number`);
        else {
          range(v);
          given.set(f.name, v);
        }
        break;
      case "slider": {
        const wholeStep = f.step !== undefined && Number.isInteger(f.step) && f.step >= 1;
        if (typeof v !== "number" || !Number.isFinite(v)) errors.push(`${q} must be a number`);
        else if (wholeStep && !Number.isInteger(v)) errors.push(`${q} must be a whole number`);
        else if (f.options && !f.options.some((o) => o.value === v)) errors.push(`${q} must be one of: ${listOf(f.options)}`);
        else {
          if (!f.options) range(v);
          given.set(f.name, v);
        }
        break;
      }
      case "select": {
        const opts = f.options ?? [];
        // the one coercion: "10" for a numeric select whose enum holds 10
        if (typeof v === "string" && v.trim() !== "" && opts.some((o) => typeof o.value === "number" && o.value === Number(v))) v = Number(v);
        if (!opts.some((o) => o.value === v) && !wan27PixelSize(model.id, f.name, v)) errors.push(`${q} must be one of: ${listOf(opts)}`);
        else given.set(f.name, v);
        break;
      }
      case "upload": {
        const ok = checkFile(f, v, q);
        if (ok !== null) given.set(f.name, ok);
        break;
      }
      case "uploads": {
        if (!Array.isArray(v)) {
          errors.push(`${q} must be a list`);
          break;
        }
        if (f.minItems !== undefined && v.length < f.minItems) errors.push(`${q} takes at least ${f.minItems} file${f.minItems === 1 ? "" : "s"}`);
        if (f.maxItems !== undefined && v.length > f.maxItems) errors.push(`${q} takes at most ${f.maxItems} file${f.maxItems === 1 ? "" : "s"}`);
        const out: unknown[] = [];
        let bad = false;
        v.forEach((item, i) => {
          const where = `"${f.name}"[${i}]`;
          if (f.itemObject) {
            const { urlKey, typeKey } = f.itemObject;
            const shape = `{ ${urlKey}: <file>${typeKey ? `, ${typeKey}?: "image" | "video" | "audio"` : ""} }`;
            if (!isObj(item) || Object.keys(item).some((k) => k !== urlKey && k !== typeKey)) {
              errors.push(`${where} must be ${shape}`);
              bad = true;
              return;
            }
            const t = typeKey ? item[typeKey] : undefined;
            if (t !== undefined && t !== "image" && t !== "video" && t !== "audio") {
              errors.push(`${where}.${typeKey} must be "image", "video" or "audio"`);
              bad = true;
            }
            if (checkFile(f, item[urlKey], `${where}.${urlKey}`, i) === null) bad = true;
            else out.push(item);
          } else if (checkFile(f, item, where, i) === null) bad = true;
          else out.push(item);
        });
        if (!bad) given.set(f.name, out);
        break;
      }
      case "json":
        if (f.minItems !== undefined || f.maxItems !== undefined) {
          if (!Array.isArray(v)) {
            errors.push(`${q} must be a list`);
            break;
          }
          if (f.minItems !== undefined && v.length < f.minItems) errors.push(`${q} takes at least ${f.minItems} item${f.minItems === 1 ? "" : "s"}`);
          if (f.maxItems !== undefined && v.length > f.maxItems) errors.push(`${q} takes at most ${f.maxItems} item${f.maxItems === 1 ? "" : "s"}`);
        }
        given.set(f.name, v);
        break;
    }
  }
  if (dataBytes > DATA_URI_MAX_BYTES) {
    errors.push(`the data: URIs hold ${mb(dataBytes)} together — at most 3 MB; upload the bigger files with presign_upload`);
  }
  if (errors.length) return { ok: false, errors };

  const body: Record<string, unknown> = {};
  // OW1 (2026-12-14): a setting that only matters with another's value (GPT Image 2.6's frame_count with a gif) is left
  // out while that other setting holds anything else — whoever filled it in (a form, a workflow's default)
  const givenValues = Object.fromEntries(given);
  for (const f of model.fields) {
    if (f.forced !== undefined) body[f.name] = f.forced;
    else if (offByOther(f, model.fields, givenValues)) continue;
    else if (given.has(f.name)) body[f.name] = given.get(f.name);
    else if (f.required && f.default !== undefined) body[f.name] = f.default;
  }
  return { ok: true, body, uploads };
}

// ── the estimate ──
const KNOWN_CATEGORIES = new Set([
  "output_duration",
  "input_media_duration",
  "video_token_postpaid",
  "image_count",
  "composite",
  "fixed_request",
  "pixel",
  "image_token",
  "text_token",
  "character",
  "llm_token",
]);
const TOKEN_CATEGORIES = new Set(["image_token", "text_token", "llm_token", "video_token_postpaid"]);
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
/** $0.48 · $0.047 · $0.0049 */
export const fmtUsd = (n: number): string => (n === 0 ? "$0" : n >= 0.1 ? `$${n.toFixed(2)}` : `$${Number(n.toPrecision(2))}`);
const fmtRate = (n: number): string => `$${Number(n.toPrecision(4))}`;
const fmtCount = (n: number): string => (Number.isInteger(n) ? n.toLocaleString("en-US") : String(Number(n.toFixed(2))));

const same = (a: unknown, b: unknown) => String(a).toLowerCase() === String(b).toLowerCase();

/** does the body's value for `k` select a row that wants `want`? null = the body does not say */
function selects(k: string, want: unknown, value: (key: string) => unknown): boolean | null {
  const countKey = k.endsWith(".#") ? k.slice(0, -2) : null;
  const raw = value(countKey ?? k);
  const have = countKey ? (Array.isArray(raw) ? raw.length : undefined) : raw;
  if (have === undefined || have === null) return null;
  return Array.isArray(want) ? (Array.isArray(have) ? have.length > 0 : !!have) === want.length > 0 : same(want, have);
}

/** VG1: a body that no row matches, on a base + one row per changed option (see the header): each changed option's own
 *  row, put together. An option value with no row → that option's cheapest (the floor, as without a base). null = the
 *  rows are not that shape. */
function combinedRow(rows: PriceRow[], base: PriceRow, selectors: string[], value: (key: string) => unknown): PriceRow | null {
  const q = base.quoteDefaults ?? {};
  const text = (v: unknown) => (Array.isArray(v) ? String(v.length > 0) : String(v).toLowerCase());
  const legs: PriceRow[] = [];
  let floor = false;
  for (const k of selectors) {
    if (selects(k, q[k], value) !== false) continue;
    const own = rows.filter((r) => r !== base && r.usd > 0 && r.unit === base.unit && selectors.every((s) => (text(r.quoteDefaults?.[s]) !== text(q[s])) === (s === k)));
    if (!own.length) return null;
    const leg = own.find((r) => selects(k, r.quoteDefaults?.[k], value)) ?? own.find((r) => r.also?.some((v) => selects(k, v, value)));
    if (!leg) floor = true;
    legs.push(leg ?? [base, ...own].reduce((a, b) => (b.usd < a.usd ? b : a)));
  }
  if (!legs.length || !(base.usd > 0)) return null;
  if (legs.length === 1) return floor ? { ...legs[0], estimated: true } : legs[0];
  const perSecond = base.unit.toLowerCase().startsWith("/s");
  const put = (of: (r: PriceRow) => number) => {
    const b = of(base);
    const sum = legs.reduce((n, r) => n + of(r) - b, b);
    return b > 0 && (perSecond || sum <= 0) ? legs.reduce((n, r) => n * (of(r) / b), b) : Math.max(0, sum);
  };
  return {
    ...base,
    label: legs.filter((r) => r !== base).map((r) => r.label.replace(/ \(\+[^)]*\)/g, "")).join(" + ") || base.label,
    usd: round6(put((r) => r.usd)),
    officialUsd: round6(put((r) => r.officialUsd)),
    estimated: true,
    fixedUsd: round6(put((r) => r.fixedUsd ?? 0)),
  };
}

/** pick the price row (see the header) */
function matchRow(all: PriceRow[], value: (key: string) => unknown): { row: PriceRow | null; ambiguous: boolean; matched: boolean } {
  // VG1: beside a base row, a row no setting selects ("Image output tokens", /1M tokens) is never a run's price
  const base = all.filter((r) => r.base).length === 1 ? all.find((r) => r.base) : undefined;
  const rows = base ? all.filter((r) => r === base || Object.keys(r.quoteDefaults ?? {}).length > 0) : all;
  if (!rows.length) return { row: null, ambiguous: true, matched: false };
  const distinct = new Map<string, Set<string>>();
  for (const r of rows) for (const [k, v] of Object.entries(r.quoteDefaults ?? {})) {
    const s = Array.isArray(v) ? (v.length ? "[+]" : "[]") : JSON.stringify(v);
    if (!distinct.has(k)) distinct.set(k, new Set());
    distinct.get(k)!.add(s.toLowerCase());
  }
  const selectors = [...distinct].filter(([, vals]) => vals.size > 1).map(([k]) => k);
  const scored: { row: PriceRow; score: number }[] = [];
  for (const r of rows) {
    const q = r.quoteDefaults ?? {};
    let score = 0;
    let fail = false;
    for (const k of selectors) {
      if (!(k in q)) continue;
      const ok = selects(k, q[k], value);
      if (ok === null) continue; // neutral
      if (ok) score++;
      else fail = true;
    }
    if (!fail) scored.push({ row: r, score });
  }
  if (!scored.length) {
    const combined = base ? combinedRow(rows, base, selectors, value) : null;
    if (combined) return { row: combined, ambiguous: false, matched: true };
    const priced = rows.filter((r) => r.usd > 0);
    const cheapest = (priced.length ? priced : rows).reduce((a, b) => (b.usd < a.usd ? b : a));
    return { row: cheapest, ambiguous: true, matched: false };
  }
  const best = Math.max(...scored.map((s) => s.score));
  const top = scored.filter((s) => s.score === best);
  const row = (top.find((s) => s.row === base) ?? top[0]).row;
  const ambiguous = top.some((s) => s.row.usd !== row.usd || s.row.unit !== row.unit);
  return { row, ambiguous, matched: true };
}

/** What this body is expected to cost on the model's price tiers (see the header). Pure. */
export function estimateUsd(model: CatalogModel, body: Record<string, unknown>, extra?: { inputSeconds?: number }): ModelEstimate {
  const fields = new Map(model.fields.map((f) => [f.name, f]));
  const value = (k: string): unknown => (body[k] !== undefined ? body[k] : fields.get(k)?.default);
  const category = String(model.price.category ?? "");
  const { row, ambiguous } = matchRow(model.price.rows, value);
  if (!row) {
    return { usd: 0, row: "", unit: "", units: 1, estimated: true, text: `${model.price.lowestText || "No price listed"} · priced when it runs` };
  }
  let estimated = row.estimated || ambiguous || !KNOWN_CATEGORIES.has(category) || TOKEN_CATEGORIES.has(category);
  if (!(row.usd > 0)) {
    return { usd: 0, row: row.label, unit: row.unit, units: 1, estimated: true, text: `${row.label} · priced when it runs` };
  }

  const unit = row.unit.toLowerCase();
  const quotedSeconds = typeof row.quoteDefaults?.duration === "number" ? (row.quoteDefaults.duration as number) : undefined;
  /** the output's length in seconds: the body's / the default / the row's quote; -1 → the longest allowed */
  const outputSeconds = (): { n: number; note?: string } => {
    const raw = value("duration");
    const n = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
    if (typeof n === "number" && Number.isFinite(n)) {
      if (n >= 0) return { n };
      const f = fields.get("duration");
      const nums = (f?.options ?? []).map((o) => Number(o.value)).filter((x) => Number.isFinite(x) && x > 0);
      const most = nums.length ? Math.max(...nums) : f?.max;
      estimated = true;
      return most !== undefined ? { n: most, note: " (auto length — at most)" } : { n: 1 };
    }
    if (quotedSeconds !== undefined) return { n: quotedSeconds };
    estimated = true;
    return { n: 1 };
  };

  let units = 1;
  let qty = ""; // "5 s" · "3 images" · … ("" = one of whatever the unit is)
  if (!KNOWN_CATEGORIES.has(category) || category === "fixed_request") {
    units = 1;
  } else if (category === "character" || unit.includes("chars")) {
    const t = value("text") ?? value("prompt");
    const chars = typeof t === "string" ? t.length : 0;
    units = Math.max(1, Math.ceil(chars / 1000));
    qty = `${units} (${fmtCount(chars)} chars)`;
  } else if (category === "input_media_duration") {
    let secs = extra?.inputSeconds;
    if (secs === undefined || !Number.isFinite(secs) || secs < 0) {
      estimated = true;
      secs = quotedSeconds ?? 1;
    }
    const perMinute = unit === "/minute" && !/per second/i.test(row.label);
    units = perMinute ? secs / 60 : secs;
    qty = perMinute ? `${fmtCount(units)} min` : `${fmtCount(secs)} s`;
  } else if (unit.startsWith("/s") || unit === "/duration") {
    const s = outputSeconds();
    units = s.n;
    qty = `${fmtCount(s.n)} s${s.note ?? ""}`;
  } else if (unit === "/minute") {
    const s = outputSeconds();
    units = s.n / 60;
    qty = `${fmtCount(units)} min`;
  } else if (unit === "/pic" || unit === "/image") {
    const n = [value("num_images"), value("n")].find((x) => typeof x === "number" && Number.isFinite(x) && x > 0) as number | undefined;
    units = n ?? 1;
    qty = `${fmtCount(units)} image${units === 1 ? "" : "s"}`;
  } else if (unit === "/mp") {
    const size = value("size");
    const m = typeof size === "string" ? /^(\d+)\s*[*x×]\s*(\d+)$/i.exec(size.trim()) : null;
    const w = m ? Number(m[1]) : Number(value("width"));
    const h = m ? Number(m[2]) : Number(value("height"));
    if (w > 0 && h > 0) units = round6((w * h) / 1e6);
    else {
      units = 1;
      estimated = true;
    }
    qty = `${fmtCount(units)} MP`;
  } else if (unit.includes("token")) {
    units = 1;
    estimated = true;
  } else {
    units = 1; // /request · /generation · /task · /video · /clip · /song · anything per-item
  }

  const fixed = row.fixedUsd ?? 0; // VG1: once a run, whatever its length
  const usd = round6(row.usd * units + fixed);
  const text = `${row.label} · ${fmtRate(row.usd)} ${row.unit}${qty ? ` × ${qty}` : ""}${fixed > 0 ? ` + ${fmtUsd(fixed)} fixed` : ""} ≈ ${fmtUsd(usd)}`;
  return { usd, row: row.label, unit: row.unit, units: round6(units), estimated, text };
}

// The Playground's models by family, newest version first (PG1, Adam 2026-11-29 — docs/changes/2026-11-29-playground-families.md).
// Pure: no React, no network. The catalogue (components/playground/catalogView.ts' rows, Catalog.tsx' two views) reads it.
//   the family   — familyOfEntry: a media model through the Studio pickers' rule lists (videoPicker familyOf, imagePicker
//                  imageFamilyOf — the entry's own kind first), then the audio and extra rules below; a chat model by its
//                  maker + the first word of its name; the GPU worker = "Face swap"
//   the version  — versionOfEntry: the pickers' short names (versionName / imageVersionName), the task words dropped; its
//                  rank = the version number in the name (imagePicker versionNumber), a chat model's = its release day
//   the order    — groupFamilies: in a family the newest first (rank, the plain build before a developer one, the shorter
//                  name, the name, the task); the families: PLAYGROUND_FEATURED first in its order, then the media families
//                  (the pickers' order, the catalog fallbacks after), then the chat models' by their newest release
//   the dates    — dayLabel ("5 Nov 2026"), isRecent (< 14 days: the "New" tag)
// Twins (two versions of one family with the same name and task) get their id's tail: "Nano Banana 2.1 · References".

import { familyOf, modeOf, versionName, type VideoFamily } from "@/lib/models/videoPicker";
import { imageFamilyOf, imageModeOf, imageVersionName, versionNumber } from "@/lib/models/imagePicker";
import type { AnyEntry, CatalogEntry, LlmEntry } from "@/lib/models/types";
import type { GridEntry } from "@/lib/models/gridShape";

/** a family: the pickers' shape (key, name, maker, mark under public/studio/marks/, mono = a one-colour mark, order) */
export type ModelFamily = VideoFamily;

/** Featured (PG1, Adam's approved prototype 2026-11-29): these families on top, in this order, in both views. */
export const PLAYGROUND_FEATURED: readonly string[] = ["seedance", "wan", "nano-banana", "gpt-image", "seedream", "kling"];

type Rule = Omit<ModelFamily, "order"> & { test: RegExp };
/** the audio families the pickers do not cover (first match wins on "<id> <family>") */
const AUDIO_RULES: Rule[] = [
  { key: "elevenlabs", name: "ElevenLabs", maker: "ElevenLabs", test: /elevenlabs/ },
  { key: "qwen-audio", name: "Qwen Audio", maker: "Alibaba", mark: "qwen.svg", test: /qwen-audio/ },
  { key: "gemini-tts", name: "Gemini TTS", maker: "Google", mark: "google.svg", test: /gemini-flash-tts|gemini.*tts/ },
  { key: "lyria", name: "Lyria", maker: "Google", mark: "google.svg", test: /lyria/ },
  { key: "suno", name: "Suno", maker: "Suno", test: /suno/ },
  { key: "seed-audio", name: "Seed Audio", maker: "ByteDance", mark: "seedance.svg", test: /seed-audio/ },
  { key: "xai-tts", name: "Grok Voice", maker: "xAI", mark: "xai.svg", mono: true, test: /xai-tts/ },
];
/** media families neither picker names (the catalog fallback would read "Hi", "Sam", "Atlascloud") */
const EXTRA_RULES: Rule[] = [
  { key: "hi3d", name: "Hi3D", maker: "Hi3D", test: /^hi3d\// },
  { key: "sam", name: "SAM", maker: "Meta", test: /^meta\/sam-/ },
  { key: "omnihuman", name: "OmniHuman", maker: "ByteDance", mark: "seedance.svg", test: /omni-human/ },
  { key: "seed3d", name: "Seed3D", maker: "ByteDance", mark: "seedance.svg", test: /seed3d/ },
  { key: "seed-asr", name: "Seed ASR", maker: "ByteDance", mark: "seedance.svg", test: /seed-asr/ },
  { key: "heygen", name: "HeyGen Avatar", maker: "HeyGen", test: /heygen/ },
  { key: "z-image", name: "Z-Image", maker: "Tongyi", test: /^z-image\// },
  { key: "bria", name: "Bria RMBG", maker: "Bria", test: /^bria\// },
  { key: "veed", name: "VEED Fabric", maker: "VEED", test: /^veed\// },
  { key: "sync", name: "Sync Lipsync", maker: "Sync Labs", test: /^sync\// },
  { key: "van", name: "Van", maker: "", test: /\/van-/ },
  { key: "upscalers", name: "Upscalers and cleanup", maker: "Tencent · BytePlus", test: /upscaler|photo-cleanup/ },
  { key: "video-tools", name: "Video tools", maker: "", test: /^atlascloud\// },
  { key: "mirelo", name: "Mirelo SFX", maker: "Mirelo", test: /mirelo/ },
];
/** a family both pickers name: one name, one mark */
const MERGED: Record<string, { name?: string; mark?: string; mono?: true }> = {
  minimax: { name: "MiniMax" },
  luma: { name: "Luma", mark: "luma.svg" },
  grok: { name: "Grok Imagine", mark: "xai.svg", mono: true },
};
/** the chat models' makers that have a mark */
const VENDOR_MARK: Record<string, { mark: string; mono?: true }> = {
  openai: { mark: "openai.svg", mono: true },
  google: { mark: "google.svg" },
  qwen: { mark: "qwen.svg" },
  alibaba: { mark: "alibaba.svg" },
  xai: { mark: "xai.svg", mono: true },
  microsoft: { mark: "microsoft.svg" },
  nvidia: { mark: "nvidia.svg" },
  minimax: { mark: "minimax.svg" },
  tencent: { mark: "tencent.svg" },
  "bytedance seed": { mark: "seedance.svg" },
  bytedance: { mark: "seedance.svg" },
};
const VENDOR_NAME: Record<string, string> = { mistralai: "Mistral" };
/** a chat model's first name word → its line, where the plain rule would split one line in two */
const LLM_MERGE: Record<string, string> = { "r-series": "DeepSeek", "qwen-plus": "Qwen", "gpt-oss-safeguard": "gpt-oss", "hy-mt": "Hunyuan", hy: "Hunyuan", hunyuan: "Hunyuan" };

const ORDER = { image: 50, audio: 100, extra: 150, gpu: 200, llm: 1000 } as const;
const fromRule = (r: Rule, order: number): ModelFamily => {
  const { test: _t, ...f } = r;
  void _t;
  return { ...f, order };
};

function mediaFamily(e: Pick<CatalogEntry, "id" | "family" | "vendor" | "kind">): { family: ModelFamily; set: "video" | "image" | "audio" } {
  const hay = `${e.id} ${e.family}`.toLowerCase();
  if (e.kind === "audio") {
    const i = AUDIO_RULES.findIndex((r) => r.test.test(hay));
    if (i >= 0) return { family: fromRule(AUDIO_RULES[i], ORDER.audio + i), set: "audio" };
  }
  const v = familyOf(e);
  const im = imageFamilyOf(e);
  const fb = (f: ModelFamily) => f.key.startsWith("x:");
  // the picker of the entry's own kind first; its fallback ("x:") tries the other picker's rules
  let family: ModelFamily;
  let set: "video" | "image" | "audio";
  if (e.kind === "image" ? !fb(im) || fb(v) : fb(v) && !fb(im)) {
    family = { ...im, order: ORDER.image + im.order };
    set = "image";
  } else {
    family = v;
    set = e.kind === "audio" ? "audio" : "video";
  }
  if (fb(family)) {
    const j = EXTRA_RULES.findIndex((r) => r.test.test(hay));
    if (j >= 0) family = fromRule(EXTRA_RULES[j], ORDER.extra + j);
  }
  const m = MERGED[family.key];
  if (m) family = { ...family, ...m };
  return { family, set };
}

/** a chat model's line: its maker + its name's first word without the version ("GPT-5.1-Codex" → "GPT", "Qwen3.5" → "Qwen") */
function llmFamily(e: Pick<LlmEntry, "name" | "vendor">): ModelFamily {
  if (/^(spacex)?xai$/i.test(e.vendor)) return { key: "llm:xai:grok", name: "Grok", maker: "xAI", mark: "xai.svg", mono: true, order: ORDER.llm };
  const vendor = VENDOR_NAME[e.vendor.toLowerCase()] ?? e.vendor;
  const name = e.name.replace(/\s*\(free\)\s*$/i, "").replace(/^[^:]+:\s*/, "");
  const first = name.split(/\s+/)[0] ?? "";
  let base = first.replace(/[-_]?v?\d[\w.\-]*$/i, "").replace(/-+$/, "");
  if (base.length <= 1) base = `${first.replace(/\d.*$/, "") || first}-series`;
  base = LLM_MERGE[base.toLowerCase()] ?? base;
  return { key: `llm:${vendor.toLowerCase()}:${base.toLowerCase()}`, name: base, maker: vendor, ...(VENDOR_MARK[e.vendor.toLowerCase()] ?? {}), order: ORDER.llm };
}

export const GPU_FAMILY: ModelFamily = { key: "face-swap", name: "Face swap", maker: "Qwen", mark: "qwen.svg", order: ORDER.gpu };

/** any entry's family */
export function familyOfEntry(e: AnyEntry): ModelFamily {
  if (e.kind === "llm") return llmFamily(e);
  if (e.kind === "gpu") return GPU_FAMILY;
  return mediaFamily(e).family;
}

const TASK_WORDS =
  /\b(?:text[\s-]+to[\s-]+(?:image|video|speech|audio|music)|image[\s-]+to[\s-]+(?:image|video|3d)|video[\s-]+to[\s-]+video|video[\s-]+edit|reference[\s-]+to[\s-]+video)\b/gi;

/** a day number (days since 1970) — a chat model's rank, newest first */
const dayNumber = (ymd: string | undefined): number => {
  const t = ymd ? Date.parse(`${ymd}T00:00:00Z`) : NaN;
  return Number.isFinite(t) ? Math.round(t / 864e5) : -1;
};

export type EntryVersion = {
  family: ModelFamily;
  /** the version's short name in its family ("GPT Image 2.6 Flare", "Wan 3.0 Prime", "Claude Opus 4.6") */
  name: string;
  /** newest first: the version number in the name; a chat model's release day */
  rank: number;
  /** a developer build (after its plain sibling) */
  dev: boolean;
  /** how a media version uses its inputs ("References", "Edit"…; "" for a chat model / the worker) — the twins' tag */
  mode: string;
};

/** any entry's family and version; `rowName` = the catalogue row's name (a chat model's / the worker's). A full entry or
 *  the Playground grid's shape of one (PG-G1, lib/models/gridShape.ts: the fields read here are in it) */
export function versionOfEntry(e: GridEntry, rowName: string): EntryVersion {
  if (e.kind === "llm") return { family: llmFamily(e), name: rowName.replace(/^[^:]+:\s*/, ""), rank: dayNumber(e.released), dev: false, mode: "" };
  if (e.kind === "gpu") return { family: GPU_FAMILY, name: rowName, rank: versionNumber(rowName.split(" · ").pop() ?? ""), dev: false, mode: "" };
  const { family, set } = mediaFamily(e);
  const raw = set === "image" ? imageVersionName(e, family) : set === "video" ? versionName(e, family) : rowName;
  const name = raw.replace(TASK_WORDS, " ").replace(/\s{2,}/g, " ").trim() || family.name;
  const dev = e.developer || /developer/.test(e.id);
  return { family, name, rank: versionNumber(name.replace(/\s+Dev\b/, "")), dev, mode: e.kind === "image" ? imageModeOf(e) : modeOf(e) };
}

/** what groupFamilies sorts: a row with its version facts */
export type Versioned = { id: string; version: EntryVersion; vname: string; cap: { cap: string }; date?: { ymd: string } | null };
export type FamilyBlock<T extends Versioned> = { family: ModelFamily; versions: T[]; llm: boolean; newest: string };

/** the twins' tag: two versions of one family with the same name and task read "<name> · <mode or id tail>" — sets `vname` */
export function nameTwins<T extends Versioned>(rows: T[]): void {
  const key = (r: T) => `${r.version.family.key}|${r.version.name}|${r.cap.cap}`;
  const n = new Map<string, number>();
  for (const r of rows) n.set(key(r), (n.get(key(r)) ?? 0) + 1);
  for (const r of rows) {
    r.vname = r.version.name;
    if ((n.get(key(r)) ?? 0) < 2) continue;
    const m = r.version.mode;
    const tail = (r.id.split("/").pop() ?? "").replace(/-developer$/, "").replace(/[-_]+/g, " ");
    const tag = m && m !== "Edit" && m !== "Picture" ? m : tail.charAt(0).toUpperCase() + tail.slice(1);
    if (tag && tag.toLowerCase() !== r.cap.cap.toLowerCase() && !r.version.name.toLowerCase().includes(tag.toLowerCase())) r.vname = `${r.version.name} · ${tag}`;
  }
}

/** The rows by family: in a family the newest version first; Featured first (PLAYGROUND_FEATURED's order), then the
 *  media families (the pickers' order, then the catalog fallbacks by name), then the chat models' lines, newest release
 *  first. `newest` = a family's latest date (a chat line's release day). */
export function groupFamilies<T extends Versioned>(rows: readonly T[]): FamilyBlock<T>[] {
  const by = new Map<string, FamilyBlock<T>>();
  for (const r of rows) {
    const f = r.version.family;
    let b = by.get(f.key);
    if (!b) {
      b = { family: f, versions: [], llm: f.key.startsWith("llm:"), newest: "" };
      by.set(f.key, b);
    }
    b.versions.push(r);
    const d = r.date?.ymd ?? "";
    if (d > b.newest) b.newest = d;
  }
  const blocks = [...by.values()];
  for (const b of blocks) {
    b.versions.sort(
      (x, y) =>
        y.version.rank - x.version.rank ||
        Number(x.version.dev) - Number(y.version.dev) ||
        x.vname.length - y.vname.length ||
        x.vname.localeCompare(y.vname) ||
        x.cap.cap.localeCompare(y.cap.cap),
    );
  }
  const fi = (k: string) => PLAYGROUND_FEATURED.indexOf(k);
  const fallback = (b: FamilyBlock<T>) => b.family.key.startsWith("x:");
  return blocks.sort((a, b) => {
    const fa = fi(a.family.key);
    const fb = fi(b.family.key);
    if (fa >= 0 || fb >= 0) return (fa < 0 ? 99 : fa) - (fb < 0 ? 99 : fb);
    if (a.llm !== b.llm) return a.llm ? 1 : -1;
    if (a.llm) return b.newest.localeCompare(a.newest) || a.family.name.localeCompare(b.family.name);
    if (fallback(a) !== fallback(b)) return fallback(a) ? 1 : -1;
    return a.family.order - b.family.order || a.family.name.localeCompare(b.family.name);
  });
}

export const isFeatured = (key: string): boolean => PLAYGROUND_FEATURED.includes(key);

// ── the dates ──
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-11-05" → "5 Nov 2026" (no locale: the same on the server and every device) */
export function dayLabel(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd);
  if (!m) return "";
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? ""} ${m[1]}`;
}
/** the "New" tag: a day less than 14 days before `now` */
export const NEW_DAYS = 14;
export function isRecent(ymd: string | undefined, now: number): boolean {
  const t = ymd ? Date.parse(`${ymd}T00:00:00Z`) : NaN;
  return Number.isFinite(t) && now - t < NEW_DAYS * 864e5 && now - t >= -864e5;
}

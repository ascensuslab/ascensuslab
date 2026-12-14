// AM1 (2026-12-14 — Adam: someone takes a photo from Trending, his computer or her Content Tracker photos, not knowing the
// team already made it for that model with the same method): "Already made for Katzu with Krea 2 · 2 outputs, 1 saved".
// The Studio's bar says it above its foot (components/studio/play/made/AlreadyMade.tsx); it informs, it never blocks.
// PURE and CLIENT-SAFE — the golden (scripts/already-made-golden.mts), the route and the bar read it:
//   sourcesOf      which pictures of the bar are a SOURCE (a Trending original, an uploaded file, a candid photo of hers;
//                  in an engine with a place, the place's pictures whatever they come from) — never her sheet, references or
//                  templates, never a Library pick (those are used again on purpose), never a picture switched off
//   fileKeyOf      how a stored file is recognised: its content hash when its key carries one (AM1's uploads), else its
//                  path on our storage (host and query left out). The same file uploaded twice before AM1: two paths.
//   readMadeBody   the route's body, checked
//   madeNoticeOf   the line and its hover text, from the runs found. Nothing certain = null = no line. With several photos
//                  (AM2): each one's own mark too, shown on its tile (components/studio/play/made/MadeMark.tsx)
//   sourceKeyOf    a picture's key: how a tile of the bar finds its mark

import { originOfUrl, storagePathOf, type Origin } from "@/lib/originals";
import { hashOfPath } from "@/lib/uploadHash";
import { isCharacterSwapVideo } from "@/lib/characterSwap/video";
import { isCarouselEngine, isCharacterSwap } from "./characterSwap";
import { isDescribeEngine } from "./describeEngine";
import { isHwEngine } from "./happywanEngine";
import { isKrea2Engine } from "./krea2Engine";
import { isQwen21Engine } from "./qwen21Engine";
import { usedPictures, type StudioPic } from "./play";
import { isScEngine } from "./seedanceCreative";
import { isToolEngine } from "./tools";
import { isVoiceEngine } from "./voiceEngine";

// ── a file's key ──
const PATH_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]{7,219}$/;
const HASH_KEY_RE = /^h:[0-9a-f]{32}$/;

/** a stored file's key: "h:<hash>" or its path; null = not recognisable (then the bar says nothing of it) */
export function fileKeyOf(url: string): string | null {
  const path = storagePathOf(url.split(/[?#]/)[0]);
  const h = hashOfPath(path);
  if (h) return `h:${h}`;
  return PATH_RE.test(path) && path.includes("/") ? path : null;
}
export const isFileKey = (k: unknown): k is string => typeof k === "string" && (HASH_KEY_RE.test(k) || (PATH_RE.test(k) && k.includes("/")));
/** the words of a run's stamp that name the file (the route's LIKE; fileKeyOf then decides) */
export const needleOf = (key: string): string => (key.startsWith("h:") ? `-h${key.slice(2)}.` : key);

// ── the bar's sources ──
export type MadeSource = { key: string; url: string; video: boolean; label: string; origin: Origin | null; file: string | null };
/** more pictures than this in the bar: the first ones only (a bulk press takes 20) */
export const MAX_SOURCES = 40;

/** an engine with a place: what its place takes; null = a plain model (a list of pictures) */
export function placeOf(engine: string): "image" | "video" | null {
  if (isCharacterSwap(engine) || isKrea2Engine(engine) || isQwen21Engine(engine) || isDescribeEngine(engine) || isCarouselEngine(engine)) return "image";
  if (isCharacterSwapVideo(engine) || isHwEngine(engine) || isScEngine(engine) || isVoiceEngine(engine)) return "video";
  return null;
}

/** a picture's original, its file's key (a Trending copy's own key already says its original; a frame or a cut of one is
 *  also looked for by its file: the swaps' tries before AM1 stamped no origin) and the one it goes by; null = neither */
function idsOf(p: StudioPic): { key: string; origin: Origin | null; file: string | null } | null {
  const origin = p.origin ?? originOfUrl(p.url) ?? null;
  const file = originOfUrl(p.url) ? null : fileKeyOf(p.url);
  const key = origin ? `o:${origin.id}#${origin.n}` : file;
  return key ? { key, origin, file } : null;
}
/** the key a picture of the bar goes by among the sources */
export const sourceKeyOf = (p: StudioPic): string | null => (p.url ? (idsOf(p)?.key ?? null) : null);

const CHARACTER_FILE_RE = /^characters\//;
/** `candids` = the picked character's candid photos (a kept draft loses the picture's `her.ref`) */
export function sourcesOf(engine: string, pictures: readonly StudioPic[], candids: readonly string[] = []): MadeSource[] {
  if (isToolEngine(engine)) return [];
  const place = placeOf(engine);
  const hers = new Set(candids);
  const out = new Map<string, MadeSource>();
  for (const p of usedPictures(pictures)) {
    if (out.size >= MAX_SOURCES) break;
    if (!p.url || (place && p.kind !== place)) continue;
    const candid = !!p.her?.ref.startsWith("candid:") || hers.has(p.url);
    // her sheet, references and templates: never a source, in a place neither
    if (!candid && (p.her || CHARACTER_FILE_RE.test(storagePathOf(p.url)))) continue;
    const library = !!p.lib || p.from === "Library";
    const ids = idsOf(p);
    if (!ids || (!place && (library || !(ids.origin || candid || p.from === "Upload")))) continue;
    if (!out.has(ids.key)) out.set(ids.key, { ...ids, url: p.url, video: p.kind === "video", label: p.label });
  }
  return [...out.values()];
}

// ── the route ──
/** the run ids one question names, and the files */
export const MADE_MAX_RUNS = 100;
export type MadeAsk = { characterId: string; runs: string[]; files: string[]; find: boolean };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** the body read back: `runs` = runs the browser knows (a Trending original's), `files` = keys to recognise, `find` = look
 *  for the files' runs too (false: only say which of `runs` hold them). Anything malformed → null (400). */
export function readMadeBody(v: unknown): MadeAsk | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const b = v as Record<string, unknown>;
  const list = (x: unknown) => (x === undefined ? [] : Array.isArray(x) ? (x as unknown[]) : null);
  const runs = list(b.runs);
  const files = list(b.files);
  if (typeof b.characterId !== "string" || !UUID_RE.test(b.characterId) || !runs || !files) return null;
  if (runs.length > MADE_MAX_RUNS || files.length > MAX_SOURCES) return null;
  if (!runs.every((r): r is string => typeof r === "string" && UUID_RE.test(r)) || !files.every(isFileKey)) return null;
  return { characterId: b.characterId.toLowerCase(), runs: [...new Set(runs.map((r) => r.toLowerCase()))], files: [...new Set(files as string[])], find: b.find !== false };
}

/** one earlier run, as the route answers it: `engine` = its Studio stamp's model (null: no stamp, `name` says the workflow) */
export type MadeRun = { id: string; at: string; by: string | null; engine: string | null; name: string; live: boolean; outputs: number; saved: number; files: string[] };

// ── the line ──
/** one photo's own mark: its finished outputs and the runs that made them (what a click opens) */
export type MadePhoto = { source: MadeSource; runs: string[]; outputs: number; title: string };
export type MadeNotice = { text: string; title: string; /** the runs View opens */ runs: string[]; /** the sources they were made from */ sources: MadeSource[]; /** several photos in the bar: each one already made */ photos: MadePhoto[] };
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const madeWords = (outputs: number, saved: number) => `${count(outputs, "output")}${saved ? `, ${saved} saved` : ""}`;

/** the line for the engine in the bar. `runsOfSource` = the runs of a source that the browser knows by themselves (Trending). Pure. */
export function madeNoticeOf(p: {
  engine: string;
  sources: readonly MadeSource[];
  runs: readonly MadeRun[];
  runsOfSource: (s: MadeSource) => readonly string[];
  her: string;
  labelOf: (engine: string) => string;
  whoOf: (by: string | null) => string | null;
  dayOf: (iso: string) => string;
}): MadeNotice | null {
  const byId = new Map(p.runs.map((r) => [r.id, r]));
  const hit: { s: MadeSource; runs: MadeRun[] }[] = [];
  for (const s of p.sources) {
    const ids = new Set(p.runsOfSource(s));
    if (s.file) for (const r of p.runs) if (r.files.includes(s.file)) ids.add(r.id);
    const runs = [...ids].flatMap((id) => byId.get(id) ?? []).filter((r) => r.outputs > 0 || r.live);
    if (runs.length) hit.push({ s, runs });
  }
  if (!hit.length) return null;
  // each run once (one given several of the photos made its outputs once), newest first
  const all = [...new Map(hit.flatMap((h) => h.runs).map((r) => [r.id, r])).values()].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const labelOf = (r: MadeRun) => (r.engine ? p.labelOf(r.engine) : r.name);
  type Group = { label: string; same: boolean; runs: MadeRun[]; outputs: number; saved: number; live: boolean };
  /** by engine: the bar's first, then what is made, then the newest */
  const groupsOf = (runs: readonly MadeRun[]): Group[] => {
    const groups = new Map<string, Group>();
    for (const r of runs) {
      const k = r.engine ?? `name:${r.name}`;
      const g = groups.get(k) ?? { label: labelOf(r), same: r.engine === p.engine, runs: [], outputs: 0, saved: 0, live: false };
      g.runs.push(r);
      g.outputs += r.outputs;
      g.saved += r.saved;
      g.live ||= r.live;
      groups.set(k, g);
    }
    return [...groups.values()].sort((a, b) => Number(b.same) - Number(a.same) || Number(b.outputs > 0) - Number(a.outputs > 0));
  };
  const order = groupsOf(all);
  const lineOf = (g: Group) => {
    const last = g.runs[0];
    const who = p.whoOf(last.by);
    const day = p.dayOf(last.at);
    const by = [who ? `by ${who}` : "", day].filter(Boolean).join(", ");
    return [g.label, ...(g.outputs ? [madeWords(g.outputs, g.saved)] : []), ...(g.live ? ["being made now"] : []), ...(by ? [by] : [])].join(" · ");
  };
  const title = order.map(lineOf).join("\n");
  const made = all.filter((r) => r.outputs > 0);
  const runs = made.map((r) => r.id);
  const sources = hit.filter((h) => h.runs.some((r) => r.outputs > 0)).map((h) => h.s);
  if (p.sources.length > 1) {
    const photos = hit.flatMap(({ s, runs: own }): MadePhoto[] => {
      const done = all.filter((r) => r.outputs > 0 && own.includes(r));
      if (!done.length) return [];
      return [{ source: s, runs: done.map((r) => r.id), outputs: done.reduce((a, r) => a + r.outputs, 0), title: [`Already made for ${p.her}`, ...groupsOf(done).map(lineOf), "Click to see it"].join("\n") }];
    });
    const noun = p.sources.every((s) => !s.video) ? "photos" : p.sources.every((s) => s.video) ? "reels" : "files";
    const n = made.length ? sources.length : hit.length;
    const head = `${n} of ${p.sources.length} ${noun}`;
    if (!made.length) return { text: `${head} being made for ${p.her} now`, title, runs, sources, photos };
    const sum = (f: (r: MadeRun) => number) => made.reduce((a, r) => a + f(r), 0);
    return { text: `${head} already made for ${p.her} · ${madeWords(sum((r) => r.outputs), sum((r) => r.saved))}`, title, runs, sources, photos };
  }
  const g = order[0];
  const text = g.outputs
    ? `Already made for ${p.her} with ${g.label} · ${madeWords(g.outputs, g.saved)}${g.live ? " · more being made" : ""}`
    : `Being made for ${p.her} with ${g.label} now`;
  return { text, title, runs, sources, photos: [] };
}

// Wan 3.0 — reading the /api/video and /api/video/analyze request bodies (server side; pure). A
// job from the browser is untrusted JSON: it is rebuilt key by key into a WanJob, every file must
// be one of OUR storage URLs (isOwnStorageUrl — the SSRF guard; media.ts checks again before
// each fetch), and a request for more than MAX_PEOPLE people is refused first (checkJob, like
// fill.py, does not refuse a fourth person). compose()/checkJob() then judge the job itself; the
// messages here only cover what they cannot see (a file that is not ours, a malformed field).

import { isOwnStorageUrl } from "@/lib/media";
import { CLIP_MAX_SECONDS, MAX_PEOPLE, MAX_PROPS, PROP_LABEL_ERROR, propLabelOk, pyRepr } from "./compose";
import {
  WAN_SCALES,
  type WanAnalysis, type WanAssignment, type WanCharacter, type WanFigure, type WanJob, type WanPerson, type WanProp,
} from "./types";

export const MAX_PEOPLE_ERROR = `Wan replaces at most ${MAX_PEOPLE} people per video.`;
/** serve.py's generate(): no clip, nothing to replace people in. */
export const CLIP_MISSING = "The source clip is missing.";
/** The page's clip warning (wan30-replace.html), used as the refusal: Wan takes ≤ 14 s of reference video. */
export const clipTooLong = (seconds: number) =>
  `The clip is ${seconds.toFixed(1)} s. Wan takes at most ${CLIP_MAX_SECONDS} s of reference video, so trim it before uploading.`;
/** Same 0.05 s grace as the page and analyze.py. */
export const clipIsTooLong = (seconds: number) => seconds > CLIP_MAX_SECONDS + 0.05;
const MAX_TEXT = 10_000; // the notes for Gemini, the extra instruction (the prompt itself caps at 20 000)
const MAX_LINE = 4_000; // one keep / note / change, the description, a target
const MAX_LIST = 50; // keep / notes / changes entries (the prompt uses at most 6 / 8)
const MAX_NAME = 200;

/** A file slot as the server keeps it: our R2 URL (+ the file's display name). */
export type WanFile = { url: string; name?: string };
export type ReadJob = { ok: true; job: WanJob } | { ok: false; error: string };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
class Bad extends Error {}

function readFile(v: unknown, what: string): WanFile | undefined {
  if (v === undefined || v === null || v === false || v === "") return undefined;
  const url = typeof v === "string" ? v : isObj(v) && typeof v.url === "string" ? v.url : null;
  if (url === null) throw new Bad(`${what} must be an uploaded file.`);
  if (url === "") return undefined;
  if (!isOwnStorageUrl(url)) throw new Bad(`${what} must be one of your uploaded files.`);
  const name = isObj(v) && typeof v.name === "string" && v.name ? v.name.slice(0, MAX_NAME) : undefined;
  return name ? { url, name } : { url };
}

function readText(v: unknown, what: string, max: number): string | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "string") throw new Bad(`${what} must be text.`);
  if (v.length > max) throw new Bad(`${what} is too long (at most ${max} characters).`);
  return v;
}

function readList(v: unknown, what: string): string[] | undefined {
  if (v === undefined || v === null) return undefined;
  if (!Array.isArray(v) || v.length > MAX_LIST || !v.every((x) => typeof x === "string" && x.length <= MAX_LINE)) {
    throw new Bad(`${what} must be a short list of sentences.`);
  }
  return v as string[];
}

function readCharacter(v: unknown, i: number): WanCharacter {
  const label = `Subject ${i + 1}`;
  if (!isObj(v)) throw new Bad(`${label} is not a person.`);
  if (v.gender !== "woman" && v.gender !== "man") {
    throw new Bad(`${label}: gender must be woman or man, not ${pyRepr(v.gender ?? null)}.`); // checkJob's words
  }
  const c: WanCharacter = { gender: v.gender, face: readFile(v.face, `${label}'s face picture`) };
  const name = readText(v.name, `${label}'s name`, MAX_NAME);
  if (name) c.name = name;
  const body = readFile(v.body, `${label}'s body picture`);
  if (body) c.body = body;
  const expressions = readFile(v.expressions, `${label}'s expression sheet`);
  if (expressions) c.expressions = expressions;
  const outfit = readFile(v.outfit, `${label}'s outfit picture`);
  if (outfit) c.outfit = outfit;
  // A target with no letter or digit (",", ".", blank) would render an empty [[target]] slot —
  // it counts as no target, like Gemini's blank ones (analyze.ts drops those).
  const target = readText(v.target, `${label}'s target`, MAX_LINE)?.trim();
  if (target && /[\p{L}\p{N}]/u.test(target)) c.target = target;
  if (v.figure !== undefined && v.figure !== null) {
    if (!isObj(v.figure)) throw new Bad(`${label}'s body sizes are not valid.`);
    const figure = v.figure;
    // only the four scales travel; checkJob refuses a size body_words.json does not have
    if (WAN_SCALES.some((s) => figure[s] !== undefined)) {
      c.figure = Object.fromEntries(WAN_SCALES.map((s) => [s, figure[s]])) as WanFigure;
    }
  }
  return c;
}

/** The labelled references (props): at most MAX_PROPS, each one of OUR files with a label of
 *  1–120 characters on one line and no @ (stored trimmed); the file's display name ≤ 200. */
function readProps(v: unknown): WanProp[] | undefined {
  if (v === undefined || v === null) return undefined;
  if (!Array.isArray(v)) throw new Bad("The references must be a list of pictures.");
  if (v.length > MAX_PROPS) throw new Bad(`A job takes at most ${MAX_PROPS} references.`);
  return v.map((p, i): WanProp => {
    const what = `Reference ${i + 1}`;
    if (!isObj(p)) throw new Bad(`${what} must be an uploaded file.`);
    const file = readFile(p, what);
    if (!file) throw new Bad(`${what} has no picture.`);
    if (!propLabelOk(p.label)) throw new Bad(PROP_LABEL_ERROR);
    return { ...file, label: p.label.trim() };
  });
}

/** `props` of a request body (Bulk's batch-wan) → the references, or the 400 message — the same
 *  rules as readWanJob's `job.props`. Absent / null → none. */
export function readWanProps(raw: unknown): { ok: true; props: WanProp[] } | { ok: false; error: string } {
  try {
    return { ok: true, props: readProps(raw) ?? [] };
  } catch (e) {
    if (e instanceof Bad) return { ok: false, error: e.message };
    throw e;
  }
}

/** The request's `job` → a clean WanJob, or the 400 message. More than MAX_PEOPLE people is the
 *  first refusal; every file must be ours. Does not require a clip or faces (the routes do). */
export function readWanJob(raw: unknown): ReadJob {
  try {
    if (!isObj(raw)) throw new Bad("The request has no job.");
    if (!Array.isArray(raw.characters)) throw new Bad("The job has no characters.");
    if (raw.characters.length > MAX_PEOPLE) throw new Bad(MAX_PEOPLE_ERROR);
    const job: WanJob = { characters: raw.characters.map(readCharacter) };
    const clip = readFile(raw.clip, "The clip");
    if (clip) job.clip = clip;
    const background = readFile(raw.background, "The background picture");
    if (background) job.background = background;
    const props = readProps(raw.props);
    if (props?.length) job.props = props;
    const goal = readText(raw.goal, "The notes for Gemini", MAX_TEXT);
    if (goal !== undefined) job.goal = goal;
    const user = readText(raw.user, "The extra instruction", MAX_TEXT);
    if (user !== undefined) job.user = user;
    const keep = readList(raw.keep, "Who stays");
    if (keep) job.keep = keep;
    const notes = readList(raw.notes, "The clip notes");
    if (notes) job.notes = notes;
    const changes = readList(raw.changes, "The changes");
    if (changes) job.changes = changes;
    const description = readText(raw.description, "The description", MAX_LINE);
    if (description !== undefined) job.description = description;
    job.describe = raw.describe === true;
    return { ok: true, job };
  } catch (e) {
    if (e instanceof Bad) return { ok: false, error: e.message };
    throw e;
  }
}

/** The parts of an analysis worth keeping with a generation (params.analysis) that the job does
 *  not carry: everyone Gemini saw, who replaces whom, and its problems. Accepts a
 *  WanAnalyzeResult ({analysis: …}) or a bare WanAnalysis; anything malformed is dropped. */
export function readAnalysisExtras(raw: unknown): Pick<WanAnalysis, "people" | "assignments" | "problems"> {
  const a = isObj(raw) && isObj(raw.analysis) ? raw.analysis : isObj(raw) ? raw : {};
  const str = (v: unknown) => (typeof v === "string" ? v.slice(0, MAX_LINE) : "");
  const objs = (v: unknown) => (Array.isArray(v) ? v.slice(0, MAX_LIST).filter(isObj) : []);
  const people: WanPerson[] = objs(a.people).map((p) => ({ id: str(p.id), description: str(p.description), on_screen: str(p.on_screen) }));
  const assignments: WanAssignment[] = objs(a.assignments).map((x) => ({ label: str(x.label), person: str(x.person), target: str(x.target) }));
  const problems = Array.isArray(a.problems) ? a.problems.slice(0, MAX_LIST).filter((x): x is string => typeof x === "string").map(str) : [];
  return { people, assignments, problems };
}

// Studio › Video — what the gallery, its header and the lightbox read off a job
// (docs/REDESIGN_2026-09.md §5 R1). Pure; no React. A Wan 3.0 row carries its
// whole job in params.job (Gemini's outputs merged in) and its settings in
// params.settings; the optimistic card carries params.settings only.

import { isVideoJob, type Job } from "@/lib/jobs";
import { characterAvatar, type CharacterWithAssets } from "@/lib/characters";
import type { VideoFilter } from "@/components/studio/useStudioState";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const urlOf = (v: unknown): string => (typeof v === "string" ? v : str(obj(v).url));

export type Subject = { name: string; face: string; /** a real name (character or typed), not "Person N" */ named: boolean };

/** Every person a Wan row replaced, in order (R15). Per subject: the saved character — Subject 1
 *  from the row's character_id (else params.characterId), every subject from params.characterIds
 *  when the row has it — → the loaded characters (name + characterAvatar()); else the job
 *  snapshot's name + face (params.job.characters[i]); nameless = "Person N". [] = no job snapshot. */
export function subjectsOf(j: Job, characters?: readonly CharacterWithAssets[]): Subject[] {
  const chars = (obj(j.params?.job).characters as unknown[] | undefined) ?? [];
  const ids = Array.isArray(j.params?.characterIds) ? (j.params!.characterIds as unknown[]) : [];
  const n = Math.max(chars.length, ids.length, j.characterId ? 1 : 0);
  const out: Subject[] = [];
  for (let i = 0; i < n; i++) {
    const id = (str(ids[i]) || (i === 0 ? (j.characterId ?? str(j.params?.characterId)) : "")).toLowerCase();
    const saved = id ? characters?.find((x) => x.id === id) : undefined;
    const c = obj(chars[i]);
    const name = saved?.name || str(c.name).trim();
    const face = (saved ? characterAvatar(saved) : null) || urlOf(c.face);
    out.push({ name: name || `Person ${i + 1}`, face, named: !!name });
  }
  return out;
}

/** Subject 1 (the lightbox's "who replaced whom"). */
export function subjectOf(j: Job, characters?: readonly CharacterWithAssets[]): { name: string; face: string } {
  const s = subjectsOf(j, characters)[0];
  return s && s.named ? { name: s.name, face: s.face } : { name: "", face: s?.face ?? "" };
}

/** The chip's words: every person ("Aria · Elena", nameless = "Person N"), or "" when nobody in
 *  the row has a real name (an old row, or a job of nameless pictures). */
export function subjectsLabel(subjects: readonly Subject[]): string {
  return subjects.some((s) => s.named) ? subjects.map((s) => s.name).join(" · ") : "";
}

/** The video's length in seconds (the settings it was made with), or 0. */
export function lengthOf(j: Job): number {
  const d = obj(j.params?.settings).duration;
  return typeof d === "number" && Number.isFinite(d) && d > 0 ? d : 0;
}

/** The videos of the feed, newest first as the feed keeps them. */
export const videosOf = (jobs: readonly Job[]): Job[] => jobs.filter(isVideoJob);

/** Instant feedback (2026-09-26): the optimistic card exists from the Generate click on. Its
 *  stage while nothing is on Atlas yet: "enhancing" = the prompt enhance runs, "sending" = the
 *  POST /api/video is in flight (the route inserts the row, then uploads the files to Atlas —
 *  the row's Realtime INSERT can land meanwhile; the card keeps "sending" until the POST
 *  answers). undefined = the row's own status speaks. */
export type JobStage = "enhancing" | "sending";
/** The Studio's card: a feed Job plus the optimistic card's extras (never on a DB row, and a
 *  row merged onto the card keeps them — mergeOnto / dedupeJobs spread the card first).
 *  `unsent` = a card that failed before the server took it (the enhance failed, or
 *  /api/video refused it): no row exists, so the ✕ on its tile (or
 *  "Clear failed") only drops it from the feed. */
export type StudioJob = Job & {
  stage?: JobStage;
  unsent?: boolean;
  /** the card's tint (card 5a, 2026-09-26): 4 colours read off the source clip's first frame at
   *  the Generate click (cardTint.ts clipPalette); kept through a Realtime merge like the rest */
  palette?: string[];
};
export const stageOf = (j: Job): JobStage | undefined => (j as StudioJob).stage;
export const isUnsent = (j: Job): boolean => !!(j as StudioJob).unsent;
export const paletteOf = (j: Job): string[] | undefined => (j as StudioJob).palette;

/** The row's source clip URL (params.job.clip), "" when the row has none (the optimistic card,
 *  old rows) — a row heard without the card's palette (a reload mid-generation) reads it from here. */
export const clipOf = (j: Job): string => urlOf(obj(j.params?.job).clip);

/** Running: a submitting card whatever its stage, a queued or generating row. */
export const isActive = (j: Job) => j.status === "submitting" || j.status === "queued" || j.status === "generating";

/** Every character name the feed's videos were made with — in ANY subject position — most recent
 *  first (each once). */
export function characterNames(jobs: readonly Job[], characters?: readonly CharacterWithAssets[]): string[] {
  const out: string[] = [];
  const lower = new Set<string>();
  for (const j of jobs) {
    for (const s of subjectsOf(j, characters)) {
      if (s.named && !lower.has(s.name.toLowerCase())) {
        lower.add(s.name.toLowerCase());
        out.push(s.name);
      }
    }
  }
  return out;
}

export function matchesVideoFilter(j: Job, f: VideoFilter, characters?: readonly CharacterWithAssets[]): boolean {
  if (f.kind === "failed") return j.status === "error";
  if (f.kind === "character") return subjectsOf(j, characters).some((s) => s.named && s.name.toLowerCase() === f.name.toLowerCase());
  return true;
}

/** "the woman in @Video1 walking past the storefront" → "the woman walking past the storefront". */
function targetWords(target: string): string {
  return target
    .replace(/\s+in\s+@Video1\b/g, "")
    .replace(/@Video1/g, "the clip")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.+$/, "");
}

/** Who Subject 1 replaced, from the row's merged job (else its stored analysis). */
export function replacedOf(j: Job): string {
  const c = obj((obj(j.params?.job).characters as unknown[] | undefined)?.[0]);
  const t = str(c.target);
  if (t) return targetWords(t);
  const a = obj(obj(j.params?.analysis).analysis ?? j.params?.analysis);
  const first = obj((a.assignments as unknown[] | undefined)?.find((x) => str(obj(x).label) === "Subject 1"));
  return targetWords(str(first.target));
}

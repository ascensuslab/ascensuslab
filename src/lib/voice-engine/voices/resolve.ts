// Which ElevenLabs voice makes a creator speak. Seen in production: a creator's first voice no longer existed at
// ElevenLabs but stayed linked first in her list; every generation went to it → "ElevenLabs 404". Pure module, tested
// by test/voices.test.ts.
//
// Rules:
//   • a creator's default voice = her FIRST linked voice that still exists at ElevenLabs;
//   • a requested voice (caller, kept choice, "same settings") that is dead or no longer linked to the creator → the
//     creator's current voice, with a line that says so;
//   • a voice is "dead" only on PROOF: the ElevenLabs voice list answered AND a direct GET of this voice answers
//     "not found". Outage, timeout, 401, empty list: nothing is judged.

/** Voices linked to creators: voiceId → { creators, tags } ("when to use it"). */
export type AssignmentEntry = { creators: string[]; note?: string; tags?: string[] };
export type AssignmentsLike = Record<string, AssignmentEntry>;
/** ElevenLabs' answer to "does this voice exist?". `unknown` = no proof (outage, 401…). */
export type Existence = "exists" | "gone" | "unknown";

export const sameCreator = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Voices linked to a creator, in order (the first = her default voice). */
export function creatorVoiceIds(a: AssignmentsLike, creator: string): string[] {
  return Object.entries(a).filter(([, x]) => (x?.creators ?? []).some((m) => sameCreator(m, creator))).map(([id]) => id);
}

/** Memoized existence judge: a listed voice exists; otherwise one direct GET (probe) decides.
 *  `listed` null = the list did not answer: no voice is judged dead. An empty list proves nothing either
 *  (emptied account or truncated answer): treated as an outage. */
export function existenceJudge(listed: Set<string> | null, probe: (id: string) => Promise<Existence>) {
  const memo = new Map<string, Promise<boolean>>();
  const trusted = listed && listed.size > 0 ? listed : null;
  const dead = new Set<string>();
  const isDead = (id: string): Promise<boolean> => {
    if (!trusted || trusted.has(id)) return Promise.resolve(false);
    let p = memo.get(id);
    if (!p) {
      p = probe(id).then((r) => r === "gone", () => false).then((gone) => { if (gone) dead.add(id); return gone; });
      memo.set(id, p);
    }
    return p;
  };
  return { isDead, dead, trusted: Boolean(trusted) };
}

export type FallbackReason = "gone" | "not-assigned";
export interface ResolveResult {
  /** Voice to use, or null: the creator has no living voice (no ElevenLabs call to make). */
  voiceId: string | null;
  /** Why the requested voice was not used (null = it was, or nothing was requested). */
  fallback: FallbackReason | null;
  /** The creator had linked voices, all dead: "no voice anymore". */
  hadVoices: boolean;
  /** Voices PROVEN dead (to clean from the assignments). */
  dead: string[];
}

export async function resolveCreatorVoice(input: {
  assignments: AssignmentsLike;
  creator: string;
  requested?: string | null;
  listed: Set<string> | null;
  probe: (id: string) => Promise<Existence>;
}): Promise<ResolveResult> {
  const ids = creatorVoiceIds(input.assignments, input.creator);
  const judge = existenceJudge(input.listed, input.probe);
  const requested = (input.requested ?? "").trim() || null;
  let fallback: FallbackReason | null = null;
  if (requested) {
    if (ids.includes(requested)) {
      if (!(await judge.isDead(requested))) return { voiceId: requested, fallback: null, hadVoices: true, dead: [...judge.dead] };
      fallback = "gone";
    } else {
      fallback = (await judge.isDead(requested)) ? "gone" : "not-assigned";
    }
  }
  for (const id of ids) {
    if (id === requested) continue;
    if (!(await judge.isDead(id))) return { voiceId: id, fallback, hadVoices: true, dead: [...judge.dead] };
  }
  return { voiceId: null, fallback, hadVoices: ids.length > 0, dead: [...judge.dead] };
}

/** Linked voices (to any creator) proven dead. `max` bounds the direct GETs per pass. */
export async function deadAssigned(a: AssignmentsLike, listed: Set<string> | null, probe: (id: string) => Promise<Existence>, max = 5): Promise<string[]> {
  const judge = existenceJudge(listed, probe);
  if (!judge.trusted) return [];
  const candidates = Object.keys(a).filter((id) => (a[id]?.creators ?? []).length && !listed!.has(id)).slice(0, max);
  for (const id of candidates) await judge.isDead(id);
  return [...judge.dead];
}

/** Removes dead voices from the assignments (all creators: the voice no longer exists for anyone). */
export function withoutVoices(a: AssignmentsLike, ids: string[]): { next: AssignmentsLike; removed: { voiceId: string; entry: AssignmentEntry }[] } {
  const next: AssignmentsLike = {};
  const removed: { voiceId: string; entry: AssignmentEntry }[] = [];
  for (const [id, x] of Object.entries(a)) {
    if (ids.includes(id)) removed.push({ voiceId: id, entry: x });
    else next[id] = x;
  }
  return { next, removed };
}

/**
 * Gives voice `to` to a creator, in one write.
 *   • "replace" with `from`: the creator leaves `from` (for her only) and `to` takes `from`'s place in the order →
 *     `to` becomes her default voice if `from` was;
 *   • "replace" without `from` (no voice yet, voice created to replace): the creator leaves ALL her other voices
 *     (for her only); `to` stays her only voice;
 *   • "add": `to` is added after her current voices ("add a voice", "keep both").
 * Other creators always keep their voices.
 */
export function setCreatorVoice(a: AssignmentsLike, creator: string, to: string, mode: "replace" | "add", from?: string | null): AssignmentsLike {
  const strip = (x: AssignmentEntry): AssignmentEntry => ({ ...x, creators: x.creators.filter((m) => !sameCreator(m, creator)) });
  const give = (x: AssignmentEntry | undefined): AssignmentEntry => ({ ...(x ?? {}), creators: [...(x?.creators ?? []).filter((m) => !sameCreator(m, creator)), creator] });
  const out: AssignmentsLike = {};
  const keep = (id: string, x: AssignmentEntry) => { if (x.creators.length) out[id] = x; };
  const fromId = mode === "replace" && from && from !== to && a[from] ? from : null;
  if (fromId) {
    for (const [id, x] of Object.entries(a)) {
      if (id === to) { if (!(to in out)) keep(id, x); continue; }
      if (id === fromId) {
        keep(id, strip(x));
        if (!(to in out)) out[to] = a[to] ?? { creators: [] };
        continue;
      }
      keep(id, x);
    }
    out[to] = give(out[to] ?? a[to]);
    return out;
  }
  for (const [id, x] of Object.entries(a)) keep(id, mode === "replace" && id !== to ? strip(x) : x);
  out[to] = give(out[to] ?? a[to]);
  return out;
}

/** The line shown when the requested voice was not used. */
export function fallbackNotice(reason: FallbackReason, voiceName: string, creator: string): string {
  return reason === "gone"
    ? `That voice no longer exists: used ${voiceName} instead.`
    : `That voice isn't ${creator}'s anymore: used ${voiceName} instead.`;
}
export const NO_LIVING_VOICE = "This model has no voice anymore: choose one.";
/** Same message, neutral wording for your own UI. */
export const NO_LIVING_VOICE_NEUTRAL = "This creator has no voice anymore: choose one.";

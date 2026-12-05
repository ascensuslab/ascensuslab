// Voices of the creators, on top of a FileStore and the ElevenLabs client.
//   • assignments: voiceId → { creators, tags } (ElevenLabs does not know your creators) — "voices/assignments.json";
//   • pickCreatorVoice: THE guard used everywhere a creator speaks (default voice = first living linked voice; requested
//     voice dead or unlinked → current voice + a notice; no living voice → clear error, NO paid call);
//   • a link to a voice PROVEN dead (list OK + direct GET "not found") is removed from the assignments and logged in
//     "voices/removed-links.json" (tags and note kept there). Never on a mere outage;
//   • instant clone with its rules (consent, ≤ 25 samples, duplicates by fingerprint, one request = one voice), then
//     the new voice is added to the menu collection and linked to the creator.
import type { FileStore } from "../ports";
import { newId } from "../ports";
import type { ElevenLabs, ElVoice } from "../elevenlabs/client";
import { trustedVoiceIds } from "../elevenlabs/voice-list";
import { NO_LIVING_VOICE, deadAssigned, fallbackNotice, resolveCreatorVoice, setCreatorVoice, withoutVoices, type AssignmentEntry, type AssignmentsLike, type FallbackReason } from "./resolve";
import { CONSENT_REQUIRED, MAX_CLONE_SAMPLES, friendlyVoiceError } from "./create-rules";
import { claimDecision, cloneJobKey, cloneRequestId, jobStatus, type ClaimOutcome, type CloneJob, type CloneStatus } from "./clone-jobs";
import { findDuplicates, sha256Hex } from "./duplicates";
import { isMenuVoice, publicMenuSource, type PublicMenuSource } from "./ownership";

export const ASSIGNMENTS_KEY = "voices/assignments.json";
export const REMOVED_LINKS_KEY = "voices/removed-links.json";
/** Tags of a voice ("when to use it"): at most 8, 30 characters each, no duplicates. */
export const MAX_VOICE_TAGS = 8;
export const MAX_VOICE_TAG_CHARS = 30;
/** Suggested tags (plus the tags already used). */
export const SUGGESTED_VOICE_TAGS = ["Chatting", "Marketing", "Stories", "Hooks", "Soft", "Energetic"] as const;

export interface RemovedLink {
  id: string; voiceId: string; voiceName: string | null; creators: string[]; tags?: string[]; note?: string;
  removedAt: string; where: string; dismissedAt?: string | null;
}
export interface VoiceNotice { kind: FallbackReason; voiceName: string; text: string }
export type PickedVoice =
  | { ok: true; voiceId: string; voiceName: string; notice: VoiceNotice | null }
  | { ok: false; reason: "none" | "no-living"; error: string };

/** Tags of an assignment, else the old note split ("Chatting + Marketing" → 2 tags). */
export const voiceTags = (a: { note?: string; tags?: string[] } | undefined): string[] =>
  a?.tags?.length ? a.tags : (a?.note ?? "").split(/\s*[,+·|]\s*/).map((s) => s.trim()).filter(Boolean);

/** Tolerant read of the assignments file (accepts the older `models` key for `creators`). */
export function readAssignments(raw: unknown): AssignmentsLike {
  const out: AssignmentsLike = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== "object") continue;
    const x = v as { creators?: unknown; models?: unknown; note?: unknown; tags?: unknown };
    const list = Array.isArray(x.creators) ? x.creators : Array.isArray(x.models) ? x.models : [];
    const e: AssignmentEntry = { creators: list.map(String) };
    if (typeof x.note === "string" && x.note) e.note = x.note;
    if (Array.isArray(x.tags) && x.tags.length) e.tags = x.tags.map(String);
    out[id] = e;
  }
  return out;
}

export class VoiceService {
  readonly store: FileStore;
  readonly eleven: ElevenLabs;
  constructor(deps: { store: FileStore; eleven: ElevenLabs }) {
    this.store = deps.store;
    this.eleven = deps.eleven;
  }

  async assignments(): Promise<AssignmentsLike> {
    return readAssignments(await this.store.getJson(ASSIGNMENTS_KEY).catch(() => null));
  }
  /** STRICT read before any write: a storage outage throws instead of giving "{}" (which, rewritten, would unlink every voice). */
  async assignmentsStrict(): Promise<AssignmentsLike> {
    return readAssignments(await this.store.getJson(ASSIGNMENTS_KEY, { strict: true }));
  }

  /** Gives `voiceId` to a creator (replace / add), in one write. */
  async linkVoice(creator: string, voiceId: string, mode: "replace" | "add" = "replace", from?: string | null): Promise<AssignmentsLike> {
    const next = setCreatorVoice(await this.assignmentsStrict(), creator, voiceId, mode, from);
    await this.store.putJson(ASSIGNMENTS_KEY, next);
    return next;
  }

  /** Tags "when to use it" of a linked voice (≤ 8 × 30 characters, no duplicates). */
  async setVoiceTags(voiceId: string, rawTags: string[]): Promise<AssignmentsLike> {
    const tags = [...new Set(rawTags.map((x) => String(x ?? "").trim().slice(0, MAX_VOICE_TAG_CHARS)).filter(Boolean))].slice(0, MAX_VOICE_TAGS);
    const a = await this.assignmentsStrict();
    if (!a[voiceId]) throw new Error("This voice isn't assigned to a model.");
    if (tags.length) { a[voiceId].tags = tags; a[voiceId].note = tags.join(", "); } else { delete a[voiceId].tags; delete a[voiceId].note; }
    await this.store.putJson(ASSIGNMENTS_KEY, a);
    return a;
  }

  /** Voices linked to a creator, in order, with their tags. */
  async voicesOf(creator: string): Promise<{ voiceId: string; tags: string[] }[]> {
    const a = await this.assignments();
    return Object.entries(a).filter(([, x]) => x.creators.some((c) => c.trim().toLowerCase() === creator.trim().toLowerCase())).map(([voiceId, x]) => ({ voiceId, tags: voiceTags(x) }));
  }

  /** Removes from the assignments the voices proven dead (strict re-read just before writing) and logs it. */
  async cleanDeadVoices(ids: string[], where: string, names: Record<string, string> = {}): Promise<RemovedLink[]> {
    if (!ids.length) return [];
    try {
      const { next, removed } = withoutVoices(await this.assignmentsStrict(), ids);
      if (!removed.length) return [];
      await this.store.putJson(ASSIGNMENTS_KEY, next);
      const at = new Date().toISOString();
      const rows: RemovedLink[] = removed.map((r) => ({
        id: newId(), voiceId: r.voiceId, voiceName: names[r.voiceId] ?? null, creators: r.entry.creators ?? [],
        ...(r.entry.tags?.length ? { tags: r.entry.tags } : {}), ...(r.entry.note ? { note: r.entry.note } : {}),
        removedAt: at, where, dismissedAt: null,
      }));
      await this.store.updateJson<RemovedLink[]>(REMOVED_LINKS_KEY, (log) => [...rows, ...(log ?? [])].slice(0, 200));
      return rows;
    } catch {
      return [];
    }
  }

  /** The voice to use for `creator`. `write` = false for a read-only preview: the right voice is chosen, nothing is cleaned. */
  async pickCreatorVoice(creator: string, requested: string | null | undefined, opts: { write: boolean; where: string; noVoiceYet?: string }): Promise<PickedVoice> {
    const [assignments, list] = await Promise.all([this.assignments(), this.eleven.listVoicesDetailed()]);
    const listed: ElVoice[] | null = list.source === "none" ? null : list.voices;
    const r = await resolveCreatorVoice({ assignments, creator, requested, listed: trustedVoiceIds(list), probe: (id) => this.eleven.voiceExists(id) });
    if (r.dead.length && opts.write) await this.cleanDeadVoices(r.dead, opts.where);
    if (!r.voiceId) {
      return r.hadVoices
        ? { ok: false, reason: "no-living", error: NO_LIVING_VOICE }
        : { ok: false, reason: "none", error: opts.noVoiceYet ?? `${creator} has no voice yet — ask the account owner to add one.` };
    }
    const voiceName = listed?.find((v) => v.voice_id === r.voiceId)?.name ?? "";
    const notice = r.fallback ? { kind: r.fallback, voiceName: voiceName || creator, text: fallbackNotice(r.fallback, voiceName || creator, creator) } : null;
    return { ok: true, voiceId: r.voiceId, voiceName, notice };
  }

  /** Voice details for the Auto engine (labels, verified languages), or null. */
  async voiceDetails(voiceId: string): Promise<ElVoice | null> {
    const list = await this.eleven.listVoicesDetailed();
    return list.voices.find((v) => v.voice_id === voiceId) ?? null;
  }

  /** Voices offered in the menus (collection rule, with its fallback) + the source to show the manager. */
  async menuVoices(): Promise<{ voices: ElVoice[]; source: PublicMenuSource }> {
    const [list, source] = await Promise.all([this.eleven.listVoicesDetailed(), this.eleven.readMenuCollection()]);
    return { voices: list.voices.filter((v) => isMenuVoice(v, source)), source: publicMenuSource(source) };
  }

  /**
   * Instant voice clone. Refuses without consent, without a name, with more than 25 samples, or with identical
   * samples (returns the duplicate groups: remove the copies, then try again). One request id = one voice.
   * The new voice is added to the menu collection, then linked to `creator` (replace by default, or add).
   */
  async cloneVoice(input: {
    name: string; samples: { name: string; type: string; data: Uint8Array }[]; consent: boolean; description?: string; removeNoise?: boolean;
    requestId?: string | null; creator?: string | null; mode?: "replace" | "add";
  }): Promise<
    | { ok: true; voiceId: string; already?: boolean; collection: { ok: boolean; collection: string; error?: string } | null }
    | { ok: false; pending?: true; duplicates?: string[][]; error?: string }
  > {
    const name = input.name.trim();
    if (!name || !input.samples.length) return { ok: false, error: "A name and at least one audio sample are required." };
    if (input.consent !== true) return { ok: false, error: CONSENT_REQUIRED };
    if (input.samples.length > MAX_CLONE_SAMPLES) return { ok: false, error: `At most ${MAX_CLONE_SAMPLES} audio samples per voice.` };
    const dup = findDuplicates(input.samples.map((s, i) => ({ id: `${i}:${s.name}`, hash: sha256Hex(s.data) })));
    if (dup.groups.length) return { ok: false, duplicates: dup.groups, error: "Some samples are the same file: remove the duplicates, then try again." };

    const requestId = cloneRequestId(input.requestId);
    const jobKey = requestId ? cloneJobKey(requestId) : null;
    if (jobKey) {
      let claim: ClaimOutcome = { outcome: "claimed" };
      await this.store.updateJson<CloneJob>(jobKey, (cur) => { const d = claimDecision(cur, Date.now()); claim = d.result; return d.write; });
      const c = claim as ClaimOutcome;
      if (c.outcome === "running") return { ok: false, pending: true };
      if (c.outcome === "done") {
        if (input.creator) await this.linkVoice(input.creator, c.voiceId, input.mode ?? "replace");
        return { ok: true, voiceId: c.voiceId, already: true, collection: null };
      }
    }
    const mark = (job: Omit<CloneJob, "updatedAt">) => (jobKey ? this.store.putJson(jobKey, { ...job, updatedAt: Date.now() }).catch(() => undefined) : Promise.resolve());
    const startedAt = Date.now();
    let voiceId: string;
    try {
      voiceId = await this.eleven.cloneVoice(name, input.samples, input.description, input.removeNoise === true);
    } catch (e) {
      const msg = friendlyVoiceError((e as Error).message);
      await mark({ state: "failed", startedAt, error: msg });
      return { ok: false, error: msg };
    }
    // Voice created: noted BEFORE linking it (a failed link, replayed, never re-creates the voice).
    await mark({ state: "done", startedAt, voiceId });
    const collection = await this.eleven.addVoiceToMenuCollection(voiceId);
    if (input.creator) await this.linkVoice(input.creator, voiceId, input.mode ?? "replace");
    return { ok: true, voiceId, collection };
  }

  async cloneStatus(requestId: string): Promise<CloneStatus> {
    const id = cloneRequestId(requestId);
    if (!id) throw new Error("Invalid request.");
    return jobStatus(await this.store.getJson<CloneJob>(cloneJobKey(id)), Date.now());
  }

  /** Voices linked to any creator proven dead (to clean). Judges nothing without a fresh /v2 list. */
  async sweepDeadVoices(opts: { write: boolean }): Promise<string[]> {
    const [assignments, list] = await Promise.all([this.assignments(), this.eleven.listVoicesDetailed()]);
    const dead = await deadAssigned(assignments, trustedVoiceIds(list), (id) => this.eleven.voiceExists(id));
    if (dead.length && opts.write) await this.cleanDeadVoices(dead, "voices page");
    return dead;
  }
}

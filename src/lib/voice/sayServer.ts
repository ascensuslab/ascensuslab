// RV1a (2026-12-05, docs/VOICE.md): one RealVoice line for one of the account's characters — SERVER ONLY.
//   1. her agency names (characters.agency_names, the account's own row) → her voices in the agency listing
//      (agencyVoices + voicesForNames); a voiceId must be one of them; none → a clean 400, nothing paid;
//   2. the engine's `say` (src/lib/voice-engine): the rewrite out loud + the scene (the Claude gateway), ElevenLabs in
//      her voice (Auto: v4 only for a clearly English line said by a native English accent), the ffmpeg mix;
//      `creator` = her agency model name (the listing's `model` of the chosen voice);
//   3. the MP3 under generations/<owner>/voice/<id>.mp3 (the engine's own key, prefix = keys.ts voicePrefix), its length
//      measured (ffmpeg), one line added to the account's history (index.json, the store's atomic updateJson).
import type { SupabaseClient } from "@supabase/supabase-js";
import { EFFECTS_FAILED_MESSAGE, say, type SayResult } from "@/lib/voice-engine/pipeline/say";
import { autoReasonText, guessLineLanguage } from "@/lib/voice-engine/elevenlabs/engine-auto";
import type { FileStore } from "@/lib/voice-engine/ports";
import { agencyVoices, voicesForNames, type AgencyVoice } from "@/lib/trending/agencyVoices";
import { labEngineFor } from "@/lib/voice/engine";
import { VOICE_REWRITE_MISSING } from "@/lib/voice/errors";
import { voiceIdOfKey, voiceIndexKey, voicePrefix } from "@/lib/voice/keys";
import { VOICE_CAP_CODE, voiceCapRefusal, voiceDailyLines, withLine, type VoiceLine } from "@/lib/voice/history";
import { audioSeconds } from "@/lib/voice/mixer";
import type { SayBody } from "@/lib/voice/request";

export class VoiceRequestError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export type SaidLine = {
  id: string;
  url: string;
  spoken: string;
  place: string | null;
  placeAuto: boolean;
  engine: string;
  engineReason?: string;
  chars: number;
  seconds: number;
  created_at: string;
  /** a sentence to show beside the result (the mix failed and the clean voice was kept; another voice spoke) */
  warning?: string;
};

/** The route that streams a stored line (the browser's `url`; for R2 it redirects to the public file). */
export const voiceFileUrl = (id: string): string => `/api/voice/file/${id}`;

/** The character's agency names, read on the account's own row; null = not hers. */
export async function characterNames(admin: SupabaseClient, ownerId: string, characterId: string): Promise<{ name: string; agency_names: string[] } | null> {
  const { data, error } = await admin.from("characters").select("id, name, agency_names").eq("id", characterId).eq("user_id", ownerId).maybeSingle();
  if (error) {
    // the agency_names column not there yet → the character has no agency name
    if (error.code === "42703" || error.code === "PGRST204") {
      const again = await admin.from("characters").select("id, name").eq("id", characterId).eq("user_id", ownerId).maybeSingle();
      if (again.error) throw new Error(again.error.message);
      return again.data ? { name: String((again.data as { name?: unknown }).name ?? ""), agency_names: [] } : null;
    }
    throw new Error(error.message);
  }
  if (!data) return null;
  const row = data as { name?: unknown; agency_names?: unknown };
  const names = Array.isArray(row.agency_names) ? row.agency_names.filter((n): n is string => typeof n === "string") : [];
  return { name: String(row.name ?? ""), agency_names: names };
}

/** Her voices (the listing's order) and the one that speaks: `voiceId` when it is hers, else her first. PURE. */
export function pickVoice(voices: readonly AgencyVoice[], voiceId: string | null): { voice: AgencyVoice; ids: string[] } | { error: string } {
  if (!voices.length) return { error: "She has no agency voice yet — voices are added in the CRM." };
  const voice = voiceId ? voices.find((v) => v.voice_id === voiceId) : voices[0];
  if (!voice) return { error: "That voice isn't one of hers." };
  // her voices for the engine: the chosen one first (it is "requested"), then the others of the same model
  const ids = [voice.voice_id, ...voices.filter((v) => v.voice_id !== voice.voice_id && v.model.trim().toLowerCase() === voice.model.trim().toLowerCase()).map((v) => v.voice_id)];
  return { voice, ids };
}

/** The line's language for the Auto engine (the CRM's chatter-card rule): "en" only when clearly English, else unknown
 *  → v3. Never v4 on a guess. PURE. */
export const lineLangOf = (text: string): string => guessLineLanguage(text) ?? "";

/** The warning when the line was made but the history could not be written (it plays now; it is not in the list). */
export const VOICE_INDEX_LOST = "Her line was made, but it couldn't be added to the voice history — keep this one from here.";
const INDEX_TRIES = 3;

export async function sayForCharacter(deps: {
  admin: SupabaseClient;
  store: FileStore;
  ownerId: string;
  actorId: string;
  body: SayBody;
  env?: Record<string, string | undefined>;
  /** the engine's say (a golden stubs it) */
  say?: typeof say;
  /** the agency listing (a golden stubs it) */
  agencyVoices?: typeof agencyVoices;
  now?: () => number;
}): Promise<SaidLine> {
  const env = deps.env ?? process.env;
  const sayFn = deps.say ?? say;
  const { body } = deps;
  const her = await characterNames(deps.admin, deps.ownerId, body.characterId);
  if (!her) throw new VoiceRequestError("Character not found.", 404, "not_found");
  // VE-3: the daily cap, from the history as it is now (a read failure throws: an outage never counts as "none made")
  const kept = await deps.store.getJson<unknown>(voiceIndexKey(deps.ownerId), { strict: true });
  const capped = voiceCapRefusal(kept, deps.actorId, (deps.now ?? Date.now)(), voiceDailyLines(env));
  if (capped) throw new VoiceRequestError(capped, 429, VOICE_CAP_CODE);
  const listing = await (deps.agencyVoices ?? agencyVoices)();
  const hers = voicesForNames(listing.voices, her.agency_names);
  // VE1: the Voice engine may speak with any agency voice — only a voice named by id, hers stay first
  const picked = pickVoice(body.anyVoice && body.voiceId && !hers.some((v) => v.voice_id === body.voiceId) ? listing.voices : hers, body.voiceId);
  if ("error" in picked) throw new VoiceRequestError(picked.error, 400, "no_voice");
  if (!env.ELEVENLABS_API_KEY?.trim()) throw new VoiceRequestError("The voices aren't set up on this server yet (ELEVENLABS_API_KEY).", 503, "not_configured");
  if (body.spoken && !(env.CLAUDE_GATEWAY_URL?.trim() && env.CLAUDE_GATEWAY_TOKEN?.trim())) throw new VoiceRequestError(VOICE_REWRITE_MISSING, 503, "not_configured");

  const creator = picked.voice.model.trim();
  const engine = labEngineFor(deps.store, creator, picked.ids, env);
  const r: SayResult = await sayFn(engine, {
    creator,
    text: body.text,
    lang: lineLangOf(body.text),
    voiceId: picked.voice.voice_id,
    engine: body.engine,
    preset: body.preset,
    ...(body.place ? { place: body.place } : {}),
    spoken: body.spoken,
    by: deps.actorId,
    prefix: voicePrefix(deps.ownerId),
  });
  const id = voiceIdOfKey(deps.ownerId, r.audioKey);
  if (!id) throw new Error("the engine stored the line under an unexpected key");
  const seconds = await audioSeconds(r.audio);
  const created_at = new Date().toISOString();
  const said = r.spoken ?? r.said;
  const line: VoiceLine = {
    id,
    characterId: body.characterId,
    voiceId: r.voiceId,
    text: body.text,
    spoken: said,
    preset: body.preset,
    place: r.place,
    placeAuto: r.placeAuto,
    engine: r.engine.used,
    chars: r.chars,
    seconds,
    created_at,
    by: deps.actorId,
  };
  // VE-9: the audio exists and was paid — the history write is retried, and a failure never loses the line
  let indexed = false;
  for (let i = 0; i < INDEX_TRIES && !indexed; i++) {
    try {
      await deps.store.updateJson<VoiceLine[]>(voiceIndexKey(deps.ownerId), (cur) => withLine(cur, line));
      indexed = true;
    } catch (e) {
      console.error(`voice/say: the history write failed (try ${i + 1} of ${INDEX_TRIES}) for line ${id}: ${e instanceof Error ? e.message.slice(0, 200) : String(e).slice(0, 200)}`);
      if (i + 1 < INDEX_TRIES) await new Promise((ok) => setTimeout(ok, 200 * (i + 1)));
    }
  }

  const auto = r.engine.auto;
  const engineReason = auto
    ? autoReasonText(auto).replace("{voice}", picked.voice.voice_name).replace("{accent}", auto.accent ?? "")
    : undefined;
  const warning = !indexed ? VOICE_INDEX_LOST : r.effectsFailed ? EFFECTS_FAILED_MESSAGE : r.notice?.text;
  return {
    id,
    url: voiceFileUrl(id),
    spoken: said,
    place: r.place,
    placeAuto: r.placeAuto,
    engine: r.engine.used,
    ...(engineReason ? { engineReason } : {}),
    chars: r.chars,
    seconds,
    created_at,
    ...(warning ? { warning } : {}),
  };
}

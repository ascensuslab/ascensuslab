// ElevenLabs REST client. No SDK: plain REST, the key in a header, never given to a browser.
// Timeouts and retries of the reference setup:
//   • a READ (GET: voices, subscription) times out after 15 s and is retried ONCE after a network cut or a 5xx/429
//     (400 ms back-off);
//   • a GENERATION (POST, paid) times out after 110 s and is NEVER replayed.
import type { FetchLike, FileStore } from "../ports";
import { TTS_OUTPUT_FORMAT, ttsRequestBody, type TtsOptions } from "./settings";
import { resolveVoiceList, type LastKnownVoices, type VoiceListResult } from "./voice-list";
import { readAllVoicePages, readMenuCollection, findCollection, menuCollectionConfig, type CollectionConfig, type CollectionInfo, type CollectionVoice, type MenuSource, type VoicePage } from "../voices/ownership";

export const ELEVENLABS_READ_TIMEOUT_MS = 15_000;
export const ELEVENLABS_WRITE_TIMEOUT_MS = 110_000;
export const ELEVENLABS_LIST_BUDGET_MS = 20_000;
export const READ_RETRIES = 1;
export const RETRY_BACKOFF_MS = 400;
/** Where the last complete voice list is copied (served "stale" when ElevenLabs is down). */
export const LAST_KNOWN_VOICES_KEY = "voices/last-known-list.json";

export interface ElVoice {
  voice_id: string;
  name: string;
  category: string; // premade | cloned | generated | professional
  description?: string | null;
  labels?: Record<string, string>;
  preview_url?: string | null;
  settings?: { stability?: number; similarity_boost?: number; style?: number; use_speaker_boost?: boolean } | null;
  is_owner?: boolean | null;
  sharing_status?: string | null;
  verified_languages?: { language?: string | null; accent?: string | null; locale?: string | null }[] | null;
}
type RawVoice = Omit<ElVoice, "sharing_status"> & { sharing?: { status?: string | null } | null };
export const toElVoice = (v: RawVoice): ElVoice => ({
  voice_id: v.voice_id, name: v.name, category: v.category, description: v.description ?? null, labels: v.labels ?? {}, preview_url: v.preview_url ?? null,
  settings: v.settings ?? null, is_owner: typeof v.is_owner === "boolean" ? v.is_owner : null,
  sharing_status: typeof v.sharing?.status === "string" ? v.sharing.status : null,
  verified_languages: Array.isArray(v.verified_languages)
    ? v.verified_languages.filter((x) => x && typeof x === "object").map((x) => ({ language: x.language ?? null, accent: x.accent ?? null, locale: x.locale ?? null }))
    : null,
});

export interface ElSubscription { tier: string; character_count: number; character_limit: number; next_reset: number | null; voice_limit: number | null; voice_slots_used: number | null; can_clone: boolean; can_pvc: boolean }
export interface SfxOptions { durationSeconds?: number | null; promptInfluence?: number; loop?: boolean }
export interface GeneratedPreview { generated_voice_id: string; audio_base_64: string; media_type: string; duration_secs?: number }

class UpstreamHttpError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}
const isTransientStatus = (s: number) => s === 429 || s >= 500;
const isTimeout = (e: unknown) => (e as Error)?.name === "TimeoutError" || (e as Error)?.name === "AbortError";
function isNetworkError(err: unknown): boolean {
  if (isTimeout(err)) return false;
  const e = err as { message?: unknown; code?: unknown; cause?: { code?: unknown; message?: unknown } } | null;
  const code = String(e?.cause?.code ?? e?.code ?? "");
  if (/^(ECONNRESET|ECONNREFUSED|EPIPE|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|UND_ERR_[A-Z_]+)$/.test(code)) return true;
  return /fetch failed|ECONNRESET|socket hang up|other side closed|terminated/i.test(`${String(e?.message ?? "")} ${String(e?.cause?.message ?? "")}`);
}

export interface ElevenLabsOptions {
  apiKey: string;
  fetch?: FetchLike;
  baseUrl?: string;
  /** Optional store: keeps the last complete voice list (served when ElevenLabs is down). */
  store?: FileStore;
  collection?: CollectionConfig;
}

export class ElevenLabs {
  readonly apiKey: string;
  readonly base: string;
  readonly f: FetchLike;
  readonly store: FileStore | null;
  readonly collection: CollectionConfig;

  constructor(o: ElevenLabsOptions) {
    this.apiKey = o.apiKey;
    this.base = (o.baseUrl ?? "https://api.elevenlabs.io").replace(/\/+$/, "");
    this.f = o.fetch ?? fetch;
    this.store = o.store ?? null;
    this.collection = o.collection ?? menuCollectionConfig();
  }

  get configured(): boolean { return Boolean(this.apiKey); }

  private async req(path: string, init: RequestInit = {}): Promise<Response> {
    if (!this.apiKey) throw new Error("ELEVENLABS_API_KEY is not configured.");
    const isRead = (init.method ?? "GET").toUpperCase() === "GET";
    const send = (signal: AbortSignal) => this.f(`${this.base}${path}`, { ...init, signal, headers: { "xi-api-key": this.apiKey, ...((init.headers as Record<string, string>) ?? {}) } });
    let res: Response;
    if (isRead) {
      for (let i = 0; ; i++) {
        try {
          const r = await send(AbortSignal.timeout(ELEVENLABS_READ_TIMEOUT_MS));
          if (isTransientStatus(r.status)) {
            const txt = await r.text().catch(() => "");
            throw new UpstreamHttpError(`ElevenLabs ${r.status}: ${txt.slice(0, 300)}`, r.status);
          }
          res = r;
          break;
        } catch (err) {
          const retryable = isNetworkError(err) || (err instanceof UpstreamHttpError && isTransientStatus(err.status));
          if (!retryable || i >= READ_RETRIES) throw err;
          await new Promise((r) => setTimeout(r, RETRY_BACKOFF_MS * 2 ** i));
        }
      }
    } else {
      try {
        res = await send(AbortSignal.timeout(ELEVENLABS_WRITE_TIMEOUT_MS));
      } catch (err) {
        if (isTimeout(err)) throw new Error(`ElevenLabs did not answer in ${ELEVENLABS_WRITE_TIMEOUT_MS / 1000}s — try again.`);
        throw err;
      }
    }
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      let msg = txt.slice(0, 300);
      try { const j = JSON.parse(txt); msg = j.detail?.message ?? j.detail?.status ?? (typeof j.detail === "string" ? j.detail : msg); } catch { /* plain text */ }
      throw new UpstreamHttpError(`ElevenLabs ${res.status}: ${msg}`, res.status);
    }
    return res;
  }

  // ── synthesis ──────────────────────────────────────────────────────────────
  /** Text to speech, MP3 44.1 kHz 128 kb/s. An engine refusing the forced language (400/422) → generated again without it. */
  async textToSpeech(voiceId: string, text: string, opts: TtsOptions = {}): Promise<ArrayBuffer> {
    const body = ttsRequestBody(text, opts);
    const path = `/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=${TTS_OUTPUT_FORMAT}`;
    const send = (b: Record<string, unknown>) => this.req(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });
    try {
      return await (await send(body)).arrayBuffer();
    } catch (e) {
      if (!body.language_code || !/ElevenLabs 4(00|22)/.test((e as Error).message)) throw e;
      const { language_code: _l, ...rest } = body;
      return await (await send(rest)).arrayBuffer();
    }
  }

  /** Sound effect from a description ("text to sound v2"), 0.5 to 30 s or guessed duration. */
  async soundEffect(text: string, opts: SfxOptions = {}): Promise<ArrayBuffer> {
    const body: Record<string, unknown> = { text, model_id: "eleven_text_to_sound_v2", prompt_influence: Math.min(1, Math.max(0, opts.promptInfluence ?? 0.3)), loop: Boolean(opts.loop) };
    if (typeof opts.durationSeconds === "number") body.duration_seconds = Math.min(30, Math.max(0.5, opts.durationSeconds));
    const res = await this.req(`/v1/sound-generation?output_format=${TTS_OUTPUT_FORMAT}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return res.arrayBuffer();
  }

  /** Voice changer: keeps words, intonation and rhythm of the input, replaces the timbre. The accent follows the
   *  person speaking in the input, not the target voice. */
  async speechToSpeech(voiceId: string, audio: ArrayBuffer, filename: string, type: string): Promise<ArrayBuffer> {
    const fd = new FormData();
    fd.set("audio", new Blob([audio], { type }), filename);
    fd.set("model_id", "eleven_multilingual_sts_v2");
    fd.set("remove_background_noise", "false");
    const res = await this.req(`/v1/speech-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_192`, { method: "POST", body: fd });
    return res.arrayBuffer();
  }

  // ── voices ─────────────────────────────────────────────────────────────────
  /** Instant voice clone: a few audio samples (ideally 1 to 3 min, clean). Returns the new voice id. */
  async cloneVoice(name: string, files: { name: string; type: string; data: ArrayBuffer | Uint8Array }[], description?: string, removeNoise = false): Promise<string> {
    const fd = new FormData();
    fd.set("name", name);
    if (description) fd.set("description", description);
    fd.set("remove_background_noise", removeNoise ? "true" : "false");
    for (const f of files) fd.append("files", new Blob([(f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data)) as BlobPart], { type: f.type || "audio/mpeg" }), f.name);
    const res = await this.req("/v1/voices/add", { method: "POST", body: fd });
    return ((await res.json()) as { voice_id: string }).voice_id;
  }

  /** Voice remixing: POST /v1/text-to-voice/{voice_id}/remix → previews. Paid (script length). Never replayed. */
  async remixPreviews(voiceId: string, prompt: string, promptStrength: number, script: string | null): Promise<{ previews: GeneratedPreview[]; text: string }> {
    const body: Record<string, unknown> = { voice_description: prompt, prompt_strength: promptStrength };
    if (script) body.text = script; else body.auto_generate_text = true;
    const res = await this.req(`/v1/text-to-voice/${encodeURIComponent(voiceId)}/remix?output_format=${TTS_OUTPUT_FORMAT}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = (await res.json()) as { previews?: GeneratedPreview[]; text?: string };
    return { previews: j.previews ?? [], text: j.text ?? "" };
  }

  /** A kept preview becomes a voice of the account: POST /v1/text-to-voice. */
  async createVoiceFromPreview(name: string, description: string, generatedVoiceId: string): Promise<string> {
    const res = await this.req("/v1/text-to-voice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ voice_name: name, voice_description: description, generated_voice_id: generatedVoiceId }) });
    return ((await res.json()) as { voice_id: string }).voice_id;
  }

  async deleteVoice(voiceId: string): Promise<void> { await this.req(`/v1/voices/${encodeURIComponent(voiceId)}`, { method: "DELETE" }); }

  async editVoice(voiceId: string, name: string, description?: string): Promise<void> {
    const fd = new FormData(); fd.set("name", name); if (description !== undefined) fd.set("description", description);
    await this.req(`/v1/voices/${encodeURIComponent(voiceId)}/edit`, { method: "POST", body: fd });
  }

  /** Does this voice still exist? Direct GET. "gone" ONLY on a 404, or a 400 saying "not found"; anything else
   *  (outage, timeout, 401, 5xx) = "unknown": never a proof to remove a voice from a creator. */
  async voiceExists(voiceId: string): Promise<"exists" | "gone" | "unknown"> {
    if (!this.apiKey || !voiceId) return "unknown";
    try {
      const res = await this.f(`${this.base}/v1/voices/${encodeURIComponent(voiceId)}`, { headers: { "xi-api-key": this.apiKey }, signal: AbortSignal.timeout(ELEVENLABS_READ_TIMEOUT_MS) });
      if (res.ok) { await res.body?.cancel().catch(() => undefined); return "exists"; }
      const txt = await res.text().catch(() => "");
      if (res.status === 404) return "gone";
      if (res.status === 400 && /not[\s_-]*found|does not exist/i.test(txt)) return "gone";
      return "unknown";
    } catch { return "unknown"; }
  }

  async getSubscription(): Promise<ElSubscription> {
    const j = (await (await this.req("/v1/user/subscription")).json()) as Record<string, unknown>;
    return {
      tier: String(j.tier ?? "?"), character_count: Number(j.character_count ?? 0), character_limit: Number(j.character_limit ?? 0),
      next_reset: typeof j.next_character_count_reset_unix === "number" ? j.next_character_count_reset_unix : null,
      voice_limit: typeof j.voice_limit === "number" ? j.voice_limit : null,
      voice_slots_used: typeof j.voice_slots_used === "number" ? j.voice_slots_used : null,
      can_clone: Boolean(j.can_use_instant_voice_cloning), can_pvc: Boolean(j.can_use_professional_voice_cloning),
    };
  }

  /** /v2/voices page by page (100 per page, next_page_token): the COMPLETE list of My Voices. */
  async listVoicesV2(): Promise<ElVoice[]> {
    const raw = await readAllVoicePages<RawVoice>(async (token) => {
      const q = new URLSearchParams({ page_size: "100", include_total_count: "false" });
      if (token) q.set("next_page_token", token);
      return (await (await this.req(`/v2/voices?${q}`)).json()) as VoicePage<RawVoice>;
    });
    return raw.map(toElVoice);
  }

  /** Old /v1/voices list: not paginated, without legacy voices → may be narrower than /v2. Never a proof. */
  async listVoicesV1(): Promise<ElVoice[]> {
    const j = (await (await this.req("/v1/voices?show_legacy=false")).json()) as { voices?: RawVoice[] };
    return (j.voices ?? []).map(toElVoice);
  }

  /** The voice list for DISPLAY, which never throws: /v2, else /v1, else the last copy (stale), else nothing. */
  async listVoicesDetailed(): Promise<VoiceListResult<ElVoice>> {
    const store = this.store;
    return resolveVoiceList<ElVoice>({
      v2: () => this.listVoicesV2(), v1: () => this.listVoicesV1(),
      readLastKnown: async () => (store ? store.getJson<LastKnownVoices<ElVoice>>(LAST_KNOWN_VOICES_KEY) : null),
      saveLastKnown: async (snap) => { if (store) await store.putJson(LAST_KNOWN_VOICES_KEY, snap); },
      defer: (work) => { void work().catch(() => undefined); },
      budgetMs: ELEVENLABS_LIST_BUDGET_MS,
    });
  }

  /** ALL voices, FRESH (/v2, else /v1); throws if ElevenLabs does not answer or refuses the key. */
  async listVoices(): Promise<ElVoice[]> {
    const r = await this.listVoicesDetailed();
    if (r.source === "v2" || r.source === "v1") return r.voices;
    throw new Error(r.failure === "key" ? `ElevenLabs refused the API key: ${r.error ?? ""}` : `ElevenLabs did not answer: ${r.error ?? ""}`);
  }

  /** The menu collection (never throws: a failure gives the fallback rule). */
  async readMenuCollection(): Promise<MenuSource> {
    return readMenuCollection({
      listCollections: async () => ((await (await this.req("/v1/voices/collections")).json()) as { collections?: CollectionInfo[] }).collections ?? [],
      getCollection: async (id) => (await (await this.req(`/v1/voices/collections/${encodeURIComponent(id)}`)).json()) as CollectionInfo,
      voicesPage: async (id, token) => {
        const q = new URLSearchParams({ collection_id: id, page_size: "100", include_total_count: "false" });
        if (token) q.set("next_page_token", token);
        return (await (await this.req(`/v2/voices?${q}`)).json()) as VoicePage<CollectionVoice>;
      },
    }, this.collection);
  }

  /** Adds a voice created here (clone, remix) to the menu collection. Never throws: returns the error. */
  async addVoiceToMenuCollection(voiceId: string): Promise<{ ok: true; collection: string } | { ok: false; collection: string; error: string }> {
    const cfg = this.collection;
    try {
      let id = cfg.id;
      try {
        const found = findCollection(((await (await this.req("/v1/voices/collections")).json()) as { collections?: CollectionInfo[] }).collections ?? [], cfg);
        if (found) id = found.id;
      } catch { /* list refused: configured id */ }
      if (!id) throw new Error(`No collection named ${cfg.name}.`);
      await this.req(`/v1/voices/collections/${encodeURIComponent(id)}/voice/${encodeURIComponent(voiceId)}`, { method: "POST" });
      return { ok: true, collection: cfg.name };
    } catch (e) {
      return { ok: false, collection: cfg.name, error: (e as Error).message };
    }
  }

  /** Clean sample of an existing voice (to clone it on an alternative engine). Cloned voice: one of its original
   *  recordings (closest to one minute, between 30 KB and `maxBytes`); else its preview. Read only, no credit. */
  async voiceSampleAudio(voiceId: string, maxBytes: number): Promise<{ data: ArrayBuffer; mime: string; source: string } | null> {
    const v = (await (await this.req(`/v1/voices/${encodeURIComponent(voiceId)}`)).json()) as { samples?: { sample_id: string; mime_type?: string; size_bytes?: number; file_name?: string }[] | null; preview_url?: string | null };
    const ok = (v.samples ?? []).filter((s) => (s.size_bytes ?? 0) >= 30_000 && (s.size_bytes ?? 0) <= maxBytes);
    const best = ok.sort((a, b) => Math.abs((a.size_bytes ?? 0) - 1_000_000) - Math.abs((b.size_bytes ?? 0) - 1_000_000))[0];
    if (best) {
      const a = await this.req(`/v1/voices/${encodeURIComponent(voiceId)}/samples/${encodeURIComponent(best.sample_id)}/audio`);
      return { data: await a.arrayBuffer(), mime: best.mime_type || a.headers.get("content-type") || "audio/mpeg", source: `ElevenLabs sample ${best.file_name ?? best.sample_id}` };
    }
    if (v.preview_url && /^https:\/\//.test(v.preview_url)) {
      const p = await this.f(v.preview_url, { signal: AbortSignal.timeout(ELEVENLABS_READ_TIMEOUT_MS) });
      if (p.ok) return { data: await p.arrayBuffer(), mime: p.headers.get("content-type") || "audio/mpeg", source: "ElevenLabs preview" };
    }
    return null;
  }
}

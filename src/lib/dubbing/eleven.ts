// DB1 → DB2 (2026-12-12, docs/changes/2026-12-12-dubbing.md): ElevenLabs Dubbing over plain REST — SERVER ONLY. The key
// (ELEVENLABS_API_KEY, the agency's workspace — the same as RealVoice's) rides in a header, never to a browser.
// DB2: new dubs use the Dubbing v2 project API (the model elevenlabs.io's Dubbing page uses — OpenAPI read 2026-12-12):
//   POST   /v1/dubbing/project                          multipart: source_url, model_id, reference, source_language?,
//                                                       target_language? → { project_id, language_ids, … } (paid)
//   POST   /v1/dubbing/project/{id}/language            JSON: target_language, voice_settings? (paid: the first one is
//                                                       prepaid by the project's minimum charge)
//   GET    /v1/dubbing/project/{id}                     status queued | preparing | ready | failed, media, language_ids
//   GET    /v1/dubbing/project/{id}/language/{lang_id}  status queued | processing | completed | stale | failed,
//                                                       outputs.lossless_audio (a signed FLAC URL, ≥ 1 h), subtitles
//   GET    /v1/dubbing/project/{id}/transcript          { language, segments } — the auto-detected source language (the
//                                                       project's own source_language is null when auto-detected)
//   DELETE /v1/dubbing/project/{id}
// The dubbed output is AUDIO only; server.ts lays it on the source video. The v1 endpoints (POST /v1/dubbing, …,
// deprecated) stay for the history's DB1 dubs only: their status, file and delete.
// Timeouts follow the RealVoice client (lib/voice-engine/elevenlabs/client.ts): a read 15 s, retried once after a
// network cut or a 5xx / 429; a paid POST 110 s and never replayed; the dubbed file's download 240 s (a long video).
// A refusal is thrown as "ElevenLabs <http>[ [<detail.status>]]: <message>" — model.ts dubFailureOf reads it.
import type { FetchLike } from "@/lib/voice-engine/ports";
import { ELEVENLABS_READ_TIMEOUT_MS, ELEVENLABS_WRITE_TIMEOUT_MS, READ_RETRIES, RETRY_BACKOFF_MS } from "@/lib/voice-engine/elevenlabs/client";

export const DUB_FILE_TIMEOUT_MS = 240_000;

export type ElDub = {
  dubbing_id: string;
  name: string | null;
  status: string;
  source_language: string | null;
  target_languages: string[];
  created_at: string | null;
  media_metadata: { content_type: string | null; duration: number | null } | null;
  error: string | null;
};

class ElHttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
/** ElevenLabs answered 404 (the dub, its project or its language target is not there — deleted at ElevenLabs) */
export const isElNotFound = (e: unknown): boolean => e instanceof ElHttpError && e.status === 404;
const isTimeout = (e: unknown) => (e as Error)?.name === "TimeoutError" || (e as Error)?.name === "AbortError";
const isTransient = (s: number) => s === 429 || s >= 500;
const isNetwork = (err: unknown): boolean => {
  if (isTimeout(err)) return false;
  const e = err as { message?: unknown; cause?: { code?: unknown } } | null;
  return /^(ECONNRESET|ECONNREFUSED|EPIPE|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|UND_ERR_[A-Z_]+)$/.test(String(e?.cause?.code ?? "")) || /fetch failed|socket hang up|other side closed/i.test(String(e?.message ?? ""));
};

/** ElevenLabs' refusal body → "[code]: message" (its JSON `detail.status` / `detail.message`, a 422's `msg` list). */
export function elRefusalText(body: string): { code: string | null; message: string } {
  try {
    const j = JSON.parse(body) as { detail?: unknown };
    const d = j?.detail;
    if (typeof d === "string") return { code: null, message: d.slice(0, 300) };
    if (Array.isArray(d)) return { code: null, message: d.map((x) => (x && typeof x === "object" ? String((x as { msg?: unknown }).msg ?? "") : "")).filter(Boolean).join("; ").slice(0, 300) };
    if (d && typeof d === "object") {
      const o = d as { status?: unknown; message?: unknown };
      return { code: typeof o.status === "string" ? o.status : null, message: typeof o.message === "string" ? o.message.slice(0, 300) : "" };
    }
  } catch {
    /* plain text */
  }
  return { code: null, message: body.slice(0, 300) };
}

export type ElError = { code: string; message: string } | null;
export type ElProject = {
  project_id: string;
  status: string;
  source_language: string | null;
  media: { duration_s: number | null; has_video: boolean | null } | null;
  language_ids: string[];
  error: ElError;
};
export type ElLanguage = {
  language_id: string;
  target_language: string;
  status: string;
  lossless_audio: string | null;
  error: ElError;
};

const errOf = (v: unknown): ElError => {
  const o = v as { code?: unknown; message?: unknown } | null;
  return o && typeof o === "object" ? { code: typeof o.code === "string" ? o.code : "", message: typeof o.message === "string" ? o.message : "" } : null;
};
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : []);

/** A project as ElevenLabs answers it → the fields Lab reads. */
export function elProjectOf(j: Record<string, unknown>, id: string): ElProject {
  const m = j.media as { duration_s?: unknown; has_video?: unknown } | null | undefined;
  return {
    project_id: typeof j.project_id === "string" && j.project_id ? j.project_id : id,
    status: typeof j.status === "string" ? j.status : "",
    source_language: typeof j.source_language === "string" && j.source_language ? j.source_language : null,
    media: m && typeof m === "object" ? { duration_s: typeof m.duration_s === "number" && m.duration_s > 0 ? m.duration_s : null, has_video: typeof m.has_video === "boolean" ? m.has_video : null } : null,
    language_ids: strs(j.language_ids),
    error: errOf(j.error),
  };
}
/** A language target as ElevenLabs answers it → the fields Lab reads. */
export function elLanguageOf(j: Record<string, unknown>, id: string): ElLanguage {
  const o = j.outputs as { lossless_audio?: unknown } | null | undefined;
  return {
    language_id: typeof j.language_id === "string" && j.language_id ? j.language_id : id,
    target_language: typeof j.target_language === "string" ? j.target_language : "",
    status: typeof j.status === "string" ? j.status : "",
    lossless_audio: o && typeof o === "object" && typeof o.lossless_audio === "string" && /^https:\/\//.test(o.lossless_audio) ? o.lossless_audio : null,
    error: errOf(j.error),
  };
}

export class ElevenDubbing {
  private readonly key: string;
  private readonly base: string;
  private readonly f: FetchLike;
  constructor(o: { apiKey?: string; baseUrl?: string; fetch?: FetchLike } = {}) {
    this.key = (o.apiKey ?? process.env.ELEVENLABS_API_KEY ?? "").trim();
    this.base = (o.baseUrl ?? process.env.ELEVENLABS_BASE_URL ?? "https://api.elevenlabs.io").replace(/\/+$/, "");
    this.f = o.fetch ?? fetch;
  }

  /** true when a key is set (nothing is cut or paid without one) */
  get configured(): boolean {
    return !!this.key;
  }

  private async send(path: string, init: RequestInit, timeoutMs: number): Promise<Response> {
    if (!this.key) throw new Error("ELEVENLABS_API_KEY is not configured.");
    const read = (init.method ?? "GET").toUpperCase() === "GET";
    for (let i = 0; ; i++) {
      let res: Response;
      try {
        res = await this.f(`${this.base}${path}`, { ...init, signal: AbortSignal.timeout(timeoutMs), headers: { "xi-api-key": this.key, ...((init.headers as Record<string, string>) ?? {}) } });
      } catch (err) {
        if (isTimeout(err)) throw new Error(`ElevenLabs did not answer in ${Math.round(timeoutMs / 1000)}s.`);
        if (read && i < READ_RETRIES && isNetwork(err)) {
          await new Promise((r) => setTimeout(r, RETRY_BACKOFF_MS * 2 ** i));
          continue;
        }
        throw err;
      }
      if (res.ok) return res;
      const txt = await res.text().catch(() => "");
      if (read && i < READ_RETRIES && isTransient(res.status)) {
        await new Promise((r) => setTimeout(r, RETRY_BACKOFF_MS * 2 ** i));
        continue;
      }
      const { code, message } = elRefusalText(txt);
      throw new ElHttpError(`ElevenLabs ${res.status}${code ? ` [${code}]` : ""}: ${message}`, res.status);
    }
  }

  // ── Dubbing v2 (DB2) ──
  /** Create a project (paid: the minimum charge of one language; never replayed). `fields` = model.ts dubProjectFormOf. */
  async createProject(fields: [string, string][]): Promise<ElProject> {
    const form = new FormData();
    for (const [k, v] of fields) form.append(k, v);
    const res = await this.send("/v1/dubbing/project", { method: "POST", body: form }, ELEVENLABS_WRITE_TIMEOUT_MS);
    const j = (await res.json()) as Record<string, unknown>;
    if (typeof j.project_id !== "string" || !j.project_id) throw new Error("ElevenLabs 502: the dub started without an id.");
    return elProjectOf(j, j.project_id);
  }

  /** Add the language to dub into (paid; never replayed). `body` = model.ts dubLanguageBodyOf. */
  async addLanguage(projectId: string, body: object): Promise<ElLanguage> {
    const res = await this.send(`/v1/dubbing/project/${encodeURIComponent(projectId)}/language`, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }, ELEVENLABS_WRITE_TIMEOUT_MS);
    const j = (await res.json()) as Record<string, unknown>;
    return elLanguageOf(j, typeof j.language_id === "string" ? j.language_id : "");
  }

  async getProject(id: string): Promise<ElProject> {
    const res = await this.send(`/v1/dubbing/project/${encodeURIComponent(id)}`, { method: "GET" }, ELEVENLABS_READ_TIMEOUT_MS);
    return elProjectOf((await res.json()) as Record<string, unknown>, id);
  }

  async getLanguage(projectId: string, languageId: string): Promise<ElLanguage> {
    const res = await this.send(`/v1/dubbing/project/${encodeURIComponent(projectId)}/language/${encodeURIComponent(languageId)}`, { method: "GET" }, ELEVENLABS_READ_TIMEOUT_MS);
    return elLanguageOf((await res.json()) as Record<string, unknown>, languageId);
  }

  /** The source language ElevenLabs detected (an auto-detect project answers source_language null): the source
   *  transcript's `language` (BCP-47, "es"), or null when unknown. Read once the project is ready. */
  async getSourceLanguage(id: string): Promise<string | null> {
    const res = await this.send(`/v1/dubbing/project/${encodeURIComponent(id)}/transcript`, { method: "GET" }, ELEVENLABS_READ_TIMEOUT_MS);
    const j = (await res.json()) as { language?: unknown };
    return typeof j.language === "string" && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(j.language) ? j.language : null;
  }

  /** The dubbed track at its signed URL (ElevenLabs' storage: no key sent there). */
  async output(url: string): Promise<Response> {
    let res: Response;
    try {
      res = await this.f(url, { method: "GET", signal: AbortSignal.timeout(DUB_FILE_TIMEOUT_MS) });
    } catch (err) {
      if (isTimeout(err)) throw new Error(`ElevenLabs did not answer in ${Math.round(DUB_FILE_TIMEOUT_MS / 1000)}s.`);
      throw err;
    }
    if (!res.ok) throw new ElHttpError(`ElevenLabs ${res.status}: the dubbed track couldn't be downloaded.`, res.status);
    return res;
  }

  /** Delete a project (already gone = done). */
  async removeProject(id: string): Promise<void> {
    try {
      await this.send(`/v1/dubbing/project/${encodeURIComponent(id)}`, { method: "DELETE" }, ELEVENLABS_READ_TIMEOUT_MS);
    } catch (e) {
      if (e instanceof ElHttpError && e.status === 404) return;
      throw e;
    }
  }

  // ── Dubbing v1 (DB1: the history's old dubs — their status, file and delete only) ──
  /** A v1 dub's state. */
  async get(id: string): Promise<ElDub> {
    const res = await this.send(`/v1/dubbing/${encodeURIComponent(id)}`, { method: "GET" }, ELEVENLABS_READ_TIMEOUT_MS);
    const j = (await res.json()) as Record<string, unknown>;
    const mm = j.media_metadata as { content_type?: unknown; duration?: unknown } | null | undefined;
    return {
      dubbing_id: String(j.dubbing_id ?? id),
      name: typeof j.name === "string" ? j.name : null,
      status: typeof j.status === "string" ? j.status : "",
      source_language: typeof j.source_language === "string" ? j.source_language : null,
      target_languages: Array.isArray(j.target_languages) ? j.target_languages.filter((x): x is string => typeof x === "string") : [],
      created_at: typeof j.created_at === "string" ? j.created_at : null,
      media_metadata: mm && typeof mm === "object" ? { content_type: typeof mm.content_type === "string" ? mm.content_type : null, duration: typeof mm.duration === "number" && mm.duration > 0 ? mm.duration : null } : null, // a real dub answered duration 0 (2026-12-12): unknown, not "0:00"
      error: typeof j.error === "string" && j.error.trim() ? j.error : null,
    };
  }

  /** The dubbed file (MP4 for a video source, MP3 for an audio one), as ElevenLabs streams it. */
  async file(id: string, lang: string): Promise<Response> {
    return this.send(`/v1/dubbing/${encodeURIComponent(id)}/audio/${encodeURIComponent(lang)}`, { method: "GET" }, DUB_FILE_TIMEOUT_MS);
  }

  /** Delete a dub at ElevenLabs (already gone = done). */
  async remove(id: string): Promise<void> {
    try {
      await this.send(`/v1/dubbing/${encodeURIComponent(id)}`, { method: "DELETE" }, ELEVENLABS_READ_TIMEOUT_MS);
    } catch (e) {
      if (e instanceof ElHttpError && e.status === 404) return;
      throw e;
    }
  }
}

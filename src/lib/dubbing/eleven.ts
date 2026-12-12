// DB1 (2026-12-12, docs/changes/2026-12-12-dubbing.md): ElevenLabs Dubbing over plain REST — SERVER ONLY. The key
// (ELEVENLABS_API_KEY, the agency's workspace — the same as RealVoice's) rides in a header, never to a browser.
// The endpoints are the "dub a video" ones (POST /v1/dubbing, GET /v1/dubbing/{id}, GET /v1/dubbing/{id}/audio/{lang},
// DELETE /v1/dubbing/{id}). ElevenLabs marks them deprecated in favour of /v1/dubbing/project, but the project API
// gives back only the dubbed AUDIO (FLAC + subtitles) and none of the options asked for (speakers, background audio,
// highest resolution, watermark, a part of the source) — the old endpoints still answer and render the dubbed VIDEO.
// Timeouts follow the RealVoice client (lib/voice-engine/elevenlabs/client.ts): a read 15 s, retried once after a
// network cut or a 5xx / 429; a paid POST 110 s and never replayed; the dubbed file's download 240 s (a long video).
// A refusal is thrown as "ElevenLabs <http>[ [<detail.status>]]: <message>" — model.ts dubFailureOf reads it.
import type { FetchLike } from "@/lib/voice-engine/ports";
import { ELEVENLABS_READ_TIMEOUT_MS, ELEVENLABS_WRITE_TIMEOUT_MS, READ_RETRIES, RETRY_BACKOFF_MS } from "@/lib/voice-engine/elevenlabs/client";

export const DUB_FILE_TIMEOUT_MS = 240_000;

export type ElDubCreated = { dubbing_id: string; expected_duration_sec: number | null };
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

export class ElevenDubbing {
  private readonly key: string;
  private readonly base: string;
  private readonly f: FetchLike;
  constructor(o: { apiKey?: string; baseUrl?: string; fetch?: FetchLike } = {}) {
    this.key = (o.apiKey ?? process.env.ELEVENLABS_API_KEY ?? "").trim();
    this.base = (o.baseUrl ?? process.env.ELEVENLABS_BASE_URL ?? "https://api.elevenlabs.io").replace(/\/+$/, "");
    this.f = o.fetch ?? fetch;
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

  /** Start a dub (paid; never replayed). `fields` = model.ts dubFormOf. */
  async create(fields: [string, string][]): Promise<ElDubCreated> {
    const form = new FormData();
    for (const [k, v] of fields) form.append(k, v);
    const res = await this.send("/v1/dubbing", { method: "POST", body: form }, ELEVENLABS_WRITE_TIMEOUT_MS);
    const j = (await res.json()) as { dubbing_id?: unknown; expected_duration_sec?: unknown };
    if (typeof j.dubbing_id !== "string" || !j.dubbing_id) throw new Error("ElevenLabs 502: the dub started without an id.");
    return { dubbing_id: j.dubbing_id, expected_duration_sec: typeof j.expected_duration_sec === "number" ? j.expected_duration_sec : null };
  }

  /** A dub's state. */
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

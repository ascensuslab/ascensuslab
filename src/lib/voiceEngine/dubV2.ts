// VE2 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Voice engine's dub = ElevenLabs Dubbing v2, the
// web Dubbing page's "v2" (Bartolic: his manual flow is Dubbing › v2 › Choose languages › Speaker similarity 10). The
// project API — https://elevenlabs.io/docs/api-reference/dubbing/create-project :
//   POST /v1/dubbing/project (multipart: source_url, model_id "dubbing_v2", reference)          → project_id
//   POST /v1/dubbing/project/{id}/language (JSON: target_language, voice_settings.cloning_strength) → language_id
//        (billed here; queued until the project is ready, so it is added right away)
//   GET  /v1/dubbing/project/{id}/language/{lang}  → status queued | processing | completed | stale | failed,
//        outputs.lossless_audio = a signed FLAC (≥ 1 h) once completed
// Speaker similarity = cloning_strength, 0–10 (ElevenLabs' default 7; ours 10, as he sets it). The project API answers
// the dubbed AUDIO only (no video) — all the lip-sync needs. Adam's Dubbing page (lib/dubbing, the old /v1/dubbing
// endpoints) is not touched and does not list these. The key (ELEVENLABS_API_KEY) never leaves the server. Refusals are
// thrown as "ElevenLabs <http>[ [<code>]]: <message>" like lib/dubbing/eleven.ts, so dubFailureOf reads them. SERVER ONLY
// (the pure parts are exported for the golden).
import { elRefusalText } from "@/lib/dubbing/eleven";
import { DUB_V2_MODEL, similarityOf } from "@/lib/voiceEngine/model";

/** the project's multipart fields, in a fixed order (no target: the language is added with its voice settings) */
export function projectFormOf(o: { sourceUrl: string; reference: string }): [string, string][] {
  return [
    ["source_url", o.sourceUrl],
    ["model_id", DUB_V2_MODEL],
    ["reference", o.reference.slice(0, 500)],
  ];
}
/** the language target's JSON body */
export const languageBodyOf = (target: string, similarity: number) => ({ target_language: target, voice_settings: { cloning_strength: similarityOf(similarity) } });

export type DubV2Look = { state: "working" | "done" | "failed"; audioUrl: string | null; error: string | null };
/** GET …/language/{id}'s answer → ours: completed (or stale, its output kept) with a lossless_audio = done. A failed
 *  target's `error` is ElevenLabs' DubbingError { code, message, retryable } (OpenAPI DubbingLanguageResponse; wave 4
 *  A5, 12-12: its `message` is the reason — the `error.error` read before never existed, so the reason was lost). */
export function languageLookOf(j: unknown): DubV2Look {
  const o = (j && typeof j === "object" ? j : {}) as { status?: unknown; outputs?: { lossless_audio?: unknown } | null; error?: { message?: unknown } | null };
  const status = typeof o.status === "string" ? o.status : "";
  const audio = typeof o.outputs?.lossless_audio === "string" && /^https:\/\//i.test(o.outputs.lossless_audio) ? o.outputs.lossless_audio : null;
  const why = typeof o.error?.message === "string" ? o.error.message.trim() : "";
  if (status === "failed") return { state: "failed", audioUrl: null, error: why ? why.slice(0, 300) : "ElevenLabs couldn't dub it." };
  if ((status === "completed" || status === "stale") && audio) return { state: "done", audioUrl: audio, error: null };
  return { state: "working", audioUrl: null, error: null };
}

const READ_TIMEOUT_MS = 15_000;
const WRITE_TIMEOUT_MS = 110_000;

class DubV2 {
  private readonly key: string;
  private readonly base: string;
  constructor(env: Record<string, string | undefined> = process.env) {
    this.key = (env.ELEVENLABS_API_KEY ?? "").trim();
    this.base = (env.ELEVENLABS_BASE_URL ?? "https://api.elevenlabs.io").replace(/\/+$/, "");
  }
  private async send(path: string, init: RequestInit, timeoutMs: number): Promise<unknown> {
    if (!this.key) throw new Error("ELEVENLABS_API_KEY is not configured.");
    const read = (init.method ?? "GET").toUpperCase() === "GET";
    for (let i = 0; ; i++) {
      let res: Response;
      try {
        res = await fetch(`${this.base}${path}`, { ...init, cache: "no-store", signal: AbortSignal.timeout(timeoutMs), headers: { "xi-api-key": this.key, ...((init.headers as Record<string, string>) ?? {}) } });
      } catch (err) {
        // a read is tried once more after a cut; a paid POST never is
        if (read && i === 0) continue;
        const name = (err as Error)?.name;
        throw new Error(name === "TimeoutError" || name === "AbortError" ? `ElevenLabs did not answer in ${Math.round(timeoutMs / 1000)}s.` : `ElevenLabs could not be reached (${(err as Error)?.message ?? err}).`);
      }
      if (res.ok) return res.json();
      if (read && i === 0 && (res.status === 429 || res.status >= 500)) continue;
      const r = elRefusalText(await res.text().catch(() => ""));
      throw new Error(`ElevenLabs ${res.status}${r.code ? ` [${r.code}]` : ""}: ${r.message || res.statusText}`);
    }
  }
  /** the project, then its one language (billed) */
  async start(o: { sourceUrl: string; reference: string; target: string; similarity: number }): Promise<{ projectId: string; languageId: string }> {
    const form = new FormData();
    for (const [k, v] of projectFormOf(o)) form.append(k, v);
    const p = (await this.send("/v1/dubbing/project", { method: "POST", body: form }, WRITE_TIMEOUT_MS)) as { project_id?: unknown };
    const projectId = typeof p?.project_id === "string" ? p.project_id : "";
    if (!projectId) throw new Error("ElevenLabs 502: no project id came back.");
    const l = (await this.send(`/v1/dubbing/project/${encodeURIComponent(projectId)}/language`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(languageBodyOf(o.target, o.similarity)) }, WRITE_TIMEOUT_MS)) as { language_id?: unknown };
    const languageId = typeof l?.language_id === "string" ? l.language_id : "";
    if (!languageId) throw new Error("ElevenLabs 502: no language id came back.");
    return { projectId, languageId };
  }
  async look(projectId: string, languageId: string): Promise<DubV2Look> {
    return languageLookOf(await this.send(`/v1/dubbing/project/${encodeURIComponent(projectId)}/language/${encodeURIComponent(languageId)}`, { method: "GET" }, READ_TIMEOUT_MS));
  }
}

export const startDubV2 = (o: { sourceUrl: string; reference: string; target: string; similarity: number }) => new DubV2().start(o);
export const lookDubV2 = (projectId: string, languageId: string) => new DubV2().look(projectId, languageId);

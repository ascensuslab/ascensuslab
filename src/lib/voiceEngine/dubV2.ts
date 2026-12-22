// VE2 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Voice engine's dub = ElevenLabs Dubbing v2, the
// web Dubbing page's "v2" (Bartolic: his manual flow is Dubbing › v2 › Choose languages › Speaker similarity 10). The
// project API — https://elevenlabs.io/docs/api-reference/dubbing/create-project :
//   POST /v1/dubbing/project (multipart: source_url, model_id "dubbing_v2", reference)          → project_id
//   POST /v1/dubbing/project/{id}/language (JSON: target_language, voice_settings.cloning_strength) → language_id
//        (billed here; queued until the project is ready, so it is added right away)
//   GET  /v1/dubbing/project/{id}/language/{lang}  → status queued | processing | completed | stale | failed,
//        outputs.lossless_audio = a signed FLAC (≥ 1 h) once completed
// Speaker similarity = cloning_strength, 0–10 (ElevenLabs' default 7; ours 10, as he sets it). The project API answers
// the dubbed AUDIO only (no video) — all the lip-sync needs. The key (ELEVENLABS_API_KEY) never leaves the server.
// Refusals are thrown as "ElevenLabs <http>[ [<code>]]: <message>", so dubFailureOf (lib/dubbing/model.ts) reads them.
// DF1 (2026-12-17, docs/changes/2026-12-17-dub-failure-df1.md): a language that failed with `project_failed` only says
// "the parent project failed … see the project": the project is read for the real reason, and both say whether
// ElevenLabs thinks the same reel could work when sent again (DubbingError.retryable — the node sends it once more).
// VX2 (2026-12-17): Dubbing v2.5 is the same API with model_id "dubbing_v2.5" (the start's `model`; none = v2).
// SERVER ONLY (the pure parts are exported for the golden).
import { elProjectOf, elRefusalText } from "@/lib/dubbing/eleven";
import { DUB_V2_MODEL, dubInfo, similarityOf, type DubModel } from "@/lib/voiceEngine/model";
import { BusyError, isBusyRefusal } from "@/lib/voiceEngine/turn";

/** the project's multipart fields, in a fixed order (no target: the language is added with its voice settings).
 *  VX2: `model` = v2 (none) or v2.5 → its model_id */
export function projectFormOf(o: { sourceUrl: string; reference: string; model?: DubModel | null }): [string, string][] {
  return [
    ["source_url", o.sourceUrl],
    // VX3: only ElevenLabs' own models come here (WaveSpeed's translator is wsDub.ts); anything else = v2
    ["model_id", dubInfo(o.model).via === "elevenlabs" ? dubInfo(o.model).model : DUB_V2_MODEL],
    ["reference", o.reference.slice(0, 500)],
  ];
}
/** the language target's JSON body */
export const languageBodyOf = (target: string, similarity: number) => ({ target_language: target, voice_settings: { cloning_strength: similarityOf(similarity) } });

export type DubV2Look = {
  state: "working" | "done" | "failed";
  audioUrl: string | null;
  error: string | null;
  /** failed only: ElevenLabs' DubbingError.code ("project_failed" = read the project for the cause), null = none given */
  code?: string | null;
  /** failed only: ElevenLabs says the same reel sent again could work (false = the reel or the account is the cause) */
  retryable?: boolean;
};
/** a DubbingError { code, message, retryable } (OpenAPI; on a language or a project) → its parts; null = none */
export function dubErrorOf(v: unknown): { code: string | null; message: string; retryable: boolean } | null {
  if (!v || typeof v !== "object") return null;
  const o = v as { code?: unknown; message?: unknown; retryable?: unknown };
  return { code: typeof o.code === "string" && o.code.trim() ? o.code.trim() : null, message: typeof o.message === "string" ? o.message.replace(/\s+/g, " ").trim() : "", retryable: o.retryable === true };
}
/** the language code that means "the project failed, the cause is on the project" */
export const PROJECT_FAILED = "project_failed";
/** GET …/language/{id}'s answer → ours: completed (or stale, its output kept) with a lossless_audio = done. A failed
 *  target's `error` is ElevenLabs' DubbingError { code, message, retryable } (OpenAPI DubbingLanguageResponse; wave 4
 *  A5, 12-12: its `message` is the reason — the `error.error` read before never existed, so the reason was lost). */
export function languageLookOf(j: unknown): DubV2Look {
  const o = (j && typeof j === "object" ? j : {}) as { status?: unknown; outputs?: { lossless_audio?: unknown } | null; error?: unknown };
  const status = typeof o.status === "string" ? o.status : "";
  const audio = typeof o.outputs?.lossless_audio === "string" && /^https:\/\//i.test(o.outputs.lossless_audio) ? o.outputs.lossless_audio : null;
  if (status === "failed") {
    const e = dubErrorOf(o.error);
    return { state: "failed", audioUrl: null, error: e?.message ? e.message.slice(0, 300) : "ElevenLabs couldn't dub it.", code: e?.code ?? null, retryable: e?.retryable ?? false };
  }
  if ((status === "completed" || status === "stale") && audio) return { state: "done", audioUrl: audio, error: null };
  return { state: "working", audioUrl: null, error: null };
}
/** DF1: a failed language whose project failed + GET …/project/{id}'s answer → the look with the PROJECT's reason (the
 *  language's words only when the project gives none). Pure. */
export function projectFailureOf(lang: DubV2Look, project: unknown): DubV2Look {
  const p = (project && typeof project === "object" ? project : {}) as { status?: unknown; error?: unknown };
  const e = p.status === "failed" ? dubErrorOf(p.error) : null;
  if (!e?.message) return lang;
  return { ...lang, error: `ElevenLabs couldn't prepare the reel: ${e.message}`.slice(0, 300), code: e.code, retryable: e.retryable };
}

/** an HTTP answer that is a refusal; `busy` = only "not now" (turn.ts): nothing was started */
export class DubV2Refusal extends Error {
  constructor(message: string, readonly http: number, readonly busy: boolean) {
    super(message);
  }
}
/** a refusal's body → its error, worded as dubFailureOf reads it. ElevenLabs names it in `detail.code` (its errors page)
 *  and, older, `detail.status`. Pure. */
export function refusalOf(http: number, body: string, statusText = ""): DubV2Refusal {
  const r = elRefusalText(body);
  let named: unknown = null;
  try {
    named = (JSON.parse(body) as { detail?: { code?: unknown } | null })?.detail?.code;
  } catch {
    /* not JSON */
  }
  const codes = [typeof named === "string" ? named : null, r.code];
  const code = r.code ?? codes[0];
  return new DubV2Refusal(`ElevenLabs ${http}${code ? ` [${code}]` : ""}: ${r.message || statusText}`, http, isBusyRefusal({ http, codes, text: r.message }));
}

export const READ_TIMEOUT_MS = 15_000;
export const WRITE_TIMEOUT_MS = 110_000;

/** one call to ElevenLabs on the app's key (the dub's; ELS1: the lip-sync's too, elevenLipsync.ts) → its JSON */
export async function elevenSend(path: string, init: RequestInit, timeoutMs: number, env: Record<string, string | undefined> = process.env): Promise<unknown> {
  const key = (env.ELEVENLABS_API_KEY ?? "").trim();
  const base = (env.ELEVENLABS_BASE_URL ?? "https://api.elevenlabs.io").replace(/\/+$/, "");
  if (!key) throw new Error("ELEVENLABS_API_KEY is not configured.");
  const read = (init.method ?? "GET").toUpperCase() === "GET";
  for (let i = 0; ; i++) {
    let res: Response;
    try {
      res = await fetch(`${base}${path}`, { ...init, cache: "no-store", signal: AbortSignal.timeout(timeoutMs), headers: { "xi-api-key": key, ...((init.headers as Record<string, string>) ?? {}) } });
    } catch (err) {
      // a read is tried once more after a cut; a paid POST never is
      if (read && i === 0) continue;
      const name = (err as Error)?.name;
      throw new Error(name === "TimeoutError" || name === "AbortError" ? `ElevenLabs did not answer in ${Math.round(timeoutMs / 1000)}s.` : `ElevenLabs could not be reached (${(err as Error)?.message ?? err}).`);
    }
    if (res.ok) return res.json();
    if (read && i === 0 && (res.status === 429 || res.status >= 500)) continue;
    throw refusalOf(res.status, await res.text().catch(() => ""), res.statusText);
  }
}

class DubV2 {
  constructor(private readonly env: Record<string, string | undefined> = process.env) {}
  private send(path: string, init: RequestInit, timeoutMs: number): Promise<unknown> {
    return elevenSend(path, init, timeoutMs, this.env);
  }
  /** VE7: a paid POST; a "not now" refusal → BusyError (the run waits its turn), anything else as it came */
  private async ask(path: string, init: RequestInit, projectId: string | null): Promise<unknown> {
    try {
      return await this.send(path, init, WRITE_TIMEOUT_MS);
    } catch (e) {
      throw e instanceof DubV2Refusal && e.busy ? new BusyError(e.message, projectId) : e;
    }
  }
  /** VE7: the language a kept project already has (asked for it before the answer was lost), null = none. A read: no
   *  answer, or a busy one, started nothing → wait and look again */
  private async languageOn(projectId: string): Promise<string | null> {
    let p: ReturnType<typeof elProjectOf>;
    try {
      p = elProjectOf((await this.send(`/v1/dubbing/project/${encodeURIComponent(projectId)}`, { method: "GET" }, READ_TIMEOUT_MS)) as Record<string, unknown>, projectId);
    } catch (e) {
      if (e instanceof DubV2Refusal && !e.busy && e.http < 500) throw e;
      throw new BusyError(e instanceof Error ? e.message : String(e), projectId);
    }
    if (p.status === "failed") throw new Error(`ElevenLabs 400: ${p.error?.message || "the reel could not be read"}`);
    return p.language_ids[0] ?? null;
  }
  /** the project (billed), then its one language; `projectId` (VE7) = the project is there already: its language only */
  async start(o: { sourceUrl: string; reference: string; target: string; similarity: number; model?: DubModel | null; projectId?: string | null }): Promise<{ projectId: string; languageId: string }> {
    let projectId = o.projectId ?? "";
    if (projectId) {
      const there = await this.languageOn(projectId);
      if (there) return { projectId, languageId: there };
    } else {
      const form = new FormData();
      for (const [k, v] of projectFormOf(o)) form.append(k, v);
      const p = (await this.ask("/v1/dubbing/project", { method: "POST", body: form }, null)) as { project_id?: unknown };
      projectId = typeof p?.project_id === "string" ? p.project_id : "";
      if (!projectId) throw new Error("ElevenLabs 502: no project id came back.");
    }
    const l = (await this.ask(`/v1/dubbing/project/${encodeURIComponent(projectId)}/language`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(languageBodyOf(o.target, o.similarity)) }, projectId)) as { language_id?: unknown };
    const languageId = typeof l?.language_id === "string" ? l.language_id : "";
    if (!languageId) throw new Error("ElevenLabs 502: no language id came back.");
    return { projectId, languageId };
  }
  async look(projectId: string, languageId: string): Promise<DubV2Look> {
    const look = languageLookOf(await this.send(`/v1/dubbing/project/${encodeURIComponent(projectId)}/language/${encodeURIComponent(languageId)}`, { method: "GET" }, READ_TIMEOUT_MS));
    if (look.state !== "failed" || look.code !== PROJECT_FAILED) return look;
    // DF1: the cause is on the project. A read that fails keeps the language's own words (the dub has failed either way)
    let project: unknown = null;
    try {
      project = await this.send(`/v1/dubbing/project/${encodeURIComponent(projectId)}`, { method: "GET" }, READ_TIMEOUT_MS);
    } catch (e) {
      console.error(`voice/engine dub: project ${projectId} failed and could not be read: ${e instanceof Error ? e.message.slice(0, 200) : String(e).slice(0, 200)}`);
    }
    const out = projectFailureOf(look, project);
    console.error(`voice/engine dub: project ${projectId} failed [${out.code ?? "no code"}${out.retryable ? ", retryable" : ""}]: ${out.error ?? ""}`);
    return out;
  }
}

type Env = Record<string, string | undefined>;
export const startDubV2 = (o: { sourceUrl: string; reference: string; target: string; similarity: number; model?: DubModel | null; projectId?: string | null }, env?: Env) => new DubV2(env).start(o);
/** a look ElevenLabs is too busy for is a BusyError too (the worker looks again, not counted as a miss) */
export const lookDubV2 = async (projectId: string, languageId: string, env?: Env): Promise<DubV2Look> => {
  try {
    return await new DubV2(env).look(projectId, languageId);
  } catch (e) {
    throw e instanceof DubV2Refusal && e.busy ? new BusyError(e.message) : e;
  }
};

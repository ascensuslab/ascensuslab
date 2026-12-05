// ChatModel on the Claude gateway (the VPS's `claude-gateway`, a Claude subscription), the PRIMARY rewrite model of
// CRM prod. A line-for-line port of CRM lib/claude-gateway.ts (client) and of the way lib/voice-spoken.ts:53-58
// (`byClaude`) calls it for the task `voice_spoken`:
//
//   POST {url}/v1/tasks      Bearer {task, input, model, sync: true} → the result (finished in < 25 s) or {id}
//   GET  {url}/v1/tasks/{id} Bearer → {status: queued|running|done|error, output, error, model, ms}
//   then every 2 s until the deadline (CRM `runTask`, deadline 65 s for voice_spoken, 30 s per HTTP call).
//
// The gateway holds the prompt (tasks/voice_spoken/instructions.md, the same text as SPOKEN_SYSTEM): only the task
// name and its input are sent (`req.task`), never `system` / `user`. A request without a task is refused
// (not_configured): this model only runs gateway tasks. Errors → ChatModelError with the CRM's GatewayErrorCode as
// `code` (claude_disconnected, rate_limited, timeout, not_configured, unreachable, bad_answer, failed, busy) and the
// HTTP status when there is one. The token is only ever put in the Authorization header: never logged, never in a
// message.
import { ChatModelError, type ChatModel, type ChatRequest, type FetchLike } from "../ports";

/** CRM lib/claude-gateway.ts:15 `GatewayErrorCode`. */
export type GatewayErrorCode = "claude_disconnected" | "rate_limited" | "timeout" | "not_configured" | "unreachable" | "bad_answer" | "failed" | "busy";

export interface ClaudeGatewayOptions {
  /** CLAUDE_GATEWAY_URL */
  url: string | undefined;
  /** CLAUDE_GATEWAY_TOKEN */
  token: string | undefined;
  fetch?: FetchLike;
  /** Timeout of one HTTP call. CRM lib/voice-spoken.ts:55 `gatewayFromEnv(30_000)`. */
  httpTimeoutMs?: number;
  /** Poll period while the task runs. CRM lib/claude-gateway.ts:99 `opts.pollMs ?? 2_000`. */
  pollMs?: number;
  /** Deadline of a task when the request gives no `timeoutMs`. CRM lib/claude-gateway.ts:98 `opts.deadlineMs ?? 80_000`. */
  deadlineMs?: number;
  /** For tests: the clock and the wait between polls. */
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

/** CRM: 30 s per HTTP call, 2 s polls, 80 s default deadline (voice_spoken passes 65 s: SPOKEN_PRIMARY.timeoutMs). */
export const GATEWAY_HTTP_TIMEOUT_MS = 30_000;
export const GATEWAY_POLL_MS = 2_000;
export const GATEWAY_DEFAULT_DEADLINE_MS = 80_000;

const KNOWN: GatewayErrorCode[] = ["claude_disconnected", "rate_limited", "timeout", "busy"];

/** CRM lib/claude-gateway.ts:36-39 `codeOf`. */
function codeOf(raw: unknown): GatewayErrorCode {
  const s = String(raw ?? "").toLowerCase();
  return (KNOWN.find((k) => s.includes(k)) as GatewayErrorCode | undefined) ?? "failed";
}

/** CRM `GatewayError` → the package's ChatModelError (message `code: detail`, as the CRM). */
const gatewayError = (code: GatewayErrorCode, detail?: string, status: number | null = null) =>
  new ChatModelError(detail ? `${code}: ${detail}` : code, status, code);

type GatewayResult = { done: true; output: unknown; model?: string; ms?: number } | { done: false; id: string };

/** CRM lib/claude-gateway.ts:41-59 `call`. (The CRM also passes `cache: "no-store"`, a Next.js fetch-cache option
 *  that plain fetch does not need: left out.) */
async function call(o: ClaudeGatewayOptions, path: string, init: RequestInit): Promise<Record<string, unknown>> {
  if (!o.url || !o.token) throw gatewayError("not_configured");
  const f = o.fetch ?? fetch;
  let res: Response;
  try {
    res = await f(`${o.url.replace(/\/+$/, "")}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${o.token}`, "Content-Type": "application/json", ...((init.headers as Record<string, string>) ?? {}) },
      signal: AbortSignal.timeout(o.httpTimeoutMs ?? GATEWAY_HTTP_TIMEOUT_MS),
    });
  } catch (e) {
    throw gatewayError((e as Error).name === "TimeoutError" ? "timeout" : "unreachable", (e as Error).message);
  }
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!data || typeof data !== "object") throw gatewayError(res.status === 429 ? "rate_limited" : "bad_answer", `HTTP ${res.status}`, res.status);
  if (!res.ok || data.status === "error" || (data.error && !("output" in data) && !("id" in data))) {
    throw gatewayError(res.status === 429 ? "rate_limited" : codeOf(data.error ?? data.status), String(data.error ?? `HTTP ${res.status}`), res.status);
  }
  return data;
}

/** CRM lib/claude-gateway.ts:61-67 `asResult`. */
function asResult(data: Record<string, unknown>): GatewayResult {
  if (data.status === "done" || ("output" in data && data.status !== "queued" && data.status !== "running")) {
    return { done: true, output: data.output, model: typeof data.model === "string" ? data.model : undefined, ms: typeof data.ms === "number" ? data.ms : undefined };
  }
  if (typeof data.id === "string" && data.id) return { done: false, id: data.id };
  throw gatewayError("bad_answer", "neither output nor id");
}

/** CRM lib/claude-gateway.ts:70-73 `startTask` (always `sync: true`). */
async function startTask(o: ClaudeGatewayOptions, task: string, input: unknown, model: "opus" | "sonnet"): Promise<GatewayResult> {
  return asResult(await call(o, "/v1/tasks", { method: "POST", body: JSON.stringify({ task, input, model, sync: true }) }));
}

/** CRM lib/claude-gateway.ts:76-81 `pollTask`. */
async function pollTask(o: ClaudeGatewayOptions, id: string): Promise<GatewayResult> {
  if (!/^[\w-]{1,128}$/.test(id)) throw gatewayError("bad_answer", "bad id");
  const data = await call(o, `/v1/tasks/${encodeURIComponent(id)}`, { method: "GET" });
  if (data.status === "queued" || data.status === "running") return { done: false, id };
  return asResult(data);
}

/** CRM lib/claude-gateway.ts:89-106 `runTask`: synchronous POST, then a poll every 2 s until the deadline. */
export async function runGatewayTask(o: ClaudeGatewayOptions, task: string, input: unknown, model: "opus" | "sonnet", deadlineMs?: number): Promise<{ output: unknown; model?: string; ms?: number }> {
  const now = o.now ?? Date.now;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const until = now() + (deadlineMs ?? o.deadlineMs ?? GATEWAY_DEFAULT_DEADLINE_MS);
  const every = o.pollMs ?? GATEWAY_POLL_MS;
  let r = await startTask(o, task, input, model);
  while (!r.done) {
    if (now() + every > until) throw gatewayError("timeout", "still running at the deadline");
    await sleep(every);
    r = await pollTask(o, r.id);
  }
  return { output: r.output, model: r.model, ms: r.ms };
}

/** CRM lib/claude-gateway.ts:114-128 `outputObject`: the gateway may return an object or text that holds one. */
export function outputObject(output: unknown): Record<string, unknown> {
  if (output && typeof output === "object" && !Array.isArray(output)) return output as Record<string, unknown>;
  const s = String(output ?? "");
  const a = s.indexOf("{");
  const b = s.lastIndexOf("}");
  if (a < 0 || b <= a) throw gatewayError("bad_answer", "no JSON object in the output");
  try {
    const v = JSON.parse(s.slice(a, b + 1));
    if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    /* below */
  }
  throw gatewayError("bad_answer", "output is not a JSON object");
}

/** A ChatModel that runs `req.task` on the gateway; `req.timeoutMs` = the task deadline (65 s for voice_spoken).
 *  Returns the output object as JSON text (the caller parses it, as for any ChatModel). */
export function claudeGatewayChat(o: ClaudeGatewayOptions): ChatModel {
  return {
    name: "claude-gateway",
    async complete(req: ChatRequest): Promise<string> {
      if (!req.task) throw new ChatModelError("The Claude gateway only runs named tasks (no task in the request).", null, "not_configured");
      const { output } = await runGatewayTask(o, req.task.name, req.task.input, req.task.model ?? "sonnet", req.timeoutMs);
      return JSON.stringify(outputObject(output));
    },
  };
}

/** The gateway from the environment (CLAUDE_GATEWAY_URL / CLAUDE_GATEWAY_TOKEN), or null when either is missing. */
export function claudeGatewayFromEnv(env: Record<string, string | undefined>, fetchImpl?: FetchLike): ChatModel | null {
  const url = env.CLAUDE_GATEWAY_URL?.trim(), token = env.CLAUDE_GATEWAY_TOKEN?.trim();
  return url && token ? claudeGatewayChat({ url, token, fetch: fetchImpl, httpTimeoutMs: GATEWAY_HTTP_TIMEOUT_MS }) : null;
}

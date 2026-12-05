// Reference ChatModel: any OpenAI-compatible chat completions endpoint (OpenRouter, a local server, …).
// Same request shape as the original: strict json_schema output when a schema is given, max_tokens always capped,
// text or input_audio parts in the user message.
import { ChatModelError, type ChatModel, type ChatRequest, type FetchLike } from "../ports";

export interface OpenAiCompatibleOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  fetch?: FetchLike;
  /** Extra headers (e.g. an app name for your provider). */
  headers?: Record<string, string>;
}

export function openAiCompatibleChat(opts: OpenAiCompatibleOptions): ChatModel {
  const f = opts.fetch ?? fetch;
  const base = opts.baseUrl.replace(/\/+$/, "");
  return {
    name: `openai-compatible ${opts.model}`,
    async complete(req: ChatRequest): Promise<string> {
      if (!opts.apiKey) throw new ChatModelError("No API key configured for the text model.", null, "not_configured");
      const body: Record<string, unknown> = {
        model: req.model ?? opts.model,
        ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
        max_tokens: req.maxTokens ?? 1500,
        messages: [
          { role: "system", content: req.system },
          { role: "user", content: req.user },
        ],
      };
      if (req.schema) body.response_format = { type: "json_schema", json_schema: { name: req.schema.name, strict: true, schema: req.schema.schema } };
      let res: Response;
      try {
        res = await f(`${base}/chat/completions`, {
          method: "POST",
          headers: { Authorization: `Bearer ${opts.apiKey}`, "Content-Type": "application/json", ...(opts.headers ?? {}) },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(req.timeoutMs ?? 60_000),
        });
      } catch (e) {
        const timeout = (e as Error).name === "TimeoutError";
        throw new ChatModelError(timeout ? "The text model did not answer in time." : `The text model is unreachable: ${(e as Error).message}`, null, timeout ? "timeout" : "unreachable");
      }
      const j = (await res.json().catch(() => null)) as
        | { choices?: { message?: { content?: string } }[]; error?: { message?: string } }
        | null;
      if (!res.ok || !j?.choices?.length) {
        throw new ChatModelError(`HTTP ${res.status}${j?.error?.message ? ` ${j.error.message}` : ""}`, res.status, res.status === 429 ? "rate_limited" : "failed");
      }
      return j.choices[0].message?.content ?? "";
    },
  };
}

/** The first "{" to the last "}" of a model answer, parsed (text around it is tolerated). null if unreadable. */
export function parseJsonAnswer<T>(raw: string): T | null {
  const start = raw.indexOf("{"), end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}

// The three small interfaces the engine depends on. Everything else is plain logic.
//   • FileStore  — JSON documents and binary files (reference: src/store/fs-store.ts, local disk).
//   • FetchLike  — the HTTP client (reference: the global fetch). Tests inject a fake one: no network.
//   • ChatModel  — a text (or audio-in) model that answers a prompt (reference: src/llm/openai-compatible.ts).
// A rewriter, a transcriber and a classifier are built on ChatModel (src/spoken, src/notes).

export interface FileStore {
  /** A JSON document, or null when it does not exist. `strict`: a read failure throws (never taken as "empty"). */
  getJson<T>(key: string, opts?: { strict?: boolean }): Promise<T | null>;
  putJson(key: string, value: unknown): Promise<void>;
  /** Writes only if the key does not exist yet. Returns false when it already existed. */
  createJson(key: string, value: unknown): Promise<boolean>;
  /**
   * Atomic read-modify-write of one document. `fn` receives the current value (null if absent) and returns the
   * next value, or undefined to write nothing. A read failure throws: an outage is never "empty".
   */
  updateJson<T>(key: string, fn: (cur: T | null) => T | undefined): Promise<T | null>;
  putBytes(key: string, data: Uint8Array | ArrayBuffer, contentType?: string): Promise<void>;
  getBytes(key: string): Promise<Uint8Array | null>;
  delete(key: string): Promise<void>;
  /** Where a stored file can be read from (a local path, or a URL in your implementation). */
  locate(key: string): string;
}

/** The HTTP client: the same signature as the global fetch. */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface ChatRequest {
  system: string;
  /** Plain text, or parts (text + input audio) for a model that listens. */
  user: string | ChatPart[];
  /** JSON schema of the answer (strict json_schema output). */
  schema?: { name: string; schema: Record<string, unknown> };
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  /** Model override for this call. */
  model?: string;
  /** The same request as a named task (e.g. the Claude gateway task `voice_spoken` and its input). A model that runs
   *  tasks (src/llm/claude-gateway.ts) sends this instead of `system` / `user`; the others ignore it. */
  task?: { name: string; input: unknown; model?: "opus" | "sonnet" };
}
export type ChatPart = { type: "text"; text: string } | { type: "input_audio"; input_audio: { data: string; format: "wav" | "mp3" } };

/** Error raised by a ChatModel. `status` = HTTP status when there is one. */
export class ChatModelError extends Error {
  status: number | null;
  code: string | null;
  constructor(message: string, status: number | null = null, code: string | null = null) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface ChatModel {
  /** Raw text of the answer (the caller parses the JSON). */
  complete(req: ChatRequest): Promise<string>;
  /** Name for logs and metadata (e.g. "openai-compatible google/gemini-3.8-flash"). */
  readonly name: string;
}

export interface Clock {
  now(): Date;
}
export const systemClock: Clock = { now: () => new Date() };

/** Short random id, same shape as the original (base36 time + random). */
export function newId(prefix = ""): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

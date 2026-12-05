// Wiring: builds every service from environment variables (names in .env.example), or from injected parts.
import type { ChatModel, FetchLike, FileStore } from "./ports";
import { FsStore } from "./store/fs-store";
import { ElevenLabs } from "./elevenlabs/client";
import { VoiceService } from "./voices/service";
import { FfmpegMixer, type AudioMixer } from "./effects/mixer";
import { openAiCompatibleChat } from "./llm/openai-compatible";
import { claudeGatewayFromEnv } from "./llm/claude-gateway";
import { PhraseLibrary } from "./library/library";
import { menuCollectionConfig } from "./voices/ownership";
import type { EngineDeps } from "./pipeline/say";

export interface VoiceEngine extends EngineDeps {
  library: PhraseLibrary;
  transcriber: ChatModel | null;
  classifier: ChatModel | null;
}

/** Models of the reference setup. "" = no default: the id must be chosen at your provider (SPOKEN_MODEL_PRIMARY).
 *  The Gemini ids are the ones used, word for word, by the original setup (OpenRouter ids). */
export const DEFAULT_MODELS = {
  spokenPrimary: "",
  spokenBackup: "google/gemini-3.8-flash",
  voiceNote: "google/gemini-3.8-flash",
  category: "google/gemini-3.8-flash",
} as const;

/** Raised when a real rewrite is asked without SPOKEN_MODEL_PRIMARY. */
export const PRIMARY_MODEL_MISSING = "No primary rewrite model. The reference setup uses Claude first (the Claude gateway, task voice_spoken), then a fast Gemini model as backup: set CLAUDE_GATEWAY_URL + CLAUDE_GATEWAY_TOKEN, or SPOKEN_MODEL_PRIMARY to the id of the latest Claude Sonnet model at your OpenAI-compatible provider.";

export function createVoiceEngine(opts: { env?: Record<string, string | undefined>; fetch?: FetchLike; store?: FileStore; mixer?: AudioMixer | null } = {}): VoiceEngine {
  const env = opts.env ?? process.env;
  const f = opts.fetch ?? ((i, init) => fetch(i, init));
  const store = opts.store ?? new FsStore(env.VOICE_STORE_DIR || "./data/store");
  const eleven = new ElevenLabs({ apiKey: env.ELEVENLABS_API_KEY ?? "", fetch: f, store, collection: menuCollectionConfig(env), baseUrl: env.ELEVENLABS_BASE_URL || undefined });
  const llm = (model: string | undefined, fallback: string): ChatModel | null =>
    env.LLM_API_KEY || opts.fetch ? openAiCompatibleChat({ baseUrl: env.LLM_BASE_URL || "https://openrouter.ai/api/v1", apiKey: env.LLM_API_KEY ?? "", model: model || fallback, fetch: f }) : null;
  const voices = new VoiceService({ store, eleven });
  // Primary rewrite model, as CRM prod (lib/voice-spoken.ts `byClaude`): the Claude gateway when CLAUDE_GATEWAY_URL +
  // CLAUDE_GATEWAY_TOKEN are set (SPOKEN_MODEL_PRIMARY is then not needed); else an OpenAI-compatible model named by
  // SPOKEN_MODEL_PRIMARY. The backup (Gemini Flash, OpenAI-compatible) is the same in both cases.
  const gateway = claudeGatewayFromEnv(env, opts.fetch ? f : undefined);
  const primaryId = env.SPOKEN_MODEL_PRIMARY?.trim();
  const primary = gateway ?? (primaryId ? llm(primaryId, DEFAULT_MODELS.spokenPrimary) : null);
  const deps: EngineDeps = {
    store, eleven, voices,
    mixer: opts.mixer === undefined ? new FfmpegMixer() : opts.mixer,
    rewriter: {
      primary,
      backup: llm(env.SPOKEN_MODEL_BACKUP, DEFAULT_MODELS.spokenBackup),
      // No primary chosen: a real rewrite fails cleanly instead of silently running on the backup only.
      ...(gateway || primaryId ? {} : { configError: PRIMARY_MODEL_MISSING }),
    },
  };
  return {
    ...deps,
    library: new PhraseLibrary(deps),
    transcriber: llm(env.VOICE_NOTE_MODEL, DEFAULT_MODELS.voiceNote),
    classifier: llm(env.CATEGORY_MODEL, DEFAULT_MODELS.category),
  };
}

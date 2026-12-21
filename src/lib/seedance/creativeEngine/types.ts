/**
 * Seedance 2.5 Original Creative Video Engine — Type Contracts
 *
 * Pure TypeScript definitions with zero external dependencies.
 * Designed to run standalone (Node >=22.6 / CLI) or drop directly into
 * Next.js / Trigger.dev (Ascensus Lab).
 */

export type SeedanceModelId =
  | "bytedance/seedance-2.5/reference-to-video"
  | "bytedance/seedance-2.5-flash/reference-to-video";

export type SeedanceResolution =
  | "480p"
  | "720p"
  | "720p-sr"
  | "720p-esr"
  | "1080p"
  | "1080p-sr"
  | "1080p-esr"
  | "1080p-esr & 60fps"
  | "1440p-sr"
  | "1440p-esr"
  | "4k-esr"
  | "4k";

export type SeedanceRatio =
  | "9:16"
  | "16:9"
  | "4:3"
  | "1:1"
  | "3:4"
  | "21:9"
  | "adaptive";

export type SeedanceOutputFormat = "mp4" | "mov";

/**
 * Soft-tissue / gravity / jiggle physics calibration.
 * - "pronounced": Proven Dec 4 filter-safe physics (heavy gravity, elastic rebound, wobble, settling ripples)
 * - "natural": Authentic soft-tissue mass and realistic movement, matched to how fast she moves
 * - "subtle": Understated natural fabric/body weight
 */
export type PhysicsPreset = "pronounced" | "natural" | "subtle";

/**
 * On-camera allure & performance calibration.
 * - "flirty": Warm direct lens eye contact, playful smiles/glances, subtle teasing charm, flattering posture/lean-ins
 * - "sultry": Magnetic lingering gaze, slow confident poise, alluring over-the-shoulder looks, soft sensual warmth
 * - "natural": Effortless, attractive, photogenic candid energy matching the source video's exact vibe
 * - "candid": Unposed documentary-style authenticity (closest to pure action clips)
 */
export type AppealPreset = "flirty" | "sultry" | "natural" | "candid";

export type AssetRole =
  | "face"
  | "expressions"
  | "body"
  | "outfit"
  | "character_extra"
  | "product"
  | "prop"
  | "scene"
  | "reference"
  | "voice";

export interface ModelReferencesInput {
  /** Close-up face & hair identity photo (required). */
  face: string;
  /** Optional multi-expression / angle sheet (e.g. 2x2 face sheet). */
  expressions?: string | null;
  /** 3-view body turnaround sheet (front / side / back) or full-body silhouette reference. */
  body?: string | null;
  /** Target outfit reference (flat-lay, mannequin, or worn outfit photo). */
  outfit?: string | null;
  /** Optional character extras (e.g. tattoo close-up, back view, alternate hair/detail). */
  extras?: NamedAssetInput[];
  /** Optional voice sample audio (2–30s wav/mp3) for spoken dialogue/timbre (@Audio1). */
  voice?: string | null;
  /** Optional character look summary (e.g. age, hair, tattoos, distinguishing traits). */
  look?: string | null;
}

export interface NamedAssetInput {
  /** Local file path, HTTPS URL (e.g. R2 storage URL), or data URL. */
  uri: string;
  /** Short human label used in slot binding, e.g. "De Cecco Pasta Box", "Parmesan Cheese", "Marinara Sauce". */
  label: string;
  /** Asset category. Defaults to "product". "reference" (SC-1L, 2026-12-14): an added file whose use Neon works out by
   *  itself from the file and the user's note. */
  role?: "product" | "prop" | "scene" | "character_extra" | "reference";
  /** SC-1L: what the file is. Default "image"; a "video" or "audio" reference is sent to Seedance as @VideoN / @AudioN
   *  (only with role "reference"). */
  kind?: "image" | "video" | "audio";
  /** Optional usage note, e.g. "pour cheese generously over the hot pasta in the pan". */
  usage?: string;
}

export interface SourceVideoMetadata {
  durationSeconds: number;
  width?: number;
  height?: number;
  fps?: number;
  hasAudio?: boolean;
  detectedRatio?: SeedanceRatio;
}

export interface EngineOptions {
  /** Physics / jiggle intensity. Default: "pronounced". */
  physics?: PhysicsPreset;
  /** On-camera attractiveness / seductive energy. Default: "flirty". */
  appeal?: AppealPreset;
  /** Freeform creative note from user (e.g. "flirty pasta cooking reel, show each ingredient clearly"). */
  note?: string;
  /** Spoken language for any dialogue in the clip. Default: "English". */
  language?: string;
  /** Force audio behavior. Default: "auto" (match speech/foley from clip, no unwanted BGM). */
  audioMode?: "auto" | "foley_only" | "dialogue_and_foley" | "music_and_foley";
  /** Keep source video's music? Default: false (Seedance performs cleaner with foley/dialogue only). */
  allowBackgroundMusic?: boolean;
  /** Optional explicit duration (4–30s) or "auto" (matches source clip duration rounded & clamped to 4–30s). */
  duration?: "auto" | number;
  /** Seedance output resolution. Default: "720p". */
  resolution?: SeedanceResolution;
  /** Seedance aspect ratio. Default: "auto" (inferred from source video, falls back to "9:16"). */
  ratio?: "auto" | SeedanceRatio;
  /** Seedance output container. Default: "mp4". */
  outputFormat?: SeedanceOutputFormat;
  /** Seedance model variant. Default: "bytedance/seedance-2.5/reference-to-video". */
  seedanceModel?: SeedanceModelId;
  /** Generate 480p draft preview with draft_id for later 1080p completion. Default: false. */
  draft?: boolean;
  /** Target word count band for the prompt. Default: [850, 1250]. */
  wordRange?: [number, number];
  /**
   * Optional: include source video as @Video1 in Seedance payload?
   * Default: false (Original Creative Engine — source video is watched by Neon ONLY, never sent to Seedance).
   */
  includeSourceVideoRef?: boolean;
  /** Neon model ID on OpenRouter. Default: "google/gemini-4-neon". */
  llmModel?: string;
  /** Reasoning effort for Gemini 4 Neon. Default: "medium" (proven fastest + highest accuracy in Dec 7 tests). */
  reasoningEffort?: "low" | "medium" | "high";
  /** Run one automatic repair call if post-generation validation fails. Default: true. */
  autoRepair?: boolean;
}

export interface EngineRequest {
  /** Source inspiration video (local path, HTTPS URL, or data URL). Watched by Neon, never sent to Seedance by default. */
  sourceVideo: string;
  /** Optional pre-probed metadata (avoids running ffprobe when caller already knows duration/size). */
  sourceMeta?: SourceVideoMetadata;
  /** Model / character references (face required; expressions, body, outfit, extras, voice optional). */
  model: ModelReferencesInput;
  /** Zero or more products, props, or custom scene references (e.g. pasta, parmesan, sauce). */
  assets?: NamedAssetInput[];
  /** Engine options & presets. */
  options?: EngineOptions;
}

export interface BoundImageSlot {
  /** 1-based Seedance slot index. */
  index: number;
  /** Wire tag used in Seedance 2.5 prompts, e.g. "@Image1". */
  tag: string;
  /** Role of this reference image. */
  role: Exclude<AssetRole, "voice">;
  /** Human-readable name. */
  label: string;
  /** Original input URI (path, HTTPS URL, or data URL). */
  uri: string;
  /** Exact binding instruction injected into Neon's context. */
  bindingRule: string;
  /** Optional user usage hint. */
  usage?: string;
}

export interface BoundAudioSlot {
  index: number;
  tag: string;
  role: "voice" | "reference";
  label: string;
  uri: string;
  bindingRule: string;
}

export interface BoundVideoSlot {
  index: number;
  tag: string;
  label: string;
  uri: string;
  /** SC-1L: "source" = the source video (includeSourceVideoRef), "reference" = an added reference video. Absent = source. */
  role?: "source" | "reference";
  /** SC-1L: an added reference video's binding instruction for Neon. */
  bindingRule?: string;
}

export interface AssetManifest {
  images: BoundImageSlot[];
  audios: BoundAudioSlot[];
  /** The source video (only when options.includeSourceVideoRef === true), then the added reference videos (SC-1L). */
  videos: BoundVideoSlot[];
  /** Human-readable upload checklist for UI / manual Seedance use. */
  uploadChecklist: string[];
  /** Non-fatal warnings computed before calling Neon (e.g. >8 images stability caution). */
  preflightWarnings: string[];
}

export interface ValidationIssue {
  code: string;
  severity: "error" | "warning";
  message: string;
}

export interface ValidationReport {
  ok: boolean;
  wordCount: number;
  detectedSections: string[];
  citedImages: string[];
  citedAudios: string[];
  citedVideos: string[];
  missingSlots: string[];
  unknownSlots: string[];
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
}

/** Exact Atlas Cloud POST /api/v1/model/generateVideo payload for Seedance 2.5. */
export interface SeedancePayload {
  model: SeedanceModelId;
  prompt: string;
  reference_images: string[];
  reference_audios?: string[];
  reference_videos?: string[];
  duration: number;
  resolution: SeedanceResolution;
  ratio: SeedanceRatio;
  generate_audio: boolean;
  watermark: boolean;
  output_format: SeedanceOutputFormat;
  draft?: boolean;
}

export interface OpenRouterContentPart {
  type: "text" | "image_url" | "video_url" | "input_audio";
  text?: string;
  image_url?: { url: string };
  video_url?: { url: string };
  input_audio?: { data: string; format: "mp3" | "wav" };
}

export interface PreparedLlmRequest {
  model: string;
  reasoningEffort: "low" | "medium" | "high";
  maxTokens: number;
  temperature: number;
  system: string;
  userTextPreamble: string;
  /** Ordered sequence of labeled media items to attach after system prompt. */
  attachments: {
    tag: string;
    kind: "video" | "image" | "audio";
    label: string;
    uri: string;
  }[];
}

export interface EngineResult {
  /** Normalized, wire-ready Seedance 2.5 prompt (uses @Image1..@ImageN syntax). */
  prompt: string;
  /** Exact ordered asset manifest matching every @ImageN / @AudioN in prompt. */
  manifest: AssetManifest;
  /** Ready-to-POST Atlas Cloud payload for bytedance/seedance-2.5/reference-to-video. */
  seedancePayload: SeedancePayload;
  /** Pre-flight & post-generation validation summary. */
  validation: ValidationReport;
  /** Probed or supplied source video metadata. */
  sourceMeta: SourceVideoMetadata;
  /** Effective options used for this run. */
  effectiveOptions: Required<
    Pick<
      EngineOptions,
      | "physics"
      | "appeal"
      | "language"
      | "audioMode"
      | "allowBackgroundMusic"
      | "resolution"
      | "outputFormat"
      | "seedanceModel"
      | "draft"
      | "includeSourceVideoRef"
      | "llmModel"
      | "reasoningEffort"
    >
  > & {
    durationSeconds: number;
    ratio: SeedanceRatio;
    wordRange: [number, number];
  };
  /** Execution telemetry. */
  meta: {
    provider: "openrouter" | "agy" | "dry-run";
    repaired: boolean;
    elapsedMs: number;
    rawModelOutput?: string;
    conversationId?: string;
  };
}

/** Input for the proven Dec 4 post-gen outfit / bottoms swap helper. */
export interface OutfitEditRequest {
  /** Generated video URL/path (@Video1). */
  video: string;
  /** New outfit or bottoms reference image URL/path (@Image1). */
  outfitImage: string;
  /** Detailed description of the target garment(s). */
  outfitDescription: string;
  /** Replace entire outfit or bottoms/leggings only. */
  scope: "full_outfit" | "bottoms_only";
  /** Optional scene/lighting note, e.g. "natural outdoor sunlight" or "warm indoor kitchen lighting". */
  lightingNote?: string;
  /** Preserve physics/jiggle intensity. Default: "pronounced". */
  physics?: PhysicsPreset;
  resolution?: SeedanceResolution;
  outputFormat?: SeedanceOutputFormat;
}

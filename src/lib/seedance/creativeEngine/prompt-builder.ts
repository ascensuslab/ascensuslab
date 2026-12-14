/**
 * Seedance 2.5 Original Creative Video Engine — Prompt Builder
 *
 * Synthesizes:
 *   1. The proven Dec 4 Seedance 2.5 4-section master prompt DNA
 *      (portrait-level face lock, tailor-level outfit lock, studio/turnaround/bikini anti-bleed,
 *       exhaustive setting/lighting, filter-safe kinetic jiggle/gravity vocabulary, raw iPhone realism)
 *   2. Framing-aware soft-tissue physics (bust/upper-body in waist-up/cooking/talking clips +
 *      full multi-stage glute/hip/thigh gravity & jiggle in turns/walks/jumps/full-body clips)
 *   3. Seductive / attractive on-camera presence presets (flirty / sultry / natural / candid)
 *   4. Flexible dynamic multi-asset binding (0..N products, props, scene overrides, optional @Audio1 voice)
 *   5. Auto single-take vs multi-shot timeline structure (cooking reels, UGC, lifestyle, action)
 *   6. Proven Dec 4 post-gen outfit-edit helper (@Video1 + @Image1)
 */

import type {
  AppealPreset,
  AssetManifest,
  EngineOptions,
  EngineRequest,
  OutfitEditRequest,
  PhysicsPreset,
  PreparedLlmRequest,
  SeedancePayload,
  SourceVideoMetadata,
} from "./types";
import { inferSeedanceRatio, resolveDurationSeconds } from "./manifest";

export const DEFAULT_NEON_MODEL = "google/gemini-4-neon";

function physicsGuidance(preset: PhysicsPreset): string {
  switch (preset) {
    case "pronounced":
      return [
        "PHYSICS & SOFT-TISSUE DYNAMICS (PRONOUNCED — PROVEN FILTER-SAFE VOCABULARY):",
        "- Treat body weight, inertia, and gravity as first-class physical realism anchored to EVERY visible kinetic beat (steps, leans, reaches, laughs, whisking/stirring, turns, hops, drops, stops).",
        "- Automatically adapt physics to whichever body regions are visible in each shot:",
        "  • In waist-up / frontal / countertop / talking / cooking shots: emphasize realistic weight, soft-tissue mass, gentle downward gravity, natural rhythmic bounce, subtle sway, and elastic jiggle across her full bust and upper torso inside the fitted top whenever she leans over the counter, laughs, shakes/pours ingredients, whisks, gestures, or steps toward camera.",
        "  • In full-body / side-profile / rear-three-quarter / walking / turning / jumping / landing shots: deliver the complete multi-stage lower-body physics sequence—heavy downward gravitational momentum, upward lift lag, rearward compression on deceleration, pronounced elastic jiggle and bounce, deep downward drop followed by elastic upward rebound, secondary side-to-side wobble, and lingering quiver and soft settling ripples traveling visibly across her tightly wrapped glutes, wide hips, and full upper thighs for a full beat even after her feet stop moving.",
        "- Strictly use concrete, physical, filter-safe wording (glutes, bust, hips, upper thighs, soft-tissue mass, gravitational pull, inertia, compression, elastic jiggle, bounce, upward rebound, lateral wobble, settling ripples, quiver). NEVER use crude or explicit slang that triggers moderation filters.",
      ].join("\n");
    case "natural":
      return [
        "PHYSICS & SOFT-TISSUE DYNAMICS (NATURAL):",
        "- Anchor realistic physical weight, gravity, and subtle soft-tissue inertia to every kinetic beat—natural gentle bounce and sway across her bust, hips, thighs, and glutes calibrated realistically to the actual movement speed of the clip, using strictly filter-safe physical terminology.",
      ].join("\n");
    case "subtle":
      return [
        "PHYSICS & SOFT-TISSUE DYNAMICS (SUBTLE):",
        "- Keep physical body weight, fabric stretch, and natural soft-tissue motion understated and grounded in everyday live-action physics, with crisp clothing tension and realistic hair movement.",
      ].join("\n");
  }
}

function appealGuidance(preset: AppealPreset): string {
  switch (preset) {
    case "flirty":
      return [
        "ON-CAMERA APPEAL & PERFORMANCE (FLIRTY / ATTRACTIVE):",
        "- Direct her presence to feel effortlessly captivating, warm, playful, and naturally magnetic on camera—like a real creator who knows she looks great and enjoys teasing the viewer.",
        "- Wherever the source video allows eye contact or facial visibility, specify vivid micro-expressions: sparkling direct eye contact with the lens, warm confident smiles, playful knowing smirks, subtle lip-bites or softly parted lips, charming raised-brow glances, alluring over-the-shoulder peeks when turning, natural flattering posture and slight lean-ins toward the counter or camera, and fluid feminine hand/hair touches.",
        "- Keep it 100% candid, tasteful, and filter-safe—never robotic, stiff, or overly posed.",
      ].join("\n");
    case "sultry":
      return [
        "ON-CAMERA APPEAL & PERFORMANCE (SULTRY / MAGNETIC):",
        "- Direct her presence with unhurried, confident, magnetic allure: lingering direct gaze into the lens, soft relaxed half-smiles, poised chin tilts, slow graceful head turns and over-the-shoulder looks, soft glowing skin highlights, and deliberate unhurried body language that emphasizes her hourglass silhouette naturally and tastefully (100% filter-safe).",
      ].join("\n");
    case "natural":
      return [
        "ON-CAMERA APPEAL & PERFORMANCE (NATURAL ATTRACTIVE):",
        "- Direct her as naturally photogenic, charismatic, and lively—matching the exact emotional tone and facial expressions of the source video with authentic eye contact, genuine smiles, and relaxed effortless confidence.",
      ].join("\n");
    case "candid":
      return [
        "ON-CAMERA APPEAL & PERFORMANCE (CANDID / ACTION-FIRST):",
        "- Keep her demeanor unposed, spontaneous, and focused on the physical action (matching the source video's raw candid energy without forcing extra camera posing).",
      ].join("\n");
  }
}

/**
 * Builds the master system prompt for Gemini 4 Neon.
 */
export function buildCreativeEngineSystemPrompt(params: {
  manifest: AssetManifest;
  durationSeconds: number;
  ratio: string;
  physics: PhysicsPreset;
  appeal: AppealPreset;
  language: string;
  audioMode: "auto" | "foley_only" | "dialogue_and_foley" | "music_and_foley";
  allowBackgroundMusic: boolean;
  wordRange: [number, number];
  includeSourceVideoRef: boolean;
}): string {
  const {
    manifest,
    durationSeconds,
    ratio,
    physics,
    appeal,
    language,
    audioMode,
    allowBackgroundMusic,
    wordRange,
    includeSourceVideoRef,
  } = params;

  const hasProducts = manifest.images.some((i) => i.role === "product" || i.role === "prop");
  const hasSceneOverride = manifest.images.some((i) => i.role === "scene");
  // SC-1L: the voice is @Audio1's alone; added references (pictures, videos, audio) are Neon's to work out
  const hasVoice = manifest.audios.some((a) => a.role === "voice");
  const hasRefs = manifest.images.some((i) => i.role === "reference") || manifest.audios.some((a) => a.role === "reference") || manifest.videos.some((v) => v.role === "reference");
  const refVideoTags = manifest.videos.filter((v) => v.role === "reference").map((v) => v.tag);
  const refAudioTags = manifest.audios.filter((a) => a.role === "reference").map((a) => a.tag);
  const extraWireTags = [...(hasVoice ? ["@Audio1"] : []), ...refAudioTags, ...(includeSourceVideoRef ? ["@Video1"] : []), ...refVideoTags];
  // the tags every one of which must be cited (the source video, when it goes, was never in this list)
  const mustCite = [...(hasVoice ? ["@Audio1"] : []), ...refAudioTags, ...refVideoTags];

  const audioInstruction = (() => {
    if (audioMode === "foley_only") {
      return "Specify pure, richly detailed natural environmental foley audio matching every physical action and surface contact ONLY—explicitly state NO background music and NO subtitles.";
    }
    if (audioMode === "dialogue_and_foley") {
      return `Include natural environmental foley audio PLUS exact spoken dialogue in ${language} (enclosed in quotes, synchronized with natural lip-sync and micro-expressions${hasVoice ? ", explicitly citing @Audio1 as her voice timbre reference" : ""}). Explicitly state NO background music and NO subtitles.`;
    }
    if (audioMode === "music_and_foley") {
      return `Specify natural environmental foley audio plus matching background music vibe/tempo${hasVoice ? " and @Audio1 vocal timbre for any spoken lines" : ""}. Explicitly state NO on-screen subtitles or text overlays.`;
    }
    // auto
    const bgmRule = allowBackgroundMusic
      ? "Include subtle matching music only if the source video clearly relies on music/dancing; otherwise keep pure foley."
      : "Explicitly state NO background music (no BGM) and NO on-screen subtitles so Seedance 2.5 keeps audio crystal clean.";
    return `Inspect the source video's audio carefully. If the person speaks, include exact natural ${language} dialogue lines in quotes with crisp lip-sync timing${hasVoice ? " using @Audio1 strictly for her voice timbre and delivery" : ""}. Always specify detailed physical environmental foley (footsteps, sizzling, pouring, crinkling packaging, fabric rustle, room/outdoor ambience). ${bgmRule}`;
  })();

  const sourceVideoRule = includeSourceVideoRef
    ? "The downstream Seedance 2.5 call WILL also receive the source video as @Video1 for motion/camera reference — explicitly instruct Seedance to copy ONLY timing, blocking, and camera movement from @Video1 while 100% replacing the original person and outfit."
    : `CRITICAL: The downstream Seedance 2.5 model will NOT receive the source video — ONLY your text prompt plus the reference ${hasRefs && refVideoTags.length ? "images/videos/audio" : "images/audio"} listed below. Therefore your prompt must be 100% self-contained: transcribe every camera move, cut, prop, lighting detail, expression, and physical beat from the source video so Seedance recreates it as a completely original live-action video.`;

  return `You are an elite Seedance 2.5 prompt architect building production-ready, ultra-realistic live-action prompts for an Original Creative Video Engine.

${sourceVideoRule}

CORE MISSION:
Watch the attached SOURCE VIDEO carefully from the first frame to the last, and inspect EVERY attached reference image${hasVoice ? " and voice sample" : ""} in microscopic detail.
Then write ONE single, dense, vivid, production-ready Seedance 2.5 master prompt (target length: ${wordRange[0]}–${wordRange[1]} words; never summarize or rush later beats).

OUTPUT FORMAT RULES (STRICT):
- Output ONLY the finished Seedance 2.5 prompt text — ZERO preamble, ZERO explanations, ZERO asset-order recap, ZERO markdown code fences.
- Use exact Seedance 2.5 wire tags WITHOUT spaces: @Image1, @Image2, ...${extraWireTags.length ? `, ${extraWireTags.join(", ")}` : ""}.
- Every single reference slot listed in the ASSET MANIFEST MUST be cited at least once by its exact tag (@ImageN${mustCite.length ? ` / ${mustCite.join(" / ")}` : ""}). NEVER invent a tag that is not in the manifest.
- Target output duration: ${durationSeconds} seconds | Aspect ratio: ${ratio}.
- Match the source video's real structure:
  • If the source video is ONE continuous unbroken take, write a continuous single-take prompt with 3–5 exact chronological timestamped bullets (0.0s – X.Xs covering the entire ${durationSeconds}.0s with no gaps).
  • If the source video has MULTIPLE CUTS (e.g. a cooking montage, recipe reel, or multi-angle showcase), preserve the exact cut rhythm using numbered shots with timestamps: "• Shot 1 [0.0s – X.Xs] (Shot Size & Framing): ...", "• Shot 2 [X.Xs – Y.Ys] (Cut to ...): ..." covering 0.0s to ${durationSeconds}.0s cleanly.
  • Match the source video's real playback speed: if slow-motion, explicitly state smooth slow motion (e.g. ~0.5x speed); if real-time, explicitly state natural real-time speed.

FOLLOW THIS EXACT 4-SECTION BLUEPRINT (use these exact section headers in ALL CAPS):

1. REFERENCE LOCK, SUBJECT & ASSET BINDINGS:
   - Open with exact video format, aspect ratio (${ratio}), duration (${durationSeconds} seconds), playback speed (real-time or slow motion), and continuity style (single unbroken take OR multi-shot reel with crisp cuts).
   - Fuse the woman's identity references into ONE single living real person inside the real physical scene. Explicitly instruct Seedance 2.5 to COMPLETELY IGNORE all white/studio backgrounds, any multi-panel turnaround grid/collage layout, any face-covering circle/mask on a body sheet, and any bikini/underwear shown on the body reference.
   - Transcribe the face reference with portrait-level precision: face shape, warm natural skin tone/pores/freckles/rosy blush, eye color/shape/lashes, brows, nose, plush lips, and exact hair color, texture, parting, and length (keep hair faithful to her face/body references so identity never drifts across cuts or turns).
   - Transcribe her body reference across every angle seen in the clip (front, close-up, side profile, rear three-quarter, inverted if applicable): exact curvy/hourglass proportions—full natural bust, narrow waist, wide curved hips, full thighs, and large, round, soft, heavy, prominent glutes.
   - If an outfit reference is provided, transcribe it with tailor-level precision: every garment piece, neckline/straps/sleeves/closures, exact fabric type/weight/stretch, seams/yokes, where it hugs skin-tight vs where hems drape/flare loosely, footwear/barefoot state matching the scene, and zero unwanted logos/text from the original video. (If no outfit reference is provided${hasRefs ? " and no added reference is an outfit for her" : ""}, describe an authentic flattering outfit suited to the scene and user note.)
${hasProducts ? `   - PRODUCT & PROP BINDINGS (CRITICAL): Explicitly bind EVERY attached product/prop slot (@ImageN) right here in one concise sentence per item—describing its exact packaging shape, label colors, typography/graphics, material finish, and physical contents while instructing Seedance to completely ignore its white/studio cutout background and render it at true real-world hand/countertop scale.` : ""}
${hasSceneOverride ? `   - SCENE OVERRIDE BINDING: Explicitly bind the scene reference (@ImageN) as the physical location replacing the source video's setting.` : ""}
${hasRefs ? `   - ADDED REFERENCE BINDINGS (CRITICAL): For EVERY slot marked REFERENCE in the manifest, work out from the file itself and the user's creative direction what it is and how it belongs in this video, as its manifest rule says, then bind it right here in one concise sentence by its exact tag. Cite it again inside the timeline wherever it appears, acts, or is heard.\n` : ""}${hasVoice ? `   - VOICE BINDING: Explicitly bind @Audio1 as her spoken vocal timbre and natural delivery reference without copying @Audio1's original words.` : ""}

2. SETTING, PROPS & LIGHTING:
   - Write one dense, vivid paragraph exhaustively mapping the real physical world ${hasSceneOverride ? "from the scene reference @ImageN (adapted cleanly to the camera moves of the source video)" : `observed in the source video${hasRefs ? " (or the place an added reference shows, when one replaces it)" : ""}`} from left to right and foreground to far background: architectural surfaces, countertops/furniture/appliances/walls/foliage, cookware or background objects, ground/floor texture, exact light source direction and color temperature (e.g. warm afternoon window daylight, overhead kitchen pendant light, bright cloudless backyard sun), and crisp natural shadows grounding both the woman and all products into the same real space.

3. TIMELINE, PERFORMANCE & SOFT-TISSUE PHYSICS:
   - Break the full 0.0s – ${durationSeconds}.0s timeline into chronological timestamped bullets (either continuous phases "• 0.0s – X.Xs (Phase Name): ..." OR multi-shot cuts "• Shot 1 [0.0s – X.Xs] (Framing — Beat): ...") with zero time gaps.
   - For EVERY beat/shot, weave together these synchronized layers in rich, flowing prose:
     (a) Exact physical action, body mechanics, hand choreography, and natural 5-finger interaction${hasProducts ? " — explicitly citing each product/prop by its exact @ImageN tag in the shots where she holds, presents, opens, pours, sprinkles, stirs, or tastes it, with realistic material/food physics (steam, cascading cheese, glossy pouring sauce, sizzling pan, crinkling packaging) and crisp legible packaging never warping or hallucinating" : ""}.
     (b) On-camera performance, gaze, expressions, and dialogue/lip-sync (if speaking).
     (c) Framing-aware soft-tissue weight, gravity, and elastic jiggle physics calibrated to every movement and visible body region.
     (d) Secondary motion: shifting light/highlights across stretched fabric creases, flowing hair strands, loose hems/steam/splashes, and moving shadows.

${appealGuidance(appeal)}

${physicsGuidance(physics)}

4. CAMERA, LENS, REALISM & AUDIO:
   - Write one dense closing paragraph specifying exact camera height, placement, framing progression (pans, push-ins, handheld tracking, or crisp editorial cuts matching the source video), natural handheld micro-shake (or clean tripod/countertop framing if stationary), authentic candid smartphone camera realism (natural wide mobile lens ~26mm, real auto-exposure, realistic highlight roll-off on real skin pores and fabric, subtle organic CMOS sensor grain, natural depth of field, zero studio glow, zero plastic AI skin, zero morphing, strict anatomical accuracy with 5 distinct fingers per hand and 5 toes per bare foot when visible, hyper-realistic gravity/inertia/soft-tissue physics).
   - AUDIO: ${audioInstruction}`;
}

/**
 * Builds the complete multimodal request structure (provider-agnostic) for Gemini 4 Neon.
 */
export function buildPreparedLlmRequest(
  req: EngineRequest,
  manifest: AssetManifest,
  sourceMeta: SourceVideoMetadata,
): {
  llmRequest: PreparedLlmRequest;
  durationSeconds: number;
  ratio: ReturnType<typeof inferSeedanceRatio>;
  physics: PhysicsPreset;
  appeal: AppealPreset;
  language: string;
  audioMode: "auto" | "foley_only" | "dialogue_and_foley" | "music_and_foley";
  allowBackgroundMusic: boolean;
  wordRange: [number, number];
  includeSourceVideoRef: boolean;
} {
  const opts: EngineOptions = req.options ?? {};
  const physics: PhysicsPreset = opts.physics ?? "pronounced";
  const appeal: AppealPreset = opts.appeal ?? "flirty";
  const language = (opts.language ?? "English").trim() || "English";
  const audioMode = opts.audioMode ?? "auto";
  const allowBackgroundMusic = opts.allowBackgroundMusic === true;
  const includeSourceVideoRef = opts.includeSourceVideoRef === true;
  const wordRange: [number, number] = opts.wordRange ?? [850, 1250];
  const durationSeconds = resolveDurationSeconds(opts.duration, sourceMeta);
  const ratio = opts.ratio && opts.ratio !== "auto" ? opts.ratio : inferSeedanceRatio(sourceMeta);
  const llmModel = (opts.llmModel ?? DEFAULT_NEON_MODEL).trim() || DEFAULT_NEON_MODEL;
  const reasoningEffort = opts.reasoningEffort ?? "medium";

  const system = buildCreativeEngineSystemPrompt({
    manifest,
    durationSeconds,
    ratio,
    physics,
    appeal,
    language,
    audioMode,
    allowBackgroundMusic,
    wordRange,
    includeSourceVideoRef,
  });

  const manifestLines = [
    "=== SOURCE VIDEO METADATA ===",
    `- Actual duration: ${sourceMeta.durationSeconds.toFixed(2)}s (target Seedance duration: ${durationSeconds}s)`,
    ...(sourceMeta.width && sourceMeta.height
      ? [`- Resolution: ${sourceMeta.width}x${sourceMeta.height} (target Seedance ratio: ${ratio})`]
      : [`- Target Seedance ratio: ${ratio}`]),
    ...(sourceMeta.fps ? [`- Frame rate: ${sourceMeta.fps} fps`] : []),
    ...(typeof sourceMeta.hasAudio === "boolean"
      ? [`- Source clip has audio track: ${sourceMeta.hasAudio ? "yes" : "no"}`]
      : []),
    "",
    "=== SEEDANCE 2.5 ASSET MANIFEST (USE THESE EXACT TAGS) ===",
    ...manifest.images.map(
      (im) => `- ${im.tag} [${im.role.toUpperCase()} — ${im.label}]: ${im.bindingRule}`,
    ),
    ...manifest.audios.map(
      (au) => `- ${au.tag} [${au.role === "voice" ? "VOICE" : "REFERENCE AUDIO"} — ${au.label}]: ${au.bindingRule}`,
    ),
    ...manifest.videos.map((vd) =>
      vd.role === "reference"
        ? `- ${vd.tag} [REFERENCE VIDEO — ${vd.label}]: ${vd.bindingRule ?? ""}`
        : `- ${vd.tag} [MOTION VIDEO — ${vd.label}]: Motion, camera, and timing proxy ONLY.`,
    ),
  ];

  if (req.model.look && req.model.look.trim()) {
    manifestLines.push("", "=== MODEL LOOK NOTES ===", req.model.look.trim());
  }

  if (opts.note && opts.note.trim()) {
    manifestLines.push("", "=== USER CREATIVE DIRECTION ===", opts.note.trim());
  }

  manifestLines.push(
    "",
    `Inspect the attached SOURCE VIDEO and every attached reference ${manifest.videos.some((v) => v.role === "reference") ? "image/video/audio" : "image/audio"} below, then output ONLY the finished 4-section Seedance 2.5 prompt.`,
  );

  const attachments: PreparedLlmRequest["attachments"] = [
    {
      tag: "SOURCE_VIDEO",
      kind: "video",
      label: includeSourceVideoRef
        ? "Source video (also sent to Seedance as @Video1)"
        : "Source inspiration video (for your eyes ONLY — NEVER sent to Seedance)",
      uri: req.sourceVideo,
    },
    ...manifest.images.map((im) => ({
      tag: im.tag,
      kind: "image" as const,
      label: `${im.role.toUpperCase()} — ${im.label}${im.usage ? ` (${im.usage})` : ""}`,
      uri: im.uri,
    })),
    ...manifest.audios.map((au) => ({
      tag: au.tag,
      kind: "audio" as const,
      label: `${au.role === "voice" ? "VOICE" : "REFERENCE AUDIO"} — ${au.label}`,
      uri: au.uri,
    })),
    // SC-1L: the added reference videos (the source video, when it also goes to Seedance, is attached above)
    ...manifest.videos
      .filter((vd) => vd.role === "reference")
      .map((vd) => ({
        tag: vd.tag,
        kind: "video" as const,
        label: `REFERENCE VIDEO — ${vd.label}`,
        uri: vd.uri,
      })),
  ];

  return {
    llmRequest: {
      model: llmModel,
      reasoningEffort,
      maxTokens: 8192,
      temperature: 0.45,
      system,
      userTextPreamble: manifestLines.join("\n"),
      attachments,
    },
    durationSeconds,
    ratio,
    physics,
    appeal,
    language,
    audioMode,
    allowBackgroundMusic,
    wordRange,
    includeSourceVideoRef,
  };
}

/**
 * Builds the ready-to-POST Atlas Cloud Seedance 2.5 payload.
 */
export function buildSeedancePayload(params: {
  prompt: string;
  manifest: AssetManifest;
  durationSeconds: number;
  ratio: ReturnType<typeof inferSeedanceRatio>;
  options?: EngineOptions;
}): SeedancePayload {
  const opts = params.options ?? {};
  const payload: SeedancePayload = {
    model: opts.seedanceModel ?? "bytedance/seedance-2.5/reference-to-video",
    prompt: params.prompt,
    reference_images: params.manifest.images.map((im) => im.uri),
    duration: params.durationSeconds,
    resolution: opts.resolution ?? "720p",
    ratio: params.ratio,
    generate_audio: true,
    watermark: false,
    output_format: opts.outputFormat ?? "mp4",
  };
  if (params.manifest.audios.length > 0) {
    payload.reference_audios = params.manifest.audios.map((au) => au.uri);
  }
  if (params.manifest.videos.length > 0) {
    payload.reference_videos = params.manifest.videos.map((vd) => vd.uri);
  }
  if (opts.draft === true) {
    payload.draft = true;
  }
  return payload;
}

/**
 * Proven Dec 4 post-generation Outfit / Bottoms Edit helper (@Video1 + @Image1).
 * Note: Per Atlas Cloud Seedance 2.5 spec, video-editing tasks require
 * duration = -1 and ratio = "adaptive".
 */
export function buildOutfitEditPayload(req: OutfitEditRequest): {
  prompt: string;
  seedancePayload: SeedancePayload;
} {
  const physics = req.physics ?? "pronounced";
  const lighting = req.lightingNote?.trim() || "natural lighting, fabric tension, and shadows matching the scene";
  const physicsClause =
    physics === "pronounced"
      ? "Preserve 100% of the exact gravity, soft-tissue weight, pronounced elastic jiggle, bounce, and landing/movement recoil and wobble from @Video1 identically, with tight fabric clinging closely to every curve and transferring the exact same natural momentum."
      : "Preserve 100% of the exact natural movement, gravity, fabric tension, and soft-tissue physics from @Video1 identically.";

  const prompt =
    req.scope === "bottoms_only"
      ? `Edit @Video1 to replace ONLY the woman's pants/bottoms with ${req.outfitDescription.trim()} from @Image1 (completely ignore the white studio background and any top shown in @Image1), keeping her exact top from @Video1 unchanged. Keep everything else in @Video1 100% identical—same woman, exact face, hair, skin tone, curvy body proportions, footwear/bare feet, exact movement speed and timing, camera framing and movement, background environment, lighting, shadows, and audio. Make the new bottoms hug her waist, hips, and glutes faithfully as shown in @Image1 while matching ${lighting}. ${physicsClause}`
      : `Edit @Video1 to replace ONLY the woman's outfit with ${req.outfitDescription.trim()} from @Image1 (completely ignore the white studio background of @Image1). Keep everything else from @Video1 100% identical—same woman, exact face, hair, skin tone, curvy body proportions, footwear/bare feet, exact movement speed and timing, camera framing and movement, background environment, lighting, shadows, and audio. Ensure the new outfit fits her silhouette accurately and matches ${lighting}. ${physicsClause}`;

  return {
    prompt,
    seedancePayload: {
      model: "bytedance/seedance-2.5/reference-to-video",
      prompt,
      reference_images: [req.outfitImage],
      reference_videos: [req.video],
      duration: -1,
      resolution: req.resolution ?? "720p",
      ratio: "adaptive",
      generate_audio: true,
      watermark: false,
      output_format: req.outputFormat ?? "mp4",
    },
  };
}

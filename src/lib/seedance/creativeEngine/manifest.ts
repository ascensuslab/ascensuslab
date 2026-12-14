/**
 * Deterministic Asset Slot Planner for Seedance 2.5
 *
 * Maps model references + dynamic product/prop/scene references into exact,
 * 1-indexed Seedance 2.5 slots (@Image1..@ImageN, @Audio1) BEFORE calling Neon.
 *
 * Slot order matches Ascensus Lab's Studio convention:
 *   1. Face (@Image1)
 *   2. Expressions (optional)
 *   3. Body turnaround (optional, strongly recommended)
 *   4. Outfit (optional)
 *   5. Character extras (0..N)
 *   6. Products & props (0..N, e.g. pasta, parmesan, sauce)
 *   7. Custom scene/location override (optional)
 *   8. Added references (SC-1L, 0..N): files whose use Neon works out by itself
 *   - Voice sample (@Audio1, optional), then added reference audios (@Audio2 …)
 *   - Source video (@Video1, only with includeSourceVideoRef), then added reference videos
 */

import type {
  AssetManifest,
  BoundAudioSlot,
  BoundImageSlot,
  BoundVideoSlot,
  EngineRequest,
  SeedanceRatio,
  SourceVideoMetadata,
} from "./types";

export const SEEDANCE_MAX_IMAGES = 30;
/** SC-1L: Seedance 2.5 takes up to 10 reference videos and 10 reference audios, each 2–30 s, 30 s in all per kind */
export const SEEDANCE_MAX_VIDEOS = 10;
export const SEEDANCE_MAX_AUDIOS = 10;
export const SEEDANCE_REF_MIN_S = 2;
export const SEEDANCE_REF_MAX_S = 30;
export const SEEDANCE_REF_TOTAL_S = 30;

/** SC-1L (the owner 2026-12-14: "neon is smart enough to know whats up … and we just have a note for neon"): an added
 *  reference — a file with no category; Neon works out what it is and how it belongs, guided by the user's note */
const REFERENCE_RULE = {
  image:
    "Added reference picture: inspect it and work out by yourself what it shows and how it belongs in this video, guided by the user's creative direction — another picture of the SAME woman (a detail of her to preserve), an outfit for her (then the ONLY source of her wardrobe, transcribed with tailor-level precision), a real product or object (reproduce its exact shape, packaging and label graphics, colors, material and contents at true real-world scale, in place of the same kind of object in the source video or added where it fits), or a place (the location replacing the source video's setting). Completely ignore any white/studio cutout background.",
  video:
    "Added reference video, sent to Seedance with this tag: watch it and work out by yourself what it is for, guided by the user's creative direction — a movement or dance to follow, a camera move, a place, an object, or more of the SAME woman. Bind exactly that and nothing else from it; never take another person's face, body or identity from it into the woman.",
  audio:
    "Added reference audio, sent to Seedance with this tag: listen and work out by yourself what it is, guided by the user's creative direction — her voice sample (her vocal timbre and delivery for any spoken lines, never its words unless the user asks), a music track (the video's music and beat; this overrides any no-music rule), or a sound effect — and bind it to exactly that.",
} as const;
export const SEEDANCE_STABLE_IMAGE_SOFT_CAP = 8;
export const SEEDANCE_MIN_DURATION_S = 4;
export const SEEDANCE_MAX_DURATION_S = 30;

function cleanLabel(raw: string, fallback: string): string {
  const s = String(raw ?? "").replace(/\s+/g, " ").trim();
  return s || fallback;
}

function assertNonEmptyUri(uri: string, fieldName: string): string {
  const s = String(uri ?? "").trim();
  if (!s) throw new Error(`Missing required asset URI for "${fieldName}".`);
  return s;
}

/**
 * Infers the nearest Seedance 2.5 supported aspect ratio from video dimensions.
 */
export function inferSeedanceRatio(meta?: SourceVideoMetadata): SeedanceRatio {
  if (meta?.detectedRatio) return meta.detectedRatio;
  if (!meta?.width || !meta?.height || meta.width <= 0 || meta.height <= 0) {
    return "9:16";
  }
  const r = meta.width / meta.height;
  const candidates: [SeedanceRatio, number][] = [
    ["9:16", 9 / 16],
    ["3:4", 3 / 4],
    ["1:1", 1],
    ["4:3", 4 / 3],
    ["16:9", 16 / 9],
    ["21:9", 21 / 9],
  ];
  let best: SeedanceRatio = "9:16";
  let bestDiff = Number.POSITIVE_INFINITY;
  for (const [ratio, val] of candidates) {
    const diff = Math.abs(r - val);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = ratio;
    }
  }
  return best;
}

/**
 * Resolves Seedance 2.5 integer duration (4..30s) from request options + source metadata.
 */
export function resolveDurationSeconds(
  requested: "auto" | number | undefined,
  meta?: SourceVideoMetadata,
): number {
  let raw: number;
  if (typeof requested === "number" && Number.isFinite(requested)) {
    raw = Math.round(requested);
  } else if (meta?.durationSeconds && Number.isFinite(meta.durationSeconds)) {
    raw = Math.round(meta.durationSeconds);
  } else {
    raw = 10;
  }
  return Math.min(Math.max(raw, SEEDANCE_MIN_DURATION_S), SEEDANCE_MAX_DURATION_S);
}

/**
 * Builds the exact ordered AssetManifest for both Gemini 4 Neon and Seedance 2.5.
 */
export function buildAssetManifest(req: EngineRequest): AssetManifest {
  if (!req?.model?.face) {
    throw new Error("EngineRequest.model.face is required.");
  }
  const images: BoundImageSlot[] = [];
  const audios: BoundAudioSlot[] = [];
  const videos: AssetManifest["videos"] = [];
  const preflightWarnings: string[] = [];

  const pushImage = (slot: Omit<BoundImageSlot, "index" | "tag">) => {
    const index = images.length + 1;
    images.push({
      ...slot,
      index,
      tag: `@Image${index}`,
    });
  };

  // 1. Face identity (always @Image1)
  pushImage({
    role: "face",
    label: "Model Face & Hair",
    uri: assertNonEmptyUri(req.model.face, "model.face"),
    bindingRule:
      "Primary facial identity & hair reference: exact face shape, skin tone/pores/freckles/flush, eye color/lashes, brows, nose, lips, and hair color/texture/parting/length. Ignore its studio background, outfit, and framing.",
  });

  // 2. Expressions sheet (optional)
  if (req.model.expressions && req.model.expressions.trim()) {
    pushImage({
      role: "expressions",
      label: "Model Expressions Sheet",
      uri: req.model.expressions.trim(),
      bindingRule:
        "Secondary facial-angle & expression reference for the SAME woman: use only to keep facial likeness consistent across smiles, laughs, side profiles, and glances. Completely ignore its grid/collage layout, borders, background, and clothes.",
    });
  }

  // 3. Body turnaround / silhouette sheet (optional, strongly recommended)
  if (req.model.body && req.model.body.trim()) {
    pushImage({
      role: "body",
      label: "Model Body Turnaround",
      uri: req.model.body.trim(),
      bindingRule:
        "ONLY source of the woman's exact full-body proportions & silhouette across every angle (bust, waist, hips, thighs, glutes, limbs). Completely ignore its white studio background, multi-panel turnaround layout, any face-covering mask/circle, and any bikini/underwear/measurement clothing shown in it.",
    });
  } else {
    preflightWarnings.push(
      "No model.body turnaround image supplied — body proportions will rely on text description and face image only.",
    );
  }

  // 4. Target outfit (optional)
  if (req.model.outfit && req.model.outfit.trim()) {
    pushImage({
      role: "outfit",
      label: "Model Outfit",
      uri: req.model.outfit.trim(),
      bindingRule:
        "ONLY source of the woman's wardrobe: exact garments, neckline/straps/sleeves/closures, fabric weight/stretch, seams/yokes, tight vs loose fit, and color. Ignore its white/studio background, mannequin, or any model face/body in it.",
    });
  }

  // 5. Character extras (optional: tattoos, back detail, etc.)
  for (const [i, extra] of (req.model.extras ?? []).entries()) {
    if (!extra?.uri?.trim()) continue;
    const label = cleanLabel(extra.label, `Character Detail ${i + 1}`);
    pushImage({
      role: "character_extra",
      label,
      uri: extra.uri.trim(),
      usage: extra.usage?.trim() || undefined,
      bindingRule: `Additional visual detail for the SAME woman (${label}): preserve this exact detail cleanly without copying its studio background.${extra.usage ? ` Usage: ${extra.usage.trim()}` : ""}`,
    });
  }

  // 6. Dynamic products, props, and optional scene overrides
  const sceneAssets: NonNullable<EngineRequest["assets"]> = [];
  const itemAssets: NonNullable<EngineRequest["assets"]> = [];
  // SC-1L: the added references, by kind (a video or a sound is only ever an added reference)
  const refImages: NonNullable<EngineRequest["assets"]> = [];
  const refVideos: NonNullable<EngineRequest["assets"]> = [];
  const refAudios: NonNullable<EngineRequest["assets"]> = [];
  for (const asset of req.assets ?? []) {
    if (!asset?.uri?.trim()) continue;
    if (asset.kind === "video") refVideos.push(asset);
    else if (asset.kind === "audio") refAudios.push(asset);
    else if (asset.role === "reference") refImages.push(asset);
    else if (asset.role === "scene") sceneAssets.push(asset);
    else itemAssets.push(asset);
  }

  for (const [i, item] of itemAssets.entries()) {
    const role = item.role === "prop" ? "prop" : item.role === "character_extra" ? "character_extra" : "product";
    const label = cleanLabel(item.label, `${role === "prop" ? "Prop" : "Product"} ${i + 1}`);
    pushImage({
      role,
      label,
      uri: item.uri.trim(),
      usage: item.usage?.trim() || undefined,
      bindingRule:
        role === "character_extra"
          ? `Additional visual detail for the SAME woman (${label}): preserve cleanly and ignore studio background.${item.usage ? ` Usage: ${item.usage.trim()}` : ""}`
          : `Real-world ${role} reference (${label}): faithfully reproduce its exact container/packaging geometry, label graphics/colors, texture, and physical contents at natural real-world scale in the scene. Completely ignore any white/studio cutout background.${item.usage ? ` Required interaction: ${item.usage.trim()}` : ""}`,
    });
  }

  for (const [i, scene] of sceneAssets.entries()) {
    const label = cleanLabel(scene.label, `Scene Reference ${i + 1}`);
    pushImage({
      role: "scene",
      label,
      uri: scene.uri.trim(),
      usage: scene.usage?.trim() || undefined,
      bindingRule: `Location/environment override (${label}): place the woman and action inside this exact physical setting, matching its architecture, surfaces, furniture, and natural lighting instead of the source video's background.${scene.usage ? ` Note: ${scene.usage.trim()}` : ""}`,
    });
  }

  // 8. SC-1L: added reference pictures (Neon works out what each is)
  for (const [i, ref] of refImages.entries()) {
    pushImage({
      role: "reference",
      label: cleanLabel(ref.label, `Added Reference ${i + 1}`),
      uri: ref.uri.trim(),
      usage: ref.usage?.trim() || undefined,
      bindingRule: `${REFERENCE_RULE.image}${ref.usage ? ` Note: ${ref.usage.trim()}` : ""}`,
    });
  }

  if (images.length > SEEDANCE_MAX_IMAGES) {
    throw new Error(
      `Too many reference images (${images.length}). Seedance 2.5 accepts at most ${SEEDANCE_MAX_IMAGES} images.`,
    );
  }
  if (images.length > SEEDANCE_STABLE_IMAGE_SOFT_CAP) {
    preflightWarnings.push(
      `${images.length} reference images attached (official Seedance 2.5 sweet spot for maximum stability is 1–${SEEDANCE_STABLE_IMAGE_SOFT_CAP}). Avoid placing all products in the same busy frame at once.`,
    );
  }

  // Optional voice audio (@Audio1)
  if (req.model.voice && req.model.voice.trim()) {
    audios.push({
      index: 1,
      tag: "@Audio1",
      role: "voice",
      label: "Model Voice Timbre",
      uri: req.model.voice.trim(),
      bindingRule:
        "Voice-timbre reference ONLY for the main woman's spoken dialogue: adopt her vocal tone, pitch, warmth, and natural delivery without copying any original words or background audio from this clip.",
    });
  }

  // SC-1L: added reference audios (after the voice)
  for (const [i, ref] of refAudios.entries()) {
    const index = audios.length + 1;
    audios.push({
      index,
      tag: `@Audio${index}`,
      role: "reference",
      label: cleanLabel(ref.label, `Added Reference Audio ${i + 1}`),
      uri: ref.uri.trim(),
      bindingRule: `${REFERENCE_RULE.audio}${ref.usage ? ` Note: ${ref.usage.trim()}` : ""}`,
    });
  }
  if (audios.length > SEEDANCE_MAX_AUDIOS) {
    throw new Error(`Too many reference audios (${audios.length}). Seedance 2.5 accepts at most ${SEEDANCE_MAX_AUDIOS}.`);
  }

  // Optional source video as @Video1 (OFF by default — Original Creative Engine keeps source video out of Seedance)
  if (req.options?.includeSourceVideoRef) {
    videos.push({
      index: 1,
      tag: "@Video1",
      label: "Motion & Camera Reference Video",
      uri: assertNonEmptyUri(req.sourceVideo, "sourceVideo"),
      role: "source",
    });
    preflightWarnings.push(
      "includeSourceVideoRef=true: sourceVideo will be passed to Seedance as @Video1. Leave false for 100% original video generation without source likeness bleed.",
    );
  }
  // SC-1L: added reference videos (after the source video, when it goes)
  for (const [i, ref] of refVideos.entries()) {
    const index = videos.length + 1;
    const slot: BoundVideoSlot = {
      index,
      tag: `@Video${index}`,
      label: cleanLabel(ref.label, `Added Reference Video ${i + 1}`),
      uri: ref.uri.trim(),
      role: "reference",
      bindingRule: `${REFERENCE_RULE.video}${ref.usage ? ` Note: ${ref.usage.trim()}` : ""}`,
    };
    videos.push(slot);
  }
  if (videos.length > SEEDANCE_MAX_VIDEOS) {
    throw new Error(`Too many reference videos (${videos.length}). Seedance 2.5 accepts at most ${SEEDANCE_MAX_VIDEOS}.`);
  }

  // Human-readable upload checklist
  const uploadChecklist: string[] = [
    ...images.map((im) => `${im.tag} — [${im.role.toUpperCase()}] ${im.label} (${im.uri})`),
    ...audios.map((au) => `${au.tag} — [${au.role === "voice" ? "VOICE" : "REFERENCE AUDIO"}] ${au.label} (${au.uri})`),
    ...videos.map((vd) => `${vd.tag} — [${vd.role === "reference" ? "REFERENCE VIDEO" : "VIDEO"}] ${vd.label} (${vd.uri})`),
  ];

  return {
    images,
    audios,
    videos,
    uploadChecklist,
    preflightWarnings,
  };
}

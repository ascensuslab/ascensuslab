/**
 * Seedance 2.5 Output Normalizer, Validator & Targeted Repair Builder
 *
 * Guarantees before anything hits Seedance 2.5:
 *   1. Clean wire-format tags: "@Image 1" / "img1" -> "@Image1", "@Audio 1" -> "@Audio1"
 *   2. Zero markdown code fences or conversational preamble
 *   3. Every bound image/audio/video slot in the manifest is cited in the prompt
 *   4. Zero hallucinated/out-of-range @ImageN / @AudioN tags
 *   5. All 4 core sections present
 *   6. Reasonable word count & zero obvious studio-bleed bugs
 */

import type { AssetManifest, ValidationIssue, ValidationReport } from "./types";

const EXPECTED_SECTIONS = [
  { key: "reference_lock", pattern: /REFERENCE LOCK[^\n:]*:/i },
  { key: "setting", pattern: /SETTING[^\n:]*:/i },
  { key: "timeline", pattern: /(?:TIMELINE|CHRONOLOGICAL)[^\n:]*:/i },
  { key: "camera_audio", pattern: /CAMERA[^\n:]*:/i },
] as const;

/**
 * Strips accidental markdown fences/preamble and normalizes Seedance wire tags
 * to Atlas Cloud's no-space convention (@Image1, @Audio1, @Video1).
 */
export function normalizeSeedancePrompt(raw: string): string {
  let text = String(raw ?? "").trim();

  // Unwrap outer fenced code block if model accidentally emitted ```text ... ```
  const fenceMatch = /^```(?:text|markdown|md|prompt)?\s*\n([\s\S]*?)\n```$/i.exec(text);
  if (fenceMatch) {
    text = fenceMatch[1].trim();
  }

  // Strip backticks wrapped tightly around @ImageN / @AudioN / @VideoN
  text = text.replace(/`(@(?:Image|Audio|Video)\s*\d+)`/gi, "$1");

  // Normalize "@Image 1" / "@image 1" / "@image1" -> "@Image1"
  text = text.replace(/@(image|video|audio)\s*(\d+)/gi, (_m, kind: string, num: string) => {
    const cap = kind.charAt(0).toUpperCase() + kind.slice(1).toLowerCase();
    return `@${cap}${num}`;
  });

  // Normalize legacy "img1" / "`img1`" shorthand if model fell back to it
  text = text.replace(/`?\bimg(\d+)\b`?/gi, "@Image$1");

  // Collapse excessive blank lines
  text = text.replace(/\n{3,}/g, "\n\n").trim();

  return text;
}

function uniqueMatches(text: string, re: RegExp): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of text.matchAll(re)) {
    const tag = m[0];
    if (!seen.has(tag)) {
      seen.add(tag);
      out.push(tag);
    }
  }
  return out;
}

export function validateSeedancePrompt(
  prompt: string,
  manifest: AssetManifest,
  wordRange: [number, number] = [850, 1250],
): ValidationReport {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  const trimmed = prompt.trim();
  const wordCount = trimmed ? trimmed.split(/\s+/).length : 0;

  if (!trimmed) {
    errors.push({ code: "EMPTY_PROMPT", severity: "error", message: "Generated prompt is empty." });
  }

  // Check sections
  const detectedSections: string[] = [];
  for (const sec of EXPECTED_SECTIONS) {
    if (sec.pattern.test(trimmed)) {
      detectedSections.push(sec.key);
    } else {
      errors.push({
        code: `MISSING_SECTION_${sec.key.toUpperCase()}`,
        severity: "error",
        message: `Missing required section header for "${sec.key}".`,
      });
    }
  }

  // Extract cited tags
  const citedImages = uniqueMatches(trimmed, /@Image\d+/g);
  const citedAudios = uniqueMatches(trimmed, /@Audio\d+/g);
  const citedVideos = uniqueMatches(trimmed, /@Video\d+/g);

  const expectedImages = new Set(manifest.images.map((i) => i.tag));
  const expectedAudios = new Set(manifest.audios.map((a) => a.tag));
  const expectedVideos = new Set(manifest.videos.map((v) => v.tag));

  const missingSlots: string[] = [];
  const unknownSlots: string[] = [];

  for (const im of manifest.images) {
    if (!citedImages.includes(im.tag)) {
      missingSlots.push(im.tag);
      errors.push({
        code: "MISSING_IMAGE_SLOT",
        severity: "error",
        message: `Bound image slot ${im.tag} (${im.role}: ${im.label}) was NOT cited in the prompt.`,
      });
    }
  }

  for (const tag of citedImages) {
    if (!expectedImages.has(tag)) {
      unknownSlots.push(tag);
      errors.push({
        code: "UNKNOWN_IMAGE_SLOT",
        severity: "error",
        message: `Prompt cites ${tag}, which is not in the AssetManifest (only ${manifest.images.length} image(s) attached).`,
      });
    }
  }

  for (const au of manifest.audios) {
    if (!citedAudios.includes(au.tag)) {
      // Only a warning if the video had no speech; error would force speech into silent videos
      warnings.push({
        code: "UNUSED_AUDIO_SLOT",
        severity: "warning",
        message: `Voice slot ${au.tag} (${au.label}) was not cited (OK if the source clip has no spoken dialogue).`,
      });
    }
  }

  for (const tag of citedAudios) {
    if (!expectedAudios.has(tag)) {
      unknownSlots.push(tag);
      errors.push({
        code: "UNKNOWN_AUDIO_SLOT",
        severity: "error",
        message: `Prompt cites ${tag}, but no matching audio asset was provided.`,
      });
    }
  }

  for (const vd of manifest.videos) {
    if (!citedVideos.includes(vd.tag)) {
      missingSlots.push(vd.tag);
      errors.push({
        code: "MISSING_VIDEO_SLOT",
        severity: "error",
        message: `Bound motion video ${vd.tag} was not cited in the prompt.`,
      });
    }
  }

  for (const tag of citedVideos) {
    if (!expectedVideos.has(tag)) {
      unknownSlots.push(tag);
      errors.push({
        code: "UNKNOWN_VIDEO_SLOT",
        severity: "error",
        message: `Prompt cites ${tag}, but sourceVideo is NOT sent to Seedance in original creative mode (remove ${tag}).`,
      });
    }
  }

  // Check product slots appear in the timeline section too (not only in header bindings)
  const timelineIdx = trimmed.search(/(?:TIMELINE|CHRONOLOGICAL)[^\n:]*:/i);
  if (timelineIdx !== -1) {
    const timelineBody = trimmed.slice(timelineIdx);
    for (const im of manifest.images) {
      if ((im.role === "product" || im.role === "prop") && !timelineBody.includes(im.tag)) {
        warnings.push({
          code: "PRODUCT_NOT_IN_TIMELINE",
          severity: "warning",
          message: `Product/prop ${im.tag} (${im.label}) is bound in the header but not referenced inside the timeline shots/beats.`,
        });
      }
    }
  }

  // Word count checks
  const minHard = Math.max(300, Math.floor(wordRange[0] * 0.65));
  const maxSoft = Math.ceil(wordRange[1] * 1.45);
  if (wordCount > 0 && wordCount < minHard) {
    warnings.push({
      code: "PROMPT_TOO_SHORT",
      severity: "warning",
      message: `Prompt is ${wordCount} words (target ${wordRange[0]}–${wordRange[1]}). It may lack visual/physics detail.`,
    });
  } else if (wordCount > maxSoft) {
    warnings.push({
      code: "PROMPT_VERY_LONG",
      severity: "warning",
      message: `Prompt is ${wordCount} words (target ${wordRange[0]}–${wordRange[1]}). Seedance 2.5 may dilute attention past ~1,600 words.`,
    });
  }

  // Check accidental chatty preamble
  if (/^(?:here(?:'s| is)|sure[,!]|below is|certainly)/i.test(trimmed)) {
    errors.push({
      code: "CHATTY_PREAMBLE",
      severity: "error",
      message: "Prompt starts with conversational preamble instead of REFERENCE LOCK header.",
    });
  }

  // Check body turnaround anti-bleed instruction when a body sheet is attached
  const hasBody = manifest.images.some((i) => i.role === "body");
  if (hasBody && !/ignore/i.test(trimmed)) {
    warnings.push({
      code: "MISSING_ANTI_BLEED",
      severity: "warning",
      message: "Body reference attached, but prompt does not explicitly tell Seedance to ignore studio backgrounds/turnaround layout.",
    });
  }

  return {
    ok: errors.length === 0,
    wordCount,
    detectedSections,
    citedImages,
    citedAudios,
    citedVideos,
    missingSlots,
    unknownSlots,
    errors,
    warnings,
  };
}

/**
 * Builds a concise, surgical repair prompt when validation finds errors.
 */
export function buildRepairUserMessage(
  previousPrompt: string,
  report: ValidationReport,
  manifest: AssetManifest,
): string {
  const issueLines = [
    ...report.errors.map((e) => `- [ERROR ${e.code}] ${e.message}`),
    ...report.warnings
      .filter((w) => w.code === "PRODUCT_NOT_IN_TIMELINE" || w.code === "MISSING_ANTI_BLEED")
      .map((w) => `- [FIX ${w.code}] ${w.message}`),
  ];

  const slotList = [
    ...manifest.images.map((i) => `  ${i.tag}: [${i.role}] ${i.label}`),
    ...manifest.audios.map((a) => `  ${a.tag}: [voice] ${a.label}`),
    ...manifest.videos.map((v) => `  ${v.tag}: [video] ${v.label}`),
  ].join("\n");

  return [
    "Your previous Seedance 2.5 prompt failed automated pre-flight validation. Fix EVERY issue below while preserving all visual, performance, product, and soft-tissue physics richness.",
    "",
    "ISSUES TO FIX:",
    ...issueLines,
    "",
    "VALID ASSET SLOTS (use ONLY these exact tags, no spaces):",
    slotList,
    "",
    "PREVIOUS PROMPT:",
    previousPrompt,
    "",
    "Output ONLY the corrected, complete 4-section Seedance 2.5 prompt with zero preamble and zero markdown code fences.",
  ].join("\n");
}

// DB1 → DB4 (2026-12-14, docs/changes/2026-12-14-dubbing-page-out.md): a dub's error words — PURE
// (scripts/dubbing-golden.mts): an ElevenLabs refusal → one sentence for the person (dubFailureOf), read by the voice
// engine's step (api/webhooks/voice-step/_failure.ts). The rest of this file served the Dubbing page, gone with it.

// ── the error words ───────────────────────────────────────────────────────────────────────────────────────────────
export type DubFailure = { status: number; error: string; code: string };

export const DUB_WORDS = {
  notConfigured: "Dubbing isn't set up on this server yet (ELEVENLABS_API_KEY).",
  quota: "There aren't enough ElevenLabs credits left for this dub — dub a shorter part (From / To) or top up the ElevenLabs plan.",
  refused: (http: number) => `ElevenLabs refused Lab's key (HTTP ${http}).`,
  noPermission: "Lab's ElevenLabs key isn't allowed to dub yet — in ElevenLabs › API keys, give the key the Dubbing permission (read and write).",
  busy: "ElevenLabs is busy right now — try again in a minute.",
  watermark: "The ElevenLabs plan only allows dubs with a watermark.",
  tooLong: "This video is too long for the ElevenLabs plan — dub a part of it (From / To) or a shorter video.",
  badLink: "ElevenLabs couldn't read this video — upload it again (MP4, MOV or WebM).",
  timeout: "ElevenLabs didn't answer in time — try again.",
  failed: "The dub couldn't be made this time — try again.",
} as const;

/** ElevenLabs' failure text (a refusal's message) → one of DUB_WORDS when it says what went wrong, else null. */
export function dubErrorKind(text: string): "quota" | "watermark" | "tooLong" | "badLink" | null {
  const t = text.toLowerCase();
  if (/quota|credit|insufficient|not enough (characters|minutes)|exceeds? your|limit reached/.test(t)) return "quota";
  if (/watermark/.test(t)) return "watermark";
  if (/too long|duration|longer than|maximum length|max(imum)? .*(minutes|seconds)/.test(t)) return "tooLong";
  if (/url|link|download|fetch|youtube|tiktok|instagram|unsupported|private|unavailable|not found|could not (read|access|open)/.test(t)) return "badLink";
  return null;
}

/** A thrown error of the dubbing client ("ElevenLabs <http>[ <code>]: <message>", a timeout, a missing key) → the
 *  route's answer. Never a stack, never a key. */
export function dubFailureOf(err: unknown): DubFailure {
  const msg = err instanceof Error ? err.message : String(err);
  if (/ELEVENLABS_API_KEY is not configured/.test(msg)) return { status: 503, error: DUB_WORDS.notConfigured, code: "not_configured" };
  if (/^ElevenLabs did not answer/.test(msg)) return { status: 504, error: DUB_WORDS.timeout, code: "elevenlabs_timeout" };
  const el = /^ElevenLabs (\d{3})(?: \[([a-z_]+)\])?:\s*([\s\S]*)$/.exec(msg);
  if (!el) return { status: 500, error: DUB_WORDS.failed, code: "failed" };
  const http = Number(el[1]);
  const code = el[2] ?? "";
  const detail = (el[3] ?? "").trim();
  const kind = dubErrorKind(`${code} ${detail}`);
  if (code === "missing_permissions" || /missing the permission dubbing/i.test(detail)) return { status: 502, error: DUB_WORDS.noPermission, code: "missing_permissions" };
  if (kind === "quota") return { status: 402, error: DUB_WORDS.quota, code: "quota" };
  if (http === 401 || http === 403) return { status: 502, error: DUB_WORDS.refused(http), code: "elevenlabs_refused" };
  if (http === 429) return { status: 429, error: DUB_WORDS.busy, code: "elevenlabs_busy" };
  if (kind === "watermark") return { status: 400, error: DUB_WORDS.watermark, code: "watermark_required" };
  if (kind === "tooLong") return { status: 400, error: DUB_WORDS.tooLong, code: "too_long" };
  if (kind === "badLink" && http >= 400 && http < 500) return { status: 400, error: DUB_WORDS.badLink, code: "unsupported_link" };
  return { status: 502, error: `ElevenLabs couldn't start the dub (HTTP ${http})${detail ? `: ${detail.slice(0, 200)}` : "."}`, code: "elevenlabs_failed" };
}

// VP1 (2026-12-12, docs/VOICE.md "Hear her voice"): a click on her voice's orb plays a short preview of the voice — FREE:
// the agency's own ~5 s sample of the voice (`sample_url`, the listing's; the agency made it once, the browser only plays
// the file). Never a TTS call per click. Pure: which file a voice previews with, the orb's hover tip, the toggle.
import { isPlayableSample, type AgencyVoice } from "@/lib/trending/agencyVoices";

/** where a voice's preview comes from: her sample, or why there is none (the orb stays still, the tip says why) */
export type VoicePreviewSource = { url: string; why: null } | { url: null; why: string };

export const NO_SAMPLE_WHY = "The agency has no sample of this voice yet, so there is nothing to play.";
export const SAMPLE_FAILED_WHY = "Her sample could not be played. Try again in a moment.";

export function previewSourceOf(voice: Pick<AgencyVoice, "sample_url"> | null | undefined): VoicePreviewSource {
  const url = voice?.sample_url;
  return isPlayableSample(url) ? { url, why: null } : { url: null, why: NO_SAMPLE_WHY };
}

/** the orb's hover tip: "Play her voice" / "Stop" (the voice's name under it), or why it can't play */
export function previewTipOf(o: { name: string; playing: boolean; source: VoicePreviewSource; failed?: boolean }): { name: string; say: string } {
  if (o.source.url === null) return { name: "No preview", say: o.source.why };
  if (o.playing) return { name: "Stop", say: `Stops ${o.name}'s sample.` };
  if (o.failed) return { name: "Play her voice", say: SAMPLE_FAILED_WHY };
  return { name: "Play her voice", say: `${o.name} · a short sample of this voice, free (nothing is generated).` };
}

/** a click on an orb: the voice playing now stops; another voice starts (and the one before stops) */
export function nextPreview(playingNow: string | null, clicked: string): string | null {
  return playingNow === clicked ? null : clicked;
}

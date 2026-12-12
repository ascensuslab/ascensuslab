"use client";

// VP1 (2026-12-12, docs/VOICE.md "Hear her voice"): a voice's orb you can click to hear the voice before generating — the
// voice's free sample (lib/voice/preview.ts), one preview at a time on the page (useVoicePreview.ts), a second click stops
// it. The orb moves like speech while the sample plays and is livelier while it loads (or while `active`: a line being
// made). The hover tip says "Play her voice" / "Stop" — the site's HoverTips where the page mounts them (the Studio), else
// the native `title` (`nativeTip`: the Character page, which has no HoverTips). A voice with no sample: the orb stays
// still, the click does nothing, the tip says why. The orb itself carries no play button (the whole orb is the button).
import { tipAttrs } from "@/components/ui/HoverTips";
import type { AgencyVoice } from "@/lib/trending/agencyVoices";
import { previewSourceOf, previewTipOf } from "@/lib/voice/preview";
import VoiceOrb from "./VoiceOrb";
import { toggleVoicePreview, useVoicePreview } from "./useVoicePreview";

export default function PreviewOrb({ voice, family, size, active = false, nativeTip = false, className }: {
  voice: Pick<AgencyVoice, "voice_id" | "voice_name" | "sample_url">;
  family?: string | null;
  size: number;
  /** livelier without the speech rhythm: a line being made */
  active?: boolean;
  /** the native title as the hover tip (a page without HoverTips) */
  nativeTip?: boolean;
  className?: string;
}) {
  const p = useVoicePreview(voice.voice_id);
  const source = previewSourceOf(voice);
  const tip = previewTipOf({ name: voice.voice_name, playing: p.playing, source, failed: p.failed });
  const can = !!source.url;
  return (
    <button
      type="button"
      className={["vo-prev", p.playing ? "on" : "", can ? "" : "off", className].filter(Boolean).join(" ")}
      aria-label={can ? (p.playing ? `Stop ${voice.voice_name}` : `Play ${voice.voice_name}`) : `${voice.voice_name}: no preview`}
      aria-pressed={can ? p.playing : undefined}
      aria-disabled={can ? undefined : true}
      data-voice-preview={p.playing ? "playing" : can ? "idle" : "none"}
      {...(nativeTip ? { title: `${tip.name} · ${tip.say}` } : tipAttrs(tip))}
      onClick={(e) => {
        e.stopPropagation();
        if (source.url) toggleVoicePreview(voice.voice_id, source.url);
      }}
    >
      <VoiceOrb seed={voice.voice_id} family={family} size={size} playing={p.playing && !p.loading} active={active || p.loading} />
    </button>
  );
}

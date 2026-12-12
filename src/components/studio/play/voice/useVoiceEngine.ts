"use client";
// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Voice engine's bar — its settings in the draft, the
// reel in the bar, her CRM voices (any agency voice may be picked), Generate's price, and the press: ONE run of the
// system workflow "Voice" (/api/studio/voice), a try of the strip like every engine's (the owner, 12-12: "you're just
// adding an engine"). The Output side is the Studio's own: nothing here reads tries.

import { useCallback, useMemo } from "react";
import { toast } from "@/components/ui/feedback";
import { useAccount } from "@/components/shell/AppShell";
import { useVoiceGate } from "@/components/voice/useRealVoice";
import { orbFamiliesOf } from "@/components/voice/orbFamilies";
import { voicesForNames, type AgencyVoice } from "@/lib/trending/agencyVoices";
import { stampOf, type StudioDraft, type StudioPic } from "@/lib/studio/play";
import { VOICE_ENGINE, VOICE_NAME, readVoiceSettings, voiceBlocked, voiceModeOf, voiceRunInputs, voicePriceOf, voiceSettingsValue, type VoiceSettings } from "@/lib/studio/voiceEngine";
import type { CharacterWithAssets } from "@/lib/characters";
import type { NewTry } from "../useStudioRuns";
import { startVideoSwap } from "../swapVideo/useSwapVideo";
import { useAgencyVoicesWhen } from "../herVoice/useHerVoice";
import { useElevenCredits } from "@/components/voice/useElevenCredits";
import { elShortfallOf } from "@/lib/dubbing/credits";
import { money } from "../shared";

export function useVoiceEngine(opts: {
  on: boolean;
  draft: StudioDraft | null;
  setDraft: (f: (d: StudioDraft) => StudioDraft) => void;
  character: CharacterWithAssets | null;
  /** the video's length (useMediaSize), null while unknown */
  seconds: (url: string) => number | null;
  /** the strip's own: a try sent now, the one on show, a refused one taken out */
  add: (t: NewTry) => void;
  select: (id: string) => void;
  drop: (id: string) => void;
  /** a try that failed at once: its words on its tile */
  failed: (id: string, why: string) => void;
  /** VE4: changes when one of this engine's tries finishes (the credits counter is read again) */
  settled?: string | number;
}) {
  const { on, draft, setDraft, character, add, select, drop, failed } = opts;
  const allowed = useAccount().rv === true;
  const live = on && allowed;
  const gate = useVoiceGate(live);
  const listing = useAgencyVoicesWhen(live);
  const settings = useMemo(() => readVoiceSettings(draft?.settings[VOICE_ENGINE]), [draft?.settings]);
  const setSettings = useCallback(
    (f: (s: VoiceSettings) => VoiceSettings) =>
      setDraft((d) => ({ ...d, settings: { ...d.settings, [VOICE_ENGINE]: voiceSettingsValue(f(readVoiceSettings(d.settings[VOICE_ENGINE]))) } })),
    [setDraft],
  );
  const video = draft?.pictures.find((p) => p.kind === "video") ?? null;
  const hers = useMemo(() => (listing && character ? voicesForNames(listing, character.agency_names ?? []) : []), [listing, character]);
  const others = useMemo(() => (listing ?? []).filter((v) => !hers.some((h) => h.voice_id === v.voice_id)), [listing, hers]);
  /** the voice that speaks: the one picked, else her first */
  const voice: AgencyVoice | null = (settings.voiceId ? (listing ?? []).find((v) => v.voice_id === settings.voiceId) : null) ?? hers[0] ?? null;
  const families = useMemo(() => (listing ? orbFamiliesOf(listing.map((v) => v.voice_id)) : {}), [listing]);
  const mode = voiceModeOf(video?.url ?? null, settings);
  const blocked = !allowed ? `The ${VOICE_NAME} engine is for the agency's owners.` : voiceBlocked({ mode, characterId: draft?.characterId ?? null, hasVoice: !!voice });
  const videoSeconds = video ? opts.seconds(video.url) : null;
  const price = voicePriceOf(mode, settings.lip, videoSeconds, money);
  // VE4 · the agency's ElevenLabs credits (read when the bar opens and after a run), and a run that needs more than is left
  const credits = useElevenCredits(live, opts.settled ?? 0);
  const short = elShortfallOf(price.credits, credits);

  /** Generate: one run, its try in the strip at once (a refusal takes it out again) */
  const generate = useCallback(async () => {
    if (blocked) return toast({ kind: "err", title: "Not sent", detail: blocked });
    if (!draft || !video) return;
    const id = crypto.randomUUID();
    const stamp = { ...stampOf(draft), prompt: settings.text.trim() };
    add({ id, at: Date.now(), model: VOICE_ENGINE, template: null, original: null, prompt: stamp.prompt, characterId: draft.characterId });
    select(id);
    const no = await startVideoSwap(
      {
        id,
        inputs: voiceRunInputs({ video: video.url, characterId: draft.characterId, s: settings, herVoiceId: voice?.voice_id ?? null }),
        ...(draft.characterId ? { characterId: draft.characterId } : {}),
        note: `Studio · ${VOICE_NAME}`,
        studio: stamp as unknown as Record<string, unknown>,
      },
      "/api/studio/voice",
    );
    if (!no) return;
    if (!no.made) drop(id);
    else failed(id, no.why);
    toast({ kind: "err", title: "Not sent", detail: no.why });
  }, [blocked, draft, video, settings, voice, add, select, drop, failed]);

  /** the reel in the bar (one at a time: a new one replaces it) */
  const setVideo = useCallback((p: StudioPic | null) => setDraft((d) => ({ ...d, pictures: p ? [p] : [] })), [setDraft]);

  return { allowed, settings, setSettings, video, setVideo, videoSeconds, hers, others, voice, families, places: gate?.places ?? [], mode, blocked, price, credits, short, generate };
}
export type VoiceEngineApi = ReturnType<typeof useVoiceEngine>;

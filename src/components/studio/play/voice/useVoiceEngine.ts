"use client";
// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Voice engine's bar — its settings in the draft, the
// reel in the bar, her CRM voices (any agency voice may be picked), Generate's price, and the press: ONE run of the
// system workflow "Voice" (/api/studio/voice), a try of the strip like every engine's (the owner, 12-12: "you're just
// adding an engine"). The Output side is the Studio's own: nothing here reads tries.
// VE7 (2026-12-14, docs/changes/2026-12-14-dub-bulk-ve7.md): the bar takes several reels; a press = one run per reel.

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "@/components/ui/feedback";
import { useAccount } from "@/components/shell/AppShell";
import { useVoiceGate } from "@/components/voice/useRealVoice";
import { orbFamiliesOf } from "@/components/voice/orbFamilies";
import { voicesForNames, type AgencyVoice } from "@/lib/trending/agencyVoices";
import type { StudioDraft, StudioPic } from "@/lib/studio/play";
import { countOf } from "@/lib/studio/characterSwap";
import { withSession } from "@/lib/studio/session";
import { VOICE_BULK_MAX, VOICE_ENGINE, VOICE_FULL, VOICE_NAME, launchLock, notSentWords, readVoiceSettings, sendEach, voiceBlocked, voiceBulkPrice, voiceModeOf, voicePriceLines, voicePressBodies, voiceReels, voiceSettingsValue, withReel, withoutReel, type VoiceSettings } from "@/lib/studio/voiceEngine";
import type { CharacterWithAssets } from "@/lib/characters";
import type { NewTry } from "../useStudioRuns";
import { postStudioRun, type RunRefusal } from "../swapVideo/useSwapVideo";
import { useAgencyVoicesWhen } from "../herVoice/useHerVoice";
import { useElevenCredits } from "@/components/voice/useElevenCredits";
import { elShortfallOf } from "@/lib/dubbing/credits";
import { money } from "../shared";
import { lineSecondsGuess } from "@/lib/voice/herVoice";

/** a press's runs sent a few at a time (VE7; a resume's too, VE8): a refused one is dropped (or shown failed, when its run
 *  may exist) and stops nobody else's; one toast in all. Answers the ids dropped */
export async function sendVoiceRuns(bodies: readonly ({ id: string } & Record<string, unknown>)[], o: { drop: (id: string) => void; failed: (id: string, why: string) => void }): Promise<string[]> {
  const refused = await sendEach(
    bodies,
    async (b) => {
      const no = await postStudioRun(b, "/api/studio/voice");
      if (no?.made) o.failed(b.id, no.why);
      else if (no) o.drop(b.id);
      return no;
    },
    (e): RunRefusal => ({ why: e instanceof Error ? e.message : String(e), made: true }),
  );
  const words = notSentWords(bodies.length, refused.flatMap((no) => (no ? [no.why] : [])));
  if (words) toast({ kind: "err", ...words });
  return bodies.filter((_, i) => refused[i] && !refused[i].made).map((b) => b.id);
}

/** reels refused within this long of each other are one go (files dropped together land one after the other) */
const OVER_GO_MS = 4_000;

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
  const reels = useMemo(() => voiceReels(draft?.pictures ?? []), [draft?.pictures]);
  const hers = useMemo(() => (listing && character ? voicesForNames(listing, character.agency_names ?? []) : []), [listing, character]);
  const others = useMemo(() => (listing ?? []).filter((v) => !hers.some((h) => h.voice_id === v.voice_id)), [listing, hers]);
  /** the voice that speaks: the one picked, else her first */
  const voice: AgencyVoice | null = (settings.voiceId ? (listing ?? []).find((v) => v.voice_id === settings.voiceId) : null) ?? hers[0] ?? null;
  const families = useMemo(() => (listing ? orbFamiliesOf(listing.map((v) => v.voice_id)) : {}), [listing]);
  const mode = voiceModeOf(reels[0]?.url ?? null, settings);
  const blocked = !allowed ? `The ${VOICE_NAME} engine is for the agency's owners.` : voiceBlocked({ mode, characterId: draft?.characterId ?? null, hasVoice: !!voice, reels: reels.length, s: settings });
  // PB1: her line's lip-sync on her line's length (≈ from its words), the press step by step for Generate's hover
  const lineSeconds = mode === "sayOn" ? lineSecondsGuess(settings.text, settings.spoken) : null;
  const reelSeconds = reels.map((r) => opts.seconds(r.url));
  // VX3: the dub model prices the dub (WaveSpeed's translator: dollars a started minute, no ElevenLabs credits)
  const price = { ...voiceBulkPrice(mode, settings.lip, reelSeconds, money, lineSeconds, settings.dubModel), lines: voicePriceLines(mode, settings.lip, reelSeconds, lineSeconds, settings.dubModel) };
  // VE4 · the agency's ElevenLabs credits (read when the bar opens and after a run), and a press that needs more than is left
  const credits = useElevenCredits(live, opts.settled ?? 0);
  const short = elShortfallOf(price.credits, credits);

  /** Generate: one run per reel, every try in the strip at once, then the runs sent a few at a time (VE7). A refusal takes
   *  its own try out again and stops nobody else's. One launch at a time: a second press (a double click, ⌘↵) while
   *  this one is on its way sends nothing — these runs are paid. */
  const [launch] = useState(launchLock);
  const [sending, setSending] = useState(false);
  const generate = useCallback(async () => {
    if (blocked) return toast({ kind: "err", title: "Not sent", detail: blocked });
    if (!draft || !reels.length) return;
    await launch(async () => {
      setSending(true);
      try {
        // the session is the one open now, for all of them
        const bodies = voicePressBodies({ draft, reels, s: settings, herVoiceId: voice?.voice_id ?? null }, () => crypto.randomUUID()).map(withSession);
        const at = Date.now();
        bodies.forEach((b, i) => add({ id: b.id, at: at + i, model: VOICE_ENGINE, template: null, original: null, prompt: settings.text.trim(), characterId: draft.characterId }));
        select(bodies[bodies.length - 1].id);
        await sendVoiceRuns(bodies, { drop, failed });
      } finally {
        setSending(false);
      }
    });
  }, [blocked, draft, reels, settings, voice, add, select, drop, failed, launch]);

  // VE7: a reel put in ADDS to the bar, after the others; one already there stays once. What the bar holds is counted as
  // they land (several files dropped together land in the same tick, before the draft is drawn again)
  const inPlace = useRef<Set<string>>(new Set());
  useLayoutEffect(() => {
    inPlace.current = new Set(reels.map((r) => r.url));
  }, [reels]);
  const over = useRef({ n: 0, at: 0 });
  const addReel = useCallback((p: StudioPic) => {
    const have = inPlace.current;
    if (have.has(p.url)) return;
    if (have.size >= VOICE_BULK_MAX) {
      // the ones over the limit in one go: one toast that counts them, not one each
      const now = Date.now();
      over.current = { n: now - over.current.at < OVER_GO_MS ? over.current.n + 1 : 1, at: now };
      return toast({ kind: "err", key: "voice-full", title: `${countOf(over.current.n, "reel")} not put in the bar`, detail: VOICE_FULL });
    }
    have.add(p.url);
    setDraft((d) => ({ ...d, pictures: withReel(d.pictures, p) }));
  }, [setDraft]);
  const removeReel = useCallback((url: string) => setDraft((d) => ({ ...d, pictures: withoutReel(d.pictures, url) })), [setDraft]);
  /** how many more reels the bar takes (Trending's Select: that many go in, the rest is said) */
  const room = useCallback(() => ({ left: Math.max(0, VOICE_BULK_MAX - inPlace.current.size), why: VOICE_FULL }), []);

  return { allowed, settings, setSettings, reels, addReel, removeReel, room, seconds: opts.seconds, hers, others, voice, families, places: gate?.places ?? [], mode, blocked, price, credits, short, sending, generate };
}
export type VoiceEngineApi = ReturnType<typeof useVoiceEngine>;

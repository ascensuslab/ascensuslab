"use client";
// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Voice engine's bar and tries — its settings in the
// draft, the video in the bar, her CRM voices (any agency voice may be picked), the press, the tries read from
// /api/voice/engine (working ones looked at again every few seconds), the lip-sync takes (LatentSync on WaveSpeed is
// started by the server — TEMPORARY; VEED is a run of the workflow engine on the account's Atlas key, started here as
// "Her voice" does it) and the automatic lip-sync once the voice step is done.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiCall } from "@/lib/apiCall";
import { toast } from "@/components/ui/feedback";
import { useAccount } from "@/components/shell/AppShell";
import { useVoiceGate } from "@/components/voice/useRealVoice";
import { orbFamiliesOf } from "@/components/voice/orbFamilies";
import { voicesForNames, type AgencyVoice } from "@/lib/trending/agencyVoices";
import { WorkflowsApiError, runDefinition, type RunStartAnswer } from "@/lib/workflows/client";
import { modelDefinition } from "@/lib/workflows/oneStep";
import { lipSyncInputsOf, VOICE_PASS_PAGE } from "@/lib/voice/herVoice";
import type { CharacterWithAssets } from "@/lib/characters";
import type { StudioDraft } from "@/lib/studio/play";
import { VOICE_ENGINE, readVoiceSettings, voiceBlocked, voiceModeOf, voicePressBody, voicePriceOf, voiceSettingsValue, type VoiceSettings } from "@/lib/studio/voiceEngine";
import { autoLipDue, lipInfo, tryStateOf, type LipModel, type VoiceTry } from "@/lib/voiceEngine/model";
import { readLipModels, useAgencyVoicesWhen } from "../herVoice/useHerVoice";

const POLL_MS = 6_000;
const LIP_NOTE = "Voice · lip-sync";

type Answer = { try: VoiceTry };

export function useVoiceEngine(opts: {
  on: boolean;
  draft: StudioDraft | null;
  setDraft: (f: (d: StudioDraft) => StudioDraft) => void;
  character: CharacterWithAssets | null;
  /** the video's length (useMediaSize), null while unknown */
  seconds: (url: string) => number | null;
  /** the Atlas key is missing → the key dialog */
  onNoKey: () => void;
}) {
  const { on, draft, setDraft, character, onNoKey } = opts;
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
  const blocked = !allowed ? "The Voice engine is for the agency's owners." : voiceBlocked({ mode, characterId: draft?.characterId ?? null, hasVoice: !!voice });
  const videoSeconds = video ? opts.seconds(video.url) : null;
  const price = voicePriceOf(mode, settings.lip, videoSeconds);

  // ── the tries ──
  const [tries, setTries] = useState<VoiceTry[] | null>(null);
  const [readErr, setReadErr] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState<Record<string, string>>({});
  /** the try on show (null = the newest) */
  const [sel, setSel] = useState<string | null>(null);
  const put = useCallback((t: VoiceTry) => setTries((cur) => [t, ...(cur ?? []).filter((x) => x.id !== t.id)].sort((a, b) => (a.created_at < b.created_at ? 1 : -1))), []);
  useEffect(() => {
    if (!live) return;
    let ok = true;
    apiCall<{ tries?: VoiceTry[] }>("GET", "/api/voice/engine", undefined, "voice tries")
      .then((r) => ok && (setTries(Array.isArray(r.tries) ? r.tries : []), setReadErr(null)))
      .catch((e: unknown) => ok && setReadErr(e instanceof Error ? e.message : String(e)));
    return () => {
      ok = false;
    };
  }, [live]);

  // the working ones, looked at again (the server brings each up to date: the dub, its audio, the lip-sync)
  const working = (tries ?? []).filter((t) => t.voice.state === "working" || t.lips.some((l) => l.state === "working")).map((t) => t.id);
  const workingKey = working.join(",");
  useEffect(() => {
    if (!live || !workingKey) return;
    let ok = true;
    const timer = setInterval(() => {
      if (document.visibilityState === "hidden") return;
      for (const id of workingKey.split(",")) {
        void apiCall<Answer>("GET", `/api/voice/engine/${id}`, undefined, "voice try")
          .then((r) => ok && put(r.try))
          .catch(() => {});
      }
    }, POLL_MS);
    return () => {
      ok = false;
      clearInterval(timer);
    };
  }, [live, workingKey, put]);

  const mark = (id: string, what: string | null) =>
    setBusy((m) => {
      const n = { ...m };
      if (what) n[id] = what;
      else delete n[id];
      return n;
    });

  /** a lip-sync take on a try: LatentSync on the server (WaveSpeed), VEED as a run on the Atlas key, recorded */
  const lip = useCallback(
    async (t: VoiceTry, model: LipModel) => {
      if (!t.video || !t.voice.audioUrl) return;
      mark(t.id, "lip");
      try {
        let runId: string | null = null;
        if (model === "veed") {
          const m = lipInfo(model);
          const veed = (await readLipModels()).veed;
          if (!veed) throw new Error(`Lip-sync (${m.name} · Atlas): the model could not be read.`);
          const b = lipSyncInputsOf(veed.fields, t.video, t.voice.audioUrl);
          if (!b.ok) throw new Error(`Lip-sync (${m.name} · Atlas): ${b.error}`);
          runId = crypto.randomUUID();
          const out = (await runDefinition({
            definition: modelDefinition(veed, { advanced: true }),
            inputs: b.inputs,
            id: runId,
            ...(t.characterId ? { characterId: t.characterId } : {}),
            note: LIP_NOTE,
            stamp: { model: veed.id, provider: "atlas" },
            // the page "voice": the Studio's strip never lists it as a try of its own (lib/voice/herVoice.ts)
            studio: { v: 1, page: VOICE_PASS_PAGE, model: veed.id, voiceEngineTry: t.id },
          })) as RunStartAnswer;
          if (out.status === "failed" || out.status === "cancelled") {
            const e = (out.steps as { error?: string | null }[]).find((x) => typeof x.error === "string" && x.error)?.error;
            throw new Error(`Lip-sync (${m.name} · Atlas): ${e ?? "the run failed"}`);
          }
        }
        put((await apiCall<Answer>("PATCH", `/api/voice/engine/${t.id}`, { action: "lip", model, runId }, "lip-sync")).try);
      } catch (e) {
        if (e instanceof WorkflowsApiError && e.status === 428) onNoKey();
        toast({ kind: "err", title: "Lip-sync didn't start", detail: e instanceof Error ? e.message : String(e) });
      } finally {
        mark(t.id, null);
      }
    },
    [put, onNoKey],
  );

  // the automatic lip-sync: once the voice is done, whichever tab sees it first claims it
  const claiming = useRef<Set<string>>(new Set());
  const dueKey = (tries ?? []).filter(autoLipDue).map((t) => t.id).join(",");
  useEffect(() => {
    if (!live || !dueKey) return;
    for (const t of (tries ?? []).filter((x) => dueKey.split(",").includes(x.id) && !claiming.current.has(x.id))) {
      claiming.current.add(t.id);
      void apiCall<{ claimed: boolean; try: VoiceTry }>("PATCH", `/api/voice/engine/${t.id}`, { action: "claim" }, "lip-sync")
        .then((r) => {
          put(r.try);
          if (r.claimed) void lip(r.try, r.try.lip);
        })
        .catch(() => claiming.current.delete(t.id));
    }
  }, [live, dueKey, tries, put, lip]);

  const generate = useCallback(async () => {
    if (blocked || !draft || sending) return;
    setSending(true);
    try {
      const body = voicePressBody({ characterId: draft.characterId, video: video?.url ?? null, s: settings, herVoiceId: voice?.voice_id ?? null });
      const made = (await apiCall<Answer>("POST", "/api/voice/engine", body, "voice")).try;
      put(made);
      setSel(made.id);
    } catch (e) {
      toast({ kind: "err", title: "Not started", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setSending(false);
    }
  }, [blocked, draft, sending, video, settings, voice, put]);

  const redoVoice = useCallback(
    async (t: VoiceTry, ask: { target?: string; voiceId?: string } = {}) => {
      mark(t.id, "voice");
      try {
        put((await apiCall<Answer>("PATCH", `/api/voice/engine/${t.id}`, { action: "voice", ...ask }, "voice")).try);
      } catch (e) {
        toast({ kind: "err", title: "Not redone", detail: e instanceof Error ? e.message : String(e) });
      } finally {
        mark(t.id, null);
      }
    },
    [put],
  );
  const remove = useCallback(async (t: VoiceTry) => {
    try {
      await apiCall("DELETE", `/api/voice/engine/${t.id}`, undefined, "voice try");
      setTries((cur) => (cur ?? []).filter((x) => x.id !== t.id));
    } catch (e) {
      toast({ kind: "err", title: "Not removed", detail: e instanceof Error ? e.message : String(e) });
    }
  }, []);
  /** the video in the bar (one at a time: a new one replaces it) */
  const setVideo = useCallback((p: StudioDraft["pictures"][number] | null) => setDraft((d) => ({ ...d, pictures: p ? [p] : [] })), [setDraft]);

  /** a try's reel, line and settings back in the bar; nothing is spent until Generate */
  const again = useCallback(
    (t: VoiceTry) => {
      setDraft((d) => ({
        ...d,
        characterId: t.characterId ?? d.characterId,
        pictures: t.video ? [{ url: t.video, kind: "video", label: "Reel", from: "voice" }] : [],
      }));
      setSettings((s) => ({ ...s, text: t.text ?? "", voiceId: t.ask.voiceId ?? "", spoken: t.ask.spoken, place: t.ask.place, preset: t.ask.preset, target: t.ask.target, lip: t.lip, auto: t.auto }));
    },
    [setDraft, setSettings],
  );

  return {
    sel, setSel, again, secondsOf: (url: string | null) => (url ? opts.seconds(url) : null),
    allowed, settings, setSettings, video, setVideo, videoSeconds, hers, others, voice, families, places: gate?.places ?? [], mode, blocked, price,
    tries, readErr, sending, busy, generate, lip, redoVoice, remove, stateOf: tryStateOf,
  };
}
export type VoiceEngineApi = ReturnType<typeof useVoiceEngine>;

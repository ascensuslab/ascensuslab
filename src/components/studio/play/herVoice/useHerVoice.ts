"use client";

// RV1c (2026-12-05, docs/VOICE.md "Her voice in the Studio"): "Use her voice" in the Video Studio — the control's data
// and the line made before the video run.
//   - shown only with `rv` on the account (AccountInfo.rv — no request at all for anyone else), a video model, her picked
//     and ≥ 1 agency voice of hers (GET /api/trending/voices, once; the places: useVoiceGate's GET /api/voice/places);
//   - the two lip-sync models read once (readModelInfo: their price per second for the Method menu, their fields for the
//     pass — useVoicePass.ts);
//   - prepare(): POST /api/voice/say (preset "video") → her line; no publicUrl (local voice store) → the inline message,
//     no video run; then the video's inputs with her voice (lib/voice/herVoice.ts withHerVoice) and the stamp to record.
//     The line made last is reused (a ref, this page visit only) while her, the voice, the text, Rewrite out loud and
//     the place are unchanged — a retry then costs no new characters and keeps the same audio (paid tests 2026-12-05).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAccount } from "@/components/shell/AppShell";
import { apiCall } from "@/lib/apiCall";
import { orbFamiliesOf } from "@/components/voice/orbFamilies";
import { sayLine, useVoiceGate, type SayAnswer } from "@/components/voice/useRealVoice";
import { readModelInfo } from "@/lib/models/readInfo";
import type { CatalogModel, FieldSpec } from "@/lib/models/types";
import { readVoices, voicesForNames, type AgencyVoice } from "@/lib/trending/agencyVoices";
import type { VoicePlace } from "@/lib/voice/places";
import {
  HER_VOICE_NEEDS_R2, HER_VOICE_START, LIPSYNC_ENGINES, methodFor, takesAudio, withHerVoice,
  type HerVoiceDraft, type HerVoiceStamp, type LipSyncEngine,
} from "@/lib/voice/herVoice";

/** the lip-sync models as read (null: not read yet / failed) */
export type LipModels = Partial<Record<LipSyncEngine, CatalogModel>>;
let lipRead: Promise<LipModels> | null = null;
/** both lip-sync models, read once per page load (free: the catalog + its schema) */
export function readLipModels(): Promise<LipModels> {
  lipRead ??= Promise.all(LIPSYNC_ENGINES.map((e) => readModelInfo(e.model).then((a) => [e.id, a.model] as const).catch(() => null))).then((xs) => {
    const out: LipModels = {};
    for (const x of xs) if (x) out[x[0]] = x[1];
    return out;
  });
  return lipRead;
}
/** a lip-sync model's price per second (the catalog's first row), or null */
export const perSecondOf = (m: CatalogModel | undefined): number | null => {
  const r = m?.price?.rows?.[0];
  return r && typeof r.usd === "number" && r.usd > 0 ? r.usd : null;
};

export type HerVoiceUi = {
  visible: boolean;
  voice: AgencyVoice | null;
  families: Record<string, string>;
  places: readonly VoicePlace[];
  lip: LipModels;
  /** the model takes an audio input (Imitation, `audioref`, allowed) */
  audioIn: boolean;
  value: HerVoiceDraft;
  /** her voice will be used on the next Generate */
  active: boolean;
  /** the line Generate would reuse now (same her, voice, text, Rewrite out loud, place), else null — its exact length
   *  prices the try (StudioPlay; lib/voice/herVoice.ts herVoicePriceOf) */
  reused: { seconds: number; spoken: string; publicUrl: string } | null;
  busy: boolean;
  error: string | null;
  warning: string | null;
};

export function useHerVoice(opts: {
  video: boolean;
  characterId: string | null;
  agencyNames: readonly string[] | null;
  fields: readonly FieldSpec[] | null;
  draft: HerVoiceDraft | undefined;
}) {
  const rv = useAccount().rv === true;
  const want = rv && opts.video && !!opts.characterId;
  const listing = useAgencyVoicesWhen(want);
  const mine = useMemo(() => (want && listing ? voicesForNames(listing, opts.agencyNames ?? []) : []), [want, listing, opts.agencyNames]);
  const gate = useVoiceGate(want && mine.length > 0);
  const visible = want && mine.length > 0 && gate?.allowed === true && !!opts.fields;
  const [lip, setLip] = useState<LipModels>({});
  useEffect(() => {
    if (!visible) return;
    let live = true;
    void readLipModels().then((m) => live && setLip(m));
    return () => {
      live = false;
    };
  }, [visible]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const value = opts.draft ?? HER_VOICE_START;
  /** the line made last and what made it (reused by prepare() while the key is the same) */
  const lastLine = useRef<{ key: string; line: SayAnswer } | null>(null);
  /** the same line, readable at render (a ref is not): what the price reads */
  const [shownLine, setShownLine] = useState<{ key: string; seconds: number; spoken: string; publicUrl: string } | null>(null);
  const keyNow = mine[0] && opts.characterId ? JSON.stringify([opts.characterId, mine[0].voice_id, value.text.trim(), value.spoken, value.place]) : "";
  const reused = shownLine && shownLine.key === keyNow ? { seconds: shownLine.seconds, spoken: shownLine.spoken, publicUrl: shownLine.publicUrl } : null;
  const audioIn = !!opts.fields && takesAudio(opts.fields);
  const families = useMemo(() => (visible && listing ? orbFamiliesOf(listing.map((v) => v.voice_id)) : {}), [visible, listing]);
  const active = visible && value.on && !!value.text.trim();
  const ui: HerVoiceUi = { visible, voice: mine[0] ?? null, families, places: gate?.places ?? [], lip, audioIn, value, active, reused, busy, error, warning };

  /** her line, then the video's inputs with it; null = stop (the reason is shown in the control) */
  const prepare = useCallback(
    async (fields: readonly FieldSpec[], inputs: Record<string, unknown>): Promise<{ inputs: Record<string, unknown>; stamp: HerVoiceStamp } | null> => {
      const voice = mine[0];
      if (!opts.characterId || !voice) return null;
      const method = methodFor(value.method, fields);
      setBusy(true);
      setError(null);
      setWarning(null);
      try {
        const body = { characterId: opts.characterId, voiceId: voice.voice_id, text: value.text.trim(), preset: "video" as const, place: value.place, engine: "auto" as const, spoken: value.spoken };
        const key = JSON.stringify([body.characterId, body.voiceId, body.text, body.spoken, body.place]);
        const kept = lastLine.current?.key === key && lastLine.current.line.publicUrl ? lastLine.current.line : null;
        const r = kept ?? (await sayLine(body));
        if (!kept) {
          lastLine.current = { key, line: r };
          if (r.publicUrl) setShownLine({ key, seconds: r.seconds, spoken: r.spoken, publicUrl: r.publicUrl });
        }
        if (!r.publicUrl) {
          setError(HER_VOICE_NEEDS_R2);
          return null;
        }
        const w = withHerVoice(fields, inputs, { method, spoken: r.spoken, seconds: r.seconds, publicUrl: r.publicUrl });
        if (!w.ok) {
          setError(w.error);
          return null;
        }
        if (w.cut) setWarning("Her line is longer than this model's longest video: its end will be cut.");
        else if (r.warning) setWarning(r.warning);
        return {
          inputs: w.inputs,
          stamp: { lineId: r.id, method, engine: method === "lipsync" ? value.engine : null, audioUrl: r.publicUrl, spoken: r.spoken, seconds: r.seconds },
        };
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return null;
      } finally {
        setBusy(false);
      }
    },
    [mine, opts.characterId, value],
  );
  return { ui, prepare };
}

/** the agency's voice listing (GET /api/trending/voices, once per page load), asked only when `on` — never for anyone
 *  off the RV gate. A failure = no voices: the control stays hidden. */
let listingRead: Promise<AgencyVoice[]> | null = null;
export function useAgencyVoicesWhen(on: boolean): AgencyVoice[] | null {
  const [got, setGot] = useState<AgencyVoice[] | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    listingRead ??= apiCall<{ voices?: unknown }>("GET", "/api/trending/voices", undefined, "voices")
      .then((r) => readVoices(r, () => {}))
      .catch(() => []);
    void listingRead.then((v) => live && setGot(v));
    return () => {
      live = false;
    };
  }, [on]);
  return on ? got : null;
}

"use client";

// RV1b (2026-12-05, docs/VOICE.md "The UI"): the client side of RealVoice.
//   - useVoiceGate: the account's `rv` flag (the layout's rvAllowed — no request at all for anyone else, so no 404 in their
//     console), then ONE GET /api/voice/places per page load (module promise) — 200 = on the gate (the places come with
//     it); 404 (or any failure) = not on it → nothing new renders, the page stays as it was.
//   - useVoiceLines: her lines (GET /api/voice/history?characterId=), newest first; `add` puts a new one in front.
//   - sayLine: POST /api/voice/say (the route's `error` text is thrown as the message, as apiCall does everywhere).
import { useCallback, useEffect, useState } from "react";
import { useAccount } from "@/components/shell/AppShell";
import { apiCall } from "@/lib/apiCall";
import type { VoiceLine } from "@/lib/voice/history";
import type { VoicePlace } from "@/lib/voice/places";

export type RvLine = VoiceLine & { url: string };
export type RvPreset = VoiceLine["preset"];
export type RvEngine = "auto" | "eleven_v3" | "eleven_v4";
export type RvGate = { allowed: boolean; places: VoicePlace[] };

export const RV_MAX_CHARS = 1500;
export const RV_PRESETS: readonly { id: RvPreset; label: string }[] = [
  { id: "voice_note", label: "Voice note" },
  { id: "video", label: "Video voice" },
  { id: "dry", label: "Dry" },
];
export const RV_ENGINES: readonly { id: RvEngine; label: string; title: string }[] = [
  { id: "auto", label: "Auto", title: "v4 for a clearly English line in a native English accent, v3 for everything else" },
  { id: "eleven_v3", label: "v3", title: "ElevenLabs v3" },
  { id: "eleven_v4", label: "v4", title: "ElevenLabs v4" },
];
/** "eleven_v4" → "v4" */
export const engineLabel = (e: string): string => /^eleven_(v\d+)$/.exec(e)?.[1] ?? e;
export const presetLabel = (p: string): string => RV_PRESETS.find((x) => x.id === p)?.label ?? p;

let gate: Promise<RvGate> | null = null;
function askGate(): Promise<RvGate> {
  gate ??= fetch("/api/voice/places", { cache: "no-store" })
    .then(async (r) => {
      if (!r.ok) return { allowed: false, places: [] };
      const j = (await r.json().catch(() => null)) as { places?: unknown } | null;
      return { allowed: true, places: Array.isArray(j?.places) ? (j.places as VoicePlace[]) : [] };
    })
    .catch(() => ({ allowed: false, places: [] }));
  return gate;
}

/** null while asking; then { allowed, places } */
export function useVoiceGate(want = true): RvGate | null {
  const listed = useAccount().rv === true;
  const on = want && listed;
  const [g, setG] = useState<RvGate | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    void askGate().then((x) => live && setG(x));
    return () => {
      live = false;
    };
  }, [on]);
  return on ? g : null;
}

export function useVoiceLines(characterId: string | null) {
  const [lines, setLines] = useState<RvLine[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!characterId) return;
    let live = true;
    apiCall<{ lines?: RvLine[] }>("GET", `/api/voice/history?characterId=${encodeURIComponent(characterId)}`, undefined, "voice history")
      .then((r) => {
        if (!live) return;
        setLines(Array.isArray(r.lines) ? r.lines : []);
        setError(null);
      })
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [characterId]);
  const add = useCallback((l: RvLine) => setLines((cur) => [l, ...(cur ?? []).filter((x) => x.id !== l.id)]), []);
  return { lines, error, add };
}

export type SayAnswer = {
  id: string;
  url: string;
  spoken: string;
  place: string | null;
  placeAuto: boolean;
  engine: string;
  engineReason?: string;
  chars: number;
  seconds: number;
  created_at: string;
  warning?: string;
  /** RV1c: the MP3's public https URL (R2 voice store), null on the local store */
  publicUrl?: string | null;
};
export type SayInput = { characterId: string; voiceId: string; text: string; preset: RvPreset; place: string; engine: RvEngine; spoken: boolean };

export const sayLine = (b: SayInput): Promise<SayAnswer> => apiCall<SayAnswer>("POST", "/api/voice/say", b, "voice");

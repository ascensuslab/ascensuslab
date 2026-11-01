"use client";

// The agency's model voices for the Characters pages (VO1, 2026-11-01 — opus5-changes/2026-11-01-agency-voices/BRIEF.md;
// docs/TRENDING.md "Agency voices (VO1)"): ONE GET /api/trending/voices per page mount (the server keeps the agency's
// listing an hour). Every row is read again here (readVoices — a sample off the agency's host or our storage is dropped,
// silently). A failure = no voices: the page shows the empty voice tile and the cards "No voice", as before — no toast;
// `error` says why (for a walk / the console, not shown).
import { useEffect, useState } from "react";
import { apiCall } from "@/lib/apiCall";
import { readVoices, type AgencyVoice } from "@/lib/trending/agencyVoices";
import { errText } from "./characterUi";

export type AgencyVoicesState = { voices: AgencyVoice[]; error: string | null };

const NONE: AgencyVoice[] = [];

export function useAgencyVoices(): AgencyVoicesState {
  const [got, setGot] = useState<AgencyVoicesState>({ voices: NONE, error: null });
  useEffect(() => {
    let on = true;
    apiCall<{ voices?: unknown }>("GET", "/api/trending/voices", undefined, "voices")
      .then((r) => on && setGot({ voices: readVoices(r, () => {}), error: null }))
      .catch((e) => on && setGot({ voices: NONE, error: errText(e) }));
    return () => {
      on = false;
    };
  }, []);
  return got;
}

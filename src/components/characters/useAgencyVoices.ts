"use client";

// The agency's model voices for the Characters pages (docs/TRENDING.md "Agency voices"): ONE GET /api/trending/voices
// per page mount (the server keeps the agency's listing an hour). Every row is read again here (readVoices — a sample
// off the agency's host or our storage is dropped, silently). A failure = no voices: the page shows the empty voice
// tile and the cards "No voice" — no toast; `error` says why (for a walk / the console, not shown). An account off the
// voices (200 { off: true }, a client account) is not asked again for the page's life.
import { useEffect, useState } from "react";
import { apiCall } from "@/lib/apiCall";
import { readVoices, type AgencyVoice } from "@/lib/trending/agencyVoices";
import { voicesOff } from "@/lib/voice/gate";
import { errText } from "./characterUi";

export type AgencyVoicesState = { voices: AgencyVoice[]; error: string | null };

const NONE: AgencyVoice[] = [];
/** the server said this account is off the agency voices (a client account): not asked again for the page's life */
let off = false;

export function useAgencyVoices(): AgencyVoicesState {
  const [got, setGot] = useState<AgencyVoicesState>({ voices: NONE, error: null });
  useEffect(() => {
    if (off) return;
    let on = true;
    apiCall<{ voices?: unknown }>("GET", "/api/trending/voices", undefined, "voices")
      .then((r) => {
        if (voicesOff(r)) off = true;
        if (on) setGot({ voices: readVoices(r, () => {}), error: null });
      })
      .catch((e) => on && setGot({ voices: NONE, error: errText(e) }));
    return () => {
      on = false;
    };
  }, []);
  return got;
}

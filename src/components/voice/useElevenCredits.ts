"use client";
// VE4 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the agency's ElevenLabs credits for a bar or a page
// (GET /api/voice/credits, behind the RV gate). Read when `on` turns true (the bar opens) and again, fresh, each time
// `again` changes (a run finished). Silent: a failed read is null (the counter shows nothing, nothing is blocked).
import { useEffect, useRef, useState } from "react";
import { useAccount } from "@/components/shell/AppShell";
import { elCreditsOfRoute, type ElCredits } from "@/lib/dubbing/credits";

async function readCredits(fresh: boolean): Promise<ElCredits | null> {
  try {
    const res = await fetch(`/api/voice/credits${fresh ? "?fresh=1" : ""}`, { cache: "no-store" });
    if (!res.ok) return null;
    return elCreditsOfRoute(await res.json());
  } catch {
    return null;
  }
}

export function useElevenCredits(on: boolean, again: string | number = 0): ElCredits | null {
  const allowed = useAccount().rv === true;
  const live = on && allowed;
  const [c, setC] = useState<ElCredits | null>(null);
  const first = useRef(true);
  useEffect(() => {
    if (!live) {
      first.current = true;
      return;
    }
    let alive = true;
    const fresh = !first.current;
    first.current = false;
    void readCredits(fresh).then((x) => alive && x && setC(x));
    return () => {
      alive = false;
    };
  }, [live, again]);
  return live ? c : null;
}

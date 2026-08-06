"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

// Which RunPod account funds this workspace, for DISPLAY only — the routing
// itself is decided server-side in persistAndSubmit. null = the standard app
// account (what clients are on), so callers render nothing at all; a name means
// this workspace runs on its own RunPod account.
//
// Kept out of useCredits on purpose: that hook's select feeds the credits
// balance in the rail, and PostgREST fails the WHOLE select if a column is
// missing — a cosmetic label must never be able to blank the balance. Here the
// error is swallowed instead, so a pre-migration environment simply shows no
// label. No realtime subscription either: pool assignment is admin-driven and
// changes about never.
export function useComputePool(): string | null {
  const [pool, setPool] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || !alive) return;
      const { data } = await supabase
        .from("profiles")
        .select("compute_pool")
        .eq("id", user.id)
        .maybeSingle();
      if (alive) setPool((data?.compute_pool as string | null) || null);
    })();
    return () => {
      alive = false;
    };
  }, []);

  return pool;
}

"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { DEFAULT_GENERATION_COST } from "@/lib/credits";
import { cachedUser } from "@/lib/useUser";

// Client-side credits balance (RLS-guarded read of the caller's profile) plus
// the DB-tunable per-generation cost. Balance updates arrive three ways:
// a "credits-changed" window event (after submit/refund), a Supabase Realtime
// subscription on the profile row (payments land via webhook), and the initial
// fetch.
// The user comes from cachedUser() (src/lib/useUser.ts, 2026-10-06): one /auth/v1/user per page
// for every instance and every refresh, instead of two-plus each (docs/INSTANT.md §1 rule 5).
export function useCredits() {
  const [credits, setCredits] = useState<number | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [username, setUsername] = useState<string | null>(null);
  const [cost, setCost] = useState<number>(DEFAULT_GENERATION_COST);

  const refresh = useCallback(async () => {
    const supabase = createClient();
    const user = await cachedUser();
    if (!user) {
      setCredits(null);
      setEmail(null);
      setUsername(null);
      return;
    }
    setEmail(user.email ?? null);
    const [{ data: prof }, { data: setting }] = await Promise.all([
      supabase.from("profiles").select("credits, username").eq("id", user.id).single(),
      supabase
        .from("app_settings")
        .select("value")
        .eq("key", "credit_cost_per_generation")
        .maybeSingle(),
    ]);
    setCredits(prof?.credits ?? null);
    setUsername(prof?.username ?? null);
    const n = Number(setting?.value);
    setCost(Number.isFinite(n) && n > 0 ? Math.round(n) : DEFAULT_GENERATION_COST);
  }, []);

  useEffect(() => {
    // async fetch — setState lands after the awaits, off the effect body
    queueMicrotask(refresh);
    window.addEventListener("credits-changed", refresh);

    // Live balance: profiles is in the realtime publication; RLS scopes events
    // to the caller's own row.
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    cachedUser().then((user) => {
      if (!user) return;
      // Unique name per mount: the browser client is a singleton, and two hook
      // instances (header + page) reusing one channel name would try to add
      // callbacks to an already-subscribed channel, which throws.
      channel = supabase
        .channel(`profile-credits-${crypto.randomUUID()}`)
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "profiles",
            filter: `id=eq.${user.id}`,
          },
          (payload) => {
            const next = (payload.new as { credits?: number }).credits;
            if (typeof next === "number") setCredits(next);
          },
        )
        .subscribe((status) => {
          // Catch any balance change that landed between the initial fetch
          // and the channel join — e.g. an admin grant during page load.
          if (status === "SUBSCRIBED") refresh();
        });
    });

    return () => {
      window.removeEventListener("credits-changed", refresh);
      if (channel) supabase.removeChannel(channel);
    };
  }, [refresh]);

  // Display name: username for internal-domain clients, else their email.
  return { credits, email, username, displayName: username ?? email, cost, refresh };
}

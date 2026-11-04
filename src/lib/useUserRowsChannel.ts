"use client";

// One Realtime channel on the signed-in user's own rows of a table (2026-09-26):
// the plumbing five hooks used to copy verbatim — getUser, a per-mount unique
// channel name, postgres_changes (every event) filtered to `user_id=eq.<id>`,
// subscribe(), removeChannel on unmount. Each caller keeps its own merge
// (`onRow`) and its own mount reads (`afterSubscribe`), which run right after
// subscribe() — where they ran before, so the channel is live before the first
// select — and not at all when there is no user, as before.
// The user is cachedUser() (src/lib/useUser.ts, 2026-10-06): one /auth/v1/user per page, not one
// per channel (docs/INSTANT.md §1 rule 5).
// TM1 (2026-11-04 — docs/TEAM.md): the filter is the ACCOUNT's id (accountIdOf — a member's rows are the owner's account's;
// an owner's own id as before); RLS (phase-by's acting_account_id) lets the person see them.

import { useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { accountIdOf, cachedUser } from "@/lib/useUser";

type Supabase = ReturnType<typeof createClient>;

export type AfterSubscribe = (ctx: {
  supabase: Supabase;
  /** true once this mount's effect was cleaned up (unmount, or a new `name`) */
  cancelled: () => boolean;
}) => Promise<void> | void;

/**
 * Subscribes once per (table, name) — callers pass fresh closures every
 * render without re-subscribing. `name` is the channel prefix; a uuid is
 * appended per mount because the browser client is a singleton and would
 * otherwise reuse a subscribed channel across StrictMode remounts (or two
 * mounted hooks) and throw. A row without an id (a DELETE's empty `new`) is
 * dropped before `onRow`.
 */
export function useUserRowsChannel<Row extends { id: string }>(
  table: string,
  name: string,
  onRow: (row: Row) => void,
  afterSubscribe: AfterSubscribe,
): void {
  // onRow is read at event time (the latest render's handler); afterSubscribe
  // is taken once per subscription, like the effect closure it replaces.
  const onRowRef = useRef(onRow);
  const afterRef = useRef(afterSubscribe);
  useEffect(() => {
    onRowRef.current = onRow;
    afterRef.current = afterSubscribe;
  });

  useEffect(() => {
    const supabase = createClient();
    const after = afterRef.current;
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    (async () => {
      const user = await cachedUser();
      if (!user || cancelled) return;

      channel = supabase
        .channel(`${name}-${crypto.randomUUID()}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table, filter: `user_id=eq.${accountIdOf(user.id)}` },
          (payload) => {
            const row = payload.new as Row | undefined;
            if (!row?.id) return;
            onRowRef.current(row);
          },
        )
        .subscribe();

      await after({ supabase, cancelled: () => cancelled });
    })();

    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, [table, name]);
}

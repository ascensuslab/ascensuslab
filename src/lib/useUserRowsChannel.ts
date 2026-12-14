"use client";

// One Realtime channel on the signed-in account's own rows of a table: getUser, a per-mount unique channel name,
// postgres_changes (every event) filtered to `user_id=eq.<id>`, subscribe(), removeChannel on unmount. Each caller keeps
// its own merge (`onRow`) and its own mount reads (`afterSubscribe`), which run right after subscribe() — so the channel
// is live before the first select — and not at all when there is no user.
// The user is cachedUser() (src/lib/useUser.ts): one answer per page, from the session's checked token (no request).
// The filter is the ACCOUNT's id (accountIdOf — a member's rows are the owner's account's; docs/TEAM.md); RLS lets the
// person see them.
// HB1 (2026-12-14): `onRow` also gets the event's type and Realtime's errors (a caller may ignore them), and `onStatus`
// (optional) each subscribe status: SUBSCRIBED on every (re)join, CHANNEL_ERROR, TIMED_OUT, CLOSED.

import { useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { accountIdOf, cachedUser } from "@/lib/useUser";

type Supabase = ReturnType<typeof createClient>;

/** the event around a row: INSERT / UPDATE, and Realtime's errors ([] = the record came whole; "Error 413: Payload Too
 *  Large" = every value over 64 bytes was left out) */
export type RowEvent = { eventType: string; errors: readonly string[] };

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
  onRow: (row: Row, ev: RowEvent) => void,
  afterSubscribe: AfterSubscribe,
  onStatus?: (status: string) => void,
): void {
  // onRow and onStatus are read at event time (the latest render's handlers); afterSubscribe is taken once per
  // subscription.
  const onRowRef = useRef(onRow);
  const afterRef = useRef(afterSubscribe);
  const statusRef = useRef(onStatus);
  useEffect(() => {
    onRowRef.current = onRow;
    afterRef.current = afterSubscribe;
    statusRef.current = onStatus;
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
            onRowRef.current(row, { eventType: payload.eventType, errors: Array.isArray(payload.errors) ? payload.errors : [] });
          },
        )
        .subscribe((status) => statusRef.current?.(status));

      await after({ supabase, cancelled: () => cancelled });
    })();

    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, [table, name]);
}

// scripts/feed-early-golden.mts only: src/lib/useUserRowsChannel.ts as it behaves — the user from memory (one microtask
// after the effect, so StrictMode's first run is cancelled before it subscribes, as cachedUser's answer is), subscribe(),
// then the caller's mount reads with the client — against the golden's fake world and its controller
// (globalThis.__feedEarlyChannel: who subscribed, a Realtime row pushed by hand, each pass's end). Never used by the app.
import { useEffect, useRef } from "react";

export type AfterSubscribe = (ctx: { supabase: unknown; cancelled: () => boolean }) => Promise<void> | void;
type Ctl = {
  subscribed: string[];
  on: (table: string, h: (row: { id?: string }) => void) => void;
  off: (table: string, h: (row: { id?: string }) => void) => void;
  passDone: (table: string) => void;
};

export function useUserRowsChannel<Row extends { id: string }>(table: string, name: string, onRow: (row: Row) => void, afterSubscribe: AfterSubscribe): void {
  const onRowRef = useRef(onRow);
  const afterRef = useRef(afterSubscribe);
  useEffect(() => {
    onRowRef.current = onRow;
    afterRef.current = afterSubscribe;
  });
  useEffect(() => {
    const g = globalThis as Record<string, unknown>;
    const ctl = g.__feedEarlyChannel as Ctl;
    const after = afterRef.current;
    let cancelled = false;
    const h = (row: { id?: string }) => {
      if (row?.id) onRowRef.current(row as Row);
    };
    void (async () => {
      await Promise.resolve();
      if (cancelled) return;
      ctl.on(table, h);
      ctl.subscribed.push(table);
      await after({ supabase: g.__feedEarlyDb, cancelled: () => cancelled });
      ctl.passDone(table);
    })();
    return () => {
      cancelled = true;
      ctl.off(table, h);
    };
  }, [table, name]);
}

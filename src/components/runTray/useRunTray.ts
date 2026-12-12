"use client";

// NT1: the running-jobs tray's data (the rules: src/lib/runTray/model.ts). Light on purpose — it runs on every page:
//   - the read: GET /api/run-tray, first a moment after the page's own reads (FIRST_READ_MS), then
//   - a new run of this person's (any tab, any device): Realtime on workflow_runs INSERTs filtered to started_by = the
//     person → one read (never the UPDATE events: a run's heartbeats would ship its whole row to every page);
//   - while a run is queued or running and the tab is shown: a read every TRAY_POLL_MS; nothing at all otherwise;
//   - the tab shown again / the window focused: one read (at most every FOCUS_GAP_MS).
// What this browser keeps (the × pressed, since when finished runs are news, folded) is in localStorage per person,
// and another tab's change lands here through the storage event.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { cachedUser } from "@/lib/useUser";
import {
  TRAY_POLL_MS,
  isMoving,
  readTrayAnswer,
  readTrayKept,
  trayKeptValue,
  trayKeyOf,
  trayRowsOf,
  withGone,
  type TrayKept,
  type TrayRun,
} from "@/lib/runTray/model";

const FIRST_READ_MS = 1_500;
const SOON_MS = 400;
const FOCUS_GAP_MS = 4_000;
const READ_TIMEOUT_MS = 15_000;

async function readTray(): Promise<TrayRun[] | null> {
  try {
    const res = await fetch("/api/run-tray", { cache: "no-store", signal: AbortSignal.timeout(READ_TIMEOUT_MS) });
    if (!res.ok) return null;
    return readTrayAnswer(await res.json()).runs;
  } catch {
    return null; // offline / the wait ran out: the next read tries again
  }
}

function loadKept(key: string): TrayKept {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(key);
  } catch {
    raw = null;
  }
  return readTrayKept(raw, Date.now());
}
function saveKept(key: string, k: TrayKept): void {
  try {
    window.localStorage.setItem(key, trayKeptValue(k));
  } catch {
    /* no storage: the tray forgets on reload */
  }
}

export function useRunTray(actorId: string) {
  const key = actorId ? trayKeyOf(actorId) : "";
  const [runs, setRuns] = useState<TrayRun[]>([]);
  const [kept, setKeptState] = useState<TrayKept | null>(null);
  const keptRef = useRef<TrayKept | null>(null);
  const setKept = useCallback(
    (f: (k: TrayKept) => TrayKept) => {
      if (!key) return;
      const next = f(keptRef.current ?? loadKept(key));
      keptRef.current = next;
      setKeptState(next);
      saveKept(key, next);
    },
    [key],
  );

  // what this browser keeps: read once per person (and its `since` written at once, so it holds), another tab's changes
  useEffect(() => {
    if (!key) return;
    const k = loadKept(key);
    keptRef.current = k;
    saveKept(key, k);
    queueMicrotask(() => setKeptState(k));
    const onStorage = (e: StorageEvent) => {
      if (e.key !== key) return;
      const n = readTrayKept(e.newValue, Date.now());
      keptRef.current = n;
      setKeptState(n);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [key]);

  // the reads: one at a time; asked meanwhile → one more after it
  const busy = useRef(false);
  const again = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRead = useRef(0);
  const alive = useRef(true);
  const read = useCallback(async () => {
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    try {
      do {
        again.current = false;
        lastRead.current = Date.now();
        const got = await readTray();
        if (got && alive.current) setRuns(got);
      } while (again.current && alive.current);
    } finally {
      busy.current = false;
    }
  }, []);
  const soon = useCallback(
    (ms = SOON_MS) => {
      if (timer.current) return;
      timer.current = setTimeout(() => {
        timer.current = null;
        void read();
      }, ms);
    },
    [read],
  );
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
  }, []);

  // the first read, a moment after the page's own
  useEffect(() => {
    if (!actorId) return;
    soon(FIRST_READ_MS);
  }, [actorId, soon]);

  // a new run of this person's, wherever it was started (INSERT only, filtered to the person)
  useEffect(() => {
    if (!actorId) return;
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;
    void (async () => {
      const user = await cachedUser();
      if (!user || cancelled) return;
      channel = supabase
        .channel(`run-tray-${crypto.randomUUID()}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "workflow_runs", filter: `started_by=eq.${actorId}` }, () => soon())
        .subscribe();
    })();
    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [actorId, soon]);

  // the poll while something moves (the tab shown), and the read on coming back
  const moving = runs.some((r) => isMoving(r.status));
  useEffect(() => {
    if (!moving) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void read();
    }, TRAY_POLL_MS);
    return () => clearInterval(t);
  }, [moving, read]);
  useEffect(() => {
    if (!actorId) return;
    const back = () => {
      if (document.visibilityState !== "visible" || Date.now() - lastRead.current < FOCUS_GAP_MS) return;
      soon(0);
    };
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    return () => {
      window.removeEventListener("focus", back);
      document.removeEventListener("visibilitychange", back);
    };
  }, [actorId, soon]);

  // the clock for the lines ("Running · 12 s", "Done · 3 min ago")
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), moving ? 1_000 : 30_000);
    return () => clearInterval(t);
  }, [moving]);

  const rows = useMemo(() => (kept ? trayRowsOf(runs, kept) : []), [runs, kept]);
  const dismiss = useCallback((ids: readonly string[]) => setKept((k) => withGone(k, ids, Date.now())), [setKept]);
  const fold = useCallback((folded: boolean) => setKept((k) => ({ ...k, folded })), [setKept]);
  return { rows, now, folded: kept?.folded ?? null, dismiss, fold, refresh: read };
}

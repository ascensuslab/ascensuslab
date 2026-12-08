"use client";

// A Studio's sessions (SS1; lib/studio/session.ts, /api/studio/sessions; OP9 A2: read through /api/studio/open): read once per visit, the open one kept in
// this browser per account (a session that went → the newest). While the page is on screen the open session is the one
// every Studio run and browser try is stamped with (`setOpenSession`). A write that fails toasts its words.
// SS1d: every change shows at once and saves behind — + makes the tab here (its id, the lowest free name), a rename or
// delete of a tab still being saved waits for that save; a save that fails undoes the change on screen and says so.
// SR2: `removeTries` takes picked tries out of a session the same way (at once, saved behind, put back if the save fails).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "@/components/ui/feedback";
import { SESSION_WORDS, filterOfSession, nextSessionName, openOf, setOpenSession, withOut, type SessionFilter, type StudioScope, type StudioSession } from "@/lib/studio/session";
import type { StudioOpen } from "@/lib/studio/openRead";
import { primeOpen } from "../openPrimed";
import { keptSessionOf, openUrlOf, takeStarted } from "../openEarly";
import { writeKept } from "../keep/useKept";
import { writeStudioHint } from "@/lib/studio/studioEarly";

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.error ?? `The sessions did not answer (${res.status}).`);
  return body;
}
const failed = (title: string) => (e: unknown) => toast({ kind: "err", title, detail: e instanceof Error ? e.message : String(e) });

export type Sessions = {
  /** null = still reading */
  list: StudioSession[] | null;
  open: StudioSession | null;
  /** what the strip reads (null until the sessions are read) */
  filter: SessionFilter | null;
  pick: (id: string) => void;
  add: () => void;
  rename: (id: string, name: string) => void;
  /** CL1: every try made so far leaves the session, whatever its state (the runs stay in History) */
  clear: (id: string) => void;
  /** the grouping only; the last one stays */
  remove: (id: string) => void;
  /** SR2: these tries (tile keys: a try's id, or `<run>#<take>`) leave the session; the runs stay in History */
  removeTries: (id: string, keys: readonly string[]) => void;
};

export function useSessions(studio: StudioScope, who: string): Sessions {
  const key = `studio-session:v1:${studio}`;
  const [list, setList] = useState<StudioSession[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  /** the saves of tabs made here, still on their way */
  const saving = useRef(new Map<string, Promise<unknown>>());
  /** whether the tab is on the server (a tab whose save failed is gone already: nothing more to send) */
  const saved = (id: string): Promise<boolean> => saving.current.get(id)?.then(() => true, () => false) ?? Promise.resolve(true);
  useEffect(() => {
    let live = true;
    const kept = keptSessionOf(studio, who);
    // OP9 A2: one same-origin read brings the sessions AND the open session's first strip page and its tries' states
    // (kept for useStudioRuns / useTries: openPrimed), instead of three reads one after the other
    // OP9 P: the read the press on a Studio link started (openEarly.ts) when it is this keeper's and this kept session's;
    // if that one failed, read again once here
    const url = openUrlOf(studio, kept);
    // OP9 first load: the next document load of /studio starts this same read itself (studioEarly.ts)
    if (studio === "all") writeStudioHint(who, kept);
    const early = studio === "all" ? takeStarted(who, kept) : null;
    (early ? early.catch(() => call<StudioOpen>(url)) : call<StudioOpen>(url))
      .then((b) => {
        if (!live) return;
        if (b.strip && b.stripKey) primeOpen({ stripKey: b.stripKey, strip: b.strip, viewIds: b.viewIds ?? [], views: b.views ?? {} });
        setList(b.sessions);
        setOpenId(openOf(b.sessions, kept)?.id ?? null);
      })
      .catch((e: unknown) => {
        if (!live) return;
        // unread: the strip shows every try, as before sessions
        setList([]);
        failed("Sessions were not read")(e);
      });
    return () => {
      live = false;
    };
  }, [studio, who, key]);
  const open = useMemo(() => list?.find((s) => s.id === openId) ?? list?.at(-1) ?? null, [list, openId]);
  useEffect(() => {
    setOpenSession(open?.id ?? null);
    return () => setOpenSession(null);
  }, [open?.id]);
  const pick = useCallback(
    (id: string) => {
      setOpenId(id);
      writeKept(key, who, id);
      if (studio === "all") writeStudioHint(who, id);
    },
    [key, who, studio],
  );
  const add = useCallback(() => {
    if (!list) return;
    const was = open?.id ?? null;
    const made: StudioSession = { id: crypto.randomUUID(), name: nextSessionName(list), studio: studio === "video" ? "video" : "image", earlier: false, at: Date.now() };
    setList((l) => [...(l ?? []), made]);
    pick(made.id);
    const save = call<{ session: StudioSession }>("/api/studio/sessions", { method: "POST", body: JSON.stringify({ studio, id: made.id, name: made.name }) })
      .then((b) => setList((l) => (l ?? []).map((s) => (s.id === made.id ? b.session : s))))
      .catch((e: unknown) => {
        setList((l) => (l ?? []).filter((s) => s.id !== made.id));
        if (was) pick(was);
        failed("No new session")(e);
        throw e;
      })
      .finally(() => saving.current.delete(made.id));
    saving.current.set(made.id, save);
  }, [list, open?.id, studio, pick]);
  // a rename and a delete show at once and save behind; a save that fails puts the session back as it was
  const rename = useCallback((id: string, name: string) => {
    const before = list?.find((s) => s.id === id);
    if (!before) return;
    setList((l) => (l ?? []).map((s) => (s.id === id ? { ...s, name } : s)));
    saved(id)
      .then((on): Promise<unknown> | null => (on ? call<{ session: StudioSession }>("/api/studio/sessions", { method: "PATCH", body: JSON.stringify({ id, name }) }) : null))
      .catch((e: unknown) => {
        setList((l) => (l ?? []).map((s) => (s.id === id ? { ...s, name: before.name } : s)));
        failed("Not renamed")(e);
      });
  }, [list]);
  const clear = useCallback((id: string) => {
    const before = list?.find((s) => s.id === id);
    if (!before) return;
    setList((l) => (l ?? []).map((s) => (s.id === id ? { ...s, cleared: Date.now() } : s)));
    toast({ kind: "ok", title: SESSION_WORDS.cleared, detail: SESSION_WORDS.clearLine });
    saved(id)
      .then((on): Promise<unknown> | null => (on ? call<{ session: StudioSession }>("/api/studio/sessions", { method: "PATCH", body: JSON.stringify({ id, clear: true, ...(before.mergedIds?.length ? { mergedIds: before.mergedIds } : {}) }) }) : null))
      .catch((e: unknown) => {
        setList((l) => (l ?? []).map((s) => (s.id === id ? { ...s, cleared: before.cleared } : s)));
        failed("Not cleared")(e);
      });
  }, [list]);
  const removeTries = useCallback((id: string, keys: readonly string[]) => {
    const before = list?.find((s) => s.id === id);
    if (!before || !keys.length) return;
    const ks = [...new Set(keys)];
    setList((l) => (l ?? []).map((s) => (s.id === id ? { ...s, out: withOut(s.out, ks) } : s)));
    toast({ kind: "ok", title: SESSION_WORDS.removed, detail: SESSION_WORDS.removedLine });
    saved(id)
      .then((on): Promise<unknown> | null => (on ? call<{ session: StudioSession }>("/api/studio/sessions", { method: "PATCH", body: JSON.stringify({ id, remove: ks, ...(before.mergedIds?.length ? { mergedIds: before.mergedIds } : {}) }) }) : null))
      .catch((e: unknown) => {
        // put back only these keys (another Remove made since keeps its own)
        setList((l) =>
          (l ?? []).map((s) => {
            if (s.id !== id) return s;
            const back = (s.out ?? []).filter((k) => !ks.includes(k) || before.out?.includes(k));
            return { ...s, out: back.length ? back : undefined };
          }),
        );
        failed("Not removed")(e);
      });
  }, [list]);
  const remove = useCallback(
    (id: string) => {
      if (!list || list.length < 2) return;
      const at = list.findIndex((s) => s.id === id);
      if (at < 0) return;
      const gone = list[at];
      const rest = list.filter((s) => s.id !== id);
      setList(rest);
      if (open?.id === id) pick(rest[Math.min(at, rest.length - 1)].id);
      toast({ kind: "ok", title: SESSION_WORDS.gone, detail: SESSION_WORDS.goneDetail });
      const mergedQ = gone.mergedIds?.length ? `&merged=${encodeURIComponent(gone.mergedIds.join(","))}` : "";
      saved(id)
        .then((on): Promise<unknown> | null => (on ? call<{ deleted: boolean }>(`/api/studio/sessions?id=${encodeURIComponent(id)}${mergedQ}`, { method: "DELETE" }) : null))
        .catch((e: unknown) => {
          setList((l) => (l ? [...l, gone].sort((a, b) => a.at - b.at) : l));
          failed("Not deleted")(e);
        });
    },
    [list, open?.id, pick],
  );
  const filter = useMemo<SessionFilter | null>(() => (open ? filterOfSession(open) : null), [open]);
  return { list, open, filter, pick, add, rename, clear, remove, removeTries };
}

"use client";

// A Studio's sessions (SS1; lib/studio/session.ts, /api/studio/sessions): read once per visit, the open one kept in
// this browser per account (a session that went → the newest). While the page is on screen the open session is the one
// every Studio run and browser try is stamped with (`setOpenSession`). A write that fails toasts its words.

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "@/components/ui/feedback";
import type { StudioKind } from "@/lib/studio/play";
import { SESSION_WORDS, setOpenSession, type SessionFilter, type StudioSession } from "@/lib/studio/session";
import { readKept, writeKept } from "../keep/useKept";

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
  adding: boolean;
  rename: (id: string, name: string) => void;
  /** the grouping only; the last one stays */
  remove: (id: string) => void;
};

export function useSessions(studio: StudioKind, who: string): Sessions {
  const key = `studio-session:v1:${studio}`;
  const [list, setList] = useState<StudioSession[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    let live = true;
    call<{ sessions: StudioSession[] }>(`/api/studio/sessions?studio=${studio}`)
      .then((b) => {
        if (!live) return;
        setList(b.sessions);
        const kept = readKept(key, who);
        setOpenId(typeof kept === "string" && b.sessions.some((s) => s.id === kept) ? kept : (b.sessions.at(-1)?.id ?? null));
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
    },
    [key, who],
  );
  const add = useCallback(() => {
    if (adding) return;
    setAdding(true);
    call<{ session: StudioSession }>("/api/studio/sessions", { method: "POST", body: JSON.stringify({ studio }) })
      .then((b) => {
        setList((l) => [...(l ?? []), b.session]);
        pick(b.session.id);
      })
      .catch(failed("No new session"))
      .finally(() => setAdding(false));
  }, [adding, studio, pick]);
  const rename = useCallback((id: string, name: string) => {
    call<{ session: StudioSession }>("/api/studio/sessions", { method: "PATCH", body: JSON.stringify({ id, name }) })
      .then((b) => setList((l) => (l ?? []).map((s) => (s.id === id ? b.session : s))))
      .catch(failed("Not renamed"));
  }, []);
  const remove = useCallback(
    (id: string) => {
      if (!list || list.length < 2) return;
      call<{ deleted: boolean }>(`/api/studio/sessions?id=${encodeURIComponent(id)}`, { method: "DELETE" })
        .then(() => {
          const at = list.findIndex((s) => s.id === id);
          const rest = list.filter((s) => s.id !== id);
          setList(rest);
          if (open?.id === id) pick(rest[Math.min(at, rest.length - 1)].id);
          toast({ kind: "ok", title: SESSION_WORDS.gone, detail: SESSION_WORDS.goneDetail });
        })
        .catch(failed("Not deleted"));
    },
    [list, open?.id, pick],
  );
  const filter = useMemo<SessionFilter | null>(() => (open ? { id: open.id, earlier: open.earlier } : null), [open]);
  return { list, open, filter, pick, add, adding, rename, remove };
}

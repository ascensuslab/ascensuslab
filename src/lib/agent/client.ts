// The in-app agent — the BROWSER side (Hairline A3, brief §5): the current thread (POST /api/agent/threads), older pages,
// a turn sent as an SSE stream read with fetch (POST …/messages — EventSource cannot POST), Stop (POST …/stop, then the
// stream ends itself; if it does not within 4 s the fetch is dropped). The live turn is drawn from the events into the
// SAME shape the server's threadView makes from the stored rows (src/lib/agent/view.ts), so a reload draws what streamed.
// Reviews the agent presents arrive over the reviews' own Realtime channel (src/lib/reviews/client.ts) — nothing here.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AgentPart, ToolPart, TurnView } from "@/lib/agent/view";
import { STOPPED_WORDS, compactedLine } from "@/lib/agent/view";
import type { Attachment } from "@/lib/agent/attachments";

/** a row of "Conversations" (GET /api/agent/threads?all=1) */
export type ThreadItem = { id: string; title: string | null; status: "open" | "archived"; created_at: string; last_message_at: string | null; current: boolean };

export type ThreadState = {
  thread: { id: string; title: string | null; running: boolean; created_at?: string } | null;
  turns: TurnView[];
  before: number | null;
  /** a turn is streaming (the composer locks; Stop replaces Send) */
  busy: boolean;
  /** the tool in flight (the working line names it), or null */
  working: string | null;
  error: string | null;
};

type Answer = { thread: { id: string; title: string | null; running: boolean; created_at?: string }; turns: TurnView[]; before: number | null };

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { cache: "no-store", ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`);
  return body as T;
}

/** Older turns first + newer: a turn cut by the page edge is merged by its id. */
export function mergeTurns(older: readonly TurnView[], newer: readonly TurnView[]): TurnView[] {
  const out = [...older];
  for (const t of newer) {
    const i = out.findIndex((x) => x.turnId === t.turnId);
    if (i === -1) out.push(t);
    else out[i] = { ...out[i]!, user: out[i]!.user ?? t.user, parts: [...out[i]!.parts, ...t.parts], costUsd: out[i]!.costUsd + t.costUsd, doneAt: t.doneAt ?? out[i]!.doneAt };
  }
  return out;
}

/** One SSE event applied to the live turn (pure; exported for the golden). */
export function applyEvent(t: TurnView, e: { type: string; [k: string]: unknown }): TurnView {
  const parts = [...t.parts];
  const last = parts[parts.length - 1];
  switch (e.type) {
    case "turn":
      return { ...t, turnId: String(e.turnId) };
    case "text": {
      const d = String(e.delta ?? "");
      if (last && last.type === "text") parts[parts.length - 1] = { type: "text", text: last.text + d };
      else parts.push({ type: "text", text: d });
      return { ...t, parts, doneAt: new Date().toISOString() };
    }
    case "tool": {
      const status = e.status as ToolPart["status"];
      if (status === "start") {
        parts.push({ type: "tool", name: String(e.name), status: "start", summary: "" });
        return { ...t, parts };
      }
      let i = parts.length - 1;
      while (i >= 0 && !(parts[i]!.type === "tool" && (parts[i] as ToolPart).name === e.name && (parts[i] as ToolPart).status === "start")) i--;
      const done: ToolPart = { type: "tool", name: String(e.name), status, summary: String(e.summary ?? ""), ms: Number(e.ms) || 0 };
      if (i >= 0) parts[i] = done;
      else parts.push(done);
      return { ...t, parts };
    }
    case "note":
      parts.push({ type: "note", text: String(e.text ?? ""), tone: e.tone === "red" ? "red" : "mute" });
      return { ...t, parts };
    case "compacted":
      parts.push({ type: "note", text: compactedLine(Number(e.folded) || 0), tone: "mute" });
      return { ...t, parts };
    case "error":
      parts.push({ type: "note", text: String(e.message ?? ""), tone: "red" });
      return { ...t, parts };
    case "cost":
      return { ...t, costUsd: Number(e.usd) || 0 };
    default:
      return t;
  }
}

/** The tool in flight in a live turn (the last tool line still at "start"), or null. */
export const toolInFlight = (t: TurnView | undefined): string | null => {
  const p = t?.parts.findLast((x: AgentPart) => x.type === "tool" && x.status === "start") as ToolPart | undefined;
  return p ? p.name : null;
};

export function useAgentThread(): ThreadState & {
  send: (text: string, ask?: string | null, attachments?: readonly Attachment[]) => Promise<void>;
  compact: () => Promise<void>;
  stop: () => Promise<void>;
  older: () => Promise<void>;
  fresh: () => Promise<void>;
  threads: () => Promise<ThreadItem[]>;
  open: (id: string) => Promise<void>;
} {
  const [s, setS] = useState<ThreadState>({ thread: null, turns: [], before: null, busy: false, working: null, error: null });
  const ref = useRef(s);
  useEffect(() => {
    ref.current = s;
  });
  const ctrl = useRef<AbortController | null>(null);

  const load = useCallback(async (fresh = false) => {
    try {
      const a = await call<Answer>("/api/agent/threads", { method: "POST", body: JSON.stringify(fresh ? { fresh: true } : {}) });
      setS((p) => ({ ...p, thread: a.thread, turns: a.turns, before: a.before, error: null }));
    } catch (e) {
      setS((p) => ({ ...p, error: e instanceof Error ? e.message : String(e) }));
    }
  }, []);
  useEffect(() => {
    void load();
    return () => ctrl.current?.abort();
  }, [load]);

  const older = useCallback(async () => {
    const { thread, before } = ref.current;
    if (!thread || !before) return;
    const a = await call<Answer>(`/api/agent/threads/${thread.id}/messages?before=${before}`);
    setS((p) => ({ ...p, turns: mergeTurns(a.turns, p.turns), before: a.before }));
  }, []);

  /** one turn: the owner's text (+ files), or {compact} = "Compact now" (no text; the thread folded into a summary) */
  const run = useCallback(async (body: { text?: string; ask?: string | null; attachments?: readonly Attachment[]; compact?: boolean }) => {
    const { thread, busy } = ref.current;
    const text = (body.text ?? "").trim();
    if (!thread || busy || (!body.compact && !text)) return;
    const at = new Date().toISOString();
    const atts = body.attachments?.length ? [...body.attachments] : undefined;
    const local: TurnView = body.compact
      ? { turnId: `local-${at}`, at, user: null, parts: [], costUsd: 0, doneAt: null, compact: true }
      : { turnId: `local-${at}`, at, user: { text, at, ...(atts ? { attachments: atts } : {}) }, parts: [], costUsd: 0, doneAt: null };
    setS((p) => ({ ...p, turns: [...p.turns, local], busy: true, working: null, error: null }));
    const update = (fn: (t: TurnView) => TurnView) =>
      setS((p) => {
        const turns = [...p.turns];
        turns[turns.length - 1] = fn(turns[turns.length - 1]!);
        return { ...p, turns, working: toolInFlight(turns[turns.length - 1]) };
      });
    const c = new AbortController();
    ctrl.current = c;
    let ended = false;
    try {
      const res = await fetch(`/api/agent/threads/${thread.id}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body.compact ? { compact: true } : { text, ...(body.ask ? { ask: body.ask } : {}), ...(atts ? { attachments: atts } : {}) }),
        signal: c.signal,
      });
      if (!res.ok || !res.body) {
        const b = (await res.json().catch(() => null)) as { error?: string } | null;
        update((t) => applyEvent(t, { type: "error", message: b?.error ?? `HTTP ${res.status}` }));
        ended = true;
        return;
      }
      const rd = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await rd.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i: number;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const frame = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const line = frame.split("\n").find((l) => l.startsWith("data: "));
          if (!line) continue;
          let e: { type: string; [k: string]: unknown };
          try {
            e = JSON.parse(line.slice(6));
          } catch {
            continue;
          }
          if (e.type === "done" || e.type === "error") ended = true;
          update((t) => applyEvent(t, e));
        }
      }
    } catch {
      /* the fetch dropped (Stop's fallback, the network): the words below */
    } finally {
      if (!ended) update((t) => applyEvent(t, { type: "note", text: STOPPED_WORDS, tone: "mute" }));
      ctrl.current = null;
      setS((p) => ({ ...p, busy: false, working: null }));
    }
  }, []);

  const stop = useCallback(async () => {
    const { thread } = ref.current;
    if (!thread) return;
    const c = ctrl.current;
    await call(`/api/agent/threads/${thread.id}/stop`, { method: "POST", body: "{}" }).catch(() => null);
    // the stream ends itself within ~1.5 s; if it does not, drop it
    setTimeout(() => {
      if (ctrl.current === c) c?.abort();
    }, 4000);
  }, []);

  const send = useCallback((text: string, ask?: string | null, attachments?: readonly Attachment[]) => run({ text, ask, attachments }), [run]);
  const compact = useCallback(() => run({ compact: true }), [run]);
  const fresh = useCallback(() => load(true), [load]);
  const threads = useCallback(async () => (await call<{ threads: ThreadItem[] }>("/api/agent/threads?all=1")).threads, []);
  const open = useCallback(async (id: string) => {
    try {
      const a = await call<Answer>(`/api/agent/threads/${encodeURIComponent(id)}/open`, { method: "POST", body: "{}" });
      setS((p) => ({ ...p, thread: a.thread, turns: a.turns, before: a.before, error: null }));
    } catch (e) {
      setS((p) => ({ ...p, error: e instanceof Error ? e.message : String(e) }));
    }
  }, []);
  return { ...s, send, compact, stop, older, fresh, threads, open };
}

"use client";
// The Studio as Claude sees it, the page's side (MC1; lib/studio/live.ts). It sends what the Studio has open a moment
// after it changes and whenever the tab comes to the front (so the Studio last in front is the one Claude reads), looks
// for a prompt Claude wrote every LIVE_POLL_MS while the tab is in front, and reads the badge every BADGE_POLL_MS.
// `take` puts Claude's prompt in the box and answers true; false = not now (a custom engine is open), it keeps waiting.
// OP3 / B3 (2026-12-07 — the live walk saw a read every 3.3 s for ever on every open Studio): the 3 s look runs only while
// Claude is connected (a token used in the last 15 min); otherwise every IDLE_POLL_MS with the badge, and at once when the
// tab comes back. An unreadable answer re-arms the timer like a failed one; an unchanged badge keeps its object (no page redraw).

import { useEffect, useRef, useState } from "react";
import type { StudioKind } from "@/lib/studio/play";
import { BADGE_POLL_MS, LIVE_POLL_MS, LIVE_PUSH_MS, readLiveWrite, writeIsFresh, type ClaudeLink, type LiveState } from "@/lib/studio/live";

const URL_OF = "/api/studio/live";
type Sent = Omit<LiveState, "at">;

const IDLE_RECHECK_MS = 60_000;
/** the look while Claude is not connected — each one reads the badge too, so a Claude that starts working (get_studio /
 *  write_prompt stamp its token) switches the page to LIVE_POLL_MS within this long */
const IDLE_POLL_MS = 15_000;

const sameLink = (a: ClaudeLink | null, b: ClaudeLink) => !!a && a.connected === b.connected && a.hasToken === b.hasToken && a.lastUsedAt === b.lastUsedAt;

export function useLive(studio: StudioKind, state: Sent | null, take: (prompt: string) => boolean): ClaudeLink | null {
  const [link, setLink] = useState<ClaudeLink | null>(null);
  const key = state ? JSON.stringify(state) : "";
  const keyRef = useRef(key);
  const takeRef = useRef(take);
  const hasTokenRef = useRef<boolean | null>(null);
  useEffect(() => {
    keyRef.current = key;
    takeRef.current = take;
  });

  // send: only when Claude MCP is linked (or not yet known); skip idle PUT traffic for users without a token
  useEffect(() => {
    if (!key || hasTokenRef.current === false) return;
    const t = setTimeout(() => {
      if (hasTokenRef.current !== false) send(key);
    }, LIVE_PUSH_MS);
    return () => clearTimeout(t);
  }, [key]);
  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState === "visible" && keyRef.current && hasTokenRef.current !== false) send(keyRef.current);
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    return () => {
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("focus", onShow);
    };
  }, []);

  // look for Claude's prompt; pause polling when the user has no Claude MCP token (re-check at most once per minute on focus)
  useEffect(() => {
    let live = true;
    let lastBadge = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const done = new Set<string>();
    let connected = false;
    const again = () => {
      if (!live || hasTokenRef.current === false) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void tick(), connected ? LIVE_POLL_MS : IDLE_POLL_MS);
    };
    const tick = async (forceBadge = false) => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      const badge = forceBadge || !connected || now - lastBadge >= BADGE_POLL_MS;
      if (badge) lastBadge = now;
      const r = await fetch(`${URL_OF}?studio=${studio}${badge ? "&claude=1" : ""}`, { cache: "no-store" }).catch(() => null);
      const a = r?.ok ? ((await r.json().catch(() => null)) as { write?: unknown; claude?: ClaudeLink } | null) : null;
      if (!live) return;
      if (!a) return again();
      if (a.claude) {
        const c = a.claude;
        setLink((was) => (sameLink(was, c) ? was : c));
        hasTokenRef.current = c.hasToken;
        connected = c.connected;
      }
      const w = readLiveWrite(a.write);
      if (w && !done.has(w.id)) {
        if (!writeIsFresh(w, Date.now()) || takeRef.current(w.prompt)) {
          done.add(w.id);
          void fetch(`${URL_OF}?studio=${studio}&id=${w.id}`, { method: "DELETE" }).catch(() => {});
        }
      }
      again();
    };
    const onFocus = () => {
      if (document.visibilityState !== "visible") return;
      if (hasTokenRef.current === false && Date.now() - lastBadge < IDLE_RECHECK_MS) return;
      if (timer) clearTimeout(timer);
      void tick(hasTokenRef.current === false);
    };
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("focus", onFocus);
    void tick(true);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("focus", onFocus);
      if (timer) clearTimeout(timer);
    };
  }, [studio]);

  return link;
}

function send(body: string) {
  void fetch(URL_OF, { method: "PUT", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
}

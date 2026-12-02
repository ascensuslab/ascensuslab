"use client";
// The Studio as Claude sees it, the page's side (MC1; lib/studio/live.ts). It sends what the Studio has open a moment
// after it changes and whenever the tab comes to the front (so the Studio last in front is the one Claude reads), looks
// for a prompt Claude wrote every LIVE_POLL_MS while the tab is in front, and reads the badge every BADGE_POLL_MS.
// `take` puts Claude's prompt in the box and answers true; false = not now (a custom engine is open), it keeps waiting.

import { useEffect, useRef, useState } from "react";
import type { StudioKind } from "@/lib/studio/play";
import { BADGE_POLL_MS, LIVE_POLL_MS, LIVE_PUSH_MS, readLiveWrite, writeIsFresh, type ClaudeLink, type LiveState } from "@/lib/studio/live";

const URL_OF = "/api/studio/live";
type Sent = Omit<LiveState, "at">;

export function useLive(studio: StudioKind, state: Sent | null, take: (prompt: string) => boolean): ClaudeLink | null {
  const [link, setLink] = useState<ClaudeLink | null>(null);
  const key = state ? JSON.stringify(state) : "";
  const keyRef = useRef(key);
  const takeRef = useRef(take);
  useEffect(() => {
    keyRef.current = key;
    takeRef.current = take;
  });

  // send: a moment after a change, and at once when the tab comes back to the front
  useEffect(() => {
    if (!key) return;
    const t = setTimeout(() => send(key), LIVE_PUSH_MS);
    return () => clearTimeout(t);
  }, [key]);
  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState === "visible" && keyRef.current) send(keyRef.current);
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    return () => {
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("focus", onShow);
    };
  }, []);

  // look for Claude's prompt; the badge every BADGE_POLL_MS
  useEffect(() => {
    let live = true;
    let lastBadge = 0;
    const done = new Set<string>();
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      const badge = Date.now() - lastBadge >= BADGE_POLL_MS;
      if (badge) lastBadge = Date.now();
      const r = await fetch(`${URL_OF}?studio=${studio}${badge ? "&claude=1" : ""}`, { cache: "no-store" }).catch(() => null);
      if (!live || !r?.ok) return;
      const a = (await r.json().catch(() => null)) as { write?: unknown; claude?: ClaudeLink } | null;
      if (!live || !a) return;
      if (a.claude) setLink(a.claude);
      const w = readLiveWrite(a.write);
      if (!w || done.has(w.id)) return;
      if (writeIsFresh(w, Date.now()) && !takeRef.current(w.prompt)) return;
      done.add(w.id);
      void fetch(`${URL_OF}?studio=${studio}&id=${w.id}`, { method: "DELETE" }).catch(() => {});
    };
    void tick();
    const t = setInterval(() => void tick(), LIVE_POLL_MS);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [studio]);

  return link;
}

function send(body: string) {
  void fetch(URL_OF, { method: "PUT", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
}

"use client";

// DB1 (2026-12-12, docs/changes/2026-12-12-dubbing.md): the client side of Dubbing.
//   - useDubs: the account's dubs (GET /api/voice/dubbing), then every dub still working is asked again
//     (GET /api/voice/dubbing/<id>) every DUB_POLL_MS, one at a time — the list is the server's, so a reload picks the
//     polling up where it was. `add` puts a new dub in front; `remove` deletes one (DELETE).
//   - startDub: POST /api/voice/dubbing (the route's `error` text is thrown as the message).
//   - readVideoSeconds (DB2): a picked file's length, read in the browser from its metadata (nothing played) — the
//     price estimate before the dub starts (lib/dubbing/price.ts).
import { useCallback, useEffect, useRef, useState } from "react";
import { apiCall } from "@/lib/apiCall";
import type { DubView } from "@/lib/dubbing/view";

export const DUB_POLL_MS = 5000;

export type DubBody = {
  source: { kind: "upload"; url: string; filename?: string };
  target: string;
  sourceLang: string;
  similarity: number;
  start: number | null;
  end: number | null;
  durationSec: number | null;
  name?: string;
};

/** A video file's length in seconds, from its metadata (a detached, muted element; never played), or null. */
export function readVideoSeconds(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    const done = (s: number | null) => {
      URL.revokeObjectURL(url);
      v.removeAttribute("src");
      resolve(s);
    };
    v.onloadedmetadata = () => done(Number.isFinite(v.duration) && v.duration > 0 ? v.duration : null);
    v.onerror = () => done(null);
    v.src = url;
  });
}

export async function startDub(body: DubBody): Promise<DubView> {
  const r = await apiCall<{ dub: DubView }>("POST", "/api/voice/dubbing", body, "dubbing");
  return r.dub;
}

export function useDubs() {
  const [dubs, setDubs] = useState<DubView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** a dub's last poll failure (shown on its card; the polling goes on) */
  const [pollErrors, setPollErrors] = useState<Record<string, string>>({});
  const dubsRef = useRef<DubView[] | null>(null);
  dubsRef.current = dubs;

  useEffect(() => {
    let live = true;
    apiCall<{ dubs?: DubView[] }>("GET", "/api/voice/dubbing", undefined, "dubbing")
      .then((r) => live && setDubs(Array.isArray(r.dubs) ? r.dubs : []))
      .catch((e) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, []);

  const put = useCallback((d: DubView) => setDubs((cur) => (cur ? cur.map((x) => (x.id === d.id ? d : x)) : cur)), []);

  // the polling: one loop while any dub is working
  const working = (dubs ?? []).some((d) => d.state === "working");
  useEffect(() => {
    if (!working) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = async () => {
      for (const d of (dubsRef.current ?? []).filter((x) => x.state === "working")) {
        if (!live) return;
        try {
          const r = await apiCall<{ dub: DubView }>("GET", `/api/voice/dubbing/${encodeURIComponent(d.id)}`, undefined, "dubbing");
          if (!live) return;
          put(r.dub);
          setPollErrors((m) => (m[d.id] ? Object.fromEntries(Object.entries(m).filter(([k]) => k !== d.id)) : m));
        } catch (e) {
          if (!live) return;
          setPollErrors((m) => ({ ...m, [d.id]: e instanceof Error ? e.message : String(e) }));
        }
      }
      if (live) timer = setTimeout(tick, DUB_POLL_MS);
    };
    timer = setTimeout(tick, 1500);
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [working, put]);

  const add = useCallback((d: DubView) => setDubs((cur) => [d, ...(cur ?? []).filter((x) => x.id !== d.id)]), []);
  const remove = useCallback(async (id: string) => {
    await apiCall<{ ok: boolean }>("DELETE", `/api/voice/dubbing/${encodeURIComponent(id)}`, undefined, "dubbing");
    setDubs((cur) => (cur ? cur.filter((x) => x.id !== id) : cur));
  }, []);

  return { dubs, error, pollErrors, add, remove };
}

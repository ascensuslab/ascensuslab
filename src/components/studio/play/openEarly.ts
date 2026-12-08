"use client";

// OP9 "P" (2026-12-08, the waterfall of walk 4: the open read started ~318 ms after the click — the RSC request, then the
// script and hydration — and took ~450 ms; strip on screen at ~895 ms): the Studio's open read starts at the press of a
// link that leads to the Studio (pointerdown, else the click — the top bar, Open in Studio, any <a href="/studio…">),
// from the app shell, with the session this browser keeps; `useSessions` takes it over when it is fresh, for the same
// keeper and the same kept session, else reads as before. Nothing on the server changes: the same GET, as private and
// uncached as ever; a router prefetch of /studio never starts it. A press that leads nowhere (a new tab, a modified
// click, already on the Studio) starts nothing. An answer nobody takes costs its bytes only.

import { useEffect } from "react";
import { isSessionId, type StudioScope } from "@/lib/studio/session";
import type { StudioOpen } from "@/lib/studio/openRead";
import { readKept, useKeeper } from "./keep/useKept";

const FRESH_MS = 10_000;
const STUDIO_PATH = "/studio";

/** the session this browser keeps open for a Studio (US1: the unified Studio falls back to the split ones'). */
export function keptSessionOf(studio: StudioScope, who: string): string | null {
  const kept = readKept(`studio-session:v1:${studio}`, who) ?? (studio === "all" ? (readKept("studio-session:v1:image", who) ?? readKept("studio-session:v1:video", who)) : null);
  return typeof kept === "string" && isSessionId(kept) ? kept : null;
}
/** the open read's URL (the one useSessions asks). Pure. */
export const openUrlOf = (studio: StudioScope, kept: string | null): string => `/api/studio/open?studio=${studio}${kept ? `&kept=${kept}` : ""}`;

/** whether a press on this link leads to the Studio page in this tab: same origin, the path /studio (not
 *  /studio/templates …), a plain left press (no new tab / window / download), the page not already the Studio. Pure. */
export function leadsToStudio(a: { href: string; target?: string; download?: boolean }, ev: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }, here: { origin: string; pathname: string }): boolean {
  if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return false;
  if ((a.target && a.target !== "_self") || a.download) return false;
  if (here.pathname === STUDIO_PATH) return false;
  let u: URL;
  try {
    u = new URL(a.href, here.origin);
  } catch {
    return false;
  }
  return u.origin === here.origin && u.pathname === STUDIO_PATH;
}

type Started = { who: string; kept: string | null; at: number; answer: Promise<StudioOpen> };
let started: Started | null = null;

async function readOpen(url: string): Promise<StudioOpen> {
  const res = await fetch(url, { cache: "no-store" });
  const body = (await res.json().catch(() => null)) as (StudioOpen & { error?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.error ?? `The sessions did not answer (${res.status}).`);
  return body;
}

/** start the open read now (a second press within the freshness keeps the first) */
export function startOpen(who: string, kept: string | null, now = Date.now()): void {
  if (started && started.who === who && started.kept === kept && now - started.at <= FRESH_MS) return;
  const answer = readOpen(openUrlOf("all", kept));
  answer.catch(() => {}); // a failed early read is read again by useSessions; never an unhandled rejection
  started = { who, kept, at: now, answer };
}
/** the read started at the press, once — only for the same keeper and kept session, while fresh; else null (read now) */
export function takeStarted(who: string, kept: string | null, now = Date.now()): Promise<StudioOpen> | null {
  const s = started;
  if (!s || s.who !== who || s.kept !== kept || now - s.at > FRESH_MS) return null;
  started = null;
  return s.answer;
}
/** for the golden: forget it */
export function resetStarted(): void {
  started = null;
}

/** the app shell's listener: a press on a link to the Studio starts its open read */
export function useStudioEarlyOpen(): void {
  const who = useKeeper();
  useEffect(() => {
    const onPress = (ev: MouseEvent | PointerEvent) => {
      if (ev.type === "pointerdown" && (ev as PointerEvent).pointerType !== "mouse") return; // touch / pen: a scroll starts here too; their click comes
      const a = ev.target instanceof Element ? ev.target.closest("a[href]") : null;
      if (!(a instanceof HTMLAnchorElement)) return;
      if (!leadsToStudio({ href: a.href, target: a.target, download: a.hasAttribute("download") }, ev, window.location)) return;
      startOpen(who, keptSessionOf("all", who));
    };
    document.addEventListener("pointerdown", onPress, true);
    document.addEventListener("click", onPress, true);
    return () => {
      document.removeEventListener("pointerdown", onPress, true);
      document.removeEventListener("click", onPress, true);
    };
  }, [who]);
}

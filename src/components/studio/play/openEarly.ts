"use client";

// OP9 "P" (2026-12-08, the waterfall of walk 4: the open read started ~318 ms after the click — the RSC request, then the
// script and hydration — and took ~450 ms; strip on screen at ~895 ms): the Studio's open read starts at the press of a
// link that leads to the Studio (pointerdown, else the click — the top bar, Open in Studio, any <a href="/studio…">),
// from the app shell, with the session this browser keeps; `useSessions` takes it over when it is fresh, for the same
// keeper and the same kept session, else reads as before. Nothing on the server changes: the same GET, as private and
// uncached as ever; a router prefetch of /studio never starts it. A press that leads nowhere (a new tab, a modified
// click, already on the Studio) starts nothing. An answer nobody takes costs its bytes only.

import { pressedPathOf, type PressKeys, type PressLink } from "@/components/shell/warmRule";
import { isSessionId, type StudioScope } from "@/lib/studio/session";
import type { StudioOpen } from "@/lib/studio/openRead";
import { readKept } from "./keep/useKept";
import { openUrlOf, takeStudioEarly } from "@/lib/studio/studioEarly";

const FRESH_MS = 10_000;
const STUDIO_PATH = "/studio";

/** the session this browser keeps open for a Studio (US1: the unified Studio falls back to the split ones'). */
export function keptSessionOf(studio: StudioScope, who: string): string | null {
  const kept = readKept(`studio-session:v1:${studio}`, who) ?? (studio === "all" ? (readKept("studio-session:v1:image", who) ?? readKept("studio-session:v1:video", who)) : null);
  return typeof kept === "string" && isSessionId(kept) ? kept : null;
}
/** the open read's URL (the one useSessions asks and the boot script builds) — lib/studio/studioEarly.ts */
export { openUrlOf };

/** whether a press on this link leads to the Studio page in this tab: same origin, the path /studio (not
 *  /studio/templates …), a plain left press (no new tab / window / download), the page not already the Studio. Pure.
 *  OP10: the shell's one rule (shell/warmRule.ts) for the path /studio. */
export function leadsToStudio(a: PressLink, ev: PressKeys, here: { origin: string; pathname: string }): boolean {
  return pressedPathOf(a, ev, here) === STUDIO_PATH;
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
/** a taken early read (the press's or the document's) that has not answered by then is abandoned and useSessions asks
 *  the normal read (a stuck connection must not leave the Studio without its sessions until a reload) */
export const EARLY_DEADLINE_MS = 4_000;
/** `p`, or a rejection once `ms` pass without an answer (a late answer is then ignored). Never leaves a timer behind. */
export function withDeadline<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`early open read: no answer in ${ms} ms`)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}
/** the read started at the press, once — only for the same keeper and kept session, while fresh; else null (read now).
 *  What it hands over answers within `deadlineMs` of the take, or rejects (useSessions then reads again). */
export function takeStarted(who: string, kept: string | null, now = Date.now(), host?: Record<string, unknown>, deadlineMs = EARLY_DEADLINE_MS): Promise<StudioOpen> | null {
  // the document's own early read (studioEarly.ts, the boot script) is taken — and cleared — here too, every time
  const boot = takeStudioEarly(who, kept, host, now);
  const s = started;
  if (s && s.who === who && s.kept === kept && now - s.at <= FRESH_MS) {
    started = null;
    return withDeadline(s.answer, deadlineMs);
  }
  // the boot read answers null on any failure: anything but a clean answer rejects, so useSessions reads again
  return boot ? withDeadline(boot.then((b) => (isOpenAnswer(b) ? b : Promise.reject(new Error("early open read: no clean answer")))), deadlineMs) : null;
}
/** a clean answer of the open read (its sessions list at least) */
const isOpenAnswer = (b: unknown): b is StudioOpen => !!b && typeof b === "object" && Array.isArray((b as { sessions?: unknown }).sessions);
/** for the golden: forget it */
export function resetStarted(): void {
  started = null;
}
// OP10: the shell's listener is the warmers' table (shell/warmers.ts): its "/studio" row calls startOpen with the kept session.

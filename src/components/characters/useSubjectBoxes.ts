"use client";

// SA1: the person's box in each of these pictures (lib/subjectBox.ts), for the sheet's line-up (sheetFit.ts) — asked of
// GET /api/characters/subject-box once per URL per page life (the browser keeps the answers). The route fails → the
// picture's own shape (its 400 px variant's size, already loaded by the tile): the whole picture as the person. Unknown
// yet → absent (the tile keeps the plain fit until it is known).
// C3 (2026-12-13): useSheetBoxes — a group of the sheet re-lines once (sheetFit.ts nextLineUps): when all its boxes are
// settled, or at SHEET_FIT_CAP_MS and then once more when the rest are; one state change per group, not one re-render per
// answer.
import { useEffect, useMemo, useRef, useState } from "react";
import { readSubjectBox, wholeBox, type SubjectBox } from "@/lib/subjectBox";
import { thumbUrl } from "@/lib/thumb";
import { FIT_SIZES, SHEET_FIT_CAP_MS, fitGroupsOf, groupKeyOf, lineUpBoxes, nextLineUps, waitingGroups, type LineUps } from "./sheetFit";
import type { SlotSize } from "@/lib/characterSlots";

const known = new Map<string, SubjectBox | null>();
const asking = new Map<string, Promise<void>>();

function pictureShape(url: string): Promise<SubjectBox | null> {
  return new Promise((done) => {
    const im = new Image();
    im.decoding = "async";
    im.onload = () => done(im.naturalWidth > 0 && im.naturalHeight > 0 ? wholeBox(im.naturalWidth / im.naturalHeight) : null);
    im.onerror = () => done(null);
    im.src = thumbUrl(url, 400);
  });
}

function ask(url: string): Promise<void> {
  const going = asking.get(url);
  if (going) return going;
  const p = fetch(`/api/characters/subject-box?u=${encodeURIComponent(url)}`)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .then(async (j) => {
      known.set(url, readSubjectBox(j) ?? (await pictureShape(url)));
    })
    .finally(() => asking.delete(url));
  asking.set(url, p);
  return p;
}

/** a picture's box is settled: known, or its read failed and the fallback answered (null = none) */
const settled = (url: string): boolean => known.has(url);
const boxOf = (url: string): SubjectBox | null | undefined => known.get(url);

/** C3: the boxes the sheet uses — slot → her box, for `tiles` (slot → its picture's URL). Each group lines up once
 *  (sheetFit.ts nextLineUps): at once when its boxes are already known (a repeat visit), else when the last of them is
 *  settled, or SHEET_FIT_CAP_MS after it started waiting (counted from its tiles' first wait, across re-renders) and once
 *  more when the rest are in. Until then its tiles keep the plain fit (or its last line-up). */
export function useSheetBoxes(tiles: Readonly<Record<number, string>>): Readonly<Record<number, SubjectBox>> {
  const groups = useMemo(() => fitGroupsOf(tiles), [tiles]);
  const [held, setLineUps] = useState<LineUps>({});
  // a group whose boxes are all known lines up in this very render (a repeat visit's first render; its tiles just changed
  // to known pictures: no plain frame in between); the effect's steps then hold the same line-up
  const lineUps = useMemo(() => nextLineUps(held, groups, settled), [held, groups]);
  // when each group's tiles (its key) started waiting — the cap counts from there, not from the latest render
  const since = useRef(new Map<string, number>());
  useEffect(() => {
    let live = true;
    const step = (capped: SlotSize | null) => {
      if (live) setLineUps((prev) => nextLineUps(prev, groups, settled, capped));
    };
    // a box that landed between the render and this effect: no ask and no timer would step its group
    queueMicrotask(() => step(null));
    const asked = new Set<string>();
    for (const size of FIT_SIZES) for (const t of groups[size] ?? []) if (!settled(t.url) && !asked.has(t.url)) {
      asked.add(t.url);
      void ask(t.url).then(() => step(null));
    }
    const timers: ReturnType<typeof setTimeout>[] = [];
    const now = Date.now();
    for (const size of FIT_SIZES) {
      const key = `${size}\n${groupKeyOf(groups[size])}`;
      if (!groups[size]?.length || groups[size]!.every((t) => settled(t.url))) continue;
      if (!since.current.has(key)) since.current.set(key, now);
      timers.push(setTimeout(() => step(size), Math.max(0, since.current.get(key)! + SHEET_FIT_CAP_MS - now)));
    }
    return () => {
      live = false;
      for (const t of timers) clearTimeout(t);
    };
  }, [groups]);
  return useMemo(() => lineUpBoxes(groups, lineUps, boxOf), [groups, lineUps]);
}

/** the groups of `tiles` still waiting for their line-up (the golden's look) */
export const sheetWaiting = (tiles: Readonly<Record<number, string>>, lineUps: LineUps): SlotSize[] => waitingGroups(fitGroupsOf(tiles), lineUps);

/** the dev sheet preview (app/dev/sheet — no session, so no route) hands in the boxes its server measured */
export function seedSubjectBoxes(boxes: Readonly<Record<string, SubjectBox>>): void {
  for (const [u, b] of Object.entries(boxes)) if (!known.has(u)) known.set(u, b);
}

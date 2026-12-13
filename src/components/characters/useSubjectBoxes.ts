"use client";

// SA1: the person's box in each of these pictures (lib/subjectBox.ts), for the sheet's line-up (sheetFit.ts) — asked of
// GET /api/characters/subject-box once per URL per page life (the browser keeps the answers). The route fails → the
// picture's own shape (its 400 px variant's size, already loaded by the tile): the whole picture as the person. Unknown
// yet → absent (the tile keeps the plain fit until it is known).
import { useEffect, useState } from "react";
import { readSubjectBox, wholeBox, type SubjectBox } from "@/lib/subjectBox";
import { thumbUrl } from "@/lib/thumb";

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

/** url → her box, for the URLs known so far */
export function useSubjectBoxes(urls: readonly string[]): Readonly<Record<string, SubjectBox>> {
  const key = [...new Set(urls)].sort().join("\n");
  const [, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    const missing = key ? key.split("\n").filter((u) => !known.has(u)) : [];
    for (const u of missing) void ask(u).then(() => live && setTick((t) => t + 1));
    return () => {
      live = false;
    };
  }, [key]);
  const out: Record<string, SubjectBox> = {};
  for (const u of key ? key.split("\n") : []) {
    const b = known.get(u);
    if (b) out[u] = b;
  }
  return out;
}

/** the dev sheet preview (app/dev/sheet — no session, so no route) hands in the boxes its server measured */
export function seedSubjectBoxes(boxes: Readonly<Record<string, SubjectBox>>): void {
  for (const [u, b] of Object.entries(boxes)) if (!known.has(u)) known.set(u, b);
}

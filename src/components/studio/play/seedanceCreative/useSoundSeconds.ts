"use client";
// SC-1L (2026-12-14, docs/changes/2026-12-14-seedance-creative-one-list.md): the sounds' lengths, read in the browser
// (an <audio> element's metadata) once per file per visit — Seedance 2.5 takes reference sounds of 2–30 s, 30 s in all,
// and the bar says so before the press.
import { useEffect, useState } from "react";

/** url → seconds (null = could not be read); kept for the visit */
const known = new Map<string, number | null>();

function readSeconds(url: string): Promise<number | null> {
  return new Promise((done) => {
    const a = new Audio();
    a.preload = "metadata";
    const end = (s: number | null) => {
      a.onloadedmetadata = null;
      a.onerror = null;
      a.removeAttribute("src");
      a.load();
      done(s);
    };
    a.onloadedmetadata = () => end(Number.isFinite(a.duration) && a.duration > 0 ? a.duration : null);
    a.onerror = () => end(null);
    a.src = url;
  });
}

/** each sound's seconds: a number, null (could not be read) or undefined (still reading) */
export function useSoundSeconds(urls: readonly string[]): ReadonlyMap<string, number | null> {
  const key = urls.join("\n");
  const [, bump] = useState(0);
  useEffect(() => {
    let live = true;
    for (const u of urls) {
      if (known.has(u)) continue;
      void readSeconds(u).then((s) => {
        known.set(u, s);
        if (live) bump((n) => n + 1);
      });
    }
    return () => {
      live = false;
    };
    // the files, by url
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return known;
}

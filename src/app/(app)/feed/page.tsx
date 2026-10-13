// The Feed (Hairline, slice U1, 2026-10-12 — Hairline README §1 "Feed" + §2 "Lightbox"): the page is
// src/components/feed/FeedNext.tsx; its stylesheets load here (the pure goldens import the components — tsx loads no
// CSS): the Feed's own (feed.css) and the Hairline lightbox's (lightbox.css). Shell + auth: (app)/layout.tsx.

import "@/components/feed/feed.css";
import "@/components/lightbox/lightbox.css";
import FeedNext from "@/components/feed/FeedNext";

/** `/feed?character=<id>` ("Open in the Feed" from a character page, U5): that character is the picked filter —
 *  read here on the server and passed down, so the client's first render already has it (no setState in an effect). */
export default async function FeedPage({ searchParams }: { searchParams: Promise<{ character?: string | string[] }> }) {
  const sp = await searchParams;
  const c = Array.isArray(sp.character) ? sp.character[0] : sp.character;
  return <FeedNext initialCharacter={c && /^[\w-]{1,64}$/.test(c) ? c : null} />;
}

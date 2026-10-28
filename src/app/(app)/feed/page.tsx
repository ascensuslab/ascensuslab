// The Feed (Hairline, slice U1, 2026-10-12 — Hairline README §1 "Feed" + §2 "Lightbox"): the page is
// src/components/feed/FeedNext.tsx; its stylesheets load here (the pure goldens import the components — tsx loads no
// CSS): the Feed's own (feed.css) and the Hairline lightbox's (lightbox.css). Shell + auth: (app)/layout.tsx.

import "@/components/feed/feed.css";
import "@/components/lightbox/lightbox.css";
import "@/components/trending/trending.css"; // AR5: Select mode's parts (the set bar, the checkbox, the phone's action bar)
import "@/components/saved/saved.css"; // SO1: Save to… — the lightbox's row, the set bar's picker, the phone's bookmark
import FeedNext from "@/components/feed/FeedNext";
import { createAdminClient } from "@/lib/supabase/server";
import { trashReadyServer } from "@/lib/saved/trash";

/** `/feed?character=<id>` ("Open in the Feed" from a character page, U5): that character is the picked filter —
 *  read here on the server and passed down, so the client's first render already has it (no setState in an effect). */
export default async function FeedPage({ searchParams }: { searchParams: Promise<{ character?: string | string[] }> }) {
  const sp = await searchParams;
  const c = Array.isArray(sp.character) ? sp.character[0] : sp.character;
  // AR5: is the Trash there (phase-bk)? — asked here, once per instance, so the browser never asks for a column that is
  // not there yet (its reads leave the trashed_at filter off; Move to Trash answers the soft failure itself)
  const trashReady = await trashReadyServer(createAdminClient());
  return <FeedNext initialCharacter={c && /^[\w-]{1,64}$/.test(c) ? c : null} trashReady={trashReady} />;
}

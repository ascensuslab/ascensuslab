// The Feed: the page is src/components/feed/FeedNext.tsx; its stylesheets load here (the pure goldens import the
// components — tsx loads no CSS): the Feed's own (feed.css) and the lightbox's (lightbox.css). Shell + auth:
// (app)/layout.tsx.

import "@/components/feed/feed.css";
import "@/components/lightbox/lightbox.css";
import "@/components/videoEditor/retouch.css"; // the lightbox's video retouch (LE2)
import "@/components/trending/trending.css"; // Select mode's parts (the set bar, the checkbox, the phone's action bar)
import "@/components/saved/saved.css"; // SO1: Save to… — the lightbox's row, the set bar's picker, the phone's bookmark
import "@/components/blueprints/blueprints.css"; // CTM1: the Native Export panel's dropdowns (bits.tsx Menu)
import "@/components/ctExport/ctExport.css"; // CT2b: Send to Content Tracker (the dialogs, a tile's mark, the lightbox's button)
import "@/components/ui/hoverTip.css"; // CT4: every tool explains itself on hover (ui/HoverTips)
import "@/components/ui/filters/filters.css"; // UF1: the Filter's Made by (Saved's people dropdown)
import { Suspense } from "react";
import FeedNext from "@/components/feed/FeedNext";
import { createAdminClient } from "@/lib/supabase/server";
import { trashReadyServer } from "@/lib/saved/trash";

/** The filters are in the address (feedUrl.ts), `/feed?character=<id>` ("Open in the Feed" from a character page)
 *  included: FeedNext reads them with useSearchParams (Suspense: the same pattern as Trending and History). */
export default async function FeedPage() {
  // is the Trash there? — asked here, once per instance, so the browser never asks for a column that is not there yet
  // (its reads leave the trashed_at filter off; Move to Trash answers the soft failure itself)
  const trashReady = await trashReadyServer(createAdminClient());
  return (
    <Suspense>
      <FeedNext trashReady={trashReady} />
    </Suspense>
  );
}

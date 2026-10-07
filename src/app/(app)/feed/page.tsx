// The Feed (2026-10-07, slice U5 — design/handoff-workflows-2026-10-07/CHANGES.md "Feed"): the gallery without the bar,
// every manual run through the Run sheet. At /feed while / stays the Studio (Fable: Daniel retires the bar only after he
// confirms the new surfaces — the flip / → Feed is one redirect later). The page is src/components/feed/FeedNext.tsx;
// its stylesheet loads here (the pure goldens import the components — tsx loads no CSS). Shell + auth: (app)/layout.tsx.

import "@/components/feed/feed.css";
import FeedNext from "@/components/feed/FeedNext";

export default function FeedPage() {
  return <FeedNext />;
}

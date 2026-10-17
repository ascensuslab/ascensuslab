// Reviews `/reviews` (R2, 2026-10-17 — Daniel: "remove the agent tab completely"; opus5-changes/2026-10-17-agent-tab/
// BRIEF.md §2): the board of the reviews Claude presents over MCP (present_review), by state, newest first — no thread,
// no composer, no Connect (the connector lives on Costs, /credits#connect). `/agent` redirects here (next.config.ts); the
// strip lights History. The board is src/components/reviews/ReviewsBoard.tsx; its stylesheet loads here (the goldens
// import the components — tsx loads no CSS). Shell + auth: (app)/layout.tsx.

import { Suspense } from "react";
import "@/components/reviews/reviews.css";
import ReviewsBoard from "@/components/reviews/ReviewsBoard";

export default function ReviewsPage() {
  return (
    <Suspense fallback={null}>
      <ReviewsBoard />
    </Suspense>
  );
}

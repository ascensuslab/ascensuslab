// Reviews `/reviews`: the board of the reviews Claude presents over MCP (present_review), by state, newest first. `/agent`
// redirects here (next.config.ts); the strip lights History. The board is src/components/reviews/ReviewsBoard.tsx; its
// stylesheet loads here (the goldens import the components — tsx loads no CSS). Shell + auth: (app)/layout.tsx.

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

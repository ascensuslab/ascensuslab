// An opened review, full width (Hairline A1, 2026-10-12 — round 7 CHANGES §5 / §6; the phone package §3; moved from
// /agent/reviews/[id] by R2, 2026-10-17 — the old URL redirects here): the page is src/components/reviews/ReviewPage.tsx;
// the reviews stylesheet and the Panel lightbox's (open the media big) load here.

import { Suspense } from "react";
import "@/components/reviews/reviews.css";
import "@/components/lightbox/lightbox.css";
import ReviewPage from "@/components/reviews/ReviewPage";

export default async function ReviewRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={null}>
      <ReviewPage id={id} />
    </Suspense>
  );
}

// An opened review, full width (Hairline A1, 2026-10-12 — round 7 CHANGES §5 / §6; the phone package §3): the page is
// src/components/agent/ReviewPage.tsx; the Agent tab's stylesheet and the Panel lightbox's (open the media big) load here.

import { Suspense } from "react";
import "@/components/agent/agent.css";
import "@/components/lightbox/lightbox.css";
import ReviewPage from "@/components/agent/ReviewPage";

export default async function ReviewRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={null}>
      <ReviewPage id={id} />
    </Suspense>
  );
}

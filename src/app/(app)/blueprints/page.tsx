// The old Blueprints test page (2026-11-24) gave way to Blueprint mode (Create · Studio, 2026-12-01 — handoff 9): its
// address now leads there, keeping a hand-off of reels (?reels=<ids>&for=<character>, Trending's and Saved's Select).

import { redirect } from "next/navigation";

export default async function OldBlueprints({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = new URLSearchParams();
  for (const k of ["reels", "for"] as const) {
    const v = sp[k];
    if (typeof v === "string" && v) q.set(k, v);
  }
  const s = q.toString();
  redirect(`/studio/blueprint${s ? `?${s}` : ""}`);
}

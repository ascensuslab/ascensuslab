// /studio/images — US1 (2026-12-05): Image Studio and Video Studio are merged into /studio.
// Redirects cleanly to /studio with all query parameters preserved (tagging kind=image when not already set so
// engine=character-swap and bare bookmarks land on the image side).

import { redirect } from "next/navigation";

export default async function ImagesStudioRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    if (typeof v === "string") qs.set(k, v);
    else if (Array.isArray(v) && typeof v[0] === "string") qs.set(k, v[0]);
  }
  if (!qs.has("kind")) qs.set("kind", "image");
  redirect(`/studio?${qs.toString()}`);
}

// The old Studio modes' addresses (/studio/wan · /studio/seedance · /studio/image). OS2 (2026-12-03, the owner: old
// generations "open an old, ruined version of the old Studio"): the old screens are no destination any more — every old
// address lands on today's Image or Video Studio with what it handed over (lib/studio/fromGeneration.ts
// legacyStudioTarget): ?from=<id> opens that output on today's model, ?reel(s)=&for= puts the reels in Character swap,
// ?photo=trending:<id> puts the post in Character swap. Anything else is a 404 (/studio/carousel is its own redirect).

import { notFound, redirect } from "next/navigation";
import { isStudioPath } from "@/components/studio/studioView";
import { legacyStudioTarget } from "@/lib/studio/fromGeneration";

export default async function StudioModePage({ params, searchParams }: { params: Promise<{ mode: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { mode } = await params;
  if (!isStudioPath(mode) || mode === "carousel") notFound();
  const sp = await searchParams;
  const one = (k: string): string | null => {
    const v = sp[k];
    return typeof v === "string" ? v : Array.isArray(v) ? (v[0] ?? null) : null;
  };
  redirect(legacyStudioTarget(mode, one));
}

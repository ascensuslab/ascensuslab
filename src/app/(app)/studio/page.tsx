"use client";

// The Studio's front door (ST1, 2026-11-26). SP1 (2026-11-27): the Studio is two pages, /studio/images and
// /studio/videos (src/components/studio/play/StudioPlay.tsx; docs/STUDIO.md); /studio opens the one used last (images the
// first time) with its address kept — ?open=<run> (a try of the other kind moves on to its own Studio), ?template=<id>,
// ?model=. A legacy address — /studio?mode=video|image|carousel&… or ?from=… — is replaced by the old mode's path with
// the other params kept (studioView.legacyStudioHref). Shell + auth live in (app)/layout.tsx.

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { LAST_STUDIO_KEY, STUDIO_PATH } from "@/lib/studio/play";
import { legacyStudioHref } from "@/components/studio/studioView";

function Page() {
  const sp = useSearchParams();
  const router = useRouter();
  const to = legacyStudioHref(sp?.toString() ?? "");
  useEffect(() => {
    if (to) return router.replace(`${to}${window.location.hash}`);
    let last: string | null = null;
    try {
      last = window.localStorage.getItem(LAST_STUDIO_KEY);
    } catch {
      /* no storage */
    }
    router.replace(`${STUDIO_PATH[last === "video" ? "video" : "image"]}${window.location.search}${window.location.hash}`);
  }, [to, router]);
  return null;
}

// Suspense: the page reads the address (useSearchParams) for the legacy redirect
export default function Studio() {
  return (
    <Suspense>
      <Page />
    </Suspense>
  );
}

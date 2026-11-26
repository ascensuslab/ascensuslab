"use client";

// The Studio (ST1, 2026-11-26): the Playground's generator with the team's characters, Trending reels, the Library and
// their own results one tap away (src/components/studio/play/StudioPlay.tsx; docs/STUDIO.md). A legacy address —
// /studio?mode=video|image|carousel&… or ?from=… (bookmarks, older History rows' Open in the Studio) — is replaced on
// the client by the old mode's path with the other params kept (studioView.legacyStudioHref). ?open=<run> opens a
// Studio try again. Shell + auth live in (app)/layout.tsx.

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import StudioPlay from "@/components/studio/play/StudioPlay";
import { legacyStudioHref } from "@/components/studio/studioView";
import "@/components/playground/playground.css";
import "@/components/lightbox/lightbox.css";
import "@/components/blueprints/blueprints.css";
import "@/components/studio/play/play.css";

function Page() {
  const sp = useSearchParams();
  const router = useRouter();
  const to = legacyStudioHref(sp?.toString() ?? "");
  useEffect(() => {
    if (to) router.replace(`${to}${window.location.hash}`);
  }, [to, router]);
  return to ? null : <StudioPlay />;
}

// Suspense: the page reads the address (useSearchParams) for the legacy redirect
export default function Studio() {
  return (
    <Suspense>
      <Page />
    </Suspense>
  );
}

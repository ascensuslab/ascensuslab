"use client";

// The Studio's front door (docs/STUDIO.md): four tiles, Continue, Recent runs (src/components/studio/door/StudioDoor.tsx).
// Each mode lives at /studio/<wan|seedance|image|carousel> ([mode]/page.tsx). A legacy address —
// /studio?mode=video|image|carousel&… (still in bookmarks, History rows and old links), or a hand-off with no mode — is
// replaced on the client by its path with the other params kept (studioView.legacyStudioHref; video → /studio/wan).
// Shell + auth live in (app)/layout.tsx.

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import StudioDoor from "@/components/studio/door/StudioDoor";
import { legacyStudioHref } from "@/components/studio/studioView";
import "@/components/studio/studio.css";
import "@/components/studio/door/door.css";

function Door() {
  const sp = useSearchParams();
  const router = useRouter();
  const to = legacyStudioHref(sp?.toString() ?? "");
  useEffect(() => {
    if (to) router.replace(`${to}${window.location.hash}`);
  }, [to, router]);
  return to ? null : <StudioDoor />;
}

// Suspense: the door reads the address (useSearchParams) for the legacy redirect
export default function Studio() {
  return (
    <Suspense>
      <Door />
    </Suspense>
  );
}

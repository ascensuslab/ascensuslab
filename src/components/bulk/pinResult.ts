"use client";

// Pin a result onto the pinboard — shared by the monitor rows and the lean
// lightbox. Same /api/pinboard contract as the studio's PinTray.

import { VIDEO_URL_RE } from "@/components/CardMedia";
import { toast } from "@/components/ui/feedback";

export async function pinResult(url: string, generationId?: string) {
  try {
    const res = await fetch("/api/pinboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url,
        kind: VIDEO_URL_RE.test(url) ? "video" : "image",
        generationId,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? "pin failed");
    window.dispatchEvent(new Event("rs-pins-changed"));
    toast({ kind: "ok", title: "Pinned", detail: "added to the pinboard" });
  } catch (e) {
    toast({ title: "Pin failed", detail: e instanceof Error ? e.message : String(e) });
  }
}

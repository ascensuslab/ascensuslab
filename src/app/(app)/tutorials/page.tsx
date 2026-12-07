// /tutorials — the Tutorials page was removed on 2026-12-01 (the owner: "ok remove tutorials too now", after Blueprints).
// The address goes on (307) to the Video Studio. The carousel recipe's data stays in src/lib/tutorials/carouselSwap.ts
// (the Engine menu's Character swap example and the character-swap golden read it).

import { redirect } from "next/navigation";
import { studioHref } from "@/lib/studio/studioHref";

export default function Tutorials() {
  redirect(studioHref("video"));
}

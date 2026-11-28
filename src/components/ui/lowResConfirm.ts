"use client";

// The 480p warning, one for every page that sends a video (Video Studio, Playground, Blueprints). The rule is
// lib/models/lowRes.ts; this asks. "Switch to 720p" sets the page's resolution and sends nothing, so the new price is
// seen before the next Generate.

import { ask } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/feedback";
import { lowResCheck, TEST_MAX_SECONDS, TEST_RESOLUTION } from "@/lib/models/lowRes";
import type { FieldSpec } from "@/lib/models/types";

/** true = send as it is. Asks only when lowResCheck does; `switchTo` puts the offered resolution on the page. */
export async function lowResOk(fields: readonly FieldSpec[], inputs: Record<string, unknown>, switchTo: (field: string, value: string | number) => void): Promise<boolean> {
  const c = lowResCheck(fields, inputs);
  if (!c) return true;
  const a = await ask({
    title: `You're on ${TEST_RESOLUTION}`,
    body: `We use ${TEST_RESOLUTION} for tests (${TEST_MAX_SECONDS} s clips) and ${c.upLabel} for final Reels. Continue in ${TEST_RESOLUTION}?`,
    confirmLabel: `Continue in ${TEST_RESOLUTION}`,
    altLabel: `Switch to ${c.upLabel}`,
    cancelLabel: null,
    danger: false,
  });
  if (a === "alt") {
    switchTo(c.field, c.up);
    toast({ kind: "ok", title: `Switched to ${c.upLabel}`, detail: "Check the price, then Generate." });
  }
  return a === "confirm";
}

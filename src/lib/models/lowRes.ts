// The 480p check before a video is sent (Bartolic, 2026-11-28: "a warning … when we are generating content in 480p";
// a 5 s clip at 480p is the test run, 720p is what final Reels are made at). Pure: the model's fields + the inputs about
// to be sent → whether to ask, and the resolution to offer instead. The dialog is components/ui/lowResConfirm.ts.

import type { FieldSpec } from "@/lib/models/types";

/** the resolution a test is made at */
export const TEST_RESOLUTION = "480p";
/** the longest clip that still counts as a test at 480p (seconds) */
export const TEST_MAX_SECONDS = 5;
/** the resolution final Reels are usually made at */
export const FINAL_RESOLUTION = "720p";

/** "480p" · "480P" · 480 → 480; anything else → null */
const pixelsOf = (v: unknown): number | null => {
  const m = /^(\d{3,4})p?$/i.exec(String(v ?? "").trim());
  return m ? Number(m[1]) : null;
};
/** a set length in seconds (Smart = -1, unset or unreadable → null) */
const secondsOf = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" ? parseFloat(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};

export type LowRes = {
  /** the field the resolution is sent in */
  field: string;
  /** the option to offer instead, as the model takes it ("720p", "720P") */
  up: string | number;
  /** how it reads ("720p") */
  upLabel: string;
};

/** Ask before sending? Only when the video goes out at 480p, the model offers more, and it is not a test (a set length
 *  of 5 s or less). The offer is 720p when the model has it, else the next step up. */
export function lowResCheck(fields: readonly FieldSpec[], inputs: Record<string, unknown>): LowRes | null {
  const f = fields.find((x) => x.name === "resolution" && !x.hidden && (x.options?.length ?? 0) > 1);
  if (!f) return null;
  const at = pixelsOf(f.name in inputs ? inputs[f.name] : f.default);
  if (at === null || at !== pixelsOf(TEST_RESOLUTION)) return null;
  const d = fields.find((x) => x.name === "duration");
  const seconds = secondsOf(d && d.name in inputs ? inputs[d.name] : d?.default);
  if (seconds !== null && seconds <= TEST_MAX_SECONDS) return null;
  const higher = (f.options ?? []).map((o) => ({ o, px: pixelsOf(o.value) })).filter((x) => x.px !== null && x.px > at);
  const pick = higher.find((x) => x.px === pixelsOf(FINAL_RESOLUTION)) ?? higher.sort((a, b) => a.px! - b.px!)[0];
  return pick ? { field: f.name, up: pick.o.value, upLabel: `${pick.px}p` } : null;
}

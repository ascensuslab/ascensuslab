// CT4 (2026-12-05, docs/changes/2026-12-05-ct4-confirm-and-hints.md) — the hover explanations of the set bars' tools and
// the lightbox's header buttons: one plain sentence each (the name is the button's own words). Drawn by
// components/ui/HoverTips on the pages that mount it (Saved, the Feed); elsewhere the buttons keep their native titles.
// The Content Tracker's own: lib/ctExport/ui.ts CT_HINTS.

export const TOOL_HINTS = {
  // the set bars
  selectAll: "Picks everything shown on the page.",
  clear: "Unpicks everything. Nothing is deleted.",
  saveTo: "Saves the selected items into one of your folders. Nothing is copied.",
  moveTo: "Moves the selected items into another of your folders.",
  download: "Downloads the selected originals as a zip.",
  copyIds: "Copies the selected items' ids, one per line.",
  compare: "Opens the selected items side by side in the Lightbox.",
  compareFew: "Pick 2 or more to compare them side by side.",
  moveTrash: "Moves them out of the Feed into Saved › Trash. Nothing is deleted; Restore brings them back.",
  recreate: "Recreates the selected posts with Qwen 2.1.",
  done: "Leaves Select mode and goes back to browsing.",
  // the lightbox's header
  sideBySide: "Shows this result next to the picture it was made from. Shortcut: C.",
  edit: "Opens a light retouch right here. Saving makes a new file; the original stays as it is.",
  raw: "Shows the picture without its colour grade (the LUT). Shortcut: L.",
  details: "Shows or hides the panel with this item's details. Shortcut: I.",
  downloadOne: "Downloads the original file.",
  close: "Closes the viewer. Shortcut: Esc.",
} as const;

/** RS1 (2026-12-14): Saved's Remove takes the save away, never the item — the sentence says where the selected items stay:
 *  generations in All generations, reels and carousels in the Trending Hub (`trends` / `generations` = how many of each) */
export function removeSayOf(all: boolean, trends: number, generations: number): string {
  const from = all ? "Saved" : "this folder";
  if (trends && generations) return `Takes them out of ${from}. Generations stay in All generations, reels and carousels in the Trending Hub.`;
  const stays = trends ? "the Trending Hub" : "All generations";
  return trends + generations > 1 ? `Takes them out of ${from}. They stay in ${stays}.` : `Takes it out of ${from}. It stays in ${stays}.`;
}

// RV1c (2026-12-05, docs/changes/2026-12-05-her-voice-rv1c.md) — the Video Studio's "Her voice" control: each setting
// explains itself on hover / keyboard focus (StudioPlay mounts HoverTips in the Video Studio). The lip-sync engines' price
// per second is the catalog's (useHerVoice perSecondOf), put in by herVoiceEngineSay.
export const HER_VOICE_HINTS = {
  on: "On: she says your line in her real cloned voice instead of the video model's own sound. Off: the video keeps the model's own sound.",
  text: (max: number) => `Type what she says in the video, up to ${max} characters.`,
  spoken: "On: your line is rewritten the way she would say it out loud before she says it. Off: she says exactly what you typed.",
  place: "Where she is talking. Adds that place's room sound and background noise to her voice (bedroom, car, street…). Auto picks the place from her line.",
  realVoice: "Her real cloned voice. The video is made without sound, then a second step moves her lips to match her line. Adds the lip-sync price.",
  imitation: "Not her real voice. The video model hears her line and says it itself, imitating her. One step, no extra cost.",
  imitationNoAudio: "Not her real voice: the video model would say her line itself. This model takes no audio, so it is not available here.",
  engineNote: { veed: "The one we tested.", sync3: "Not tested by us yet." } as Record<string, string>,
} as const;

/** a price per second as the control writes it: $0.013, $0.22 */
export const usdOf = (usd: number) => `$${usd < 0.1 ? usd.toFixed(3) : usd.toFixed(2)}`;

/** a lip-sync engine's hover sentence: its price per second (the catalog's), how many times the first engine's, its note */
export function herVoiceEngineSay(label: string, usd: number | null, baseUsd: number | null, baseLabel: string, note?: string): string {
  const times = usd !== null && baseUsd && label !== baseLabel && usd > baseUsd ? `, about ${Math.round(usd / baseUsd)} times ${baseLabel}` : "";
  const price = usd === null ? `Lip-sync by ${label}.` : `Lip-sync by ${label}: ${usdOf(usd)} per second of video${times}.`;
  return note ? `${price} ${note}` : price;
}

import type { ReactNode } from "react";
import type { EditFrom, SavedEdit } from "@/lib/editedMedia";

// LE2 (2026-12-05, Adam): the lightbox's Edit is a LIGHT retouch mode INSIDE the lightbox — same design, same stage, the
// Details panel becomes the retouch panel; only the retouch tools (body, face, skin, reshape). The full photo / video
// editors stay in the agency CRM. One contract for both kinds: the lightbox (Lightbox.tsx / PhoneLightbox.tsx) owns the
// frame (top strip, the stage's place, the side panel / the phone's sheet, Save · Download · Cancel); a kind's hook
// gives what goes in it.

export type RetouchOpts = {
  /** the media on the stage, fetchable from the app's origin */
  src: string;
  name: string;
  poster?: string;
  from?: EditFrom;
  /** < 700 px: the panel is the phone lightbox's bottom sheet */
  phone: boolean;
};

export type RetouchSession = {
  /** replaces the media on the lightbox's stage (sized by the stage) */
  stage: ReactNode;
  /** replaces the Details panel (desktop) / fills the bottom sheet (phone) */
  panel: ReactNode;
  /** the media is loaded and the tools work */
  ready: boolean;
  /** something was changed since open / the last reset */
  dirty: boolean;
  /** a progress line while preparing / rendering / saving ("Saving 42 %"), else null */
  busy: string | null;
  error: string | null;
  /** before / after (press-and-hold or toggle), null when the kind has none */
  compare: { on: boolean; set: (on: boolean) => void } | null;
  undo: (() => void) | null;
  redo: (() => void) | null;
  reset: () => void;
  /** renders the retouched file and saves it as a NEW item (saveEditedMedia); the original is never touched */
  save: () => Promise<SavedEdit>;
  /** renders the retouched file and downloads it */
  download: () => Promise<void>;
  /** the settings as plain JSON (sliders, mesh, pins, strokes, heals, zones): what the local editor's command line takes
   *  (`--settings`) to do the same on another picture. Absent where a kind has none. */
  settings?: () => unknown;
};

/** each kind exports a hook of this shape; `null` = not editing (the hook must stay cheap then) */
export type UseRetouch = (opts: RetouchOpts | null) => RetouchSession | null;

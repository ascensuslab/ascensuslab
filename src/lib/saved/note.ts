// Saved · the note a save carries (SN1, 2026-12-30 — Adam: the team saves Trending content to remake, and Daniel must
// know what is wanted from it: a free note, and an outfit when a specific one is asked for). PURE — the picker, the tile,
// the lightbox, the route, the store and the connector read it here.
//
// One text column holds both (saved_items.note, ≤ NOTE_MAX): the words, then the outfit as the last line,
// `Outfit: <the picture's address on our storage>`. An address elsewhere is not an outfit: it stays in the words.

import { storageKeySegments } from "@/lib/storagePath";

/** the column's limit (the route refuses a longer one) */
export const NOTE_MAX = 2000;

export type SavedNote = { words: string; outfit: string | null };
export const NO_NOTE: SavedNote = { words: "", outfit: null };

/** the words' own limit: what is left of NOTE_MAX is the outfit's line */
export const NOTE_WORDS_MAX = 1200;
const LINE = /(?:^|\n)Outfit: (https:\/\/\S+)\s*$/;

const isOutfit = (url: string): boolean => url.length <= NOTE_MAX - NOTE_WORDS_MAX - 10 && !!storageKeySegments(url);

/** the column → the words and the outfit */
export function readNote(raw: string | null | undefined): SavedNote {
  const s = (raw ?? "").trim();
  const m = LINE.exec(s);
  if (!m || !isOutfit(m[1])) return { words: s, outfit: null };
  return { words: s.slice(0, m.index).trim(), outfit: m[1] };
}

/** the words and the outfit → the column (null = no note) */
export function writeNote(n: SavedNote): string | null {
  const words = n.words.trim().slice(0, NOTE_WORDS_MAX).trim();
  const outfit = n.outfit && isOutfit(n.outfit) ? `Outfit: ${n.outfit}` : "";
  return [words, outfit].filter(Boolean).join("\n") || null;
}

export const hasNote = (n: SavedNote): boolean => !!n.words.trim() || !!n.outfit;

/** the first note among an item's saves (newest first) */
export function noteOfSaves(saves: readonly { note: string | null }[] | undefined): SavedNote | null {
  const s = saves?.find((x) => hasNote(readNote(x.note)));
  return s ? readNote(s.note) : null;
}

/** a save that goes because its folder already holds the same item: its note joins the kept one's (nothing asked for is
 *  lost); too long for one note → the kept one stays as it is */
export function joinNotes(kept: string | null, gone: string | null): string | null {
  if (!gone || kept === gone) return kept;
  if (!kept) return gone;
  const a = readNote(kept);
  const b = readNote(gone);
  const words = !b.words || a.words.includes(b.words) ? a.words : [a.words, b.words].filter(Boolean).join("\n");
  if (words.length > NOTE_WORDS_MAX) return kept;
  return writeNote({ words, outfit: a.outfit ?? b.outfit });
}

/** a note added to a save that may hold one already (several picked at once, or an item its folder already holds): the new
 *  words go under the kept ones, a new outfit takes the place of the old. Too long together → null (nothing written) */
export function addToNote(kept: string | null, more: string): string | null {
  const a = readNote(kept);
  const b = readNote(more);
  const words = !b.words || a.words.includes(b.words) ? a.words : [a.words, b.words].filter(Boolean).join("\n");
  return words.length > NOTE_WORDS_MAX ? null : writeNote({ words, outfit: b.outfit ?? a.outfit });
}

/** the save a note goes to, among an item's saves in a view (newest first): the one whose note is shown, else the newest */
export const noteSaveOf = <S extends { note: string | null }>(saves: readonly S[]): S | null => saves.find((s) => hasNote(readNote(s.note))) ?? saves[0] ?? null;

export const NOTE_COPY = {
  label: "Note",
  placeholder: "Write a note: what should be made from it?",
  attach: "Attach an outfit",
  attachTip: "Attach the outfit to wear, from the Library or your computer",
  changeTip: "Change the outfit",
  dropOutfit: "Remove the outfit",
  outfit: "Outfit to wear",
  outfitTip: "Open the outfit full size in a new tab",
  uploading: "Uploading…",
  upload: "Upload",
  uploadTip: "Choose a picture from your computer. You can also drop or paste one",
  back: "Back",
  pickOutfit: "Outfit",
  everyone: "Everyone",
  reading: "Loading…",
  none: "No outfits here yet. Upload a picture.",
  noMatch: "Nothing matches. Try another word.",
  add: "Add a note or an outfit",
  addTip: "Tell whoever makes it what you want, and attach an outfit",
  edit: "Edit",
  editTip: "Change the note or the outfit",
  // Trending, in no folder yet: the note goes with the save, so these open "Save to" on its note
  saveWith: "Save with a note or an outfit…",
  saveWithTip: "Choose the folder, then say what to make and attach an outfit",
  toolSaveTip: "Saves the selected items with a note and an outfit, for whoever makes them.",
  // several saves at once (Select mode, its right-click)
  tool: "Note & outfit",
  toolSay: "Writes a note and attaches an outfit to the selected items, for whoever makes them.",
  addN: (n: number) => (n === 1 ? "Add a note or an outfit" : `Add a note or an outfit to ${n.toLocaleString("en-US")} selected`),
  editOne: "Edit the note or the outfit",
  labelN: (n: number) => `Note for ${n.toLocaleString("en-US")} items`,
  added: (n: number) => (n === 1 ? "Note saved" : `Note added to ${n.toLocaleString("en-US")} items`),
  cleared: "Note removed",
  full: (n: number) => `${n === 1 ? "1 note is" : `${n} notes are`} already full: nothing was added there.`,
  save: "Save",
  cancel: "Cancel",
  /** the tile's tag when there is an outfit and no words */
  outfitOnly: "Outfit",
  tileTip: (n: SavedNote) => [n.words && `Note: ${n.words}`, n.outfit && "An outfit is attached. Open to see it"].filter(Boolean).join("\n"),
} as const;

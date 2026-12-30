"use client";

// UN1 (2026-12-17, Bartolic: "We need to be able to unsave content in sessions and anywhere really, in all generations
// too. It should be easy, like one click to unsave. Shouldn't be forced to navigate through some menus to unsave"; then
// "Should also probably be in a right-click feature, if it's saved"): the ONE Unsave. One press takes the item out of
// EVERY folder of the account — the pointers only: the picture, the video, the reel stay where they are. The toast says
// "Unsaved" and holds the Undo (the pointers come back from Trash, no reload). Where it is:
//   - a saved tile's corner on hover — All generations, the Studio's sessions, Trending / the Hub (UnsaveMark; the
//     saved tag steps left to make room); Saved's own tiles wear the same mark for Saved's Remove (the page's verb);
//   - the Studio's output header beside Save (session/SaveTries SaveButton);
//   - the Lightbox beside Save to… (SaveRows UnsaveRow — it reads itself whether the item is saved);
//   - the right-click menu, when what was clicked is saved (contentMenu/ContentMenu.tsx).
// The tags go at once (announceUnsaving → the marks readers drop them); the re-read after the write confirms it, or
// brings a tag back when the write failed.

import type { KeyboardEvent } from "react";
import { UNDO_MS, toast } from "@/components/ui/feedback";
import { announceUnsaving, savedFoldersNow, savedOutputsChanged, unsaveEverywhere } from "@/components/saved/useSaved";
import { restoreTrashRows } from "@/lib/trash/undo";
import { dropFeedEarly } from "@/lib/early/feedEarly";
import { dropSavedEarly } from "@/lib/early/savedEarly";
import { createClient } from "@/lib/supabase/client";
import type { SavedFolderNode } from "@/lib/saved/model";
import type { LbNote } from "@/components/saved/SavedNote";

export const UNSAVE_COPY = {
  unsave: "Unsave",
  tip: "Unsave: take it out of every Saved folder (Undo in the toast)",
  done: "Unsaved",
  doneDetail: (n: number) => `Taken out of Saved (${n} saves)`,
  undo: "Undo",
  undone: "Saved again",
  undoFailed: "Not saved again",
  failed: "Not unsaved",
} as const;

/** a bookmark with a minus — Saved's Remove glyph (TrendingSelect's `unsave`) */
export const UNSAVE_PATH = "M6.5 3.5h11v17l-5.5-4-5.5 4z M9.5 10h5";

export function UnsaveGlyph({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={UNSAVE_PATH} />
    </svg>
  );
}

/** a post as the Unsave names it: the whole post's pointer and, for a carousel, every picture's (`<id>#<n>`, 1-based) */
export function postTargetsOf(post: string, slides: number | null | undefined): string[] {
  const n = typeof slides === "number" && Number.isInteger(slides) && slides > 1 ? Math.min(slides, 40) : 0;
  return [post, ...Array.from({ length: n }, (_, i) => `${post}#${i + 1}`)];
}

const msgOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** what an Unsave (or its Undo: `back`) changed — the pages that patch their own marks listen (Trending's bookmark) */
export type UnsavedNews = { ids: readonly string[]; outputs: readonly string[]; back: boolean };
const UNSAVED_EVENT = "ascensus:unsaved";
const tellUnsaved = (n: UnsavedNews) => {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent<UnsavedNews>(UNSAVED_EVENT, { detail: n }));
};
/** listen for Unsaves anywhere on the page (the tile, the Lightbox, the right-click menu) and their Undos; returns the
 *  unsubscribe */
export function onUnsaved(fn: (n: UnsavedNews) => void): () => void {
  const on = (e: Event) => fn((e as CustomEvent<UnsavedNews>).detail);
  window.addEventListener(UNSAVED_EVENT, on);
  return () => window.removeEventListener(UNSAVED_EVENT, on);
}
/** the posts an Unsave named (a picture's `<id>#<n>` → its post), each once */
export const postsOf = (ids: readonly string[]): string[] => [...new Set(ids.map((x) => x.split("#")[0]).filter(Boolean))];

async function undo(trash: readonly string[], ids: readonly string[], outputs: readonly string[], onUndone?: () => void): Promise<void> {
  try {
    dropFeedEarly();
    dropSavedEarly();
    await restoreTrashRows(trash);
    savedOutputsChanged(outputs);
    tellUnsaved({ ids, outputs, back: true });
    onUndone?.();
    toast({ key: "unsave", kind: "ok", title: UNSAVE_COPY.undone });
  } catch (e) {
    toast({ key: "unsave", kind: "err", title: UNSAVE_COPY.undoFailed, detail: msgOf(e) });
  }
}

/** the one-click Unsave (see the header): `ids` = reels / posts / pictures (postTargetsOf), `outputs` = the account's own
 *  generation rows — out of every folder. `onUndone` runs after the toast's Undo put them back. → true once done */
export async function unsaveNow(t: { ids?: readonly string[]; outputs?: readonly string[] }, opts: { onUndone?: () => void } = {}): Promise<boolean> {
  const ids = [...new Set(t.ids ?? [])].filter(Boolean);
  const outputs = [...new Set((t.outputs ?? []).map((x) => x.toLowerCase()))].filter(Boolean);
  if (!ids.length && !outputs.length) return false;
  announceUnsaving(outputs);
  try {
    const a = await unsaveEverywhere(ids, outputs);
    const trash = a.trash ?? [];
    tellUnsaved({ ids, outputs, back: false });
    toast({
      key: "unsave",
      kind: "ok",
      title: UNSAVE_COPY.done,
      ...(a.removed > 1 ? { detail: UNSAVE_COPY.doneDetail(a.removed) } : {}),
      ms: UNDO_MS,
      ...(trash.length ? { action: { label: UNSAVE_COPY.undo, run: () => void undo(trash, ids, outputs, opts.onUndone) } } : {}),
    });
    return true;
  } catch (e) {
    // the tags dropped at once come back from a re-read
    savedOutputsChanged(outputs);
    toast({ key: "unsave", kind: "err", title: UNSAVE_COPY.failed, detail: msgOf(e) });
    return false;
  }
}

// ── is it saved? (the Lightbox's row and the right-click menu read it themselves) ──
/** what is asked about: one of the account's outputs (its row), or a Trending post (any of its pointers: the post's or a
 *  picture's) */
export type SavedTarget = { kind: "output"; id: string } | { kind: "post"; id: string };

function ownIdsOf(nodes: readonly SavedFolderNode[], into: Set<string> = new Set()): Set<string> {
  for (const n of nodes) {
    into.add(n.id);
    ownIdsOf(n.children, into);
  }
  return into;
}

/** how many pointers of the target sit in the account's own folders (the tree — never Saved › Trash); a failed read
 *  throws */
export const savedCountOf = async (t: SavedTarget): Promise<number> => (await savesHeldOf(t)).length;
/** SN1: those pointers, newest first, each with its note (the right-click menu's Note row) */
export async function savesHeldOf(t: SavedTarget): Promise<LbNote[]> {
  const q = createClient().from("saved_items").select("id, folder_id, note, character_id").order("created_at", { ascending: false });
  const [{ data, error }, folders] = await Promise.all([t.kind === "output" ? q.eq("generation_id", t.id.toLowerCase()) : q.eq("item_id", t.id), savedFoldersNow()]);
  if (error) throw new Error(error.message);
  const own = folders ? ownIdsOf(folders) : null;
  return ((data ?? []) as { id: string; folder_id: string; note: string | null; character_id: string | null }[])
    .filter((r) => !own || own.has(r.folder_id))
    .map((r) => ({ id: r.id, folder: "", note: r.note, characterId: r.character_id }));
}

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

/** the tile's one-click Unsave — a small white square in the corner, shown on hover (each page's stylesheet places it).
 *  `inside` = the tile is itself a <button> (Trending's, the Studio's): a span with role="button" then (a button never
 *  nests in a button), the same keys. A press never reaches the tile (its click, hold, paint, drag). `label` = the
 *  page's own words (Saved: Remove from folder) */
export function UnsaveMark({ className, onPress, inside = false, label = UNSAVE_COPY.unsave, tip = UNSAVE_COPY.tip, size = 13 }: { className: string; onPress: () => void; inside?: boolean; label?: string; tip?: string; size?: number }) {
  const press = (e: { preventDefault: () => void; stopPropagation: () => void }) => {
    e.preventDefault();
    e.stopPropagation();
    onPress();
  };
  if (inside)
    return (
      <span
        role="button"
        tabIndex={0}
        className={className}
        title={tip}
        aria-label={label}
        data-unsave=""
        onPointerDown={stop}
        onKeyDown={(e: KeyboardEvent<HTMLSpanElement>) => {
          e.stopPropagation();
          if (e.key === "Enter" || e.key === " ") press(e);
        }}
        onClick={press}
      >
        <UnsaveGlyph size={size} />
      </span>
    );
  return (
    <button type="button" className={className} title={tip} aria-label={label} data-unsave="" onPointerDown={stop} onKeyDown={stop} onClick={press}>
      <UnsaveGlyph size={size} />
    </button>
  );
}

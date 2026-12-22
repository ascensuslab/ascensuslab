"use client";

// SS3 (2026-12-03 — the owner: "there should be a way to put [good outputs] into the saved … each model should have
// … a generations folder"; then: "you should be able to save wherever you want to"): Save on a try (the output's header)
// and on the picked ones (Sessions' set bar) opens the Feed's folder picker (SavePicker: Find a folder, the tree) on
// their files' rows, starting on their character's content folder, else her own folder, when it is there (SP3: never made from the
// picker; SL7 12-21: no Generations folder; docs/SAVED.md) — any folder can be picked instead. Pointers only, nothing copied, nothing spent.
// The toast says where, with Open.
// UN1 (2026-12-17, Bartolic: "one click to unsave"): a saved try's header wears Unsave beside Save — its files' rows out
// of every folder (components/saved/unsave.tsx; Undo in the toast). Whether it is saved: the Studio's strip read
// (useSavedFiles), handed down by SavedFilesContext; without it (or a file the strip doesn't hold) no Unsave.

import { createContext, useContext, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import SavePicker, { Glyph, type PickerDone } from "@/components/saved/SavePicker";
import { savedHref } from "@/components/saved/SaveRows";
import { findSavedOutputs, type OutputsFound } from "@/components/saved/useSaved";
import { SAVED_COPY } from "@/lib/saved/model";
import { splitDetailOf } from "@/lib/saved/saveSplit";
import { leftOutWords } from "@/lib/downloadSet";
import { toast } from "@/components/ui/feedback";
import { useIsPhone } from "@/lib/useIsPhone";
import { UNSAVE_COPY, UnsaveGlyph, unsaveNow } from "@/components/saved/unsave";

/** UN1: the Studio's saved read of its tries' files (useSavedFiles): their rows that sit in a folder */
export const SavedFilesContext = createContext<{ rowsOf: (files: readonly string[]) => readonly string[] } | null>(null);

/** the files that are no output of the account's (a browser-only frame or drawing), in words */
export const leftOutLine = (n: number): string =>
  !n ? "" : n === 1 ? "1 file isn’t a finished generation, so it stays out of Saved." : `${n} files aren’t finished generations, so they stay out of Saved.`;
/** SV7 (2026-12-12): the toast's detail — the picked tries still generating (or failed: nothing made), then the files
 *  that are no output; "" = none left out */
export const leftOutDetail = (notDone: number, missing: number): string => [notDone ? leftOutWords(notDone) : "", leftOutLine(missing)].filter(Boolean).join(" · ");

/** Save → the picker on these files' rows; `busy` while their rows are looked up (the button waits); `picker` = the open
 *  picker (render it anywhere: it is portalled). `notDone` = the picked tries with nothing made yet (Select's set bar:
 *  still generating, or failed) — left out, and the toast says so */
export function useSaveTries() {
  const router = useRouter();
  const phone = useIsPhone();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<{ at: DOMRect | null; found: OutputsFound; notDone: number } | null>(null);
  const save = async (urls: readonly string[], at: DOMRect | null, notDone = 0) => {
    if (busy || !urls.length) return;
    setBusy(true);
    try {
      const found = await findSavedOutputs(urls);
      if (!found.rows.length) toast({ kind: "err", title: "Nothing to save", detail: "Only finished generations go to Saved." });
      else setOpen({ at, found, notDone });
    } catch (e) {
      toast({ kind: "err", title: "Not saved", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };
  const done = (d: PickerDone) => {
    const left = leftOutDetail(open?.notDone ?? 0, open?.found.missing ?? 0);
    // SG2: a save into each model's folder says the split first; Open then goes to Saved itself (no one folder)
    const detail = [splitDetailOf(d), left].filter(Boolean).join(" · ");
    setOpen(null);
    const id = d.folder.id;
    toast({
      kind: "ok",
      title: d.n > 1 ? SAVED_COPY.savedN(d.n, d.folder.path) : SAVED_COPY.savedTo(d.folder.path),
      ...(detail ? { detail } : {}),
      ...(id || d.split ? { action: { label: SAVED_COPY.open, run: () => router.push(savedHref(id)) } } : {}),
    });
  };
  // on <body>: the phone's sheet is fixed, and a try's header is no place for it
  const picker = open
    ? createPortal(
        <SavePicker mode={{ kind: "save", ids: [], characterId: null, outputs: open.found.rows, home: open.found.home }} anchor={open.at} phone={phone} onClose={() => setOpen(null)} onDone={done} />,
        document.body,
      )
    : null;
  return { busy, save, picker };
}

/** the output header's Save: this try's files → the picker; UN1: saved → Unsave beside it (one press, every folder) */
export function SaveButton({ urls }: { urls: readonly string[] }) {
  const s = useSaveTries();
  const saved = useContext(SavedFilesContext);
  const rows = saved?.rowsOf(urls) ?? [];
  return (
    <>
      <button type="button" className="bp-hbtn" disabled={s.busy || !urls.length} onClick={(e) => void s.save(urls, e.currentTarget.getBoundingClientRect())} title="Save to a folder in Saved">
        {Glyph.bookmark(12)} Save
      </button>
      {rows.length ? (
        <button type="button" className="bp-hbtn" onClick={() => void unsaveNow({ outputs: rows })} title={UNSAVE_COPY.tip} data-unsave="">
          <UnsaveGlyph size={12} /> {UNSAVE_COPY.unsave}
        </button>
      ) : null}
      {s.picker}
    </>
  );
}

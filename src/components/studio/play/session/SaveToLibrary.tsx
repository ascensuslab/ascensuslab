"use client";

// SV5 (2026-12-06, Adam): an outfit extracted from a photo is no final content — it belongs in the Library, in her Clean
// folder. A try the Studio detects as one (lib/studio/outfitExtraction.ts — its prompt, its template's name) gets "Save to
// Library" in place of Save (the try's header; Select's bar when EVERY picked try is one): a compact popover (AnchoredPop,
// the site's menu glass) — the destination "Library › <her> › Clean", her Clean folders to pick from (the Library page's
// tree: libraryModel.herFolders), Save, and "Save to folders instead…" (the usual Saved picker, unchanged). Her = the try's
// character, else the Studio's; neither → a pick among the account's characters, in the popover. Save copies the picture
// into the Library (POST /api/wardrobe/from-outputs — the original stays where it is) and links it there; the toast says
// where, with Open (/library?folder=character:<id>/clean…).
// RD1 (2026-12-06): when the try was made from raw photos of hers (Library › her › Raw), the server moves them to Raw ›
// Done (wardrobeFromOutputs.ts); the toast then says so ("Raw photo moved to Done") and its one action is Undo (each
// back at the path it had) in place of Open.
// RD1b (2026-12-06, Adam): the destination is the Library rail's own tree (libraryModel.libraryTree → cleanRailFolders,
// its rows = TreeRow), cut to Clean: every character of the account, her row and under it her Clean and its folders —
// no Raw, no Raw › Done, no Pictures; one click picks a folder (her row = her Clean); the tree scrolls inside the
// popover. The "Change" link and the character list are gone. Pre-picked (and her group first): the character whose Raw
// the tries' reference pictures sit in (rawOwnerOf, the Library cache — the most matches), else the try's / the Studio's.
// RD1c (2026-12-06, Adam: the save felt far too slow): Save closes the popover at once and a "Saving to the Library…"
// toast stands (sticky, keyed) while the call runs — the Studio is never blocked; the answer's toast (Open / Undo) or the
// error's takes its place.
// RD4 (2026-12-07, Adam: tomorrow 30+ models): past 8 characters « Search models » sits over the tree (her rows shown
// only for the names that match; Esc clears it first, then closes the popover); the pre-picked one stays first.

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { Icon } from "@/components/blueprints/bits";
import { Glyph } from "@/components/saved/SavePicker";
import { characterFolderOf, cleanRailFolders, libraryTree, librarySearch, rawOwnerOf, type LibCharacter } from "@/components/library/libraryModel";
import { TreeRow } from "@/components/library/LibraryBody";
import { ModelSearchField, NoModelMatch } from "@/components/library/ModelList";
import { filterModels, showModelSearch } from "@/components/library/modelListModel";
import "@/components/library/library.css";
import { fetchLibrary, restoreLinkPaths, saveOutputsToLibrary, type WardrobeFolderRow, type WardrobeItem } from "@/lib/wardrobe";
import { OUTFIT_SAVE_WORDS as W, outfitDestination } from "@/lib/studio/outfitExtraction";
import { dismissToast, toast } from "@/components/ui/feedback";
import { useSaveTries } from "./SaveTries";

type Her = { id: string; name: string };
type Lib = { items: WardrobeItem[]; folders: WardrobeFolderRow[] };
/** the pick: her id and the link path ("clean", "clean/gym girl") */
type Dest = { id: string; path: string };
/** each save's "Saving…" toast key */
let saveSeq = 0;

/** The Save to Library button and its popover. `herId` = the try's character, else the Studio's (null = none); `refs` =
 *  the tries' reference pictures (whose Raw they sit in decides first); `n` = Select's bar (n picked tries), absent = a
 *  try's header. */
export function SaveToLibraryButton({ urls, herId, characters, n, refs = [] }: { urls: readonly string[]; herId: string | null; characters: readonly Her[] | null; n?: number; refs?: readonly string[] }) {
  const router = useRouter();
  const saved = useSaveTries();
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [lib, setLib] = useState<Lib | null>(null);
  const [pick, setPick] = useState<Dest | null>(null);
  // the character on top of the tree, fixed when the Library is read (a click does not reorder it)
  const [first, setFirst] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const set = n !== undefined;
  const off = !urls.length || saved.busy;
  const roster = useMemo<LibCharacter[]>(() => (characters ?? []).map((c) => ({ id: c.id, name: c.name })), [characters]);
  const her = pick ? (roster.find((c) => c.id === pick.id) ?? null) : null;
  const path = pick?.path ?? "clean";

  // the Library (its cache), read when the popover opens: the tree, and whose Raw the refs sit in
  // keyed by value: a new array with the same refs / characters reads nothing again
  const refsKey = refs.join("\n");
  const rosterKey = roster.map((c) => c.id).join("\n");
  useEffect(() => {
    if (!open) return;
    let live = true;
    const ids = rosterKey ? rosterKey.split("\n") : [];
    const known = herId && ids.includes(herId) ? herId : null;
    fetchLibrary()
      .then((d) => {
        if (!live) return;
        const owner = rawOwnerOf(refsKey ? refsKey.split("\n") : [], d.items, ids.map((id) => ({ id })));
        const guess = owner ?? known;
        setLib({ items: d.items, folders: d.folders });
        setFirst(guess);
        setPick((p) => p ?? (guess ? { id: guess, path: "clean" } : null));
      })
      .catch(() => {
        if (!live) return;
        setLib({ items: [], folders: [] });
        setFirst(known);
        setPick((p) => p ?? (known ? { id: known, path: "clean" } : null));
      });
    return () => {
      live = false;
    };
  }, [open, herId, rosterKey, refsKey]);
  const allRows = useMemo(() => (lib ? cleanRailFolders(libraryTree(lib.items, lib.folders, roster), first) : null), [lib, roster, first]);
  const search = showModelSearch(roster.length);
  const hits = search && q.trim() ? new Set(filterModels(roster, q).map((c) => c.id)) : null;
  const rows = allRows && hits ? allRows.filter((f) => !!f.character && hits.has(f.character)) : allRows;

  const start = () => {
    if (off) return;
    if (open) return setOpen(false);
    setPick(null);
    setFirst(null);
    setLib(null);
    setQ("");
    setOpen(true);
  };
  const save = async () => {
    if (!her || busy || !urls.length) return;
    setBusy(true);
    // RD1c: the popover closes at once; "Saving to the Library…" stands until the answer's toast takes its place
    setOpen(false);
    const key = `library-save-${++saveSeq}`;
    toast({ key, kind: "ok", sticky: true, title: W.saving, detail: outfitDestination(her.name, path).replace(/^Library › /, "") });
    try {
      const out = await saveOutputsToLibrary(urls, her.id, path);
      dismissToast(key);
      const where = outfitDestination(out.character.name || her.name, out.path).replace(/^Library › /, "");
      const href = `/library?${librarySearch({ folder: characterFolderOf(out.character.id, out.path), kind: null, q: "" })}`;
      const moved = out.rawDone?.moved ?? [];
      const herId = out.character.id;
      // RD1: raws moved to Done → the toast says so; Undo (its one action) puts each back where it was
      const undo = async () => {
        try {
          await restoreLinkPaths(herId, moved);
          toast({ kind: "ok", title: W.rawBack(moved.length) });
        } catch (e) {
          toast({ kind: "err", title: W.rawBackFailed, detail: e instanceof Error ? e.message : String(e) });
        }
      };
      if (moved.length) toast({ kind: "ok", title: W.done, detail: `${where} · ${W.rawDone(moved.length)}`, action: { label: W.undo, run: () => void undo() } });
      else toast({ kind: "ok", title: W.done, detail: where, action: { label: W.open, run: () => router.push(href) } });
    } catch (e) {
      dismissToast(key);
      toast({ kind: "err", title: W.failed, detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };
  const instead = () => {
    const at = btn.current?.getBoundingClientRect() ?? null;
    setOpen(false);
    void saved.save(urls, at);
  };

  const label = set ? W.buttonN(n) : W.button;
  return (
    <>
      <button
        ref={btn}
        type="button"
        className={set ? "tr-copyset st-libsavebtn" : "bp-hbtn st-libsavebtn"}
        aria-disabled={off}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={set ? W.buttonTipN(n) : W.buttonTip}
        onClick={start}
        data-save-library
      >
        {Glyph.bookmark(set ? 13 : 12)}
        {label}
      </button>
      <AnchoredPop anchor={btn} open={open} onClose={() => setOpen(false)} align="right" className="bp-menu st-libsave" role="dialog" label={W.title}>
        <span className="q">{W.title}</span>
        <span className="w">{outfitDestination(her?.name ?? null, path)}</span>
        {!roster.length ? (
          <span className="w">{W.noCharacters}</span>
        ) : rows === null ? (
          <span className="w">{W.reading}</span>
        ) : (
          // the Library rail's rows (TreeRow, library.css), Clean only; her row picks her Clean
          <>
          {search && <ModelSearchField q={q} onQ={setQ} className="st-libsearch" />}
          <div className="st-libtree" role="listbox" aria-label={W.folder}>
            {rows.map((f) => {
              const c = roster.find((r) => r.id === f.character);
              const link = f.link ?? "clean";
              const on = !!pick && f.role !== "her" && pick.id === f.character && pick.path === link;
              return (
                <TreeRow
                  key={f.path}
                  f={f}
                  on={on}
                  title={`Save into ${outfitDestination(c?.name ?? f.label, link)}`}
                  tail={<span className="ck">{on ? Icon.check(12) : null}</span>}
                  onClick={() => f.character && setPick({ id: f.character, path: link })}
                />
              );
            })}
            {hits && !rows.length && <NoModelMatch />}
          </div>
          </>
        )}
        <span className="b">
          <button type="button" className="go" disabled={!her || busy} title={W.saveTip} onClick={() => void save()}>
            {busy ? "Saving…" : W.save}
          </button>
          <button type="button" className="lnk" title={W.insteadTip} onClick={instead}>
            {W.instead}
          </button>
        </span>
      </AnchoredPop>
      {saved.picker}
    </>
  );
}

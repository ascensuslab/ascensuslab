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

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { Icon } from "@/components/blueprints/bits";
import { Glyph } from "@/components/saved/SavePicker";
import { characterFolderOf, herFolders, librarySearch } from "@/components/library/libraryModel";
import { fetchLibrary, folderLeaf, restoreLinkPaths, saveOutputsToLibrary } from "@/lib/wardrobe";
import { OUTFIT_SAVE_WORDS as W, outfitDestination } from "@/lib/studio/outfitExtraction";
import { toast } from "@/components/ui/feedback";
import { useSaveTries } from "./SaveTries";

type Her = { id: string; name: string };

/** her Clean and the folders under it, in the Library's tree order ("clean", "clean/gym girl", …) */
async function cleanFoldersOf(id: string): Promise<string[]> {
  const lib = await fetchLibrary();
  return herFolders(lib.items, lib.folders, { id }).filter((p) => p === "clean" || p.startsWith("clean/"));
}

/** The Save to Library button and its popover. `herId` = the try's character, else the Studio's (null = none: picked in
 *  the popover); `n` = Select's bar (n picked tries), absent = a try's header. */
export function SaveToLibraryButton({ urls, herId, characters, n }: { urls: readonly string[]; herId: string | null; characters: readonly Her[] | null; n?: number }) {
  const router = useRouter();
  const saved = useSaveTries();
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [her, setHer] = useState<Her | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [path, setPath] = useState("clean");
  const [folders, setFolders] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const set = n !== undefined;
  const off = !urls.length || saved.busy;

  // her Clean folders, read when the popover opens on her (the Library's cache)
  const herKey = open && her ? her.id : null;
  useEffect(() => {
    if (!herKey) return;
    let live = true;
    cleanFoldersOf(herKey)
      .then((f) => live && setFolders(f))
      .catch(() => live && setFolders(["clean"]));
    return () => {
      live = false;
    };
  }, [herKey]);

  const start = () => {
    if (off) return;
    if (open) return setOpen(false);
    const known = herId ? (characters ?? []).find((c) => c.id === herId) : undefined;
    setHer(known ? { id: known.id, name: known.name } : null);
    setChoosing(!known);
    setPath("clean");
    setFolders(null);
    setOpen(true);
  };
  const pickHer = (c: Her) => {
    if (c.id !== her?.id) {
      setFolders(null);
      setPath("clean");
    }
    setHer({ id: c.id, name: c.name });
    setChoosing(false);
  };
  const save = async () => {
    if (!her || busy || !urls.length) return;
    setBusy(true);
    try {
      const out = await saveOutputsToLibrary(urls, her.id, path);
      setOpen(false);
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
        {!her || choosing ? (
          <>
            <span className="k">{W.whose}</span>
            {characters?.length ? (
              characters.map((c) => (
                <button key={c.id} type="button" role="option" aria-selected={c.id === her?.id} className={c.id === her?.id ? "on" : undefined} title={`Save to ${c.name}'s Clean folder`} onClick={() => pickHer(c)}>
                  <span className="v">{c.name}</span>
                  <span className="ck">{c.id === her?.id ? Icon.check(12) : null}</span>
                </button>
              ))
            ) : (
              <span className="w">{W.noCharacters}</span>
            )}
          </>
        ) : (
          <>
            <span className="k">
              {her.name}
              <button type="button" className="lnk" title={W.changeTip} onClick={() => setChoosing(true)}>
                {W.change}
              </button>
            </span>
            {folders === null ? (
              <span className="w">{W.reading}</span>
            ) : (
              folders.map((p) => {
                const depth = p.split("/").length - 1;
                const name = depth ? folderLeaf(p) : "Clean";
                return (
                  <button key={p} type="button" role="option" aria-selected={p === path} className={p === path ? "on" : undefined} style={depth ? { paddingLeft: 10 + depth * 14 } : undefined} title={`Save into ${outfitDestination(her.name, p)}`} onClick={() => setPath(p)}>
                    <span className="v">{name}</span>
                    <span className="ck">{p === path ? Icon.check(12) : null}</span>
                  </button>
                );
              })
            )}
          </>
        )}
        <span className="b">
          <button type="button" className="go" disabled={!her || choosing || busy} title={W.saveTip} onClick={() => void save()}>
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

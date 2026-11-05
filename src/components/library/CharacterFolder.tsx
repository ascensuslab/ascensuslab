"use client";

// A character's Library folder as a section of her page (CH1, 2026-11-05 — opus5-changes/2026-11-05-character-library-voices-
// ch1/BRIEF.md §1; Daniel: "the character wardrobe or library … needs to be visible on the character page … any items you can
// also add them through the character page … it should be exactly the same thing as in the library"). The Library's own
// parts, mounted, not rewritten: useLibraryData (the whole Library + the characters — the Library page's read), useLibraryBody
// with `characterFolders` and its `nav` fixed on `character:<id>` (her LINKED pictures + her ★ default outfit — LB3), and the
// page's detail (LibraryDetail.tsx). Drawn: the grid (her pictures, the ★ chip, the Upload tile last "to <name>" — it opens
// the file dialog), the empty line in the page's words (`words.empty`); a tile → the detail: on the desktop the Library's
// panel inside the section, at its right (`chl-detail`, sticky while the page scrolls), on the phone the shell's tall sheet
// (on document.body — Portal: the page's scroller is a stacking context under the strip). Manage, the tree and the search
// are not drawn (the Library page has them — `head` carries the link there).
// Adding: (a) the SECTION is a drop zone for files (a drag carrying "Files"; a dragged tile never does) — a quiet overlay
// "Drop to upload to <name>" (`words.drop`); a drop runs the Library's upload (body.addFiles → uploadPictures: the size, the
// Library's outfit scope, POST /api/wardrobe into "outfits", then ONE POST /api/wardrobe/links to her; the list read once);
// (b) `head` gets `add` — "Add from the Library": the pick window (openLibrary — it picks ONE picture and closes, so one at
// a time), opened in Clothing (the window's own folder rule; Everything is one click in its tree), the picture chosen →
// POST /api/wardrobe/links { on: true } → the Library read again (the section refreshes) and a toast ("Added to Anna Lush").
// Esc closes the detail's layers as on the Library page — not while the pick window or a lightbox owns the keys.

import { useMemo, useState, type DragEvent, type ReactNode } from "react";
import Portal from "@/components/characters/Portal";
import Sheet from "@/components/shell/Sheet";
import { toast } from "@/components/ui/feedback";
import { LIBRARY_TOP, linkWardrobeItems, type WardrobeItem } from "@/lib/wardrobe";
import { displayNameOf } from "@/lib/wardrobeDescribe";
import { cls, errText, useLibraryBody, useLibraryData, type LibraryNav, type LibraryPreload } from "./LibraryBody";
import { DetailPanel, useLibraryDetail } from "./LibraryDetail";
import { LIB_COPY, characterFolderOf, type LibCharacter } from "./libraryModel";
import { openLibrary } from "./openLibrary";

/** the layers that own Esc over the section (the pick window, a lightbox) */
const KEYS_OWNED = "[data-library-host] > *, [data-lightbox]";

export type CharacterFolderProps = {
  /** her id and name (the Character page's character) */
  character: { id: string; name: string };
  phone: boolean;
  /** the section's classes (the frame's) */
  className?: string;
  /** the section's head; `add` = "Add from the Library" (the pick window → linked to her), `adding` while that link is written */
  head: (add: () => void, adding: boolean) => ReactNode;
  /** the frame's words: her empty folder's line, the drop overlay's */
  words: { empty: string; drop: (name: string) => string };
  /** after Default for… changed a character's default outfit here (the page reads its character again) */
  onChange?: () => void;
  /** the data to start from instead of the first read (scripts/characters-ui-golden.mts) */
  preload?: LibraryPreload;
  /** the picture whose detail is open at first (the golden) */
  open?: string;
  /** the drop overlay shown, as while files are dragged over the section (the golden) */
  dropping?: boolean;
};

const carriesFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");

export default function CharacterFolder({ character, phone, className, head, words, onChange, preload, open, dropping: forceDropping }: CharacterFolderProps) {
  const lib = useLibraryData(preload);
  const detail = useLibraryDetail({ lib, phone, open, onDefault: () => onChange?.() });
  const folder = characterFolderOf(character.id);
  const nav = useMemo<LibraryNav>(() => ({ folder, q: "", go: () => {} }), [folder]);
  const body = useLibraryBody({
    lib,
    phone,
    none: false,
    current: detail.openId,
    tick: false,
    nav,
    chipOf: detail.chipOf,
    onTile: detail.open,
    onEscape: () => (document.querySelector(KEYS_OWNED) ? false : detail.onEscape()),
    grabEsc: false,
    onChange: () => lib.readRoster(),
    characterFolders: true,
    emptyLinked: words.empty,
  });
  const { items, charFolder } = body;
  const { grid, fileInput } = body.parts;
  const openItem = detail.openId ? (items.find((x) => x.id === detail.openId) ?? null) : null;

  // ── (b) Add from the Library: one picture a pick, linked to her ──
  const [adding, setAdding] = useState(false);
  async function linkPicked(c: LibCharacter, it: WardrobeItem) {
    setAdding(true);
    try {
      lib.patchLinks(await linkWardrobeItems([it.id], c.id, true));
      await lib.refresh(true);
      toast({ kind: "ok", title: LIB_COPY.linkedTo(1, c.name) });
    } catch (e) {
      toast({ title: LIB_COPY.linkFailed, detail: errText(e) });
    } finally {
      setAdding(false);
    }
  }
  const add = () => {
    const c = charFolder;
    if (!c || adding) return;
    openLibrary({
      for: c.name,
      folder: LIBRARY_TOP.outfit,
      none: false,
      onPick: (it) => {
        if (it) void linkPicked(c, it);
      },
      // an upload / a move inside the window: the section reads the Library again
      onChange: () => void lib.refresh(true),
    });
  };

  // ── (a) the section is a drop zone for files ──
  const [dropping, setDropping] = useState(!!forceDropping);
  const zone = charFolder
    ? {
        onDragEnter: (e: DragEvent<HTMLElement>) => {
          if (!carriesFiles(e)) return;
          e.preventDefault();
          setDropping(true);
        },
        onDragOver: (e: DragEvent<HTMLElement>) => {
          if (!carriesFiles(e)) return;
          e.preventDefault(); // the drop is taken here (the browser would open the file instead)
          e.dataTransfer.dropEffect = "copy";
          if (!dropping) setDropping(true);
        },
        onDragLeave: (e: DragEvent<HTMLElement>) => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          setDropping(false);
        },
        onDrop: (e: DragEvent<HTMLElement>) => {
          if (!carriesFiles(e)) return;
          e.preventDefault();
          setDropping(false);
          const files = Array.from(e.dataTransfer.files ?? []);
          if (files.length) void body.addFiles(files);
        },
      }
    : {};

  return (
    <section className={cls(className, "chl", dropping && "dropping")} data-testid="character-library" data-ch-library={character.id} {...zone}>
      {head(add, adding)}
      {charFolder && (
        // the Library page's root class (display: contents) — its grid, tiles, detail and phone rules, unchanged
        <div className={cls("libp-root", phone && "phone")}>
          <div className={cls("chl-body", !phone && openItem && "detail")}>
            <div className="libp-scroll chl-grid">{grid}</div>
            {!phone && openItem && (
              <DetailPanel className="chl-detail" it={openItem} onClose={detail.close}>
                {detail.render(body, openItem)}
              </DetailPanel>
            )}
          </div>
          {fileInput}
        </div>
      )}
      {dropping && charFolder && (
        <div className="chl-drop" data-drop="" aria-hidden="true">
          <span className="w">{words.drop(charFolder.name)}</span>
        </div>
      )}
      {phone && openItem && (
        <Portal>
          <div className="libp-root phone">
            <Sheet title={displayNameOf(openItem)} closeLabel={LIB_COPY.close} onClose={detail.close} tall>
              {detail.render(body, openItem)}
            </Sheet>
          </div>
        </Portal>
      )}
    </section>
  );
}

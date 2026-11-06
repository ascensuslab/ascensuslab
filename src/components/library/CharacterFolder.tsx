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
// LB5 (2026-11-06 — opus5-changes/2026-11-06-library-flat-lb5/BRIEF.md F4; docs/LIBRARY.md "Flat (LB5)"; Daniel: "raw is completely
// raw and never displayed in characters … when you go to Media › Characters and click on Anna, and there's like a library, you can
// choose those folders only under clean. Any member can add or delete folders from the clean"): the section shows her CLEAN only —
// above the grid a folder strip: All (= her Clean and every folder under it) · each of her Clean folders (a "…" → Delete folder,
// empty only — LB4's menu) · New folder (+, an inline field → a wardrobe_folders row "character:<id>/clean/<name>"; any member).
// The grid = the chosen one. Raw is never drawn or reachable here: the body's `scope` keeps the detail's Add to… / Move to on
// her Clean folders (Raw is the Library page's). Drop / Upload / Add from the Library → the chosen folder (All → "clean"). The
// empty line: "Nothing here yet." (LIB_COPY.nothingLinked — the frame's `words.empty` is no longer read).
// LB6 (2026-11-06 — opus5-changes/2026-11-06-library-cuts-lb6/BRIEF.md; docs/LIBRARY.md "Cuts and Select (LB6)"): no ★ chip and no
// Default for… (her folder = her links only; `onChange` — Default for…'s — is no longer called); the detail's Add to… on the phone only
// (Move to — her Clean folders — stays). Trending's Select mode on the grid (the body's `select`): the hover box (desktop) / the hold
// (the phone) enters it; the set bar (LibrarySelect.tsx) at the right end of the folder strip (desktop: Rename · Move to · Remove from
// <name> · Done); the phone: the summary line in place of the strip, the bottom bar on document.body (Portal), the tab bar hidden.
// trending.css (the bar's look) is loaded with the section (the character page does not import it).

import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import Portal from "@/components/characters/Portal";
import Sheet from "@/components/shell/Sheet";
import { useHideTabBar } from "@/components/shell/phoneSlots";
import { toast } from "@/components/ui/feedback";
import { LIBRARY_TOP, linkWardrobeItems, readCharacterFolder, type WardrobeItem } from "@/lib/wardrobe";
import { displayNameOf } from "@/lib/wardrobeDescribe";
import { FolderRowMenu, Ic, cls, errText, useLibraryBody, useLibraryData, type LibraryNav, type LibraryPreload } from "./LibraryBody";
import { DetailPanel, useLibraryDetail } from "./LibraryDetail";
import { LibPhoneBar, LibPhoneSummary, LibSetBar } from "./LibrarySelect";
import { LIB_COPY, characterFolderOf, linkPathWords, type LibCharacter } from "./libraryModel";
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
  /** the frame's words: the drop overlay's (LB5: `empty` is no longer read — the line is LIB_COPY.nothingLinked, "Nothing here yet.") */
  words: { empty?: string; drop: (name: string) => string };
  /** CH1: after Default for… changed her default outfit here — LB6: no longer called (Default for… left the Library); kept for the
   *  frame's call */
  onChange?: () => void;
  /** the data to start from instead of the first read (scripts/characters-ui-golden.mts) */
  preload?: LibraryPreload;
  /** the picture whose detail is open at first (the golden) */
  open?: string;
  /** the drop overlay shown, as while files are dragged over the section (the golden) */
  dropping?: boolean;
  /** LB5 (the golden): the folder of her Clean chosen at first ("clean" = All; "clean/gym girl") */
  sub?: string;
  /** LB6 (the golden): Select mode on at first with these pictures */
  startSel?: readonly string[];
};

const carriesFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");

export default function CharacterFolder({ character, phone, className, head, words, preload, open, dropping: forceDropping, sub: firstSub, startSel }: CharacterFolderProps) {
  const lib = useLibraryData(preload);
  const detail = useLibraryDetail({ lib, phone, open });
  // LB6: the set bar's look (trending.css) — the character page does not load it (openLibrary's way: fetched with the section)
  useEffect(() => {
    void import("@/components/trending/trending.css");
  }, []);
  // LB5: the chosen folder of her Clean — "clean" (All: her Clean and every folder under it) or "clean/<name>"
  const [sub, setSub] = useState(firstSub && firstSub.startsWith("clean") ? firstSub : "clean");
  const folder = sub === "clean" ? characterFolderOf(character.id) : characterFolderOf(character.id, sub);
  const nav = useMemo<LibraryNav>(
    () => ({
      folder,
      kind: null,
      q: "",
      // the body opens a folder after New folder / Delete folder: one of her Clean folders stays here, anything else → All
      go: (next) => {
        if (next.folder === undefined) return;
        const f = readCharacterFolder(next.folder);
        setSub(f && f.id === character.id && !f.root && f.path.startsWith("clean") ? f.path : "clean");
      },
    }),
    [folder, character.id],
  );
  const scope = useMemo(() => ({ character: character.id, root: "clean" as const }), [character.id]);
  const body = useLibraryBody({
    lib,
    phone,
    none: false,
    current: detail.openId,
    tick: false,
    nav,
    onTile: detail.open,
    onEscape: () => (document.querySelector(KEYS_OWNED) ? false : detail.onEscape()),
    grabEsc: false,
    // LB5: the detail's Add to… / Move to — her Clean folders only (Raw is never reachable here)
    scope,
    // LB6: Trending's Select mode on her grid; entering it closes the detail
    select: true,
    onSelect: detail.close,
    start: startSel ? { sel: startSel } : undefined,
  });
  const { items, charFolder, selecting } = body;
  useHideTabBar(phone && selecting);
  const { grid, fileInput } = body.parts;
  const openItem = detail.openId ? (items.find((x) => x.id === detail.openId) ?? null) : null;
  // her Clean folders (the strip's chips), in the tree's order
  const cleanFolders = body.tree.characters.filter((f) => f.character === character.id && f.role === "sub" && (f.link ?? "").startsWith("clean/"));

  // ── (b) Add from the Library: one picture a pick, linked to her — in the chosen folder ──
  const [adding, setAdding] = useState(false);
  async function linkPicked(c: LibCharacter, it: WardrobeItem) {
    setAdding(true);
    try {
      lib.patchLinks(await linkWardrobeItems([it.id], c.id, true, sub));
      await lib.refresh(true);
      toast({ kind: "ok", title: LIB_COPY.linkedTo(1, [c.name, ...linkPathWords(sub)].join(" · ")) });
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

  // ── LB5: the folder strip — All · her Clean folders (each with its "…") · New folder ──
  const [draft, setDraftState] = useState<string | null>(null);
  // the draft, synchronously: Enter saves and the blur that follows (the field unmounting) must not save it again
  const draftNow = useRef<string | null>(null);
  const setDraft = (v: string | null) => {
    draftNow.current = v;
    setDraftState(v);
  };
  const saveDraft = () => {
    const d = draftNow.current;
    setDraft(null);
    if (d && d.trim()) void body.makeFolder(characterFolderOf(character.id, "clean"), d);
  };
  const strip = charFolder ? (
    <div className="chl-strip" role="group" aria-label={LIB_COPY.folders}>
      <button type="button" className={cls("lib-chip", sub === "clean" && "on")} aria-pressed={sub === "clean"} data-sub="clean" onClick={() => setSub("clean")}>
        {LIB_COPY.all}
      </button>
      {cleanFolders.map((f) => {
        const on = sub === f.link;
        const menuOpen = body.folderMenu?.path === f.path;
        return (
          <span key={f.path} className={cls("chl-chipw", menuOpen && "open")}>
            <button type="button" className={cls("lib-chip", on && "on")} aria-pressed={on} data-sub={f.link} onClick={() => setSub(f.link ?? "clean")}>
              {(f.link ?? "").slice("clean/".length)}
            </button>
            <button
              type="button"
              className="lib-fmore chl-more"
              title={LIB_COPY.folderMenu}
              aria-label={`${LIB_COPY.folderMenu} ${f.label}`}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              data-folder-menu={f.path}
              onClick={(e) => body.toggleFolderMenu(f.path, e.currentTarget)}
            >
              {Ic.more()}
            </button>
            {menuOpen && (
              <FolderRowMenu empty={body.canDelete(f.path)} busy={body.busy} at={body.folderMenu?.at} onDelete={() => void body.deleteFolderAt(f)} onClose={body.closeFolderMenu} />
            )}
          </span>
        );
      })}
      {draft === null ? (
        <button type="button" className="lib-chip add" disabled={body.busy} data-folder-new="" onClick={() => setDraft("")}>
          {Ic.plus(11)}
          {LIB_COPY.newFolder}
        </button>
      ) : (
        <label className="lib-chip field">
          <input
            autoFocus
            aria-label={LIB_COPY.newFolderField}
            placeholder={LIB_COPY.newFolderField}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") saveDraft();
              if (e.key === "Escape") {
                e.stopPropagation();
                setDraft(null);
              }
            }}
            onBlur={saveDraft}
          />
        </label>
      )}
      {!phone && selecting && <LibSetBar body={body} />}
    </div>
  ) : null;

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
        <div className={cls("libp-root", phone && "phone")} data-select={selecting ? "on" : undefined}>
          {phone && selecting ? <LibPhoneSummary body={body} /> : strip}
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
          <span className="w">{words.drop(body.uploadWords)}</span>
        </div>
      )}
      {phone && selecting && (
        <Portal>
          <div className="libp-root phone">
            <LibPhoneBar body={body} />
          </div>
        </Portal>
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

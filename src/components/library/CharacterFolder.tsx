"use client";

// A character's Library folder as a section of her page — the Library's own parts, mounted, not rewritten:
// useLibraryData (the whole Library + the characters), useLibraryBody with its `nav` fixed on her folder, and the page's
// detail (LibraryDetail.tsx).
// The section shows her CLEAN folders only (Raw is never drawn or reachable here: the body's `scope` keeps the detail's
// Add to… / Move to on her Clean folders). Above the grid a folder strip: All (= her Clean and every folder under it) ·
// each of her Clean folders (a "…" → Delete folder, empty only) · New folder (+, an inline field → a wardrobe_folders row
// "character:<id>/clean/<name>"; any member). The grid = the chosen one, the Upload tile last; the empty line "Nothing
// here yet." (LIB_COPY.nothingLinked). A tile → the detail: on the desktop the Library's panel inside the section, at its
// right (`chl-detail`, sticky while the page scrolls), on the phone the shell's tall sheet (on document.body — Portal:
// the page's scroller is a stacking context under the strip). The tree and the search are not drawn (`head` links to the
// Library page).
// Adding (to the chosen folder; All → "clean"): (a) the SECTION is a drop zone for files (a drag carrying "Files"; a
// dragged tile never does) — a quiet overlay "Drop to upload to <name>" (`words.drop`); a drop runs the Library's upload
// (body.addFiles → uploadPictures, then ONE POST /api/wardrobe/links to her; the list read once); (b) `head` gets `add` —
// "Add from the Library": the pick window (openLibrary — it picks ONE picture and closes), the picture chosen → POST
// /api/wardrobe/links { on: true } → the Library read again and a toast ("Added to Anna Lush").
// Trending's Select mode on the grid (the body's `select`): the hover box (desktop) / the hold (the phone) enters it; the
// set bar (LibrarySelect.tsx) at the right end of the folder strip (desktop: Rename · Move to · Remove from <name> · Done);
// the phone: the summary line in place of the strip, the bottom bar on document.body (Portal), the tab bar hidden.
// trending.css (the bar's look) is loaded with the section (the character page does not import it).
// Esc closes the detail's layers as on the Library page — not while the pick window or a lightbox owns the keys.
// CH1 (12-12): the detail's extras come from the Library page's own hooks (useDetailExtras.tsx): « Use in Studio » and « See
// raw photo » on a Clean outfit (RD1j), the « Raw photo » pair block and View larger — THE site Lightbox over her grid
// shown (RD5b); the side by side Lightbox. Until 12-12 only the Library page passed them, so this detail was poorer.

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
import { useDetailActions, useDetailPairs } from "./useDetailExtras";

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
  /** the frame's words: the drop overlay's (`empty` is not read — the line is LIB_COPY.nothingLinked) */
  words: { empty?: string; drop: (name: string) => string };
  /** not called (the Library no longer edits her default outfit); kept for the frame's call */
  onChange?: () => void;
  /** the data to start from instead of the first read (scripts/characters-ui-golden.mts) */
  preload?: LibraryPreload;
  /** the picture whose detail is open at first (the golden) */
  open?: string;
  /** the drop overlay shown, as while files are dragged over the section (the golden) */
  dropping?: boolean;
  /** the golden: the folder of her Clean chosen at first ("clean" = All; "clean/gym girl") */
  sub?: string;
  /** the golden: Select mode on at first with these pictures */
  startSel?: readonly string[];
};

const carriesFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");

export default function CharacterFolder({ character, phone, className, head, words, preload, open, dropping: forceDropping, sub: firstSub, startSel }: CharacterFolderProps) {
  const lib = useLibraryData(preload);
  // the panel's picture now (useDetailPairs keeps it): a read that answers after the panel moved on opens nothing
  const shownId = useRef<string | null>(null);
  const actions = useDetailActions(lib, shownId);
  const detail = useLibraryDetail({
    lib,
    phone,
    open,
    ...actions.options,
    // RD5b: the pair block and View larger — useDetailPairs, below (it needs the body)
    pairs: { of: (it) => extras.pairs.of(it), view: (it) => extras.viewLarger(it) },
  });
  // the set bar's look (trending.css) — the character page does not load it (openLibrary's way: fetched with the section)
  useEffect(() => {
    void import("@/components/trending/trending.css");
  }, []);
  // the chosen folder of her Clean — "clean" (All: her Clean and every folder under it) or "clean/<name>"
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
    // the detail's Add to… / Move to — her Clean folders only (Raw is never reachable here)
    scope,
    // Trending's Select mode on her grid; entering it closes the detail
    select: true,
    onSelect: detail.close,
    start: startSel ? { sel: startSel } : undefined,
  });
  const { items, charFolder, selecting } = body;
  useHideTabBar(phone && selecting);
  const { grid, fileInput } = body.parts;
  const openItem = detail.openId ? (items.find((x) => x.id === detail.openId) ?? null) : null;
  const byId = useMemo(() => new Map(items.map((x) => [x.id, x])), [items]);
  // her Clean outfit's raws (the pair block, See raw photo), View larger over her grid shown
  const extras = useDetailPairs({ lib, actions, openId: detail.openId, open: detail.open, close: detail.close, openItem, charFolder, her: character.id, byId, shown: body.shown });
  const { foundOf, rawsOf } = extras;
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

  // ── the folder strip — All · her Clean folders (each with its "…") · New folder ──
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
                {detail.render(body, openItem, foundOf(openItem), rawsOf(openItem))}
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
      {actions.box}
      {extras.viewer}
      {phone && openItem && (
        <Portal>
          <div className="libp-root phone">
            <Sheet title={displayNameOf(openItem)} closeLabel={LIB_COPY.close} onClose={detail.close} tall>
              {detail.render(body, openItem, foundOf(openItem), rawsOf(openItem))}
            </Sheet>
          </div>
        </Portal>
      )}
    </section>
  );
}

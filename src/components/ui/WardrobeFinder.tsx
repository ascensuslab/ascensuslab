"use client";

// The wardrobe window (REDESIGN_2026-09 §5 R3 + R11 · App Screens `screen=wardrobe`; the library is
// docs/CHARACTERS_BULK_WAN.md "Wardrobe (2026-09-25b)") — ONE window over the account-wide
// wardrobe library: 1040×680, radius 24, --raised over a .55 scrim, rendered into <body> through
// a portal so no page layout can clip it.
//   Header: "Wardrobe" + an Outfits | Backgrounds | Misc seg (manage mode switches the kind inside
//   the window; a picker is fixed to the kind it was given and says "Choose an outfit" / "Choose a
//   background" / "Choose a reference"), a search pill ("Search 13 outfits": empty = the current
//   folder, typed = every folder, by name or folder — and, since 2026-10-03, by the agent's tags and the
//   label's name / category / colors / vibe, every typed word somewhere: matchesWardrobeSearch; no chips, the
//   tags show nowhere else) and ✕. Misc (2026-09-30) = any other reference
//   (more clothes, another person, a car): the bar's Misc grid picks from it.
//   Left (220 px): "All outfits" (the whole library, flat), then the folders as a TREE — children
//   indented 14 px under their parent, ▸/▾ collapses a subtree, the count is the whole subtree's.
//   Hover ✕ on a folder deletes it (confirm → every picture in it and under it leaves the wardrobe;
//   rows only, the files stay in storage). Drag a folder onto another folder → it moves inside it
//   (onto "All …" = to the top). "+ New folder" makes one INSIDE the selected folder (at the top
//   from "All …"; a typed "a/b" goes deeper) — it lives in this window until a picture lands in it.
//   Folders have no order of their own: they are sorted by name.
//   Right: a 52 px bar — the folder's path as a breadcrumb ("anna / dresses"), "7 outfits · Rename ·
//   Delete folder" (Rename edits the last name only) and "Upload to dresses". Then the grid: a
//   folder's subfolders as folder tiles first (click opens, drop onto moves in), then its OWN
//   pictures — drag one onto another's place to reorder (a line shows where it lands; saved as
//   sort 0..n, optimistic, put back on an error), or onto a folder (left or a folder tile) to move
//   it. "All …" and search show pictures flat and don't reorder. The last cell is the drop zone for
//   files ("+ Drop pictures here"; files dropped anywhere on the window upload too — R2 first,
//   then the row). Hover a picture → ✕ removes it (confirmed).
//   With `onPick` it is a picker: a "None" first cell (`noneLabel`; left out with `hideNone` — the
//   Misc grid adds a reference, it never picks "none") picks null, a click on a picture picks it,
//   and the window closes after either; `selectedUrl` is ringed. Without it (manage mode — the
//   Characters page's "Wardrobe" / "Backgrounds" / "Misc") a click only selects.
//   `allKinds` (the Misc grid, "Misc is all"): All | Outfits | Backgrounds | Misc, opens on All; upload on All → misc.
//   Esc closes — a capture-phase window listener (the MediaLightbox pattern): while a confirm is up
//   the confirm owns Esc; a name being typed takes Esc first. ⌘⏎ is swallowed while open (no
//   Generate / Queue behind the window). A click on the scrim closes.

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type DragEvent,
} from "react";
import { createPortal } from "react-dom";
import { errText, imageSize, isMigrationError, plural } from "@/components/characters/characterUi";
import { confirm } from "@/components/ui/Dialog";
import { parallel } from "@/lib/parallel";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { uploadFile } from "@/lib/uploadClient";
import { useWardrobe } from "@/lib/useWardrobe";
import {
  WARDROBE_FOLDER_ERROR,
  WARDROBE_KINDS,
  addWardrobeItem,
  childFolders,
  folderLeaf,
  folderTree,
  followFolder,
  itemsIn,
  matchesWardrobeSearch,
  moveWardrobeItem,
  nestedPath,
  normalizeFolder,
  parentFolder,
  removeWardrobeItem,
  renameWardrobeFolder,
  reorderedIds,
  wardrobeScope,
  type WardrobeItem,
  type WardrobeKind,
} from "@/lib/wardrobe";
import { useIsPhone } from "@/lib/useIsPhone";
import { DesktopOnlySheet } from "@/components/ui/DesktopOnly";

export type WardrobeFinderProps = {
  kind: WardrobeKind;
  open: boolean;
  /** the folder shown first ("" / absent = the whole library) */
  initialFolder?: string;
  /** the picture in use now: its tile is marked */
  selectedUrl?: string | null;
  /** pick mode: the picked picture, or null (the "None" cell); the finder closes after.
   *  Absent = manage mode (a click only selects). */
  onPick?: (item: WardrobeItem | null) => void;
  /** the none cell's label in pick mode (default "None") */
  noneLabel?: string;
  /** pick mode without the none cell (the Misc grid: a pick adds a reference) */
  hideNone?: boolean;
  /** pick mode over every kind: the seg All | Outfits | Backgrounds | Misc, opened on All (every
   *  picture flat, newest first); an upload on All lands in misc, on a kind tab in that kind */
  allKinds?: boolean;
  /** after the library changed here (an upload, a move, a rename, a removal, a reorder) */
  onChange?: () => void;
  onClose: () => void;
};

/** What a drag carries: a picture (its id) or a folder (its path). Files from the desktop carry "Files". */
const DRAG_ITEM = "application/x-rs-wardrobe-item";
const DRAG_FOLDER = "application/x-rs-wardrobe-folder";
type Drag = { type: "item"; id: string } | { type: "folder"; path: string };

const WORDS: Record<WardrobeKind, { all: string; pick: string; one: string; many: string; tab: string }> = {
  outfit: { all: "All outfits", pick: "Choose an outfit", one: "outfit", many: "outfits", tab: "Outfits" },
  background: { all: "All backgrounds", pick: "Choose a background", one: "background", many: "backgrounds", tab: "Backgrounds" },
  misc: { all: "All misc", pick: "Choose a reference", one: "reference", many: "references", tab: "Misc" },
};
/** `allKinds`: the All tab — every kind at once */
const WORDS_ALL = { all: "All", pick: "Choose a reference", one: "reference", many: "references", tab: "All" };
type View = WardrobeKind | "all";
/** the All tab's order: the newest first */
const newestFirst = (a: Pick<WardrobeItem, "created_at">, b: Pick<WardrobeItem, "created_at">) =>
  a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0;

const cls = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(" ");

/** The name a picture is shown by. */
const nameOf = (it: Pick<WardrobeItem, "name">) => it.name?.trim() || "picture";
/** …without its picture extension ("dress-01.jpg" → "dress-01"), for captions. */
export const shortName = (it: Pick<WardrobeItem, "name">) => nameOf(it).replace(/\.(jpe?g|png|webp|avif|heic|gif)$/i, "");
/** A picture's folder as the tree lists it. */
const folderOf = (it: Pick<WardrobeItem, "folder">) => normalizeFolder(it.folder) ?? it.folder;

const hasType = (e: DragEvent, type: string) => Array.from(e.dataTransfer?.types ?? []).includes(type);

// the portal needs document.body: false on the server and while hydrating, true after
const noSubscribe = () => () => {};
const onClient = () => true;
const onServer = () => false;

function FolderIcon({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
      <path d="M3.5 7a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />
    </svg>
  );
}
function SearchIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </svg>
  );
}

/** The finder window (see the file header). Renders nothing while closed; reads the library
 *  only while open. */
export function WardrobeFinder(props: WardrobeFinderProps) {
  const client = useSyncExternalStore(noSubscribe, onClient, onServer);
  // phone (2026-09-27, design/handoff-mobile-2026-09-27): PICK mode is a full-height sheet (stone.css
  // re-lays the window; the folder tree gives way to the crumbs + folder tiles); the MANAGER (drag,
  // rename, delete) is desktop only
  const phone = useIsPhone();
  if (!props.open || !client) return null;
  if (phone && !props.onPick) return <DesktopOnlySheet title="Wardrobe" onClose={props.onClose} />;
  // mounted per open: every open starts at initialFolder with no leftovers from the last one
  return createPortal(<FinderWindow key={props.kind} {...props} />, document.body);
}

type Upload = { uid: number; folder: string; name: string; preview: string };
type Edit = { mode: "new" | "rename"; text: string };
type Note = { bad: boolean; text: string };
/** where a dragged picture would land among the folder's pictures */
type Ins = { id: string; after: boolean };

function FinderWindow({ kind: givenKind, initialFolder, selectedUrl, onPick, noneLabel, hideNone, allKinds, onChange, onClose }: WardrobeFinderProps) {
  const picking = !!onPick;
  // phone (2026-09-27): pick mode only — no folder rename / delete (the manager is desktop only)
  const phone = useIsPhone();
  // manage mode switches the kind inside the window; a picker keeps the one it was given
  // … and an `allKinds` picker switches it too, starting on All (every kind)
  const mixed = picking && !!allKinds;
  const [view, setView] = useState<View>(mixed ? "all" : givenKind);
  const all = view === "all";
  // the kind an upload / a folder action is for: All uploads into misc
  const kind: WardrobeKind = all ? "misc" : view;
  const { items, loaded, error, refresh, setLocal } = useWardrobe(all ? undefined : view, true);
  const words = all ? WORDS_ALL : WORDS[kind];
  const [folder, setFolder] = useState(() => (mixed ? "" : (normalizeFolder(initialFolder ?? "") ?? "")));
  // folders made here that hold nothing yet (a folder exists only as its pictures' path)
  const [made, setMade] = useState<string[]>([]);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const [sel, setSel] = useState<string | null>(null); // manage mode: the clicked picture
  const [edit, setEdit] = useState<Edit | null>(null); // "+ New folder" (left) / "Rename" (the bar)
  const [saving, setSaving] = useState(false);
  const [q, setQ] = useState("");
  const [ups, setUps] = useState<Upload[]>([]);
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());
  const [note, setNote] = useState<Note | null>(null);
  const [fileOver, setFileOver] = useState(false);
  const [drag, setDrag] = useState<Drag | null>(null); // what is being dragged inside the window
  const [dropAt, setDropAt] = useState<string | null>(null); // the folder a drag would land in
  const [ins, setIns] = useState<Ins | null>(null); // the reorder line
  const panel = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const dragRef = useRef<Drag | null>(null); // the same, readable in the drop handlers
  const confirming = useRef(false);
  const scrimDown = useRef(false);
  const uid = useRef(0);

  // the keyboard: capture phase, so the page's own Esc / ⌘A / ⌘⏎ handlers stay out of it
  const isEditing = edit !== null;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault(); // would Generate / Queue behind this window
        e.stopPropagation();
        return;
      }
      if (e.key !== "Escape") return;
      if (confirming.current || document.querySelector(".rs-dialog")) return; // the confirm's own Esc
      e.preventDefault();
      e.stopPropagation();
      if (isEditing) setEdit(null);
      else onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [isEditing, onClose]);

  // focus moves into the window, and back to whatever opened it when it closes
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.current?.focus({ preventScroll: true });
    return () => before?.focus({ preventScroll: true });
  }, []);

  const top = folder === "";
  const tree = folderTree(items, [...made, folder]);
  const deepCount = (f: string) => (f === "" ? items.length : itemsIn(items, f, true).length);
  const needle = q.trim().toLowerCase();
  const searching = needle !== "";
  // All: every kind flat, the newest first (search looks through the same list)
  const pool = all ? [...items].sort(newestFirst) : null;
  const shown = searching
    ? (pool ?? itemsIn(items, "", true)).filter((it) => matchesWardrobeSearch({ ...it, name: nameOf(it), folder: folderOf(it) }, needle))
    : (pool ?? itemsIn(items, folder, top));
  const subs = searching || top ? [] : childFolders(tree, folder);
  const canReorder = !searching && !top; // a folder's own pictures (All … and search are flat)
  const upsHere = searching ? [] : ups.filter((u) => top || u.folder === folder);
  const emptyNew = !top && made.includes(folder) && deepCount(folder) === 0;
  const readFailed = !!error && items.length === 0;
  const migration = !!error && isMigrationError(error);
  // a subtree is hidden while one of its ancestors is collapsed
  const hidden = (f: string) => {
    for (let p = parentFolder(f); p; p = parentFolder(p)) if (collapsed.has(p)) return true;
    return false;
  };
  const hasKids = (f: string) => tree.some((x) => x.startsWith(`${f}/`));

  const mark = (ids: string[], on: boolean) =>
    setBusy((b) => {
      const next = new Set(b);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });

  function openFolder(f: string) {
    setFolder(f);
    setSel(null);
    setEdit(null);
    setNote(null);
    setQ("");
    // its ancestors open up, so the selected row is visible
    setCollapsed((c) => {
      let next: Set<string> | null = null;
      for (let p = parentFolder(f); p; p = parentFolder(p)) {
        if (c.has(p)) (next ??= new Set(c)).delete(p);
      }
      return next ?? c;
    });
  }

  function switchKind(k: View) {
    if (k === view) return;
    setView(k);
    setFolder("");
    setMade([]);
    setCollapsed(new Set());
    setSel(null);
    setEdit(null);
    setNote(null);
    setQ("");
  }

  const toggle = (f: string) =>
    setCollapsed((c) => {
      const next = new Set(c);
      if (next.has(f)) next.delete(f);
      else next.add(f);
      return next;
    });

  /** Pick mode: use it and close. Manage mode: select it. */
  function choose(it: WardrobeItem) {
    if (busy.has(it.id)) return;
    if (onPick) {
      onPick(it);
      onClose();
    } else setSel(it.id);
  }

  /** Upload pictures into the current folder: R2 first, then the row (three at a time). */
  async function addFiles(files: File[]) {
    const pics = files.filter((f) => f.type.startsWith("image/"));
    setNote(
      pics.length < files.length
        ? { bad: true, text: `${plural(files.length - pics.length, "file")} skipped: the wardrobe takes pictures.` }
        : null,
    );
    if (!pics.length) return;
    const into = folder;
    const k = kind;
    if (searching) setQ(""); // the new pictures land in the folder: show it
    const batch = pics.map((file) => ({ file, uid: ++uid.current, preview: URL.createObjectURL(file) }));
    setUps((u) => [...u, ...batch.map((b) => ({ uid: b.uid, folder: into, name: b.file.name, preview: b.preview }))]);
    const failed: string[] = [];
    await parallel(batch, 3, async ({ file, preview }) => {
      try {
        const size = await imageSize(preview);
        const url = await uploadFile(file, { scope: wardrobeScope(k) });
        await addWardrobeItem({ kind: k, folder: into, url, name: file.name, width: size?.w ?? null, height: size?.h ?? null });
      } catch (e) {
        failed.push(`${file.name}: ${errText(e)}`);
      }
    });
    await refresh();
    setUps((u) => u.filter((x) => !batch.some((b) => b.uid === x.uid)));
    for (const b of batch) URL.revokeObjectURL(b.preview);
    if (failed.length) setNote({ bad: true, text: `Upload failed — ${failed.join(" · ")}` });
    if (failed.length < batch.length) onChange?.();
  }

  /** A picture dropped on a folder: it moves there, last (a row update; the file stays). */
  async function move(id: string, to: string) {
    const it = items.find((x) => x.id === id);
    if (!it || busy.has(id) || folderOf(it) === to) return;
    mark([id], true);
    setNote(null);
    try {
      await moveWardrobeItem(id, { folder: to });
      await refresh();
      onChange?.();
    } catch (e) {
      setNote({ bad: true, text: `${nameOf(it)} could not be moved: ${errText(e)}` });
    } finally {
      mark([id], false);
    }
  }

  /** A picture dropped on another's place: the folder's pictures are renumbered 0..n (only the
   *  rows whose sort changes are written), shown at once, and read again from the server when a
   *  write fails (the old order comes back). */
  async function reorder(id: string, targetId: string, after: boolean) {
    const own = itemsIn(items, folder);
    const ids = reorderedIds(
      own.map((x) => x.id),
      id,
      targetId,
      after,
    );
    if (!ids) return;
    const sortOf = new Map(own.map((x) => [x.id, x.sort]));
    const changes = ids.map((x, i) => ({ id: x, sort: i })).filter((c) => sortOf.get(c.id) !== c.sort);
    if (!changes.length) return;
    const next = new Map(changes.map((c) => [c.id, c.sort]));
    setLocal((all) => all.map((x) => (next.has(x.id) ? { ...x, sort: next.get(x.id)! } : x)));
    setNote(null);
    const failed: string[] = [];
    await parallel(changes, 4, async (c) => {
      try {
        await moveWardrobeItem(c.id, { sort: c.sort });
      } catch (e) {
        failed.push(errText(e));
      }
    });
    if (failed.length) {
      setNote({ bad: true, text: `The new order could not be saved: ${failed[0]}` });
      await refresh();
    } else onChange?.();
  }

  /** A folder dropped on another folder ("" = the top): it moves inside it, with everything in it. */
  async function nest(from: string, into: string) {
    const to = nestedPath(from, into);
    if (!to) {
      if (from && into !== from && parentFolder(from) !== into && !into.startsWith(`${from}/`)) {
        setNote({ bad: true, text: WARDROBE_FOLDER_ERROR });
      }
      return;
    }
    await relocate(from, to);
  }

  /** Rename / move a folder `from` → `to`: the rows of it and under it move on the server (always
   *  asked — the list shown may be a read behind), then the folders made here follow. Nothing
   *  else can be dragged or renamed until the new list is read. */
  async function relocate(from: string, to: string) {
    setNote(null);
    setSaving(true);
    let moved = 0;
    try {
      moved = await renameWardrobeFolder(kind, from, to);
    } catch (e) {
      setNote({ bad: true, text: errText(e) });
      setSaving(false);
      return;
    }
    setMade((m) => [...new Set(m.map((f) => followFolder(f, from, to)))]);
    setCollapsed((c) => new Set([...c].map((f) => followFolder(f, from, to))));
    setEdit(null);
    setFolder((f) => followFolder(f, from, to));
    if (moved > 0) {
      await refresh();
      onChange?.();
    }
    setSaving(false);
  }

  /** ✕ on a tile: confirm, then the row goes (the R2 file stays). */
  async function remove(it: WardrobeItem) {
    if (busy.has(it.id)) return;
    confirming.current = true;
    let ok = false;
    try {
      ok = await confirm({
        title: `Remove ${nameOf(it)}?`,
        body:
          it.kind === "outfit"
            ? "It leaves the wardrobe, and a character that wears it by default then has no default outfit. The file stays in storage: videos and batches made with it are not touched."
            : "It leaves the wardrobe. The file stays in storage: videos and batches made with it are not touched.",
        confirmLabel: "Remove picture",
        cancelLabel: "Keep",
      });
    } finally {
      confirming.current = false;
    }
    if (!ok) return;
    mark([it.id], true);
    setNote(null);
    try {
      await removeWardrobeItem(it.id);
      setSel((s) => (s === it.id ? null : s));
      await refresh();
      onChange?.();
    } catch (e) {
      setNote({ bad: true, text: `${nameOf(it)} could not be removed: ${errText(e)}` });
    } finally {
      mark([it.id], false);
    }
  }

  /** "Delete folder" (the bar) or ✕ on a folder row: confirm, then every picture in it and under
   *  it leaves the wardrobe (rows only — the files stay). A folder made here that holds nothing
   *  just goes. */
  async function deleteFolder(path: string) {
    if (!path) return;
    const gone = itemsIn(items, path, true);
    if (gone.length) {
      confirming.current = true;
      let ok = false;
      try {
        ok = await confirm({
          title: `Delete ${folderLeaf(path)}?`,
          body: `Its ${plural(gone.length, words.one, words.many)} leave the wardrobe${
            tree.some((f) => f.startsWith(`${path}/`)) ? ", with its subfolders" : ""
          }. The files stay in storage: videos and batches made with them are not touched.`,
          confirmLabel: "Delete folder",
          cancelLabel: "Keep",
        });
      } finally {
        confirming.current = false;
      }
      if (!ok) return;
      const ids = gone.map((x) => x.id);
      mark(ids, true);
      setNote(null);
      const failed: string[] = [];
      await parallel(gone, 3, async (it) => {
        try {
          await removeWardrobeItem(it.id);
        } catch (e) {
          failed.push(`${nameOf(it)}: ${errText(e)}`);
        }
      });
      mark(ids, false);
      await refresh();
      onChange?.();
      if (failed.length) {
        setNote({ bad: true, text: `Not everything could be removed — ${failed.join(" · ")}` });
        return;
      }
    }
    setMade((m) => m.filter((f) => f !== path && !f.startsWith(`${path}/`)));
    if (folder === path || folder.startsWith(`${path}/`)) {
      const up = parentFolder(path);
      openFolder(up && tree.includes(up) ? up : "");
    }
  }

  /** Enter (or leaving the input): make a folder inside the selected one (a name, or "a/b" for
   *  deeper), or rename the selected folder — its last name only. */
  async function commitEdit() {
    if (!edit || saving) return;
    const text = edit.text.trim();
    if (edit.mode === "new") {
      if (!text) {
        setEdit(null);
        return;
      }
      const path = normalizeFolder(top ? text : `${folder}/${text}`);
      if (!path) {
        setNote({ bad: true, text: WARDROBE_FOLDER_ERROR });
        return;
      }
      setMade((m) => (m.includes(path) ? m : [...m, path]));
      openFolder(path);
      return;
    }
    const from = folder;
    if (!text) {
      setNote({ bad: true, text: "The folder needs a new name." });
      return;
    }
    if (text.includes("/")) {
      setNote({ bad: true, text: "A folder name can't hold “/” — drag the folder onto another one to put it inside." });
      return;
    }
    const parent = parentFolder(from);
    const to = normalizeFolder(parent ? `${parent}/${text}` : text);
    if (!to) {
      setNote({ bad: true, text: WARDROBE_FOLDER_ERROR });
      return;
    }
    if (to === from) {
      setEdit(null);
      return;
    }
    await relocate(from, to);
  }

  // ── drag and drop ──
  const startDrag = (e: DragEvent, d: Drag) => {
    dragRef.current = d;
    setDrag(d);
    e.dataTransfer.effectAllowed = "move";
    if (d.type === "item") e.dataTransfer.setData(DRAG_ITEM, d.id);
    else e.dataTransfer.setData(DRAG_FOLDER, d.path);
  };
  const endDrag = () => {
    dragRef.current = null;
    setDrag(null);
    setDropAt(null);
    setIns(null);
  };
  /** Can what is dragged land in folder `f`? A picture: when it is not there already. A folder:
   *  when that nests it somewhere new. */
  const accepts = (d: Drag | null, f: string) => {
    if (!d) return false;
    if (d.type === "folder") return nestedPath(d.path, f) !== null;
    const it = items.find((x) => x.id === d.id);
    return !!it && folderOf(it) !== f;
  };
  /** A folder row, or a folder tile: a drop target for pictures and folders. */
  const folderDrop = (f: string) => ({
    onDragOver: (e: DragEvent) => {
      if (!hasType(e, DRAG_ITEM) && !hasType(e, DRAG_FOLDER)) return; // files fall through: they upload
      e.preventDefault();
      e.stopPropagation();
      const ok = accepts(dragRef.current, f);
      e.dataTransfer.dropEffect = ok ? "move" : "none";
      setIns(null);
      setDropAt((d) => (ok ? f : d === f ? null : d));
    },
    onDragLeave: (e: DragEvent) => {
      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
      setDropAt((d) => (d === f ? null : d));
    },
    onDrop: (e: DragEvent) => {
      if (!hasType(e, DRAG_ITEM) && !hasType(e, DRAG_FOLDER)) return;
      e.preventDefault();
      e.stopPropagation();
      const d = dragRef.current;
      endDrag();
      if (!d || !accepts(d, f)) return;
      if (d.type === "item") void move(d.id, f);
      else void nest(d.path, f);
    },
  });
  /** A picture of the folder: a drop target for reordering (left half = before it). */
  const tileDrop = (it: WardrobeItem) => ({
    onDragOver: (e: DragEvent) => {
      const d = dragRef.current;
      if (!canReorder || d?.type !== "item" || !hasType(e, DRAG_ITEM)) return;
      if (!shown.some((x) => x.id === d.id)) return; // from another folder: drop it on a folder
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "move";
      const r = e.currentTarget.getBoundingClientRect();
      const after = e.clientX > r.left + r.width / 2;
      setDropAt(null);
      setIns((x) => (x && x.id === it.id && x.after === after ? x : d.id === it.id ? null : { id: it.id, after }));
    },
    onDrop: (e: DragEvent) => {
      const d = dragRef.current;
      if (!canReorder || d?.type !== "item" || !hasType(e, DRAG_ITEM)) return;
      e.preventDefault();
      e.stopPropagation();
      const r = e.currentTarget.getBoundingClientRect();
      const after = e.clientX > r.left + r.width / 2;
      endDrag();
      void reorder(d.id, it.id, after);
    },
  });

  const folderRow = (f: string, label: string, depth: number) => {
    const n = deepCount(f);
    const on = !searching && folder === f;
    const kids = f !== "" && hasKids(f);
    const shut = collapsed.has(f);
    return (
      <div
        key={f || "(top)"}
        role="treeitem"
        tabIndex={0}
        aria-selected={on}
        aria-expanded={kids ? !shut : undefined}
        className={cls("st-wf-fr", on && "on", dropAt === f && "over", drag?.type === "folder" && drag.path === f && "dragging")}
        style={{ "--d": depth } as CSSProperties}
        title={f || label}
        data-folder={f}
        draggable={f !== "" && !saving}
        onDragStart={(e) => {
          if (f === "") return;
          e.stopPropagation();
          startDrag(e, { type: "folder", path: f });
        }}
        onDragEnd={endDrag}
        onClick={() => openFolder(f)}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openFolder(f);
          } else if (kids && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
            e.preventDefault();
            if (shut === (e.key === "ArrowRight")) toggle(f);
          }
        }}
        {...folderDrop(f)}
      >
        {f !== "" && (
          <button
            type="button"
            className={cls("tg", !kids && "none")}
            tabIndex={-1}
            aria-label={shut ? `open ${label}` : `close ${label}`}
            disabled={!kids}
            onClick={(e) => {
              e.stopPropagation();
              toggle(f);
            }}
          >
            {kids && (
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden className={shut ? undefined : "open"}>
                <path d="M3.5 2l3.5 3-3.5 3z" fill="currentColor" />
              </svg>
            )}
          </button>
        )}
        <FolderIcon />
        <span className="nm">{label}</span>
        {n > 0 && <span className="n">{n}</span>}
        {f !== "" && (
          <button
            type="button"
            className="del"
            title="Delete folder"
            aria-label={`delete ${f}`}
            onClick={(e) => {
              e.stopPropagation();
              void deleteFolder(f);
            }}
          >
            ✕
          </button>
        )}
      </div>
    );
  };

  /** All (allKinds): a kind's root under "All" — opens that kind's tab (its own folder tree) */
  const kindRow = (k: WardrobeKind) => {
    const n = items.filter((x) => x.kind === k).length;
    return (
      <div
        key={`kind:${k}`}
        role="treeitem"
        tabIndex={0}
        aria-selected={false}
        className="st-wf-fr"
        style={{ "--d": 0 } as CSSProperties}
        title={WORDS[k].all}
        data-folder=""
        onClick={() => switchKind(k)}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
          e.preventDefault();
          switchKind(k);
        }}
      >
        <FolderIcon />
        <span className="nm">{WORDS[k].tab}</span>
        {n > 0 && <span className="n">{n}</span>}
      </div>
    );
  };

  const editInput = (placeholder: string, label: string) => (
    <input
      className="st-wf-edit"
      autoFocus
      value={edit?.text ?? ""}
      disabled={saving}
      placeholder={placeholder}
      aria-label={label}
      onChange={(e) => {
        const text = e.target.value;
        setEdit((x) => (x ? { ...x, text } : x));
      }}
      onBlur={() => void commitEdit()}
      onKeyDown={(e) => {
        if (e.key !== "Enter" || e.metaKey || e.ctrlKey) return;
        e.preventDefault();
        void commitEdit();
      }}
    />
  );

  const title = mixed ? WORDS_ALL.pick : picking ? words.pick : "Wardrobe";
  const tabs: readonly View[] = mixed ? ["all", ...WARDROBE_KINDS] : WARDROBE_KINDS;
  const crumbs = top ? [] : folder.split("/").map((name, i, all) => ({ name, path: all.slice(0, i + 1).join("/") }));
  const tiles = subs.length + shown.length + upsHere.length;

  return (
    <div
      className="st-wf-ov"
      onMouseDown={(e) => {
        scrimDown.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (scrimDown.current && e.target === e.currentTarget) onClose();
        scrimDown.current = false;
      }}
      // outside the window a drop does nothing (and the browser never opens the file)
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "none";
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <div
        ref={panel}
        className={cls("st-wf", fileOver && "over", drag && "dragging")}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        data-kind={view}
        data-mode={picking ? "pick" : "manage"}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (hasType(e, "Files") && !readFailed) {
            e.dataTransfer.dropEffect = "copy";
            if (!fileOver) setFileOver(true);
          } else e.dataTransfer.dropEffect = "none";
        }}
        onDragLeave={(e) => {
          if (!panel.current?.contains(e.relatedTarget as Node | null)) {
            setFileOver(false);
            setDropAt(null);
            setIns(null);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setFileOver(false);
          endDrag();
          if (!hasType(e, "Files") || readFailed) return;
          const files = Array.from(e.dataTransfer.files ?? []);
          if (files.length) void addFiles(files);
        }}
      >
        <div className="st-wf-head">
          <span className="t">{title}</span>
          {(!picking || mixed) && (
            <div className="st-wf-tabs" role="tablist" aria-label="kind">
              {tabs.map((k) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={view === k}
                  className={view === k ? "on" : undefined}
                  onClick={() => switchKind(k)}
                >
                  {k === "all" ? WORDS_ALL.tab : WORDS[k].tab}
                </button>
              ))}
            </div>
          )}
          <span className="st-spacer" />
          <label className="st-wf-search">
            <SearchIcon />
            <input
              type="search"
              value={q}
              placeholder={`Search ${loaded ? `${items.length} ` : ""}${words.many}`}
              aria-label={`search the ${words.many}`}
              disabled={readFailed}
              onChange={(e) => {
                setQ(e.target.value);
                setSel(null);
              }}
            />
          </label>
          <button type="button" className="st-x plain st-wf-close" aria-label="close" title="Close · esc" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="st-wf-body">
          <nav className="st-wf-folders" aria-label="folders">
            <div role="tree" aria-label="folders" className="st-wf-tree">
              {folderRow("", words.all, 0)}
              {all
                ? WARDROBE_KINDS.map((k) => kindRow(k))
                : tree.filter((f) => !hidden(f)).map((f) => folderRow(f, folderLeaf(f), f.split("/").length - 1))}
            </div>
            {all ? null : edit?.mode === "new" ? (
              <div className="st-wf-new">{editInput(top ? "folder name" : `inside ${folderLeaf(folder)}`, "new folder name")}</div>
            ) : (
              <button
                type="button"
                className="st-wf-add"
                disabled={readFailed}
                title={top ? "A folder at the top" : `A folder inside ${folder}`}
                onClick={() => {
                  setNote(null);
                  setEdit({ mode: "new", text: "" });
                }}
              >
                + New folder
              </button>
            )}
          </nav>

          <div className="st-wf-main">
            <div className="st-wf-bar">
              {edit?.mode === "rename" ? (
                <>
                  {crumbs.length > 1 && <span className="st-wf-crumbs dim">{parentFolder(folder).split("/").join(" / ")} /</span>}
                  {editInput("the folder's new name", `rename ${folder}`)}
                  <span className="s">{saving ? "renaming…" : "↵ saves · esc cancels"}</span>
                </>
              ) : searching ? (
                <>
                  <span className="t">Search</span>
                  <span className="s">
                    <span className="st-num">{shown.length}</span> of <span className="st-num">{items.length}</span> {words.many} · every folder
                  </span>
                </>
              ) : (
                <>
                  <span className="st-wf-crumbs" title={folder || words.all}>
                    {top ? (
                      <b>{words.all}</b>
                    ) : (
                      crumbs.map((c, i) =>
                        i === crumbs.length - 1 ? (
                          <b key={c.path}>{c.name}</b>
                        ) : (
                          <span key={c.path}>
                            <button type="button" className="st-wf-lk" onClick={() => openFolder(c.path)}>
                              {c.name}
                            </button>
                            <span className="sep"> / </span>
                          </span>
                        ),
                      )
                    )}
                  </span>
                  <span className="s">
                    {loaded && !readFailed && (
                      <>
                        <span className="st-num">{shown.length}</span> {shown.length === 1 ? words.one : words.many}
                      </>
                    )}
                    {!top && !phone && (
                      <>
                        {" · "}
                        <button
                          type="button"
                          className="st-wf-lk"
                          onClick={() => {
                            setNote(null);
                            setEdit({ mode: "rename", text: folderLeaf(folder) });
                          }}
                        >
                          Rename
                        </button>
                        {" · "}
                        <button type="button" className="st-wf-lk" onClick={() => void deleteFolder(folder)}>
                          Delete folder
                        </button>
                      </>
                    )}
                  </span>
                </>
              )}
              <span className="st-spacer" />
              <button
                type="button"
                className="st-btn primary"
                disabled={readFailed}
                onClick={() => fileInput.current?.click()}
              >
                {all ? `Upload to ${WORDS.misc.tab}` : top || searching ? "Upload" : `Upload to ${folderLeaf(folder)}`}
              </button>
            </div>
            {note && <p className={cls("st-wf-note", note.bad && "bad")}>{note.text}</p>}
            {error && !readFailed && <p className="st-wf-note bad">The wardrobe could not be read again: {error}</p>}

            <div
              className="st-wf-scroll"
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIns(null);
              }}
            >
              {readFailed ? (
                <div className="st-wf-empty">
                  <b>{migration ? "The wardrobe needs its database table" : "The wardrobe could not be read"}</b>
                  <span>{migration ? `${error} in the Supabase SQL editor` : error}</span>
                </div>
              ) : !loaded ? (
                <div className="st-wf-grid" aria-busy="true">
                  {Array.from({ length: 6 }, (_, i) => (
                    <div key={i} className="st-wf-cell">
                      <div className="st-wf-pic ghost">
                        <span className="st-shimmer" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  <div className="st-wf-grid">
                    {picking && !hideNone && !searching && (
                      <div className="st-wf-cell">
                        <button
                          type="button"
                          className={cls("st-wf-none", !selectedUrl && "st-ring")}
                          onClick={() => {
                            onPick?.(null);
                            onClose();
                          }}
                        >
                          {noneLabel ?? "None"}
                        </button>
                        <span className="cap"> </span>
                      </div>
                    )}
                    {subs.map((f) => (
                      <div key={`f:${f}`} className="st-wf-cell">
                        <button
                          type="button"
                          className={cls("st-wf-sub", dropAt === f && "over", drag?.type === "folder" && drag.path === f && "dragging")}
                          title={f}
                          data-folder={f}
                          draggable={!saving}
                          onDragStart={(e) => startDrag(e, { type: "folder", path: f })}
                          onDragEnd={endDrag}
                          onClick={() => openFolder(f)}
                          {...folderDrop(f)}
                        >
                          <FolderIcon size={28} />
                          <b>{folderLeaf(f)}</b>
                          <span className="st-num">{deepCount(f)}</span>
                        </button>
                        <span className="cap">folder</span>
                      </div>
                    ))}
                    {shown.map((it) => {
                      const name = nameOf(it);
                      const f = folderOf(it);
                      const where = [all && WORDS[it.kind]?.one, f].filter(Boolean).join(" · ");
                      const on = picking ? !!selectedUrl && it.url === selectedUrl : sel === it.id;
                      const working = busy.has(it.id);
                      const line = ins?.id === it.id ? (ins.after ? "ins-after" : "ins-before") : null;
                      return (
                        <div key={it.id} className={cls("st-wf-cell", line)} {...tileDrop(it)}>
                          <div
                            className={cls(
                              "st-wf-pic",
                              on && "st-ring",
                              working && "up",
                              drag?.type === "item" && drag.id === it.id && "dragging",
                            )}
                            role="button"
                            tabIndex={0}
                            title={where ? `${name} · ${where}` : name}
                            aria-label={picking ? `use ${name}` : name}
                            aria-pressed={on}
                            data-id={it.id}
                            draggable={!working && !all}
                            onDragStart={(e) => {
                              const img = e.currentTarget.querySelector("img");
                              if (img) e.dataTransfer.setDragImage(img, img.clientWidth / 2, img.clientHeight / 2);
                              startDrag(e, { type: "item", id: it.id });
                            }}
                            onDragEnd={endDrag}
                            onClick={() => choose(it)}
                            onKeyDown={(e) => {
                              if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
                              e.preventDefault();
                              choose(it);
                            }}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={thumbUrl(it.url, 200)} alt="" loading="lazy" draggable={false} onError={thumbFallback} />
                            {working && <span className="st-shimmer" />}
                            <span className="dim" />
                            <button
                              type="button"
                              className="st-x"
                              title="remove from the wardrobe"
                              aria-label={`remove ${name}`}
                              disabled={working}
                              onClick={(e) => {
                                e.stopPropagation();
                                void remove(it);
                              }}
                            >
                              ✕
                            </button>
                          </div>
                          <span className="cap" title={name}>
                            {searching && f ? `${f}/` : ""}
                            {shortName(it)}
                          </span>
                        </div>
                      );
                    })}
                    {upsHere.map((u) => (
                      <div key={u.uid} className="st-wf-cell" title={`${u.name} · uploading…`}>
                        <div className="st-wf-pic up">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={u.preview} alt="" />
                          <span className="st-shimmer" />
                        </div>
                        <span className="cap">uploading…</span>
                      </div>
                    ))}
                    {!searching && (
                      <div className="st-wf-cell">
                        <button
                          type="button"
                          className={cls("st-dash st-wf-drop", fileOver && "over")}
                          onClick={() => fileInput.current?.click()}
                        >
                          <span className="plus">+</span>
                          <span>Drop pictures here</span>
                        </button>
                      </div>
                    )}
                  </div>
                  {tiles === 0 ? (
                    <p className="st-wf-hint">
                      {searching
                        ? `No ${words.many} match “${q.trim()}”.`
                        : top
                          ? `No ${words.many} yet: upload pictures here, or drop them anywhere on this window.`
                          : emptyNew
                            ? "A new folder: it is kept once a picture is uploaded into it or dragged onto it."
                            : "Nothing in this folder."}
                    </p>
                  ) : (
                    !picking &&
                    shown.length > 0 && (
                      <p className="st-wf-hint">
                        {canReorder
                          ? "Drag a picture onto another’s place to reorder, or onto a folder to move it."
                          : "Drag a picture onto a folder to move it."}
                      </p>
                    )
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            if (files.length) void addFiles(files);
          }}
        />
      </div>
    </div>
  );
}

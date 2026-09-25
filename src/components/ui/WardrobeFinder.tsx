"use client";

// The wardrobe finder (plan 2026-09-25b §4; docs/CHARACTERS_BULK_WAN.md "Wardrobe (2026-09-25b)") —
// ONE window over the account-wide wardrobe library, for one kind (outfits or backgrounds).
// Folders on the left: the whole library first ("All outfits"), then every folder in tree order.
// Pictures on the right: the top row shows the whole library (a tag names the folder of a picture
// filed in one), a folder shows its own pictures. Upload into the current folder (the "Upload here"
// tile, or files dropped anywhere on the window — R2 first, then the row), "New folder…" (it lives
// in this window until a picture lands in it), "Rename…" the current folder (its subfolders
// follow), drag a picture onto a folder to move it, × removes one (the row only: the file stays in
// storage for the videos and batches that used it).
//   With `onPick` it is a picker: a click on a picture picks it and closes; the footer's none
//   button picks null and closes. Without it (manage mode — the Characters page's "Wardrobe" /
//   "Backgrounds") a click only selects.
//   Esc closes — a capture-phase window listener (the MediaLightbox pattern); while a confirm is
//   up the confirm owns Esc, and while a folder name is being typed Esc cancels the typing first.
//   ⌘⏎ is swallowed while open (no Generate / Queue behind the window). A click on the scrim
//   closes. Rendered into <body> through a portal, so no page layout can clip it.
// WardrobePickRow — one pick shown as a row (thumb, name, tag) with "Choose…" (it owns its finder),
// the none button and, with `onDefault`, "default". The character page's default outfit and Bulk's
// Wan tab use it; the Studio opens the finder from its slots instead (WanSlot's `onBrowse`).

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type DragEvent,
} from "react";
import { createPortal } from "react-dom";
import { Folder, FolderOpen } from "lucide-react";
import { errText, imageSize, isMigrationError, plural } from "@/components/characters/characterUi";
import Button from "@/components/ui/Button";
import { confirm } from "@/components/ui/Dialog";
import { Empty } from "@/components/ui/feedback";
import { parallel } from "@/lib/parallel";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { uploadFile } from "@/lib/uploadClient";
import { useWardrobe, type WardrobeState } from "@/lib/useWardrobe";
import {
  WARDROBE_FOLDER_ERROR,
  addWardrobeItem,
  folderLeaf,
  folderTree,
  itemsIn,
  moveWardrobeItem,
  normalizeFolder,
  removeWardrobeItem,
  renameWardrobeFolder,
  wardrobeScope,
  type WardrobeItem,
  type WardrobeKind,
} from "@/lib/wardrobe";

export type WardrobeFinderProps = {
  kind: WardrobeKind;
  open: boolean;
  /** the folder shown first ("" / absent = the whole library) */
  initialFolder?: string;
  /** the picture in use now: its tile is marked */
  selectedUrl?: string | null;
  /** pick mode: the picked picture, or null (the footer's none button); the finder closes after.
   *  Absent = manage mode (a click only selects). */
  onPick?: (item: WardrobeItem | null) => void;
  /** the none button's label in pick mode (default "None") */
  noneLabel?: string;
  /** after the library changed here (an upload, a move, a rename, a removal) */
  onChange?: () => void;
  onClose: () => void;
};

export type WardrobePickRowProps = {
  /** what the row picks, e.g. "Outfit" */
  label: string;
  kind: WardrobeKind;
  /** the picture picked now; null = none */
  item: WardrobeItem | null;
  /** a small word beside the label, e.g. "default" / "picked" */
  tag?: string;
  /** the none button's label (and the row's line while nothing is picked) */
  noneLabel: string;
  onPick: (item: WardrobeItem | null) => void;
  /** given → a "default" button (back to the character's default) */
  onDefault?: () => void;
  /** after the library changed in the finder */
  onChange?: () => void;
};

/** What a tile drag carries (the item id); files dragged in from the desktop carry "Files". */
const DRAG_TYPE = "application/x-rs-wardrobe-item";

const WORDS: Record<WardrobeKind, { all: string; pick: string; manage: string; one: string; many: string }> = {
  outfit: { all: "All outfits", pick: "Choose an outfit", manage: "Wardrobe", one: "outfit", many: "outfits" },
  background: {
    all: "All backgrounds",
    pick: "Choose a background",
    manage: "Backgrounds",
    one: "background",
    many: "backgrounds",
  },
};

const cls = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(" ");

/** The name a picture is shown by. */
const nameOf = (it: Pick<WardrobeItem, "name">) => it.name?.trim() || "picture";
/** A picture's folder as the tree lists it. */
const folderOf = (it: Pick<WardrobeItem, "folder">) => normalizeFolder(it.folder) ?? it.folder;

const hasType = (e: DragEvent, type: string) => Array.from(e.dataTransfer?.types ?? []).includes(type);

// the portal needs document.body: false on the server and while hydrating, true after
const noSubscribe = () => () => {};
const onClient = () => true;
const onServer = () => false;

/** The finder window (see the file header). Renders nothing while closed; reads the library
 *  (useWardrobe) only while open. */
export function WardrobeFinder(props: WardrobeFinderProps) {
  const lib = useWardrobe(props.kind, props.open);
  const client = useSyncExternalStore(noSubscribe, onClient, onServer);
  if (!props.open || !client) return null;
  // mounted per open: every open starts at initialFolder with no leftovers from the last one
  return createPortal(<FinderWindow key={props.kind} {...props} lib={lib} />, document.body);
}

export default WardrobeFinder;

type Upload = { uid: number; folder: string; name: string; preview: string };
type Edit = { mode: "new" | "rename"; text: string };
type Note = { bad: boolean; text: string };

function FinderWindow({
  kind,
  initialFolder,
  selectedUrl,
  onPick,
  noneLabel,
  onChange,
  onClose,
  lib,
}: WardrobeFinderProps & { lib: WardrobeState }) {
  const { items, loaded, error, refresh } = lib;
  const words = WORDS[kind];
  const picking = !!onPick;
  const [folder, setFolder] = useState(() => normalizeFolder(initialFolder ?? "") ?? "");
  // folders made here that hold nothing yet (a folder exists only as its pictures' path)
  const [made, setMade] = useState<string[]>([]);
  const [sel, setSel] = useState<string | null>(null); // manage mode: the clicked picture
  const [edit, setEdit] = useState<Edit | null>(null); // the inline "New folder…" / "Rename…" input
  const [saving, setSaving] = useState(false);
  const [ups, setUps] = useState<Upload[]>([]);
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());
  const [note, setNote] = useState<Note | null>(null);
  const [fileOver, setFileOver] = useState(false);
  const [dropAt, setDropAt] = useState<string | null>(null); // the folder row under a dragged tile
  const panel = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const dragId = useRef<string | null>(null);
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
  const counts = new Map<string, number>();
  for (const it of items) counts.set(folderOf(it), (counts.get(folderOf(it)) ?? 0) + 1);
  const shown = itemsIn(items, folder, top);
  const upsHere = ups.filter((u) => top || u.folder === folder);
  const emptyNew = !top && made.includes(folder) && itemsIn(items, folder, true).length === 0;

  const mark = (id: string, on: boolean) =>
    setBusy((b) => {
      const next = new Set(b);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  function openFolder(f: string) {
    setFolder(f);
    setSel(null);
    setEdit(null);
    setNote(null);
  }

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
    const batch = pics.map((file) => ({ file, uid: ++uid.current, preview: URL.createObjectURL(file) }));
    setUps((u) => [...u, ...batch.map((b) => ({ uid: b.uid, folder: into, name: b.file.name, preview: b.preview }))]);
    const failed: string[] = [];
    await parallel(batch, 3, async ({ file, preview }) => {
      try {
        const size = await imageSize(preview);
        const url = await uploadFile(file, { scope: wardrobeScope(kind) });
        await addWardrobeItem({ kind, folder: into, url, name: file.name, width: size?.w ?? null, height: size?.h ?? null });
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

  /** A tile dropped on a folder row: the picture moves there (a row update; the file stays). */
  async function move(id: string, to: string) {
    const it = items.find((x) => x.id === id);
    if (!it || busy.has(id) || folderOf(it) === to) return;
    mark(id, true);
    setNote(null);
    try {
      await moveWardrobeItem(id, { folder: to });
      await refresh();
      onChange?.();
    } catch (e) {
      setNote({ bad: true, text: `${nameOf(it)} could not be moved: ${errText(e)}` });
    } finally {
      mark(id, false);
    }
  }

  /** × on a tile: confirm, then the row goes (the R2 file stays). */
  async function remove(it: WardrobeItem) {
    if (busy.has(it.id)) return;
    confirming.current = true;
    let ok = false;
    try {
      ok = await confirm({
        title: `Remove ${nameOf(it)}?`,
        body:
          kind === "outfit"
            ? "It leaves the wardrobe, and a character that wears it by default then has no default outfit. The file stays in storage: videos and batches made with it are not touched."
            : "It leaves the wardrobe. The file stays in storage: videos and batches made with it are not touched.",
        confirmLabel: "Remove picture",
      });
    } finally {
      confirming.current = false;
    }
    if (!ok) return;
    mark(it.id, true);
    setNote(null);
    try {
      await removeWardrobeItem(it.id);
      setSel((s) => (s === it.id ? null : s));
      await refresh();
      onChange?.();
    } catch (e) {
      setNote({ bad: true, text: `${nameOf(it)} could not be removed: ${errText(e)}` });
    } finally {
      mark(it.id, false);
    }
  }

  /** Enter in the inline input: make the folder (under the current one), or rename the current
   *  folder — the input holds its whole path, so "test/gowns" renames and "gowns" moves it up. */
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
    const to = normalizeFolder(text);
    if (!to) {
      setNote({ bad: true, text: to === "" ? "The folder needs a new name." : WARDROBE_FOLDER_ERROR });
      return;
    }
    if (to === from) {
      setEdit(null);
      return;
    }
    if (to.startsWith(`${from}/`)) {
      setNote({ bad: true, text: "A folder can't move inside itself." });
      return;
    }
    // a folder made here that holds nothing has no rows to rename
    const real = itemsIn(items, from, true).length > 0;
    if (real) {
      setSaving(true);
      try {
        await renameWardrobeFolder(kind, from, to);
      } catch (e) {
        setNote({ bad: true, text: errText(e) });
        setSaving(false);
        return;
      }
      setSaving(false);
    }
    const follow = (f: string) => (f === from || f.startsWith(`${from}/`) ? to + f.slice(from.length) : f);
    setMade((m) => [...new Set(m.map(follow))]);
    openFolder(to);
    if (real) {
      await refresh();
      onChange?.();
    }
  }

  const folderRow = (f: string, label: string, depth: number) => {
    const n = f === "" ? items.length : (counts.get(f) ?? 0);
    const Icon = folder === f ? FolderOpen : Folder;
    return (
      <button
        key={f || "(top)"}
        type="button"
        className={cls("fr", folder === f && "on", dropAt === f && "over")}
        style={{ "--d": depth } as CSSProperties}
        title={f || label}
        aria-current={folder === f ? "true" : undefined}
        data-folder={f}
        onClick={() => openFolder(f)}
        onDragOver={(e) => {
          if (!hasType(e, DRAG_TYPE)) return; // files fall through to the window: they upload
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = "move";
          if (dropAt !== f) setDropAt(f);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          setDropAt((d) => (d === f ? null : d));
        }}
        onDrop={(e) => {
          if (!hasType(e, DRAG_TYPE)) return;
          e.preventDefault();
          e.stopPropagation();
          setDropAt(null);
          const id = e.dataTransfer.getData(DRAG_TYPE) || dragId.current;
          dragId.current = null;
          if (id) void move(id, f);
        }}
      >
        <Icon size={13} strokeWidth={1.75} aria-hidden />
        <span className="nm">{label}</span>
        {n > 0 && <span className="n">{n}</span>}
      </button>
    );
  };

  const title = picking ? words.pick : words.manage;
  const readFailed = !!error && items.length === 0;
  const migration = !!error && isMigrationError(error);

  return (
    <div
      className="rs-modal-ov rs-wfov"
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
        className={cls("rs-wfinder", fileOver && "over")}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        data-kind={kind}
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
          if (!panel.current?.contains(e.relatedTarget as Node | null)) setFileOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setFileOver(false);
          setDropAt(null);
          if (!hasType(e, "Files") || readFailed) return;
          const files = Array.from(e.dataTransfer.files ?? []);
          if (files.length) void addFiles(files);
        }}
      >
        <div className="ph">
          <h5 className="rs-cap">{title}</h5>
          <span className="ln" />
          <span className="k">esc closes</span>
        </div>

        <div className="rs-wfbody">
          <div className="rs-wffolders">
            {folderRow("", words.all, 0)}
            {tree.map((f) => folderRow(f, folderLeaf(f), f.split("/").length))}
            <div className="acts">
              {edit ? (
                <>
                  <input
                    className="rs-input"
                    autoFocus
                    value={edit.text}
                    disabled={saving}
                    placeholder={edit.mode === "new" ? (top ? "folder name" : `inside ${folderLeaf(folder)}`) : "the folder's new path"}
                    aria-label={edit.mode === "new" ? "new folder name" : `rename ${folder}`}
                    onChange={(e) => {
                      const text = e.target.value;
                      setEdit((x) => (x ? { ...x, text } : x));
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter" || e.metaKey || e.ctrlKey) return;
                      e.preventDefault();
                      void commitEdit();
                    }}
                  />
                  <span className="kh">{saving ? "renaming…" : "↵ saves · esc cancels"}</span>
                </>
              ) : (
                <>
                  <Button
                    size="sm"
                    variant="quiet"
                    disabled={readFailed}
                    onClick={() => {
                      setNote(null);
                      setEdit({ mode: "new", text: "" });
                    }}
                  >
                    New folder…
                  </Button>
                  {!top && (
                    <Button
                      size="sm"
                      variant="quiet"
                      onClick={() => {
                        setNote(null);
                        setEdit({ mode: "rename", text: folder });
                      }}
                    >
                      Rename…
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="rs-wfgrid">
            <div className="here">
              <span className="rs-cap sm" title={folder || words.all}>
                {top ? words.all : folder}
              </span>
              {loaded && !readFailed && <span className="n">{plural(shown.length, words.one, words.many)}</span>}
            </div>
            {note && <p className={cls("rs-hint", note.bad && "bad", "rs-wfnote")}>{note.text}</p>}
            {error && !readFailed && (
              <p className="rs-hint bad rs-wfnote">The wardrobe could not be read again: {error}</p>
            )}
            {readFailed ? (
              <Empty
                variant="mini"
                title={migration ? "The wardrobe needs its database table" : "The wardrobe could not be read"}
                detail={migration ? `${error} in the Supabase SQL editor` : error}
              />
            ) : !loaded ? (
              <div className="rs-mpempty">loading…</div>
            ) : (
              <>
                <div className="rs-chargrid">
                  {shown.map((it) => {
                    const name = nameOf(it);
                    const f = folderOf(it);
                    const on = picking ? !!selectedUrl && it.url === selectedUrl : sel === it.id;
                    const working = busy.has(it.id);
                    return (
                      <div
                        key={it.id}
                        className={cls("rs-charpic", on && "on", working && "up")}
                        role="button"
                        tabIndex={0}
                        title={f ? `${name} · ${f}` : name}
                        aria-label={picking ? `use ${name}` : name}
                        aria-pressed={on}
                        data-id={it.id}
                        draggable={!working}
                        onDragStart={(e) => {
                          dragId.current = it.id;
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData(DRAG_TYPE, it.id);
                        }}
                        onDragEnd={() => {
                          dragId.current = null;
                          setDropAt(null);
                        }}
                        onClick={() => choose(it)}
                        onKeyDown={(e) => {
                          if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
                          e.preventDefault();
                          choose(it);
                        }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={thumbUrl(it.url, 200)} alt="" loading="lazy" draggable={false} onError={thumbFallback} />
                        {top && f && <span className="fd">{f}</span>}
                        <span className="lb">{name}</span>
                        <button
                          type="button"
                          className="rs-x"
                          title="remove from the wardrobe"
                          aria-label={`remove ${name}`}
                          disabled={working}
                          onClick={(e) => {
                            e.stopPropagation();
                            void remove(it);
                          }}
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}
                  {upsHere.map((u) => (
                    <div key={u.uid} className="rs-charpic up" title={`${u.name} · uploading…`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={u.preview} alt="" />
                      <span className="lb">uploading…</span>
                    </div>
                  ))}
                  <button
                    type="button"
                    className={cls("rs-charadd", fileOver && "over")}
                    onClick={() => fileInput.current?.click()}
                  >
                    <span className="plus">+</span>
                    <span>Upload here</span>
                  </button>
                </div>
                {shown.length === 0 && upsHere.length === 0 && (
                  <p className="rs-hint">
                    {top
                      ? `No ${words.many} yet: upload pictures here, or drop them anywhere on this window.`
                      : emptyNew
                        ? "A new folder: it is kept once a picture is uploaded into it or dragged onto it."
                        : "Nothing directly in this folder."}
                  </p>
                )}
              </>
            )}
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

        <div className="rs-mpanfoot">
          <span className="s">
            {picking ? "Click a picture to use it. " : ""}
            Pictures dropped here go into {top ? "the top of the library" : `“${folder}”`}; drag a picture onto a folder
            to move it.
          </span>
          <span className="sp" />
          {picking && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                onPick?.(null);
                onClose();
              }}
            >
              {noneLabel ?? "None"}
            </Button>
          )}
          <Button size="sm" variant="quiet" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}

/** One pick as a row: thumb · label (+ tag) · name, then "Choose…" (opens this row's own finder
 *  at the picture's folder), the none button (disabled while nothing is picked) and, with
 *  `onDefault`, "default". */
export function WardrobePickRow({ label, kind, item, tag, noneLabel, onPick, onDefault, onChange }: WardrobePickRowProps) {
  const [open, setOpen] = useState(false);
  const name = item ? nameOf(item) : noneLabel;
  const where = item ? folderOf(item) : "";
  return (
    <div className="rs-wpickrow" data-kind={kind}>
      <span className="th">
        {item && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbUrl(item.url, 64)} alt="" onError={thumbFallback} />
        )}
      </span>
      <span className="m">
        <span className="t">
          {label}
          {tag && <span className="tg">{tag}</span>}
        </span>
        <span className="s" title={where ? `${name} · ${where}` : name}>
          {name}
          {where && <span className="fd"> · {where}</span>}
        </span>
      </span>
      <span className="acts">
        <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
          Choose…
        </Button>
        <Button size="sm" variant="quiet" disabled={!item} onClick={() => onPick(null)}>
          {noneLabel}
        </Button>
        {onDefault && (
          <Button size="sm" variant="quiet" onClick={onDefault}>
            default
          </Button>
        )}
      </span>
      <WardrobeFinder
        kind={kind}
        open={open}
        initialFolder={where}
        selectedUrl={item?.url ?? null}
        onPick={onPick}
        noneLabel={noneLabel}
        onChange={onChange}
        onClose={() => setOpen(false)}
      />
    </div>
  );
}

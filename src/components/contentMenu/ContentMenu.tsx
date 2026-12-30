"use client";

// CX1 (2026-12-17) — the right-click menu on content, everywhere in the app (mounted once by shell/AppShell.tsx). A right-
// click on a picture or a video (a tile, a Lightbox's stage, the Studio's output, her photos …) opens the site's own menu
// (ui/ContextMenu.tsx, the popup glass) instead of the browser's; anywhere else the browser's stays. Shift + right-click
// is always the browser's (its Save image as…, Inspect). A page's own right-click (the Library's picture menu, the Studio
// strip's select) keeps the event (preventDefault) and this one stays shut. Touch never opens it (a hold is a page's).
//
// Which file: the largest picture / video under the pointer within a few parents of what was hit (an avatar on a tile
// loses to the tile's media), its address → contentModel fileKeyOf; the Lightbox that holds that file (registry.ts —
// every Lightbox registers its items) gives the item; no Lightbox holds it → the file alone (contentOfFile).
// The rows (contentModel menuPlanOf): Select mode's Copy / Put N · Open · Edit · Put in the bar (the Studio) · Copy
// (to the clip, clip.ts) · Save to… (the folder picker) · Add to her candid photos (her = the row that made it, HC1's
// read; another character in a section) · Download original · Copy ID (MI1) · Copy link · Open in a new tab · the post /
// its run · Open in the Studio.
// UN1 (2026-12-17, Bartolic: "Should also probably be in a right-click feature, if it's saved"): Unsave beside Save to…
// once the read made as the menu opens says it sits in a folder (a post: any of its pointers; our file: its row's) — out
// of every folder, Undo in the toast (components/saved/unsave.tsx).
// VC1 (2026-12-18, Bartolic: "if I right-click it in inputs, I'm able to see the video editor and timeline and then just
// cut it"): Cut video after Edit, on a video right-clicked inside the Studio's bar that its bar holds (inputCut.ts) —
// the Studio opens its cut editor (studio/play/cut/CutPick.tsx) and the cut takes the video's place there.
// UA1 (2026-12-21, Bartolic: "uploads should count as uploads/imported unless we move it to other … with right click or
// in lightbox"): on an uploaded file (its row read as the menu opens: model "upload"), Count as Generated · Count as
// Original · Back to Imported (the two it is not) — on Saved's Select picks when there are some ("Count N selected as …").

import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ContextMenu, CONTEXT_MENU_ITEM, type ContextMenuItem } from "@/components/ui/ContextMenu";
import { dismissToast, toast } from "@/components/ui/feedback";
import SavePicker, { type PickerDone, type PickerMode } from "@/components/saved/SavePicker";
import { savedHref } from "@/components/saved/SaveRows";
import { mediaIdFor, wantMediaIds } from "@/components/lightbox/mediaIdStore";
import { readHerFacts } from "@/components/studio/play/useHerFacts";
import { writeClipboard } from "@/lib/clipboard";
import { downloadUrl } from "@/lib/download";
import { SAVED_COPY } from "@/lib/saved/model";
import { studioHref } from "@/lib/studio/studioHref";
import { createClient } from "@/lib/supabase/client";
import { thumbUrl } from "@/lib/thumb";
import { readRowsOfFiles, type RowsOfFilesClient } from "@/lib/saved/rowsOfFiles";
import { postTargetsOf, savesHeldOf, unsaveNow } from "@/components/saved/unsave";
import { NoteEditor, toastNoted, type LbNote } from "@/components/saved/SavedNote";
import { NOTE_COPY, hasNote, noteSaveOf, readNote } from "@/lib/saved/note";
import { clipTargetNow, setClip } from "./clip";
import { askEdit } from "./editAsk";
import { STUDIO_INPUTS, inputCutOf } from "./inputCut";
import { findItem, notedNow, pickedNotesNow, pickedNow, pickedRowsNow } from "./registry";
import { countUploadsAs } from "@/components/saved/useSaved";
import { COUNT_AS_COPY, isUploadRow, uploadClassOfAs, type UploadClass } from "@/lib/saved/upload";
import {
  CM_WORDS as W,
  COUNT_ROW,
  clipItemOf,
  clipWords,
  contentOfFile,
  contentOfItem,
  factsOf,
  fileKeyOf,
  fromOfPath,
  menuPlanOf,
  originalOfShown,
  shownKeysOf,
  type ClipItem,
  type Content,
} from "./contentModel";

/** what a right-click never opens the menu on: fields, the menus and layers that keep their own, a page's opt-out */
const SKIP = "input, textarea, select, [contenteditable='true'], [contenteditable=''], .ctx-menu, [data-no-content-menu]";
const MEDIA = "img, video";
/** smaller than this on screen is an avatar or an icon, not content */
const MIN_EDGE = 48;
/** how many parents up a right-click looks for the media it landed on */
const UP = 6;

type Media = HTMLImageElement | HTMLVideoElement;
/** `cut`: VC1 — the Studio's cut editor on this video of its bar (null = not one) */
type Open = { at: { x: number; y: number }; c: Content; picked: readonly ClipItem[] | null; rows: readonly string[] | null; notes: readonly LbNote[] | null; studio: boolean; cut: (() => void) | null; seq: number };
let openSeq = 0;
type Her = { id: string; name: string; avatar: string | null };

/** the pictures and videos under the point, the largest first (within UP parents of the element hit) */
function mediaAt(hit: Element, x: number, y: number): Media[] {
  const found = new Map<Media, number>();
  let el: Element | null = hit;
  for (let d = 0; el && d <= UP; d++) {
    const list: Element[] = el.matches(MEDIA) ? [el] : [];
    el.querySelectorAll(MEDIA).forEach((m) => list.push(m));
    for (const m of list) {
      if (found.has(m as Media)) continue;
      const r = m.getBoundingClientRect();
      if (r.width < MIN_EDGE || r.height < MIN_EDGE || x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
      found.set(m as Media, r.width * r.height);
    }
    if (el.matches("[data-lightbox], main, body")) break;
    el = el.parentElement;
  }
  return [...found].sort((a, b) => b[1] - a[1]).map(([m]) => m);
}

/** every address a media element shows (a picture's chosen and given source, a video's source, its still) */
function srcsOf(m: Media): string[] {
  const out: string[] = [];
  if (m instanceof HTMLImageElement) out.push(m.currentSrc, m.src);
  else {
    out.push(m.currentSrc, m.src);
    m.querySelectorAll("source").forEach((s) => out.push(s.src));
    out.push(m.poster);
  }
  return [...new Set(out.filter(Boolean))];
}

/** the element a left click on this media goes to, when one takes clicks (a button, a link, a tile with a pointer) */
function clickTarget(m: Media): HTMLElement | null {
  let el: HTMLElement | null = m;
  for (let d = 0; el && d <= UP; d++) {
    if (el.matches("button, a[href], [role='button']") || getComputedStyle(el).cursor === "pointer") return m;
    if (el.matches("[data-lightbox], main, body")) return null;
    el = el.parentElement;
  }
  return null;
}

/** the content a right-click at (x, y) on `hit` is about; null = not content (the browser's menu stays) */
function contentAt(hit: Element, x: number, y: number, from: string): Content | null {
  const medias = mediaAt(hit, x, y);
  if (!medias.length) return null;
  for (const m of medias) {
    const keys = srcsOf(m).flatMap((s) => {
      const k = fileKeyOf(s);
      return k ? shownKeysOf(k) : [];
    });
    const found = findItem(keys);
    if (found) {
      const { src, item } = found;
      const shown = src.openKey === item.key;
      const c = contentOfItem(item, { variant: src.variant, characterHint: src.characterHint, from, ...(src.barOf ? { barOf: src.barOf } : {}) }, () => src.onOpen(item.key), shown);
      return src.notesOf ? { ...c, notes: src.notesOf(item) } : c;
    }
  }
  const m = medias[0];
  const video = m instanceof HTMLVideoElement;
  for (const s of srcsOf(m)) {
    const o = originalOfShown(s, video);
    if (!o) continue;
    const still = video ? m.poster || null : m.currentSrc || m.src;
    const target = clickTarget(m);
    const c = contentOfFile(o.url, o.kind, still, from, target ? () => target.click() : null);
    if (c) return c;
  }
  return null;
}

// ── UA1: an output row's category when it is an uploaded file (null = not an upload) ──
async function uploadClassOfRow(row: string): Promise<UploadClass | null> {
  const { data, error } = await createClient().from("generations").select("model, mode, saved_as:params->>saved_as").eq("id", row).maybeSingle();
  if (error) throw new Error(error.message);
  const r = data as { model: string | null; mode: string | null; saved_as: unknown } | null;
  return r && isUploadRow(r) ? uploadClassOfAs(r.saved_as) : null;
}

// ── her characters (the candid photos' list), read in the browser once a minute at most ──
let herCache: { at: number; list: Promise<Her[]> } | null = null;
function readHers(): Promise<Her[]> {
  if (herCache && Date.now() - herCache.at < 60_000) return herCache.list;
  const list = (async () => {
    const { data, error } = await createClient().from("characters").select("id, name, avatar_url, retired:settings->retired").order("name").limit(500);
    if (error) throw new Error(error.message);
    return ((data ?? []) as { id: string; name: string | null; avatar_url: string | null; retired: unknown }[])
      .filter((c) => c.retired !== true)
      .map((c) => ({ id: c.id, name: (c.name ?? "").trim() || "Unnamed", avatar: c.avatar_url }));
  })();
  herCache = { at: Date.now(), list };
  list.catch(() => (herCache = null));
  return list;
}

const errorOf = async (res: Response): Promise<string> => {
  const b = (await res.json().catch(() => null)) as { error?: unknown } | null;
  return typeof b?.error === "string" ? b.error : `HTTP ${res.status}`;
};

export default function ContentMenu() {
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const path = useRef(pathname);
  useEffect(() => {
    path.current = pathname;
  }, [pathname]);
  const [open, setOpen] = useState<Open | null>(null);
  const [saving, setSaving] = useState<{ mode: PickerMode; anchor: DOMRect; note?: boolean } | null>(null);
  // SN1: the note being written (one save's, or the selection's)
  const [noting, setNoting] = useState<{ targets: readonly LbNote[]; anchor: DOMRect } | null>(null);
  // the candid photos: the account's characters, and hers (the row that made the picture)
  const [hers, setHers] = useState<Her[] | null>(null);
  const [herOf, setHerOf] = useState<{ url: string; id: string | null } | null>(null);
  // UN1: is what was clicked saved — a post's pointers, our file's row's (read as the menu opens)
  const [savedOf, setSavedOf] = useState<{ key: string; saves: readonly LbNote[]; row: string | null; as: UploadClass | null } | null>(null);
  const touch = useRef(false);

  useEffect(() => {
    const down = (e: PointerEvent) => {
      touch.current = e.pointerType === "touch";
    };
    const onMenu = (e: MouseEvent) => {
      if (e.defaultPrevented || e.shiftKey || touch.current) return;
      const t = e.target;
      if (!(t instanceof Element) || t.closest(SKIP)) return;
      // a text selection under the pointer keeps the browser's Copy
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.toString().trim() && sel.containsNode(t, true)) return;
      const c = contentAt(t, e.clientX, e.clientY, fromOfPath(path.current));
      if (!c) return;
      e.preventDefault();
      wantMediaIds([c.idItem]);
      const cut = c.kind === "video" && t.closest(STUDIO_INPUTS) ? inputCutOf(c.url) : null;
      setOpen({ at: { x: e.clientX, y: e.clientY }, c, picked: pickedNow(), rows: pickedRowsNow(), notes: pickedNotesNow(), studio: !!clipTargetNow(), cut, seq: ++openSeq });
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("contextmenu", onMenu);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("contextmenu", onMenu);
    };
  }, []);

  // the candid photos' facts, read as the menu opens on a picture of ours
  const candidUrl = open?.c.candid ? open.c.url : null;
  useEffect(() => {
    if (!candidUrl) return;
    let live = true;
    readHers()
      .then((l) => live && setHers(l))
      .catch(() => live && setHers([]));
    readHerFacts([candidUrl])
      .then((m) => live && setHerOf({ url: candidUrl, id: m.get(candidUrl)?.[0] ?? null }))
      .catch(() => live && setHerOf({ url: candidUrl, id: null }));
    return () => {
      live = false;
    };
  }, [candidUrl]);

  // UN1: the saved read, as the menu opens on something Save to… can take
  const savePost = open?.c.save?.kind === "post" ? open.c.save.post : null;
  const saveFile = open?.c.save?.kind === "file" ? open.c.url : null;
  // read again at every open (a save or an unsave since the last one)
  const seq = open?.seq ?? 0;
  const saveKey = savePost ? `p:${savePost}:${seq}` : saveFile ? `f:${saveFile}:${seq}` : null;
  useEffect(() => {
    if (!savePost && !saveFile) return;
    let live = true;
    const key = savePost ? `p:${savePost}:${seq}` : `f:${saveFile}:${seq}`;
    const read = async (): Promise<{ saves: readonly LbNote[]; row: string | null; as: UploadClass | null }> => {
      if (savePost) return { saves: await savesHeldOf({ kind: "post", id: savePost }), row: null, as: null };
      const rows = await readRowsOfFiles(createClient() as unknown as RowsOfFilesClient, [saveFile!]);
      const row = rows.get(saveFile!) ?? null;
      if (!row) return { saves: [], row, as: null };
      // UA1: an uploaded file's category beside its saved count (a failed read offers no Count rows)
      const [saves, as] = await Promise.all([savesHeldOf({ kind: "output", id: row }), uploadClassOfRow(row).catch(() => null)]);
      return { saves, row, as };
    };
    read()
      .then((r) => live && setSavedOf({ key, ...r }))
      .catch(() => live && setSavedOf({ key, saves: [], row: null, as: null }));
    return () => {
      live = false;
    };
  }, [savePost, saveFile, seq]);
  const savedHere = !!saveKey && savedOf?.key === saveKey && savedOf.saves.length > 0 ? savedOf : null;
  // SN1: whose note the menu's row writes: the selection's, else the clicked item's save (the page's view, or as read)
  const notesOf = (o: Open): readonly LbNote[] => {
    if (o.picked?.length) return o.notes ?? [];
    const one = noteSaveOf(o.c.notes ?? savedHere?.saves ?? []);
    return one ? [one] : [];
  };
  // SN1: a Trending post in no folder yet: its note goes with the save (in Select mode the page's bar has it)
  const unsavedPost = (o: Open): boolean => !o.picked?.length && o.c.save?.kind === "post" && !!saveKey && savedOf?.key === saveKey && !savedOf.saves.length;
  // UA1: the clicked upload's category (null = not an upload, or not read yet)
  const countsHere = !!saveKey && savedOf?.key === saveKey && savedOf.row ? savedOf.as : null;
  const countAs = (o: Open, as: UploadClass) => {
    const rows = o.rows?.length ? o.rows : countsHere && savedOf?.row ? [savedOf.row] : [];
    if (!rows.length) return;
    setSavedOf(null);
    countUploadsAs(rows, as)
      .then(({ changed }) => toast(changed ? { title: COUNT_AS_COPY.done(changed, as) } : { title: COUNT_AS_COPY.none }))
      .catch((e: unknown) => toast({ kind: "err", title: COUNT_AS_COPY.failed, detail: e instanceof Error ? e.message : String(e) }));
  };
  const unsave = (c: Content) => {
    if (c.save?.kind === "post") void unsaveNow({ ids: postTargetsOf(c.save.post, c.save.slides) });
    else if (savedHere?.row) void unsaveNow({ outputs: [savedHere.row] });
    setSavedOf(null);
  };

  const close = () => setOpen(null);

  const copy = (items: readonly ClipItem[], studio: boolean, kind: "image" | "video") => {
    const clip = setClip(items);
    if (!clip) return void toast({ kind: "err", title: W.notCopied });
    toast({
      key: "cm-copy",
      title: W.copied(clipWords(clip.items)),
      detail: studio ? W.copiedInStudio : W.copiedHint,
      ...(studio ? {} : { link: { label: W.openStudio, href: studioHref(kind) } }),
    });
  };

  const note = async (targets: readonly LbNote[], at: { x: number; y: number }) => {
    // the same stylesheet as the picker's
    await import("@/components/saved/saved.css").catch(() => null);
    setNoting({ targets, anchor: new DOMRect(at.x, at.y, 0, 0) });
  };

  const save = async (c: Content, at: { x: number; y: number }, withNote = false) => {
    const anchor = new DOMRect(at.x, at.y, 0, 0);
    // the picker's look is Saved's stylesheet (loaded per page: not every page has it)
    await import("@/components/saved/saved.css").catch(() => null);
    if (c.save?.kind === "post") {
      const { post, index } = c.save;
      setSaving({ anchor, note: withNote, mode: index !== null ? { kind: "save", ids: [post], characterId: c.hint, slide: { post, index } } : { kind: "save", ids: [post], characterId: c.hint } });
      return;
    }
    try {
      const res = await fetch("/api/saved/outputs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ urls: [c.url] }) });
      if (!res.ok) throw new Error(await errorOf(res));
      const found = (await res.json()) as { rows?: string[]; home?: string };
      if (!found.rows?.length) return void toast({ kind: "err", title: W.notSaved, detail: W.notOutput });
      setSaving({ anchor, mode: { kind: "save", ids: [], characterId: null, outputs: found.rows, ...(found.home ? { home: found.home } : {}) } });
    } catch (e) {
      toast({ kind: "err", title: W.notSaved, detail: e instanceof Error ? e.message : String(e) });
    }
  };
  const saved = (d: PickerDone) => {
    setSaving(null);
    toast({ title: SAVED_COPY.savedTo(d.folder.path), ...(d.folder.id ? { link: { label: W.open2, href: savedHref(d.folder.id) } } : {}) });
  };

  const addCandid = async (c: Content, her: Her) => {
    const key = "cm-candid";
    toast({ key, sticky: true, title: W.candidAdding(her.name) });
    try {
      const res = await fetch("/api/characters/assets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ characterId: her.id, role: "candid", copyFrom: c.url }) });
      if (!res.ok) throw new Error(await errorOf(res));
      toast({ key, title: W.candidAdded(her.name), link: { label: W.open2, href: `/characters/${encodeURIComponent(her.id)}` } });
    } catch (e) {
      dismissToast(key);
      toast({ kind: "err", title: W.candidFailed, detail: e instanceof Error ? e.message : String(e) });
    }
  };

  const copyId = (c: Content, near: Element | null) => {
    const id = mediaIdFor(c.idItem);
    void writeClipboard(id, near).then(async (ok) => {
      const got = await id.catch(() => null);
      toast(ok && got ? { title: W.idCopied(got) } : { kind: "err", title: W.notCopied, detail: W.idNone });
    });
  };

  const rows = (o: Open): ContextMenuItem[] => {
    const { c, picked, studio } = o;
    const pickedN = picked?.length ?? 0;
    // in Select mode a right-click is about the selection: no Open / Edit there (the page's Lightbox is off)
    const notes = notesOf(o);
    const plan = menuPlanOf({ ...factsOf(c, studio, pickedN, !!savedHere), ...(notes.length || unsavedPost(o) ? { note: true } : {}), ...(o.cut ? { cut: true } : {}), ...(pickedN ? { open: false, edit: false, cut: false } : {}), ...(countsHere ? { countAs: countsHere } : {}) });
    const one = clipItemOf(c);
    const out: ContextMenuItem[] = [];
    let seps = 0;
    for (const k of plan) {
      if (k === "sep") {
        out.push({ type: "sep", key: `sep${seps++}` });
        continue;
      }
      const row = (label: ReactNode, tip: { name: string; say?: string }, onRun: () => void, extra: Partial<Extract<ContextMenuItem, { type: "row" }>> = {}): ContextMenuItem => ({ type: "row", key: k, label, tip, onRun, data: { "data-cm": k }, ...extra });
      if (k === "put-picked" && picked) out.push(row(W.putPicked(pickedN), { name: W.putPicked(pickedN), say: W.putTip }, () => clipTargetNow()?.(picked.map((p) => p.bar))));
      else if (k === "copy-picked" && picked) out.push(row(W.copyPicked(pickedN), { name: W.copyPicked(pickedN), say: W.copyPickedTip }, () => copy(picked, studio, c.kind)));
      else if (k === "open") out.push(row(W.open, { name: W.open, say: W.openTip }, () => c.open?.()));
      else if (k === "edit")
        out.push(
          row(W.edit, { name: W.edit, say: W.editTip }, () => {
            const key = fileKeyOf(c.url);
            if (!key) return;
            askEdit(key);
            if (!c.shown) c.open?.();
          }),
        );
      else if (k === "cut" && o.cut) out.push(row(W.cut, { name: W.cut, say: W.cutTip }, o.cut));
      else if (k === "put" && c.bar) {
        const bar = c.bar;
        out.push(row(W.put, { name: W.put, say: W.putTip }, () => clipTargetNow()?.([bar])));
      } else if (k === "copy" && one) out.push(row(W.copy, { name: W.copy, say: W.copyTip }, () => copy([one], studio, c.kind)));
      else if (k === "save") out.push(row(W.save, { name: W.save, say: W.saveTip }, () => void save(c, o.at)));
      else if (k === "note" && !notes.length) out.push(row(NOTE_COPY.saveWith, { name: NOTE_COPY.saveWith, say: NOTE_COPY.saveWithTip }, () => void save(c, o.at, true)));
      else if (k === "note") {
        const label = notes.length > 1 ? NOTE_COPY.addN(notes.length) : hasNote(readNote(notes[0].note)) ? NOTE_COPY.editOne : NOTE_COPY.add;
        out.push(row(label, { name: label, say: NOTE_COPY.addTip }, () => void note(notes, o.at)));
      } else if (k === "unsave") out.push(row(W.unsave, { name: W.unsave, say: W.unsaveTip }, () => unsave(c)));
      else if (k === COUNT_ROW.generated || k === COUNT_ROW.original || k === COUNT_ROW.imported) {
        const as: UploadClass = k === COUNT_ROW.generated ? "generated" : k === COUNT_ROW.original ? "original" : "imported";
        const n = o.rows?.length ?? 0;
        const label = n > 1 ? COUNT_AS_COPY.toPicked(n, as) : COUNT_AS_COPY.to[as];
        out.push(row(label, { name: label, say: COUNT_AS_COPY.tip[as] }, () => countAs(o, as)));
      }
      else if (k === "candid") out.push(...candidRows(c));
      else if (k === "download") out.push(row(W.download, { name: W.download, say: W.downloadTip }, () => void downloadUrl(c.url)));
      else if (k === "copy-id") out.push(row(W.copyId, { name: W.copyId, say: W.copyIdTip }, () => copyId(c, document.activeElement)));
      else if (k === "copy-link")
        out.push(row(W.copyLink, { name: W.copyLink, say: W.copyLinkTip }, () => void writeClipboard(c.url).then((ok) => toast(ok ? { title: W.linkCopied } : { kind: "err", title: W.notCopied }))));
      else if (k === "new-tab") out.push(row(W.newTab, { name: W.newTab, say: W.newTabTip }, () => void window.open(c.url, "_blank", "noopener")));
      else if (k === "post" && c.link) {
        const href = c.link.href;
        out.push(row(W.post, { name: W.post, say: W.postTip }, () => void window.open(href, "_blank", "noopener")));
      } else if (k === "run" && c.link) {
        const href = c.link.href;
        out.push(row(W.run, { name: W.run, say: W.runTip }, () => router.push(href)));
      } else if (k === "studio" && c.studio) {
        const href = c.studio.href;
        out.push(row(c.studio.label, { name: c.studio.label, say: W.studioTip }, () => router.push(href)));
      }
    }
    return out;
  };

  /** Add to her candid photos (her = the row that made it) + another character's in a section */
  const candidRows = (c: Content): ContextMenuItem[] => {
    const read = herOf && herOf.url === c.url ? herOf : null;
    const her = read?.id ? (hers?.find((h) => h.id === read.id) ?? null) : null;
    const others = (hers ?? []).filter((h) => h.id !== her?.id);
    // no row says whose it is: the page's character (Saved, the Studio) leads the list
    const lead = !her && c.hint ? others.find((h) => h.id === c.hint) : undefined;
    const list = lead ? [lead, ...others.filter((h) => h !== lead)] : others;
    const section = (
      <div className="ctx-pick cm-hers" role="group">
        {hers === null ? <span className="ml-none">…</span> : !list.length ? <span className="ml-none">{W.candidNone}</span> : null}
        {list.map((h) => (
          <button
            key={h.id}
            type="button"
            role="menuitem"
            className="row"
            {...{ [CONTEXT_MENU_ITEM]: "" }}
            data-cm-her={h.id}
            onClick={() => {
              close();
              void addCandid(c, h);
            }}
          >
            {h.avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="cm-av" src={thumbUrl(h.avatar, 64)} alt="" />
            ) : (
              <span className="cm-av" aria-hidden />
            )}
            <span className="n">{h.name}</span>
          </button>
        ))}
      </div>
    );
    const pick: ContextMenuItem = { type: "row", key: "candid-pick", label: her ? W.candidOther : W.candidPick, tip: { name: W.candidPick, say: W.candidPickTip }, section, data: { "data-cm": "candid-pick" } };
    if (!her) return [pick];
    return [{ type: "row", key: "candid", label: W.candidHer(her.name), tip: { name: W.candidHer(her.name), say: W.candidHerTip }, onRun: () => void addCandid(c, her), data: { "data-cm": "candid" } }, pick];
  };

  const head = open ? (
    <>
      {open.c.still ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="cm-th" src={thumbUrl(open.c.still, 64)} alt="" />
      ) : (
        <span className="cm-th" aria-hidden />
      )}
      <span className="n">{open.c.label}</span>
      <span className="ctx-st">{open.c.kind === "video" ? "Video" : "Picture"}</span>
    </>
  ) : null;

  return (
    <>
      <ContextMenu at={open?.at ?? null} onClose={close} header={head} items={open ? rows(open) : []} label={W.label} className="cm-menu" />
      {noting ? (
        <NoteEditor
          targets={noting.targets}
          anchor={noting.anchor}
          phone={false}
          onClose={() => setNoting(null)}
          onSaved={(n, res) => {
            setNoting(null);
            toastNoted(n, res);
            notedNow();
          }}
        />
      ) : null}
      {saving ? <SavePicker mode={saving.mode} anchor={saving.anchor} noteFirst={saving.note} phone={false} onClose={() => setSaving(null)} onDone={saved} /> : null}
    </>
  );
}

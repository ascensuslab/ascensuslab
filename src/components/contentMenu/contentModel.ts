// CX1 (2026-12-17, Bartolic: « a very good right-click feature on the whole Ascensus app … save everything … add to Candid
// Photo if it detects for that model … copy that file and have it stored in some sort of a clip … then you can paste that
// video in the studio … copy ID … open lightbox … in the app theme, not the regular browser shit … only when clicking on
// content … content everywhere, exactly like we have lightbox everywhere »; then « also edit »). The pure half of the
// content menu: which file a right-click landed on (its key), which Lightbox item holds it, what the menu offers for it,
// the clip's shape and its checks, the words. The browser half: ContentMenu.tsx (the menu), registry.ts (the Lightboxes
// that register their items), clip.ts (the clip), editAsk.ts (Edit across an open). `npm run content-menu:golden`.

import type { LbItem, LbVariant } from "@/components/lightbox/lightboxModel";
import { isOwnStorageUrl, isTrendingFile } from "@/lib/media";
import { USER_ROOTS, posterUrlOf, storeStillOf } from "@/lib/poster";
import { originalOfResized } from "@/lib/smallPicture";
import type { LbNote } from "@/components/saved/SavedNote";
import type { BarItem, TrendingDrop } from "@/lib/studio/source";
import type { UploadClass } from "@/lib/saved/upload";

// ── which file ──
/** a file's key: its path on its host, no query, no fragment, no image-resize prefix (thumb.ts's `/small/<width>/` and
 *  `/cdn-cgi/image/<opts>/` — every grid's preview, the Lightbox's display variant, a crisp tile) — so a tile's preview and its Lightbox item's
 *  original are the same key. null = no file to name (a blob: or data: picture made in the browser, an empty src). */
export function fileKeyOf(url: string | null | undefined): string | null {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  const clean = url.split("#")[0].split("?")[0];
  const path = originalOfResized(clean).replace(/^https?:\/\/[^/]+/i, "").replace(/^\//, "");
  return path || null;
}

/** the keys a shown file may stand for: itself, the video of our still (`<video>.poster.jpg`), the original of the agency
 *  store's hover preview (`<name>_p.mp4` → `<name>.mp4`) */
export function shownKeysOf(key: string): string[] {
  const out = [key];
  if (key.endsWith(".poster.jpg")) out.push(key.slice(0, -".poster.jpg".length));
  if (/_p\.(mp4|webm)$/i.test(key)) out.push(key.replace(/_p\.(mp4|webm)$/i, ".$1"));
  return out;
}

/** every key a Lightbox item can be shown by: its original, its thumb, its still, its preview, its screen-sized picture,
 *  and a video's derived stills (ours `.poster.jpg`, the store's `<name>.jpg`) */
export function itemKeysOf(it: Pick<LbItem, "url" | "video" | "thumb" | "poster" | "light" | "display" | "raw">): string[] {
  const urls = [it.url, it.thumb, it.poster, it.light, it.display, it.raw, ...(it.video ? [posterUrlOf(it.url), storeStillOf(it.url)] : [])];
  return [...new Set(urls.map(fileKeyOf).filter((k): k is string => !!k))];
}

/** the original a shown file stands for when no page names it: the file without its resize prefix (same host), a still's
 *  video. `video` = the element is a <video> */
export function originalOfShown(src: string, video: boolean): { url: string; kind: "image" | "video" } | null {
  const key = fileKeyOf(src);
  if (!key) return null;
  const origin = /^https?:\/\/[^/]+/i.exec(src)?.[0] ?? "";
  if (key.endsWith(".poster.jpg")) return { url: `${origin}/${key.slice(0, -".poster.jpg".length)}`, kind: "video" };
  const real = video ? key.replace(/_p\.(mp4|webm)$/i, ".$1") : key;
  return { url: `${origin}/${real}`, kind: video || /\.(mp4|webm|mov)$/i.test(real) ? "video" : "image" };
}

/** one of the account's own files (uploads · characters · generations · wardrobe — the folders whose second segment is an
 *  account): what Candid photos can copy (the route checks the account) and Edit can open; never Trending's */
export function isUserFile(url: string | null | undefined): boolean {
  if (!isOwnStorageUrl(url)) return false;
  const root = url.split("/")[3] ?? "";
  return USER_ROOTS.includes(root) && !isTrendingFile(url);
}

// ── what goes in the Studio's bar ──
/** a file of ours as the bar takes it (a picture or a video, `from` = where it was copied); null for a file that is not on
 *  our storage, or one of Trending's (a Trending post is brought over by its page's own TrendingDrop, never as a file) */
export function picBarOf(url: string, kind: "image" | "video", label: string, from: string): BarItem | null {
  if (!isOwnStorageUrl(url) || isTrendingFile(url)) return null;
  return { from: "pic", pic: { url, kind, label: label.trim().slice(0, 60) || (kind === "video" ? "Video" : "Picture"), from } };
}

/** one thing on the clip: what the bar takes, the picture its chip shows, its words */
export type ClipItem = { bar: BarItem; still: string | null; label: string };
/** the clip (one per browser, every tab): what Copy put there, newest first; kept until the next Copy or its × */
export type Clip = { v: 1; at: number; items: ClipItem[] };
/** the most one Copy keeps (the bar's bulk places take 20) */
export const CLIP_MAX = 40;
/** a clip older than this is forgotten (a stale clip pasting into a new day's Studio is a surprise) */
export const CLIP_DAYS = 3;

const isStr = (x: unknown): x is string => typeof x === "string";
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const kindOk = (k: unknown): k is "image" | "video" => k === "image" || k === "video";

/** a bar item read back from the clip, checked field by field (another tab, an older build, a hand-edited store) */
export function barItemOf(x: unknown): BarItem | null {
  if (!isObj(x)) return null;
  if (x.from === "pic" && isObj(x.pic)) {
    const p = x.pic;
    if (!isStr(p.url) || !isOwnStorageUrl(p.url) || !kindOk(p.kind)) return null;
    return { from: "pic", pic: { url: p.url, kind: p.kind, label: isStr(p.label) ? p.label : "", from: isStr(p.from) ? p.from : "" } };
  }
  if (x.from === "trending" && isObj(x.t)) {
    const t = x.t;
    if (!isStr(t.id) || !t.id || typeof t.slide !== "number" || !Number.isInteger(t.slide) || t.slide < 0 || !kindOk(t.kind)) return null;
    const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
    const f = isObj(t.file) && isStr(t.file.url) && isOwnStorageUrl(t.file.url) && kindOk(t.file.kind) ? { url: t.file.url, kind: t.file.kind, poster: isStr(t.file.poster) ? t.file.poster : null } : undefined;
    const drop: TrendingDrop = {
      id: t.id,
      slide: t.slide,
      kind: t.kind,
      handle: isStr(t.handle) ? t.handle : "",
      poster: isStr(t.poster) ? t.poster : null,
      seconds: num(t.seconds),
      slides: num(t.slides),
      ...(f ? { file: f } : {}),
    };
    return { from: "trending", t: drop };
  }
  return null;
}

/** the clip as stored (JSON) → the clip, or null (nothing, unreadable, empty, older than CLIP_DAYS at `now`) */
export function readClip(raw: string | null | undefined, now: number): Clip | null {
  if (!raw) return null;
  let x: unknown;
  try {
    x = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(x) || x.v !== 1 || typeof x.at !== "number" || !Array.isArray(x.items)) return null;
  if (now - x.at > CLIP_DAYS * 86_400_000) return null;
  const items = x.items.flatMap((it): ClipItem[] => {
    if (!isObj(it)) return [];
    const bar = barItemOf(it.bar);
    return bar ? [{ bar, still: isStr(it.still) ? it.still : null, label: isStr(it.label) ? it.label : "" }] : [];
  });
  return items.length ? { v: 1, at: x.at, items: items.slice(0, CLIP_MAX) } : null;
}

/** a new clip of these items (each once — the same file or post slide twice is one), at most CLIP_MAX */
export function clipOf(items: readonly ClipItem[], at: number): Clip {
  const seen = new Set<string>();
  const out: ClipItem[] = [];
  for (const it of items) {
    const k = it.bar.from === "pic" ? `p:${it.bar.pic.url}` : `t:${it.bar.t.id}#${it.bar.t.slide}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(it);
    if (out.length >= CLIP_MAX) break;
  }
  return { v: 1, at, items: out };
}

/** what the clip holds, in words: "1 picture", "2 reels", "3 pictures · 1 reel" */
export function clipWords(items: readonly ClipItem[]): string {
  const vids = items.filter((it) => (it.bar.from === "pic" ? it.bar.pic.kind : it.bar.t.kind) === "video").length;
  const pics = items.length - vids;
  const part = (n: number, one: string, many: string) => (n ? `${n} ${n === 1 ? one : many}` : "");
  return [part(pics, "picture", "pictures"), part(vids, "video", "videos")].filter(Boolean).join(" · ") || "Nothing";
}

// ── what was right-clicked ──
/** the file a right-click is about, as the menu acts on it */
export type Content = {
  /** the ORIGINAL file (Download, Copy link, Open in a new tab, Copy id's lookup) */
  url: string;
  kind: "image" | "video";
  /** the picture the menu's head and the clip's chip show */
  still: string | null;
  /** the head's words ("@handle", "Try 4 · Seedream 5.5") */
  label: string;
  /** how the Studio's bar takes it; null = it cannot go there (a file that is not ours) */
  bar: BarItem | null;
  /** what Copy id reads (the Lightbox's MI1 rule: the row that stores the file) */
  idItem: Pick<LbItem, "url" | "id" | "dbId" | "reference">;
  /** Save to…: a Trending post (its id, the picture of a carousel; UN1: `slides` = how many pictures it has, for its
   *  Unsave) · one of our files (found as an output by its file) */
  save: { kind: "post"; post: string; index: number | null; slides?: number } | { kind: "file" } | null;
  /** one of the account's own pictures: Candid photos can take it */
  candid: boolean;
  /** the character the page has in hand (Trending's filter, Saved's save) — the candid list's first when no row says */
  hint: string | null;
  /** its page's Lightbox opens on it; null = no page Lightbox holds it */
  open: (() => void) | null;
  /** its Lightbox is open on it now */
  shown: boolean;
  /** Edit (LE4's rule: made in the Lab, on our storage, not Trending, not a reference) */
  edit: boolean;
  /** the item's own link: the post on its network (external) · its run (internal) */
  link: { href: string; external: boolean } | null;
  /** Open in the Studio as it was sent (LbItem.studio) */
  studio: { href: string; label: string } | null;
  /** SN1: its saves in the page's view, each with its note (Saved); absent = read as the menu opens */
  notes?: readonly LbNote[];
};

/** the words a bar picture carries for where it was copied: the page's name */
export function fromOfPath(path: string): string {
  const p = path.split("?")[0];
  if (p.startsWith("/trending")) return "Trending";
  if (p.startsWith("/saved")) return "Saved";
  if (p.startsWith("/feed")) return "All generations";
  if (p.startsWith("/characters")) return "Her photos";
  if (p.startsWith("/library")) return "Library";
  if (p.startsWith("/history")) return "History";
  if (p.startsWith("/studio")) return "Studio";
  return "Copied";
}

/** what a registered Lightbox knows about its items (registry.ts ContentSource, the parts this needs) */
export type SourceFacts = { variant: LbVariant; characterHint: string | null; from: string; barOf?: (item: LbItem) => BarItem | null };

/** a Lightbox item → the content the menu acts on. `open` = its Lightbox opened on it; `shown` = open on it now */
export function contentOfItem(it: LbItem, src: SourceFacts, open: (() => void) | null, shown: boolean): Content {
  const kind = it.video ? "video" : "image";
  const trending = src.variant === "trending";
  const own = isOwnStorageUrl(it.url);
  const page = src.barOf?.(it);
  const bar = page !== undefined && src.barOf ? page : trending ? null : picBarOf(it.url, kind, it.name || it.id, src.from);
  const post = trending ? (it.post?.id ?? it.dbId?.split("#")[0] ?? it.id) : null;
  return {
    url: it.url,
    kind,
    still: it.video ? (it.poster ?? (it.thumb && !/\.(mp4|webm|mov)(\?|#|$)/i.test(it.thumb) ? it.thumb : null) ?? posterUrlOf(it.url) ?? storeStillOf(it.url)) : (it.light ?? it.thumb ?? it.url),
    label: it.name || it.id || (it.video ? "Video" : "Picture"),
    bar,
    idItem: { url: it.url, id: it.id, ...(it.dbId ? { dbId: it.dbId } : {}), ...(it.reference ? { reference: it.reference } : {}) },
    save: post ? { kind: "post", post, index: it.post && it.post.of > 1 ? it.post.index : null, ...(it.post && it.post.of > 1 ? { slides: it.post.of } : {}) } : own && isUserFile(it.url) && !it.reference ? { kind: "file" } : null,
    candid: kind === "image" && !trending && !it.reference && isUserFile(it.url),
    hint: src.characterHint,
    open,
    shown,
    edit: !!it.generated && !it.reference && !trending && own,
    link: it.link?.href ? { href: it.link.href, external: !!it.link.external } : null,
    studio: it.studio?.href ? { href: it.studio.href, label: it.studio.label ?? CM_WORDS.studio } : null,
  };
}

/** a file no page names (a tile without a Lightbox of its own, the Studio's stage): what its address alone says. `open`
 *  = the tile's own click (what a left click does), when the tile takes clicks; `edit` only with an open (Edit asks the
 *  Lightbox that click opens) */
export function contentOfFile(url: string, kind: "image" | "video", still: string | null, from: string, open: (() => void) | null): Content | null {
  if (!isOwnStorageUrl(url)) return null;
  const mine = isUserFile(url);
  const name = decodeURIComponent(url.split("/").pop() ?? "") || (kind === "video" ? "Video" : "Picture");
  return {
    url,
    kind,
    still,
    label: name,
    bar: picBarOf(url, kind, name.replace(/\.[^.]+$/, ""), from),
    idItem: { url, id: "" },
    save: mine ? { kind: "file" } : null,
    candid: kind === "image" && mine,
    hint: null,
    open,
    shown: false,
    edit: !!open && mine,
    link: null,
    studio: null,
  };
}

/** the clip's entry for a content (null = it cannot go in the bar) */
export const clipItemOf = (c: Pick<Content, "bar" | "still" | "label">): ClipItem | null => (c.bar ? { bar: c.bar, still: c.still, label: c.label } : null);

// ── the menu ──
export const CM_WORDS = {
  label: "Content menu",
  open: "Open",
  openTip: "Open it in the Lightbox (a left click does the same)",
  edit: "Edit",
  editTip: "Open it in the Lightbox's editor",
  put: "Put in the bar",
  putTip: "Into the Studio's bar, where it fits",
  putPicked: (n: number) => `Put ${n} selected in the bar`,
  copy: "Copy",
  copyTip: "Keep it on the clip, then paste it in the Studio (⌘V, or Paste in its title row)",
  copyPicked: (n: number) => `Copy ${n} selected`,
  copyPickedTip: "Keep the selection on the clip, then paste it in the Studio (⌘V)",
  save: "Save to…",
  saveTip: "Into one of your Saved folders",
  unsave: "Unsave",
  unsaveTip: "Out of every Saved folder it is in (Undo in the toast)",
  candidHer: (name: string) => `Add to ${name}’s candid photos`,
  candidHerTip: "A copy goes to her candid photos (her page, the Studio's Her photos)",
  candidPick: "Add to candid photos of…",
  candidOther: "Another character’s candid photos…",
  candidPickTip: "Pick whose candid photos get a copy",
  candidNone: "No characters yet",
  download: "Download original",
  downloadTip: "The file as it is stored, never re-encoded",
  copyId: "Copy ID",
  copyIdTip: "The id of the database row that stores this file",
  copyLink: "Copy link",
  copyLinkTip: "The original file's address",
  newTab: "Open in a new tab",
  newTabTip: "The original file in a new browser tab",
  post: "Open the original post",
  postTip: "The post on its network, in a new tab",
  run: "Open its run",
  runTip: "The run that made it",
  studio: "Open in the Studio",
  studioTip: "The Studio as it was sent",
  // toasts
  copied: (what: string) => `Copied ${what}`,
  copiedHint: "Paste it in the Studio: ⌘V, or Paste in the Studio's title row.",
  copiedInStudio: "Press ⌘V (or Paste) to put it in the bar.",
  openStudio: "Open the Studio",
  notCopied: "Not copied",
  idCopied: (id: string) => `Copied ID ${id}`,
  idNone: "No ID could be read for this file.",
  linkCopied: "Link copied",
  notSaved: "Not saved",
  notOutput: "This file is not one of your generations, so Saved cannot hold it.",
  candidAdding: (name: string) => `Adding to ${name}’s candid photos…`,
  candidAdded: (name: string) => `Added to ${name}’s candid photos`,
  candidFailed: "Not added to candid photos",
  open2: "Open",
  editNotHere: "Edit is not offered on this one.",
  // VC1: a video in the Studio's bar
  cut: "Cut video",
  cutTip: "Keep only a part of it: pick the start and the end on its timeline. The cut takes its place in the bar; the original is kept.",
} as const;

/** what the menu shows, from what is known about the content (pure — the golden checks every case) */
export type MenuFacts = {
  open: boolean;
  shown: boolean;
  edit: boolean;
  bar: boolean;
  /** the Studio is open (its bar takes a Put / a Paste) */
  studio: boolean;
  /** the page's Select mode holds this many (0 = off) */
  picked: number;
  save: boolean;
  /** UN1: it is saved (read as the menu opens) — Unsave beside Save to… */
  unsave?: boolean;
  /** SN1: it is saved, or Select mode holds saved items — their note and outfit */
  note?: boolean;
  candid: boolean;
  link: "post" | "run" | null;
  openInStudio: boolean;
  /** VC1: a video in the Studio's bar (contentMenu/inputCut.ts) — Cut video after Edit */
  cut?: boolean;
  /** UA1: an uploaded file's category in Saved (read as the menu opens; null / absent = not an upload) — the two other
   *  categories it can be counted as, in their own group under Save to… */
  countAs?: UploadClass | null;
};
export type MenuRowKey =
  | "put-picked" | "copy-picked" | "open" | "edit" | "cut" | "put" | "copy" | "save" | "unsave" | "note" | "candid"
  | "count-generated" | "count-original" | "count-imported"
  | "download" | "copy-id" | "copy-link" | "new-tab" | "post" | "run" | "studio";
/** UA1: the rows that count an upload as each category */
export const COUNT_ROW: Record<UploadClass, MenuRowKey> = { generated: "count-generated", original: "count-original", imported: "count-imported" };
export type MenuPlanRow = MenuRowKey | "sep";

export function menuPlanOf(f: MenuFacts): MenuPlanRow[] {
  const groups: MenuRowKey[][] = [
    f.picked > 0 ? [...(f.studio ? (["put-picked"] as const) : []), "copy-picked"] : [],
    [...(f.open && !f.shown ? (["open"] as const) : []), ...(f.edit ? (["edit"] as const) : []), ...(f.cut ? (["cut"] as const) : [])],
    [...(f.bar && f.studio ? (["put"] as const) : []), ...(f.bar ? (["copy"] as const) : []), ...(f.save ? (["save"] as const) : []), ...(f.save && f.unsave ? (["unsave"] as const) : []), ...(f.note ? (["note"] as const) : []), ...(f.candid ? (["candid"] as const) : [])],
    f.countAs ? (["generated", "original", "imported"] as const).filter((c) => c !== f.countAs).map((c) => COUNT_ROW[c]) : [],
    ["download", "copy-id", "copy-link", "new-tab", ...(f.link === "post" ? (["post"] as const) : f.link === "run" ? (["run"] as const) : []), ...(f.openInStudio ? (["studio"] as const) : [])],
  ];
  const out: MenuPlanRow[] = [];
  for (const g of groups) {
    if (!g.length) continue;
    if (out.length) out.push("sep");
    out.push(...g);
  }
  return out;
}

/** a content's facts for the plan (`saved` = UN1's read: it sits in a folder) */
export function factsOf(c: Content, studio: boolean, picked: number, saved = false): MenuFacts {
  return {
    ...(saved ? { unsave: true } : {}),
    open: !!c.open,
    shown: c.shown,
    edit: c.edit,
    bar: !!c.bar,
    studio,
    picked,
    save: !!c.save,
    candid: c.candid,
    link: c.link ? (c.link.external ? "post" : "run") : null,
    openInStudio: !!c.studio,
  };
}

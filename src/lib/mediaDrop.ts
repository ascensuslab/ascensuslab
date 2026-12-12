// DD1 (2026-11-27, Bartolic: "everywhere where u can add pics to an area it should drag and drop"): what a drop onto
// a picture area carries, read the same way on every page. Three things count: files from the computer (uploaded like
// the Add sheet's Upload), a picture dragged from the page itself (PIC_DRAG_TYPE, its StudioPic as JSON), and a link
// to our own storage (text/uri-list — a picture dragged from another tab of the app). A link to another website is
// refused: the models only get our own storage. The DataTransfer is only readable during the drop event, so
// `readDrop` is synchronous; the uploads follow (components/ui/useMediaDrop.tsx).
// AU1 (2026-12-12): an area that takes sounds (`sounds` true — the Studio's bar on a model with an audio input) also
// takes audio files from the computer (MP3, WAV, M4A…; a file the browser gives no type gets its extension's), apart
// from the pictures; anywhere else an audio file is refused as before.

import type { DragEvent } from "react";
import { isOwnStorageUrl } from "@/lib/media";
import { mediaFamilyOf, mediaType, typeOfExt } from "@/lib/mediaTypes";
import { kindOfUrl, type StudioPic } from "@/lib/studio/play";

/** the drag format a picture of the page carries (its StudioPic as JSON) */
export const PIC_DRAG_TYPE = "application/x-ascensus-pic";

/** the drag of a picture to another place in its own area (components/ui/useReorder.ts): never a picture to add */
export const REORDER_TYPE = "application/x-ascensus-reorder";

/** "image": pictures only; "media": pictures and videos */
export type DropAccept = "image" | "media";

/** a drag that may carry something an area takes (the types are all a dragover can see) */
export const canTakeDrag = (types: readonly string[]): boolean => types.some((t) => t === "Files" || t === PIC_DRAG_TYPE || t === "text/uri-list");

/** a picture of the page made draggable onto a drop area */
export function dragPicProps(p: StudioPic) {
  return {
    draggable: true,
    onDragStart: (e: DragEvent<HTMLElement>) => {
      e.dataTransfer.setData(PIC_DRAG_TYPE, JSON.stringify(p));
      e.dataTransfer.setData("text/uri-list", p.url);
      e.dataTransfer.effectAllowed = "copy";
    },
  };
}

const fits = (kind: "image" | "video", accept: DropAccept) => kind === "image" || accept === "media";
const fileKind = (f: File): "image" | "video" | null => {
  const fam = f.type.split("/")[0];
  return fam === "image" || fam === "video" ? fam : null;
};
/** AU1: an audio file as it is uploaded — its own type when the allowlist takes it, else its extension's (a browser that
 *  gives an .m4a no type); null = not a sound we take */
export function soundFile(f: File): File | null {
  if (f.type && mediaType(f.type, ["audio"])) return f;
  if (f.type && !/^(audio\/|application\/octet-stream$)/.test(f.type)) return null;
  const t = typeOfExt(/\.([^.]+)$/.exec(f.name)?.[1]);
  return t && mediaFamilyOf(t) === "audio" ? new File([f], f.name, { type: t }) : null;
}
/** a file's name as a picture's label */
export const labelOfFile = (f: File) => f.name.replace(/\.[^.]+$/, "").slice(0, 40) || "Upload";

function readOwn(raw: string): StudioPic | null {
  try {
    const p = raw ? (JSON.parse(raw) as Partial<StudioPic>) : null;
    if (!p || !isOwnStorageUrl(p.url)) return null;
    return { url: p.url, kind: p.kind === "video" ? "video" : kindOfUrl(p.url), label: p.label || "Picture", from: p.from || "" };
  } catch {
    return null;
  }
}

const whatOf = (accept: DropAccept) => (accept === "media" ? "a picture or a video" : "a picture");

/** the files an area takes (`sounds`: its audio files apart), and why the others were left out */
export function sortFiles(list: Iterable<File>, accept: DropAccept, sounds = false): { files: File[]; sounds: File[]; refused: string[] } {
  const files: File[] = [];
  const heard: File[] = [];
  const refused: string[] = [];
  for (const f of list) {
    const k = fileKind(f);
    const s = sounds && !k ? soundFile(f) : null;
    if (k && fits(k, accept)) files.push(f);
    else if (s) heard.push(s);
    else refused.push(`${f.name}: ${whatOf(accept)}${sounds ? " or a sound" : ""} only`);
  }
  return { files, sounds: heard, refused };
}

/** what a drop carries: pictures ready to add, files to upload first (`sounds`: audio files apart), and why anything
 *  was left out */
export function readDrop(dt: DataTransfer, accept: DropAccept, sounds = false): { ready: StudioPic[]; files: File[]; sounds: File[]; refused: string[] } {
  const what = whatOf(accept);
  const sorted = sortFiles(dt.files, accept, sounds);
  if (sorted.files.length || sorted.sounds.length || sorted.refused.length) return { ready: [], ...sorted };
  const own = readOwn(dt.getData(PIC_DRAG_TYPE));
  const uri = (dt.getData("text/uri-list") || "").split("\n").map((x) => x.trim()).find((x) => x && !x.startsWith("#")) ?? "";
  const pic = own ?? (isOwnStorageUrl(uri) ? { url: uri, kind: kindOfUrl(uri), label: "Dropped picture", from: "Drop" } : null);
  const refused: string[] = [];
  if (pic) return fits(pic.kind, accept) ? { ready: [pic], files: [], sounds: [], refused } : { ready: [], files: [], sounds: [], refused: [`${pic.label}: ${what} only`] };
  if (uri) refused.push("That picture is on another website. Save it and drop the file instead.");
  else refused.push(`Drop ${what}.`);
  return { ready: [], files: [], sounds: [], refused };
}

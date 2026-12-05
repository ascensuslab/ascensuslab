// LE1 (2026-12-05, docs/changes/2026-12-05-lightbox-editors-le1.md): an edit made in the lightbox's photo / video editor
// becomes a NEW output of the account — one completed `generations` row (endpoint / mode "edit") whose file is the
// edited copy on our storage. The original is never touched. Pure: the body's checks and the row's shape (the route
// /api/edits writes it; the client helper src/lib/editedMedia.ts calls it).

import { isUnderStoragePrefix } from "@/lib/storagePath";

export type EditKind = "image" | "video";

/** the row's endpoint and mode: an edit (never a provider; Costs reads it as $0) */
export const EDIT_ENDPOINT = "edit";
export const EDIT_MODE = "edit";
/** the row's model — which editor made it */
export const EDIT_MODEL: Record<EditKind, string> = { image: "photo-editor", video: "video-editor" };

/** the file types an edit may be (the app's one upload path takes more; an edit is one of these) */
export const EDIT_TYPES: Record<EditKind, readonly string[]> = { image: ["image/jpeg", "image/png"], video: ["video/mp4"] };

export const EDIT_COPY = {
  edit: "Edit",
  tipPhoto: "Edit this picture — the original stays as it is",
  tipVideo: "Edit this video — the original stays as it is",
  saveNew: "Save as a new picture",
  saveNewHintIn: (path: string) => `In ${path}, next to the original. The original doesn't change.`,
  saveNewHintFeed: "At the top of All generations. The original doesn't change.",
  download: "Download",
  savedPicture: "Saved as a new picture",
  savedVideo: "Saved as a new video",
  savedIn: (path: string) => ` in ${path}`,
  open: "Open",
  uploading: "Uploading…",
  loadFail: "The photo editor could not be loaded.",
  sourceFail: "This picture can't be opened in the editor.",
  badType: (kind: EditKind) => (kind === "image" ? "An edited picture must be a JPEG or a PNG." : "An edited video must be an MP4."),
  promptOf: (name: string) => `Edited · ${name}`,
} as const;

/** POST /api/edits — what the client sends */
export type EditBody = {
  /** the edited file, on our storage under uploads/<account>/ (uploadClient's presign) */
  url: string;
  kind: EditKind;
  /** the file's name (the row's prompt: "Edited · <name>") */
  name: string;
  width?: number | null;
  height?: number | null;
  /** where it came from: the source output's row (its character is carried), the original's URL, a Trending item's id */
  from?: { row?: string | null; url?: string | null; item?: string | null } | null;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const dim = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v > 0 && v <= 20_000 ? v : null);
const str = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() && v.length <= max ? v.trim() : null);

export type ReadEdit = { ok: { url: string; kind: EditKind; name: string; width: number | null; height: number | null; from: { row: string | null; url: string | null; item: string | null } } } | { error: string };

/** the body, checked: the file must be one of the ACCOUNT's uploads (`owners` = the account's storage ids) */
export function readEditBody(b: unknown, owners: readonly string[]): ReadEdit {
  if (!isObj(b)) return { error: "expected { url, kind, name, width?, height?, from? }" };
  const kind = b.kind === "image" || b.kind === "video" ? b.kind : null;
  if (!kind) return { error: "kind must be image or video" };
  const url = typeof b.url === "string" ? b.url : "";
  if (!owners.some((o) => isUnderStoragePrefix(url, ["uploads", o]))) return { error: "the edited file must be one of your uploads" };
  const ext = /\.([a-z0-9]{2,5})$/i.exec(url)?.[1]?.toLowerCase() ?? "";
  const extOk = kind === "image" ? ["jpg", "jpeg", "png"].includes(ext) : ext === "mp4";
  if (!extOk) return { error: EDIT_COPY.badType(kind) };
  const name = (str(b.name, 200) ?? (kind === "image" ? "picture" : "video")).replace(/[\u0000-\u001f\u007f]/g, "");
  const f = isObj(b.from) ? b.from : {};
  const row = typeof f.row === "string" && UUID_RE.test(f.row) ? f.row.toLowerCase() : null;
  const fromUrl = typeof f.url === "string" && /^https:\/\/\S+$/.test(f.url) && f.url.length <= 2048 ? f.url : null;
  const item = str(f.item, 200);
  return { ok: { url, kind, name, width: dim(b.width), height: dim(b.height), from: { row, url: fromUrl, item } } };
}

/** the generations row an edit writes (completed at once; image_urls = the edited file) */
export function editRowOf(
  e: Extract<ReadEdit, { ok: unknown }>["ok"],
  o: { id: string; userId: string; startedBy: string | null; characterId: string | null; now: string },
): Record<string, unknown> {
  const from = Object.fromEntries(Object.entries(e.from).filter(([, v]) => v !== null));
  return {
    id: o.id,
    user_id: o.userId,
    ...(o.startedBy ? { started_by: o.startedBy } : {}),
    status: "completed",
    endpoint: EDIT_ENDPOINT,
    model: EDIT_MODEL[e.kind],
    mode: EDIT_MODE,
    prompt: EDIT_COPY.promptOf(e.name),
    params: {
      edit: { kind: e.kind, name: e.name, ...(Object.keys(from).length ? { from } : {}) },
      ...(e.width && e.height ? { width: e.width, height: e.height } : {}),
    },
    image_urls: [e.url],
    completed_at: o.now,
    ...(o.characterId ? { character_id: o.characterId } : {}),
  };
}

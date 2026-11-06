// The wardrobe library (2026-09-25b; docs/CHARACTERS_BULK_WAN.md "Wardrobe (2026-09-25b)") —
// CLIENT-SAFE: the types, the folder helpers and the /api/wardrobe fetchers. The service-role
// reads live in src/lib/wardrobeServer.ts.
//
// One library per account, three kinds: outfits, backgrounds and misc (2026-09-30 — any other
// reference a video can use: more clothes, another person, a car; the bar's "Misc" grid, once
// "Props"; supabase/phase-aj-wardrobe-misc.sql widens the kind check). Every picture sits in a folder —
// a path such as "anna/dresses", "" = the top of the library. A folder exists only as the path of
// the pictures in it (a column of the row; the R2 file never moves): moving a picture is a row
// update, renaming a folder rewrites the path of every picture in it and under it. A character
// points at one outfit as its default (characters.default_outfit_id); a job may pick another
// outfit or none, and uses a background only when one is picked.
//
// The Library (2026-10-12, Hairline U5 — round 7 CHANGES §7 "Library"; supabase/phase-ap-library-folders.sql): the
// three kinds are now three TOP-LEVEL folders of one tree — outfit → "outfits/…", background → "backgrounds/…",
// misc → "props/…" (LIBRARY_TOP). `kind` stays on the row (the R2 prefix of an upload and the old kind-scoped readers
// follow it): kindOfFolder(path) gives the kind a picture filed under a path has. A folder that must exist without
// pictures (made empty in the Library, or by the agent — the sparkle) is a `wardrobe_folders` row; the tree is the
// items' paths ∪ those rows (fetchLibrary reads both). `made_by` on a row / item: 'user' | 'agent'.
//
// Instant (2026-10-06, docs/INSTANT.md §1 rule 5): fetchWardrobe(kind) reads through the client cache
// (src/lib/clientCache.ts, key wardrobeCacheKey(kind)); every writer below drops every kind's list before it
// resolves — and the characters' list too when the write can change an embedded default outfit.
//
// References (LB2, 2026-11-04 — docs/LIBRARY.md "References"; Daniel: "I just add a random picture to the reference on
// anything. That should actually go to the library"): every picture uploadFile() puts up WITHOUT a scope (an input slot's —
// the Studio, the Playground, the LLM page; uploads/{account}/…) is filed here through addWardrobeItem as kind misc, folder
// LIBRARY_REFERENCES ("props/references" — it shows as "Misc / references"); the row keeps the uploads/ URL (the file never
// moves) and POST /api/wardrobe answers the existing row for a URL already filed. "Used in" (fetchWardrobeUses → GET
// /api/wardrobe/uses): the runs a picture was used in — recorded by the server when a run is created
// (src/lib/wardrobeUses.ts, table wardrobe_uses — supabase/phase-bz-library-uses.sql).
//
// Character folders (LB3, 2026-11-05 — docs/LIBRARY.md "The tree, the characters' folders and the links (LB3)"; Daniel: "by default
// there's a clothing directory that is linked to character, and then you can add from everything to those characters"): a
// picture can be LINKED to any of the account's characters (table wardrobe_character_items — supabase/phase-ca-library-
// character-links.sql; the server side is src/lib/wardrobeLinks.ts). GET /api/wardrobe fills `characters` on every item (the
// linked character ids); linkWardrobeItems → POST /api/wardrobe/links writes them. A character's folder in the Library page =
// her linked pictures + her ★ default outfit (read live from characters.default_outfit_id, never copied into the table). The
// paths and `kind` never change for it: a link is a row beside the picture.
//
// Deleting a folder (LB4, 2026-11-05 — docs/LIBRARY.md "Deleting a folder"; Daniel: "make sure i can delete a folder in the
// library, only if its empty tho"): a folder is its pictures' paths ∪ its wardrobe_folders row, so one that holds pictures
// goes when they leave it; an EMPTY one is kept by its row (made with New folder, or by the agent). canDeleteFolder says which
// folders may go (never the top, a kind's top word or a character's virtual folder; never one with a picture in it or under
// it); deleteLibraryFolder → DELETE /api/wardrobe { folder } removes the rows for the path and every path under it — never a
// picture, never a file.
//
// Flat (LB5, 2026-11-06 — docs/LIBRARY.md "Flat (LB5)"; Daniel: "remove all the folders … it should just be one folder … it's just
// tagged like it already is right now … the characters. They should have folder for raw and clean … under clean we have then these
// personalities … different styles"): the Library page and the window draw ONE flat tree — the characters (each with Raw · Clean ·
// her own folders) and Pictures (every picture, the KIND as a settable tag: Clothing · Backgrounds · Misc). The paths stay DATA
// (`folder`, `kind`, LIBRARY_TOP, the R2 prefixes, the MCP's folder arguments): the app ignores a path's depth. A character link
// carries a PATH (`raw`, `clean`, `clean/<name>` … — supabase/phase-cc-character-link-paths.sql; WardrobeItem.paths): one of
// her folders per picture (the key stays (item, character)). Her folders that hold nothing yet are wardrobe_folders rows with
// the path `character:<id>/raw|clean/<name>` (readCharacterFolder reads such a path). Raw is "what you add" (never on her
// character page); Clean is what her page shows.
//
// The import from uploadClient.ts is a TYPE only (uploadClient imports addWardrobeItem from here at run time).

import { apiCall, type ApiMethod } from "@/lib/apiCall";
import { cachedFetch, invalidate } from "@/lib/clientCache";
import type { PresignScope } from "@/lib/uploadClient";

export type WardrobeKind = "outfit" | "background" | "misc";
/** Every kind, in the finder's tab order. */
export const WARDROBE_KINDS: readonly WardrobeKind[] = ["outfit", "background", "misc"];
export const isWardrobeKind = (v: unknown): v is WardrobeKind => WARDROBE_KINDS.includes(v as WardrobeKind);

export type WardrobeItem = {
  id: string;
  user_id: string;
  kind: WardrobeKind;
  /** "" = the top of the library, else a path such as "anna/dresses" */
  folder: string;
  /** our R2 URL: wardrobe/{user}/{outfit|background|misc}/… (pictures moved in from a character keep
   *  their characters/{user}/{character}/… URL) */
  url: string;
  name: string | null;
  width: number | null;
  height: number | null;
  /** the order inside its folder (a new picture goes last: max + 1) */
  sort: number;
  created_at: string;
  /** phase-al (2026-10-03): the agent's structured description of the picture (docs/MCP.md "Wardrobe labels"):
   *  {name, category, folder, garments[], footwear, accessories[], colors[], vibe, settings[], season[], coverage,
   *  quality, notes, set} — {} = unlabelled. Written only through the MCP; the UI shows none of it. Every server
   *  read fills it (toWardrobeItem); optional in the type so hand-built items (goldens, optimistic rows) stay valid —
   *  read it as `labels ?? {}`. */
  labels?: Record<string, unknown>;
  /** phase-al: flat lowercase tags; the finder's search box matches them (the one place they live in the UI).
   *  Filled by every server read; read it as `tags ?? []`. */
  tags?: string[];
  /** phase-ap: who put the picture in the Library (absent on a read before phase-ap = 'user') */
  made_by?: WardrobeMadeBy;
  /** phase-bb (2026-10-14, H4): one line, garment-first, ≤ 120 characters — derived from `labels` (free; AN1 2026-10-29:
   *  the only way it is written now — src/lib/wardrobeDescribe.ts); null / absent = none. Rows described from the picture
   *  before AN1 keep their line. The Copy sheet and the Studio show it as the outfit's name (displayNameOf). */
  description?: string | null;
  /** phase-bb: "labels" (derived, no model call) or the model id that wrote it before AN1 */
  description_model?: string | null;
  /** LB3 (2026-11-05): the ids of the account's characters this picture is LINKED to (wardrobe_character_items), as GET
   *  /api/wardrobe answers them — [] = none (also before phase-ca is applied); absent = not read (an item from another
   *  reader: the MCP, a pick). A character's ★ default outfit is in her folder without a link (not listed here). */
  characters?: string[];
  /** LB5 (2026-11-06): the FOLDER of hers each link sits in — character id → its path ("raw", "clean", "clean/gym girl"), as GET
   *  /api/wardrobe answers them (every link "raw" before phase-cc is applied); absent = not read. The keys are `characters`. */
  paths?: Record<string, string>;
  /** LB5: who put the picture in the Library (wardrobe_items.uploaded_by — TM1's actor column: the PERSON's id), as the Library's
   *  GET answers it; null / absent = not known (the rows from before TM1, another reader). The detail's "Added by" line. */
  uploaded_by?: string | null;
};

/** phase-ap: who made a folder / put a picture in */
export type WardrobeMadeBy = "user" | "agent";
/** phase-ap: a folder that exists without pictures (wardrobe_folders) */
export type WardrobeFolderRow = { path: string; made_by: WardrobeMadeBy; created_at: string };

/** phase-ap: each kind's top-level folder (the migration moved every picture under its kind's word). */
export const LIBRARY_TOP: Readonly<Record<WardrobeKind, string>> = { outfit: "outfits", background: "backgrounds", misc: "props" };
/** The kind a picture filed under `path` has: the top folder's kind ("props/cars" → misc); a path under none of the
 *  three words (a character's folder, an agent's) → outfit (what a Library pick is, by default). */
export function kindOfFolder(path: string): WardrobeKind {
  const top = (normalizeFolder(path) ?? "").split("/")[0];
  for (const k of WARDROBE_KINDS) if (LIBRARY_TOP[k] === top) return k;
  return "outfit";
}
/** The top folder's kind when the path sits under one of the three words, else null (the kind is left as it is). */
export function topKindOf(path: string): WardrobeKind | null {
  const top = (normalizeFolder(path) ?? "").split("/")[0];
  for (const k of WARDROBE_KINDS) if (LIBRARY_TOP[k] === top) return k;
  return null;
}
/** LB2 (2026-11-04): where a picture added as an input lands (uploadFile without a scope) — Misc / references. */
export const LIBRARY_REFERENCES = `${LIBRARY_TOP.misc}/references`;
/** E3 (2026-10-12, the MCP after phase-ap): an agent's (kind, folder) → the Library path. The kinds are the top folders,
 *  so a folder under none of them goes under the kind's ("gym" + outfit → "outfits/gym", "" + misc → "props"); a path that
 *  already starts with one of the three words is a full path and stays as given ("outfits/gym", "props/cars"). The path
 *  is in its stored form (normalizeFolder's). */
export function libraryPath(kind: WardrobeKind, folder: string): string {
  if (topKindOf(folder) !== null) return folder;
  return folder ? `${LIBRARY_TOP[kind]}/${folder}` : LIBRARY_TOP[kind];
}
/** The Library's name for a picture (D16: outfit names show the Library slug): its name without the picture
 *  extension ("grey-cropped-hoodie-set.jpg" → "grey-cropped-hoodie-set"); no name → "picture". */
export const librarySlug = (it: Pick<WardrobeItem, "name">): string =>
  (it.name?.trim() || "picture").replace(/\.(jpe?g|png|webp|avif|heic|gif)$/i, "");

// ── folders ──────────────────────────────────────────────────────────────────

/** A folder path is at most this many characters. */
export const WARDROBE_FOLDER_MAX = 200;
/** Why normalizeFolder said null, in the app's words (/api/wardrobe answers it as a 400). */
export const WARDROBE_FOLDER_ERROR = `A folder is one or more names separated by "/", without "..", control characters or empty names, at most ${WARDROBE_FOLDER_MAX} characters.`;

const CONTROL = /\p{Cc}/u;

/** A folder path as typed → the stored form, or null when it can't be one. Trimmed, "//"
 *  collapsed, the outer slashes stripped, every name trimmed; null when it holds "..", a control
 *  character or an empty name, or is over 200 characters. "" (or only spaces / slashes) = the
 *  top of the library. Not a string → null. */
export function normalizeFolder(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().replace(/\/{2,}/g, "/").replace(/^\/+|\/+$/g, "");
  if (!s) return "";
  const parts = s.split("/").map((p) => p.trim());
  if (parts.some((p) => !p)) return null;
  const path = parts.join("/");
  if (path.includes("..") || CONTROL.test(path) || path.length > WARDROBE_FOLDER_MAX) return null;
  return path;
}

/** "anna/dresses" → "anna" · "anna" → "" · "" → "" (the top has no parent). */
export const parentFolder = (path: string): string => {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
};
/** "anna/dresses" → "dresses" · "anna" → "anna" · "" → "". */
export const folderLeaf = (path: string): string => path.slice(path.lastIndexOf("/") + 1);

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });
const byName = (a: string, b: string): number => collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
/** Tree order: name by name (case aside, numbers in order), a folder right before its subfolders. */
function compareFolders(a: string, b: string): number {
  const pa = a.split("/");
  const pb = b.split("/");
  for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
    const c = byName(pa[i], pb[i]);
    if (c) return c;
  }
  return pa.length - pb.length;
}

/** Every folder the items sit in plus all their ancestors — and the `extra` folders (one made in
 *  the finder that holds nothing yet) — each once, in tree order ("anna", "anna/dresses",
 *  "beach"). The top of the library ("") is not in the list; invalid paths are skipped. */
export function folderTree(items: readonly Pick<WardrobeItem, "folder">[], extra: readonly string[] = []): string[] {
  const out = new Set<string>();
  for (const raw of [...items.map((i) => i.folder), ...extra]) {
    const f = normalizeFolder(raw);
    if (!f) continue;
    const parts = f.split("/");
    for (let k = 1; k <= parts.length; k++) out.add(parts.slice(0, k).join("/"));
  }
  return [...out].sort(compareFolders);
}

type Ordered = Pick<WardrobeItem, "folder" | "sort" | "created_at">;
/** The library's order: by folder (tree order), then sort, then the older first. */
const byWardrobeOrder = (a: Ordered, b: Ordered): number =>
  compareFolders(a.folder, b.folder) || a.sort - b.sort || (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0);

/** The items directly in `folder` ("" = the top), in order (sort, then the older first).
 *  `deep`: every item under it as well, grouped by folder in tree order — so ("", true) is the
 *  whole library. An invalid folder holds nothing. (An item's folder is compared in its
 *  normalized form, the one folderTree lists.) */
export function itemsIn<T extends Ordered>(items: readonly T[], folder: string, deep = false): T[] {
  const f = normalizeFolder(folder);
  if (f === null) return [];
  const inside = (raw: string) => {
    const x = normalizeFolder(raw) ?? raw;
    return x === f || (deep && (f === "" || x.startsWith(`${f}/`)));
  };
  return items.filter((i) => inside(i.folder)).sort(byWardrobeOrder);
}

/** The folders directly inside `folder` ("" = the top) among a tree (folderTree's list). */
export function childFolders(tree: readonly string[], folder: string): string[] {
  const depth = folder === "" ? 1 : folder.split("/").length + 1;
  return tree.filter((f) => f.split("/").length === depth && (folder === "" || f.startsWith(`${folder}/`)));
}

/** Where a folder lands when it is dropped INTO another ("" = the top): `into/leaf`. null when
 *  that is no move at all — onto itself, into its own subtree, or into the folder it is already
 *  in — or when the new path would be invalid (too long). */
export function nestedPath(from: string, into: string): string | null {
  if (!from || into === from || into.startsWith(`${from}/`) || parentFolder(from) === into) return null;
  return normalizeFolder(into ? `${into}/${folderLeaf(from)}` : folderLeaf(from)) || null;
}

/** A folder path after `from` was renamed / moved to `to` (its subfolders follow); other paths
 *  are returned as they are. */
export const followFolder = (path: string, from: string, to: string): string =>
  path === from || path.startsWith(`${from}/`) ? to + path.slice(from.length) : path;

// ── LB4: deleting a folder (only an EMPTY one) ────────────────────────────────────────────────────────────────────

/** A character's folders in the Library's tree and URL start with this word: "character:<id>" (her row — a view of her Clean),
 *  "character:<id>/raw" · "…/raw/<name>" · "character:<id>/clean" · "…/clean/<name>" (LB5). libraryModel re-exports it. */
export const CHARACTER_FOLDER = "character:";
const CHARACTER_FOLDER_WORD = CHARACTER_FOLDER;

/** LB5: the two roots of a character's folders — Raw (what is added; never on her character page) and Clean (what her page shows). */
export type CharacterLinkRoot = "raw" | "clean";
export const LINK_ROOTS: readonly CharacterLinkRoot[] = ["raw", "clean"];
/** LB5: where a link sits when no path is given (Daniel: "raw images is just something you add") — every link of before phase-cc. */
export const LINK_DEFAULT_PATH: CharacterLinkRoot = "raw";
/** LB5: a link's path in its stored form — "raw" | "clean" | "raw/<name>[/…]" | "clean/<name>[/…]" (normalizeFolder's names: no
 *  "..", no control character, no empty name, ≤ 200), else null. = the phase-cc check `^(raw|clean)(/[^/]+)*$`. */
export function normalizeLinkPath(raw: unknown): string | null {
  const p = normalizeFolder(raw);
  if (!p) return null;
  const root = p.split("/")[0];
  return root === "raw" || root === "clean" ? p : null;
}
/** LB5: "clean/gym girl" → "clean" · "raw" → "raw". */
export const linkRootOf = (path: string): CharacterLinkRoot => (path.split("/")[0] === "clean" ? "clean" : "raw");
/** LB5: `path` is `at` or a folder under it ("clean/gym" is in "clean"; "cleaner" is not). */
export const isLinkPathIn = (path: string, at: string): boolean => path === at || path.startsWith(`${at}/`);

/** LB5: a character's folder path → her id, the link path it shows (her row "character:<id>" → "clean": a view of her Clean) and
 *  whether it is her row; null for anything else (not "character:", an empty id, a root other than raw / clean, a bad name). */
export function readCharacterFolder(folder: string | null | undefined): { id: string; path: string; root: boolean } | null {
  const f = normalizeFolder(folder);
  if (!f || !f.startsWith(CHARACTER_FOLDER)) return null;
  const rest = f.slice(CHARACTER_FOLDER.length);
  const i = rest.indexOf("/");
  const id = i < 0 ? rest : rest.slice(0, i);
  if (!id) return null;
  if (i < 0) return { id, path: "clean", root: true };
  const path = normalizeLinkPath(rest.slice(i + 1));
  return path ? { id, path, root: false } : null;
}
/** LB5: her folder's path in the tree and the URL — no link path = her row ("character:<id>", her Clean); "raw" →
 *  "character:<id>/raw"; "clean/gym" → "character:<id>/clean/gym". */
export const characterFolderPath = (id: string, path?: string): string => (path ? `${CHARACTER_FOLDER}${id}/${path}` : `${CHARACTER_FOLDER}${id}`);
/** LB5: the folder path is one of a character's ("character:…", valid or not) — never a picture's folder. */
export const isCharacterPath = (path: string | null | undefined): boolean => typeof path === "string" && path.trim().replace(/^\/+/, "").startsWith(CHARACTER_FOLDER);
/** LB5: the link path a picture has in one character's folders: its link's (`paths`; linked without a path read → "raw"), else
 *  "clean" when it is her ★ default outfit without a link (Daniel's rule: the default shows in her Clean, never in Raw), else null. */
export function linkPathOf(it: Pick<WardrobeItem, "id" | "characters" | "paths">, c: { id: string; default_outfit_id?: string | null }): string | null {
  if (!c.id) return null;
  const p = it.paths?.[c.id];
  if (p) return p;
  if ((it.characters ?? []).includes(c.id)) return LINK_DEFAULT_PATH;
  return c.default_outfit_id && it.id === c.default_outfit_id ? "clean" : null;
}
/** LB4: DELETE /api/wardrobe { folder } refuses these words (400) for a folder that is never deleted. */
export const FOLDER_FIXED = "That folder cannot be deleted.";
/** LB4: DELETE /api/wardrobe { folder } refuses these words (409) while a picture sits in the folder or under it. */
export const FOLDER_NOT_EMPTY = "The folder is not empty — move or remove its pictures first.";

/** LB4: a folder that is never deleted — the top of the Library ("" / null: Pictures), a kind's top word (LIBRARY_TOP:
 *  outfits · backgrounds · props — the kinds' homes), a character's own row and her Raw / Clean ("character:<id>",
 *  "character:<id>/raw", "character:<id>/clean" — LB5) — and anything that is not a folder path at all (a "character:" path
 *  that is not one of hers among them). LB5: a folder UNDER her Raw / Clean ("character:<id>/clean/gym girl") is not fixed. */
export function isFixedFolder(path: string | null | undefined): boolean {
  const p = normalizeFolder(path);
  if (!p) return true;
  if (p.startsWith(CHARACTER_FOLDER_WORD)) {
    const c = readCharacterFolder(p);
    return !c || c.root || !c.path.includes("/");
  }
  return (Object.values(LIBRARY_TOP) as string[]).includes(p);
}

/** LB4: the folder may be deleted — it is not fixed (isFixedFolder) and no picture among `items` (the Library's) sits in it
 *  or under it. Without `items` the path alone is judged (the route counts the pictures itself, with the service role).
 *  LB5: a folder of a character's ("character:<id>/clean/gym") holds the pictures whose LINK to her sits at that path or under
 *  it (`paths` — never a ★ default without a link: that one is in her Clean root). */
export function canDeleteFolder(path: string | null | undefined, items: readonly Pick<WardrobeItem, "folder" | "paths">[] = []): boolean {
  if (isFixedFolder(path)) return false;
  const p = normalizeFolder(path) ?? "";
  const c = readCharacterFolder(p);
  if (c) return !items.some((it) => !!it.paths?.[c.id] && isLinkPathIn(it.paths[c.id], c.path));
  return !items.some((it) => {
    const f = normalizeFolder(it.folder) ?? it.folder;
    return f === p || f.startsWith(`${p}/`);
  });
}

/** A folder's pictures after dragging `id` onto `targetId` (before it, or after it): the ids in
 *  their new order, or null when nothing moves (unknown ids, or dropped onto itself). */
export function reorderedIds(ids: readonly string[], id: string, targetId: string, after: boolean): string[] | null {
  if (id === targetId || !ids.includes(id) || !ids.includes(targetId)) return null;
  const out = ids.filter((x) => x !== id);
  out.splice(out.indexOf(targetId) + (after ? 1 : 0), 0, id);
  return out.every((x, i) => x === ids[i]) ? null : out;
}

// ── search (the finder's box; 2026-10-03) ─────────────────────────────────────

/** What the finder's search looks through for one item, lowercased: its name, its folder, its tags and its
 *  label's name / category / colors / vibe (labels written by the agent through the MCP). Read defensively —
 *  an item from an older answer may have no labels / tags. */
export function wardrobeSearchText(item: Pick<WardrobeItem, "name" | "folder" | "labels" | "tags">): string {
  const parts: string[] = [item.name ?? "", item.folder ?? ""];
  const strs = (v: unknown): string[] =>
    typeof v === "string" ? [v] : Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  if (Array.isArray(item.tags)) parts.push(...strs(item.tags));
  const l = item.labels;
  if (l && typeof l === "object" && !Array.isArray(l)) for (const k of ["name", "category", "colors", "vibe"]) parts.push(...strs(l[k]));
  return parts.join("\n").toLowerCase();
}

/** The finder's search: every typed word (split on spaces, case aside) is a substring of the item's search text
 *  somewhere — "ribbed sandals" finds an item tagged "ribbed" and "sandals". An empty query matches all. */
export function matchesWardrobeSearch(
  item: Pick<WardrobeItem, "name" | "folder" | "labels" | "tags">,
  query: string,
): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = wardrobeSearchText(item);
  return words.every((w) => text.includes(w));
}

// ── pictures ─────────────────────────────────────────────────────────────────

/** An item as a job's picture slot: {url, name} (no name key when it has none). */
export const wardrobePic = (item: Pick<WardrobeItem, "url" | "name">): { url: string; name?: string } =>
  item.name ? { url: item.url, name: item.name } : { url: item.url };

const SCOPE: Record<WardrobeKind, PresignScope> = {
  outfit: { kind: "wardrobe" },
  background: { kind: "backgrounds" },
  misc: { kind: "misc" },
};
/** The upload scope for a kind: uploadFile(file, { scope: wardrobeScope(kind) }) files the picture
 *  under wardrobe/{user}/outfit/, …/background/ or …/misc/. */
export const wardrobeScope = (kind: WardrobeKind): PresignScope => SCOPE[kind];

// ── fetchers (client) ────────────────────────────────────────────────────────

const call = <T>(method: ApiMethod, url: string, body?: unknown) => apiCall<T>(method, url, body, "wardrobe");

/** A kind's list in the client cache: "wardrobe:outfit" / "wardrobe:background" / "wardrobe:misc", "wardrobe:all"
 *  for every kind; "wardrobe:" is the prefix of them all. */
export const wardrobeCacheKey = (kind?: WardrobeKind): string => `wardrobe:${kind ?? "all"}`;
const WARDROBE_PREFIX = "wardrobe:";
/** = CHARACTERS_KEY in src/lib/characters.ts (not imported: that file imports this one) */
const CHARACTERS_KEY = "characters";

/** A write: whatever its answer (it may have landed although the answer was lost), every cached wardrobe list
 *  is dropped before the caller hears back — and with `characters`, the characters' list too: it embeds each
 *  character's default outfit, which a move / rename / removal changes (a removal clears it). */
const write = <T>(method: ApiMethod, url: string, body: unknown, characters = true) =>
  call<T>(method, url, body).finally(() => {
    invalidate(WARDROBE_PREFIX);
    if (characters) invalidate(CHARACTERS_KEY);
  });

export type NewWardrobeItem = {
  kind: WardrobeKind;
  /** absent / "" = the top of the library */
  folder?: string;
  /** the R2 URL uploadFile(file, { scope: wardrobeScope(kind) }) returned */
  url: string;
  name?: string | null;
  width?: number | null;
  height?: number | null;
};
/** Only the fields given change. A new folder without a sort puts the picture last in that
 *  folder; name null clears it. */
export type WardrobeItemPatch = { folder?: string; sort?: number; name?: string | null };

/** The user's library — one kind, or all of them — as stored (order it with itemsIn / folderTree). Through
 *  the client cache, like fetchCharacters(): one GET per kind for every caller at once, the last list answered
 *  at once (and read again behind once older than 15 s), a fresh read after the window lost focus. A copy. */
export async function fetchWardrobe(kind?: WardrobeKind): Promise<WardrobeItem[]> {
  const items = await cachedFetch(
    wardrobeCacheKey(kind),
    async () =>
      (await call<{ items?: WardrobeItem[] }>("GET", kind ? `/api/wardrobe?kind=${kind}` : "/api/wardrobe")).items ?? [],
    { focusFresh: true },
  );
  return items.slice();
}

/** Record a picture that is already on R2 (last in its folder). */
export async function addWardrobeItem(input: NewWardrobeItem): Promise<WardrobeItem> {
  // a new picture is nobody's default outfit yet: the characters' list stays
  return (await write<{ item: WardrobeItem }>("POST", "/api/wardrobe", input, false)).item;
}

/** Move a picture to another folder, reorder it or rename it. */
export async function moveWardrobeItem(id: string, patch: WardrobeItemPatch): Promise<WardrobeItem> {
  return (await write<{ item: WardrobeItem }>("PATCH", "/api/wardrobe", { ...patch, id })).item;
}

/** Rename (or move) a folder of one kind: its pictures and its subfolders follow. `to` may not
 *  be inside `from`. → how many pictures moved. */
export async function renameWardrobeFolder(kind: WardrobeKind, from: string, to: string): Promise<number> {
  return (await write<{ moved: number }>("PATCH", "/api/wardrobe", { renameFolder: { kind, from, to } })).moved;
}

/** The Library's key in the client cache (the "wardrobe:" prefix: every writer drops it). */
export const LIBRARY_KEY = `${WARDROBE_PREFIX}library`;
export type LibraryData = { items: WardrobeItem[]; folders: WardrobeFolderRow[] };
/** The whole Library: every picture (all kinds) and the folders that exist without pictures. Through the client
 *  cache like fetchWardrobe. A copy. */
export async function fetchLibrary(): Promise<LibraryData> {
  const d = await cachedFetch(
    LIBRARY_KEY,
    async () => {
      const r = await call<{ items?: WardrobeItem[]; folders?: WardrobeFolderRow[] }>("GET", "/api/wardrobe?library=1");
      return { items: r.items ?? [], folders: r.folders ?? [] };
    },
    { focusFresh: true },
  );
  return { items: d.items.slice(), folders: d.folders.slice() };
}

/** Make a folder that holds nothing yet (a wardrobe_folders row; an existing one is kept as it is). */
export async function createLibraryFolder(path: string): Promise<WardrobeFolderRow> {
  return (await write<{ folder: WardrobeFolderRow }>("POST", "/api/wardrobe", { createFolder: { path } }, false)).folder;
}

/** LB4: delete an EMPTY folder — DELETE /api/wardrobe { folder }: its wardrobe_folders row and those of the folders under it
 *  go (the route refuses a fixed folder — 400 FOLDER_FIXED — and one with a picture in it or under it — 409 FOLDER_NOT_EMPTY;
 *  the error carries those words). → how many rows went (0: a folder that only ever existed as its pictures' paths). No
 *  picture changes: the characters' list stays. */
export async function deleteLibraryFolder(path: string): Promise<number> {
  return (await write<{ ok: true; removed: number }>("DELETE", "/api/wardrobe", { folder: path }, false)).removed;
}

/** Remove a picture from the library (the row only — the R2 file stays: old batches and videos
 *  point at it). A character whose default outfit it was has none afterwards. */
export async function removeWardrobeItem(id: string): Promise<void> {
  await write<{ ok: true }>("DELETE", "/api/wardrobe", { id });
}

// ── LB3: the character links ──────────────────────────────────────────────────────────────────────────────────────

/** LB3: the migration the character folders need (the route's 503 names it). */
export const CHARACTER_LINKS_MIGRATION = "supabase/phase-ca-library-character-links.sql";
/** LB3: the words of POST /api/wardrobe/links while the table is missing (503) — the page's toast shows them. */
export const LINKS_NOT_SET_UP = `Character folders are not set up yet — run ${CHARACTER_LINKS_MIGRATION} first.`;
/** LB3: at most this many pictures in one link write. */
export const LINK_IDS_MAX = 500;
/** LB5: the migration the links' paths need (her Raw / Clean / style folders) — a write to any path but "raw" answers 503 with
 *  PATHS_NOT_SET_UP until it runs. */
export const CHARACTER_PATHS_MIGRATION = "supabase/phase-cc-character-link-paths.sql";
/** LB5: the words of POST /api/wardrobe/links with a path other than "raw" while the column is missing (503). */
export const PATHS_NOT_SET_UP = `Character folders are not set up yet — run ${CHARACTER_PATHS_MIGRATION} first.`;
/** LB3: one picture's links after a write (POST /api/wardrobe/links answers one per picture asked); LB5: + each link's path. */
export type WardrobeItemLinks = { id: string; characters: string[]; paths?: Record<string, string> };

/** LB3: link (`on` true) or unlink (false) pictures and one of the account's characters — POST /api/wardrobe/links
 *  { item_ids, character_id, on, path? } → every asked picture's links as they stand after the write. The pictures themselves
 *  never change (no path, no kind); a character's default outfit stays in her folder whatever its link. LB5: `path` = the
 *  folder of hers ("raw" when absent; "clean", "clean/gym girl" …) — a link already there MOVES to it. Drops the cached
 *  wardrobe lists (their `characters` changed); the characters' list stays. */
export async function linkWardrobeItems(itemIds: readonly string[], characterId: string, on: boolean, path?: string): Promise<WardrobeItemLinks[]> {
  const body = { item_ids: [...itemIds], character_id: characterId, on, ...(on && path ? { path } : {}) };
  return (await write<{ items?: WardrobeItemLinks[] }>("POST", "/api/wardrobe/links", body, false)).items ?? [];
}

/** LB2: one run a picture was used in (GET /api/wardrobe/uses): the run's id, when it was made, its name as History shows
 *  it (workflowRunName) and its status. */
export type WardrobeUse = { runId: string; at: string; name: string; status: string };
/** LB2: the runs a picture was used in, newest first (≤ 50). Not cached: read each time a picture's detail opens. */
export async function fetchWardrobeUses(id: string): Promise<WardrobeUse[]> {
  return (await call<{ uses?: WardrobeUse[] }>("GET", `/api/wardrobe/uses?id=${encodeURIComponent(id)}`)).uses ?? [];
}

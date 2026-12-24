// RI1 (2026-12-07, Adam): the agency's raw-outfit intake — a machine on the VPS extracts the best still frame(s) of an
// Instagram Reels / TikTok link posted in Adam's Telegram group and files each one, with no person signed in, into the
// Library as an UNASSIGNED raw (Library › All outfits › Raw; "Assign to" gives it to a model later). The route:
// POST /api/agency/raw-outfits (src/app/api/agency/raw-outfits/route.ts), authenticated by an `api_tokens` row
// (Authorization: Bearer rs_…, resolved exactly as the MCP route does — src/lib/mcp/auth.ts checkToken). The doc:
// docs/changes/2026-12-07-raw-outfits-intake.md.
// SERVER logic kept free of next/* and of the storage / database clients (the route hands them in as `RawIntakeDeps`),
// so the golden (npm run raw-intake:golden) drives it offline.
//
// The file: the picture's bytes as sent — never re-encoded, never downscaled (originals are sacred) — checked by the
// Library's own pre-flight from its header (picturePreflight.ts: JPEG / PNG / WebP, ≥ 240 × 240; its size is the file's)
// and stored under the account's wardrobe prefix with a CONTENT-HASH name:
// wardrobe/{account}/outfit/raw-<first 16 hex of sha256(bytes)>.<ext> (wardrobeAllOutfits.ts isRawIntakeUrl). The same
// bytes again meet their own key and their own row (findByUrl): nothing is stored or recorded twice (`already: true`).
// The row: as POST /api/wardrobe records an upload of kind outfit — folder "outfits" (where Save to Library's copies sit),
// last there, the name given (else none), the size read from the file, uploaded_by = the token's person, made_by "agent"
// (who put it in: the agency's pipeline, not a person in the app). source_url / note go in `labels.source`
// ({ via: "raw-intake", url?, note? }) — a key outside the labelling run's shape (wardrobeDescribe.ts LABEL_SHAPE_WORDS),
// so the detail's label rows, the derived line and the search never read it.
// `character` (a model's name): exactly ONE of the account's characters (retired ones left out) with that name, case and
// spaces aside → linked at "raw" (wardrobeLinks.writeCharacterLinks, as POST /api/wardrobe/links does) — unless she
// already holds the picture, in any folder (RD1o: a picture a model holds stays where it is). Unknown or ambiguous → no
// link, the answer's `warning` says why; the picture is filed all the same (Unassigned).

import { createHash } from "node:crypto";
import { pictureProblem, sniffPicture, type PictureFacts } from "@/lib/picturePreflight";
import { LIBRARY_TOP, type WardrobeItem, type WardrobeItemLinks } from "@/lib/wardrobe";
import { isRawIntakeUrl } from "@/lib/wardrobeAllOutfits";

/** the decoded picture at most (15 MB) */
export const RAW_INTAKE_MAX_BYTES = 15 * 1024 * 1024;
/** a request body at most: the base64 of the biggest picture + room for the other fields */
export const RAW_INTAKE_MAX_BODY = Math.ceil(RAW_INTAKE_MAX_BYTES / 3) * 4 + 64 * 1024;
export const RAW_INTAKE_NAME_MAX = 120;
export const RAW_INTAKE_NOTE_MAX = 500;
export const RAW_INTAKE_SOURCE_MAX = 2048;
export const RAW_INTAKE_CHARACTER_MAX = 120;
/** the folder the raws are recorded in (as Save to Library's copies: kind outfit, "outfits") */
export const RAW_INTAKE_FOLDER = LIBRARY_TOP.outfit;
/** labels.source.via — the picture came through this route */
export const RAW_INTAKE_VIA = "raw-intake";
/** the link path a raw is given to a model at */
export const RAW_INTAKE_LINK_PATH = "raw";

/** the answer's error codes (the route's HTTP status beside each) */
export type RawIntakeCode = "bad_token" | "account_inactive" | "wrong_key" | "not_set_up" | "bad_body" | "bad_image" | "too_big" | "server_error";
export type RawIntakeRefusal = { error: string; code: RawIntakeCode; status: 400 | 401 | 403 | 413 | 500 | 503 };

export const RAW_INTAKE_ERR = {
  badBody: `The request needs JSON { image: "<base64 JPEG, PNG or WebP>", name?, source_url?, note?, character? }.`,
  noImage: "image must be the picture's bytes as base64 (a data: URL prefix is allowed).",
  badBase64: "image is not valid base64.",
  tooBig: `The picture is over ${RAW_INTAKE_MAX_BYTES / 1024 / 1024} MB.`,
  badName: `name must be text of at most ${RAW_INTAKE_NAME_MAX} characters.`,
  badNote: `note must be text of at most ${RAW_INTAKE_NOTE_MAX} characters.`,
  badSource: `source_url must be an http(s) URL of at most ${RAW_INTAKE_SOURCE_MAX} characters.`,
  badCharacter: `character must be a model's name (text of at most ${RAW_INTAKE_CHARACTER_MAX} characters).`,
} as const;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const oneLine = (s: string): string => s.replace(/\s+/g, " ").trim();
const bad = (error: string, code: RawIntakeCode = "bad_body", status: 400 | 413 = 400): RawIntakeRefusal => ({ error, code, status });

export type RawIntakeInput = {
  bytes: Buffer;
  name: string | null;
  sourceUrl: string | null;
  note: string | null;
  character: string | null;
};

const B64_RE = /^[A-Za-z0-9+/]*={0,2}$/;
const B64URL_RE = /^[A-Za-z0-9_-]*$/;
const DATA_URL_RE = /^data:[a-z0-9.+/-]*(?:;[a-z0-9=.+-]+)*;base64,/i;

/** base64 (standard or url-safe, whitespace ignored, an optional `data:…;base64,` prefix) → the bytes, or the refusal:
 *  400 not base64, 413 over RAW_INTAKE_MAX_BYTES (judged from the text's length before anything is decoded). Pure. */
export function decodeImage(v: unknown): { ok: Buffer } | RawIntakeRefusal {
  if (typeof v !== "string" || !v) return bad(RAW_INTAKE_ERR.noImage);
  const text = v.replace(DATA_URL_RE, "").replace(/\s+/g, "");
  if (!text) return bad(RAW_INTAKE_ERR.noImage);
  if (Math.floor((text.length * 3) / 4) - (text.endsWith("==") ? 2 : text.endsWith("=") ? 1 : 0) > RAW_INTAKE_MAX_BYTES) {
    return bad(RAW_INTAKE_ERR.tooBig, "too_big", 413);
  }
  const std = B64_RE.test(text) && text.length % 4 === 0;
  const url = !std && B64URL_RE.test(text) && text.length % 4 !== 1;
  if (!std && !url) return bad(RAW_INTAKE_ERR.badBase64);
  const bytes = Buffer.from(text, std ? "base64" : "base64url");
  if (!bytes.length) return bad(RAW_INTAKE_ERR.noImage);
  if (bytes.length > RAW_INTAKE_MAX_BYTES) return bad(RAW_INTAKE_ERR.tooBig, "too_big", 413);
  return { ok: bytes };
}

/** an optional text field: absent / null / "" → null; text → one line, trimmed, at most `max` (over → refused). */
function readText(v: unknown, max: number): { ok: string | null } | { bad: true } {
  if (v === undefined || v === null) return { ok: null };
  if (typeof v !== "string") return { bad: true };
  const s = oneLine(v);
  if (s.length > max) return { bad: true };
  return { ok: s || null };
}

/** an optional http(s) URL (metadata only — never fetched). */
function readSourceUrl(v: unknown): { ok: string | null } | { bad: true } {
  if (v === undefined || v === null || v === "") return { ok: null };
  if (typeof v !== "string") return { bad: true };
  const s = v.trim();
  if (!s || s.length > RAW_INTAKE_SOURCE_MAX || /\s/.test(s)) return { bad: true };
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:" ? { ok: s } : { bad: true };
  } catch {
    return { bad: true };
  }
}

/** The route's JSON body → the input, or the refusal (400 bad field, 413 too big). Pure. */
export function readRawIntakeBody(raw: unknown): { ok: RawIntakeInput } | RawIntakeRefusal {
  if (!isObj(raw)) return bad(RAW_INTAKE_ERR.badBody);
  const img = decodeImage(raw.image);
  if ("error" in img) return img;
  const name = readText(raw.name, RAW_INTAKE_NAME_MAX);
  if ("bad" in name) return bad(RAW_INTAKE_ERR.badName);
  const note = readText(raw.note, RAW_INTAKE_NOTE_MAX);
  if ("bad" in note) return bad(RAW_INTAKE_ERR.badNote);
  const source = readSourceUrl(raw.source_url);
  if ("bad" in source) return bad(RAW_INTAKE_ERR.badSource);
  const character = readText(raw.character, RAW_INTAKE_CHARACTER_MAX);
  if ("bad" in character) return bad(RAW_INTAKE_ERR.badCharacter);
  return { ok: { bytes: img.ok, name: name.ok, sourceUrl: source.ok, note: note.ok, character: character.ok } };
}

const TYPES = { jpeg: { ext: "jpg", type: "image/jpeg" }, png: { ext: "png", type: "image/png" }, webp: { ext: "webp", type: "image/webp" } } as const;
export type IntakePicture = { ext: string; contentType: string; width: number; height: number };

/** The Library's pre-flight on the bytes themselves (picturePreflight: JPEG / PNG / WebP, ≥ 240 × 240) → the file's
 *  extension, type and size, or the refusal (400 bad_image) in the pre-flight's words. Pure. */
export function intakePictureOf(bytes: Buffer, sniff: (b: Buffer) => PictureFacts = sniffPicture): { ok: IntakePicture } | RawIntakeRefusal {
  const facts = sniff(bytes);
  const no = pictureProblem(facts);
  if (no || !facts.format || facts.width === null || facts.height === null || !(facts.format in TYPES)) {
    return bad(no ?? "The picture could not be read (JPEG, PNG or WebP).", "bad_image");
  }
  const t = TYPES[facts.format as keyof typeof TYPES];
  return { ok: { ext: t.ext, contentType: t.type, width: facts.width, height: facts.height } };
}

/** the first 16 hex of sha256(bytes) */
export const contentHash16 = (bytes: Buffer): string => createHash("sha256").update(bytes).digest("hex").slice(0, 16);

/** The stored key: wardrobe/{account}/outfit/raw-<first 16 hex of sha256(bytes)>.<ext> — named by the content, so the same
 *  picture always meets the same key. Pure. */
export const rawIntakeKey = (accountId: string, bytes: Buffer, ext: string): string =>
  `wardrobe/${accountId.toLowerCase()}/outfit/raw-${contentHash16(bytes)}.${ext.toLowerCase() === "jpeg" ? "jpg" : ext.toLowerCase()}`;

/** labels.source for a new row — { via, url?, note? }. Pure. */
export function intakeLabelsOf(input: Pick<RawIntakeInput, "sourceUrl" | "note">): Record<string, unknown> {
  return { source: { via: RAW_INTAKE_VIA, ...(input.sourceUrl ? { url: input.sourceUrl } : {}), ...(input.note ? { note: input.note } : {}) } };
}

export type CharacterRow = { id: string; name: string; retired?: boolean };
export type CharacterMatch = { kind: "one"; id: string; name: string } | { kind: "none" } | { kind: "many"; count: number };
/** a name as compared: case aside, spaces collapsed */
const nameKey = (s: string) => oneLine(s).toLowerCase();

/** The account's character named `name` — exactly one (retired ones left out), case and spaces aside. Pure. */
export function matchCharacter(name: string, rows: readonly CharacterRow[]): CharacterMatch {
  const want = nameKey(name);
  if (!want) return { kind: "none" };
  const hits = rows.filter((r) => !r.retired && nameKey(r.name) === want);
  if (hits.length === 1) return { kind: "one", id: hits[0].id.toLowerCase(), name: hits[0].name };
  return hits.length ? { kind: "many", count: hits.length } : { kind: "none" };
}

/** The answer's warning when a name was given but not linked. Pure. */
export function characterWarning(asked: string, m: CharacterMatch): string | null {
  if (m.kind === "none") return `No model named "${asked}" on this account — filed as Unassigned.`;
  if (m.kind === "many") return `${m.count} models are named "${asked}" — filed as Unassigned; assign it in the Library.`;
  return null;
}

/** What the core needs — the route builds them on the service-role client and R2 (each scoped to the account). */
export type RawIntakeDeps = {
  /** the storage base (R2_PUBLIC) — the public url is `${base}/${key}` */
  base: string;
  /** the account's Library row for this url (the oldest), or null */
  findByUrl(url: string): Promise<WardrobeItem | null>;
  /** is there an object at this key already (a file stored by an earlier call whose row was not written) */
  exists(key: string): Promise<boolean>;
  /** put the bytes as they are (never re-encoded) */
  put(key: string, bytes: Buffer, contentType: string): Promise<void>;
  /** a new row — conflict-safe: a row another call made meanwhile comes back with `already: true` */
  insert(row: { url: string; name: string | null; width: number; height: number; labels: Record<string, unknown> }): Promise<WardrobeItem & { already?: boolean }>;
  /** the account's characters (id, name, retired) */
  characters(): Promise<CharacterRow[]>;
  /** this picture's links as they stand: the characters (ids) holding it */
  holders(itemId: string): Promise<ReadonlySet<string>>;
  /** link the picture to her at `path` */
  link(itemId: string, characterId: string, path: string): Promise<{ items: WardrobeItemLinks[] } | { notFound: string }>;
};

export type RawIntakeAnswer = {
  ok: true;
  id: string;
  url: string;
  width: number | null;
  height: number | null;
  already: boolean;
  linked: null | { character_id: string; name: string };
  warning?: string;
};

/** The intake end to end (the input already read): pre-flight → key → the row already there, or the file stored and the
 *  row recorded → the model's link when one is named. A refusal = nothing written. A failing link never fails the
 *  intake (the picture is filed; `warning` says so). */
export async function intakeRawOutfit(deps: RawIntakeDeps, accountId: string, input: RawIntakeInput): Promise<RawIntakeAnswer | RawIntakeRefusal> {
  const pic = intakePictureOf(input.bytes);
  if ("error" in pic) return pic;
  const key = rawIntakeKey(accountId, input.bytes, pic.ok.ext);
  const url = `${deps.base.replace(/\/+$/, "")}/${key}`;
  if (!isRawIntakeUrl(url)) throw new Error("raw intake: the key is not a raw-intake name");

  let item: WardrobeItem & { already?: boolean };
  const had = await deps.findByUrl(url);
  if (had) item = { ...had, already: true };
  else {
    // a file without its row (an earlier call failed after the put) is the same bytes: not put again
    if (!(await deps.exists(key))) await deps.put(key, input.bytes, pic.ok.contentType);
    item = await deps.insert({ url, name: input.name, width: pic.ok.width, height: pic.ok.height, labels: intakeLabelsOf(input) });
  }

  const answer: RawIntakeAnswer = {
    ok: true,
    id: item.id,
    url: item.url,
    width: item.width ?? null,
    height: item.height ?? null,
    already: item.already === true,
    linked: null,
  };
  if (!input.character) return answer;

  let match: CharacterMatch;
  try {
    match = matchCharacter(input.character, await deps.characters());
  } catch (e) {
    return { ...answer, warning: `The models could not be read (${e instanceof Error ? e.message : String(e)}) — filed as Unassigned.` };
  }
  const w = characterWarning(input.character, match);
  if (w || match.kind !== "one") return { ...answer, warning: w ?? undefined };
  try {
    // RD1o: a model that already holds it, in any folder, keeps it where it is
    const held = await deps.holders(item.id);
    if (!held.has(match.id)) {
      const out = await deps.link(item.id, match.id, RAW_INTAKE_LINK_PATH);
      if ("notFound" in out) return { ...answer, warning: `Not linked to ${match.name} (${out.notFound}) — filed as Unassigned.` };
    }
    return { ...answer, linked: { character_id: match.id, name: match.name } };
  } catch (e) {
    return { ...answer, warning: `Not linked to ${match.name} (${e instanceof Error ? e.message : String(e)}) — filed as Unassigned.` };
  }
}

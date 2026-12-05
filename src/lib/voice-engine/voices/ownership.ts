// Which voices of the ElevenLabs account the voice menus offer. Pure module, tested by test/voices.test.ts.
//
// RULE IN FORCE: a voice is offered IF AND ONLY IF it is in the menu COLLECTION of ElevenLabs (default name
// "MODELS"), whatever its category (a default voice put in the collection is offered; a voice outside it is not).
// The collection filters ONLY the menus: a voice already linked to a creator stays linked and keeps speaking even
// after leaving the collection; the full account list stays the source for everything else.
// Never an empty menu by accident: unreadable collection (outage, refused parameter, deleted or missing collection)
// → FALLBACK RULE (every voice of My Voices except ElevenLabs' default voices) + one line for the manager;
// collection read and really empty → empty menus + one line saying what to do. A voice created by this package
// (clone, remix) is added to the collection right after its creation.
//
// ElevenLabs API (read 2026-11):
//   GET  /v1/voices/collections                → { collections: [{ collection_id, title, … }] }
//   GET  /v1/voices/collections/{id}           → { collection_id, title, … }
//   GET  /v2/voices?collection_id={id}         → voices of the collection (paginated, like the full list)
//   POST /v1/voices/collections/{id}/voice/{voice_id} → adds the voice (already there = success, no change)
// Each voice of /v2/voices carries collection_ids: used to drop a voice returned without being in the collection
// (the doc warns that page 0 "may include more voices due to default voices being included").
//
// "Default voice" criterion: category === "premade". A library voice added to My Voices keeps its creator's
// category (professional, generated, cloned…) with is_owner false and sharing.status "copied". A missing field
// never hides a voice: only a voice PROVEN "premade" is dropped.

export interface OwnershipFields {
  category?: string | null;
  is_owner?: boolean | null;
  sharing_status?: string | null; // sharing.status at ElevenLabs: "copied" = copy of a library voice
}

/** ElevenLabs default voice: imposed on every account, never offered. */
export function isDefaultVoice(v: OwnershipFields): boolean {
  return v.category === "premade";
}

/** FALLBACK RULE of the menus: every voice of My Voices except the default voices. Used only when the menu
 *  collection cannot be read; the normal rule is isMenuVoice. */
export function isPickableVoice(v: OwnershipFields): boolean {
  return !isDefaultVoice(v);
}

/** Voice added from ElevenLabs' public library (not created in this account). */
export function isLibraryVoice(v: OwnershipFields): boolean {
  if (isDefaultVoice(v)) return false;
  return v.is_owner === false || v.sharing_status === "copied" || v.sharing_status === "copied_disabled";
}

/** Voice created in this account (cloned, designed, remixed): only these can be remixed at ElevenLabs. */
export function isOwnVoice(v: OwnershipFields): boolean {
  if (isDefaultVoice(v) || isLibraryVoice(v)) return false;
  if (v.is_owner === true) return true;
  return v.category === "cloned" || v.category === "generated";
}

const ORIGIN: Record<string, string> = { premade: "ElevenLabs", cloned: "Cloned", generated: "Designed", professional: "Pro clone" };
/** Origin shown under a voice name. */
export function voiceOriginLabel(v: OwnershipFields): string {
  if (isLibraryVoice(v)) return "ElevenLabs library";
  return ORIGIN[v.category ?? ""] ?? v.category ?? "";
}

/** One page of GET /v2/voices. */
export interface VoicePage<T> { voices?: T[] | null; has_more?: boolean | null; next_page_token?: string | null }

/** Every page of the voice list (page_size ≤ 100 at ElevenLabs): follow next_page_token while has_more is true.
 *  A list that never ends throws rather than returning a truncated list (an absent voice would look deleted). */
export async function readAllVoicePages<T extends { voice_id?: string | null }>(
  fetchPage: (token: string | null) => Promise<VoicePage<T>>, maxPages = 20,
): Promise<T[]> {
  const out: T[] = [];
  const seen = new Set<string>();
  let token: string | null = null;
  for (let page = 0; page < maxPages; page++) {
    const p = await fetchPage(token);
    for (const v of p.voices ?? []) {
      if (!v?.voice_id || seen.has(v.voice_id)) continue;
      seen.add(v.voice_id); out.push(v);
    }
    const next = p.next_page_token ?? null;
    if (!p.has_more || !next || next === token) return out;
    token = next;
  }
  throw new Error(`The ElevenLabs voice list did not end after ${maxPages} pages.`);
}

// ─── Menu collection ───────────────────────────────────────────────────────────────────────────────────

/** Default name of the collection that drives the menus. Its id is YOUR collection id (none by default: found by name). */
export const MENU_COLLECTION_DEFAULT_NAME = "MODELS";

export interface CollectionConfig { id: string; name: string }
export function menuCollectionConfig(env: Record<string, string | undefined> = process.env): CollectionConfig {
  return {
    id: env.ELEVENLABS_MENU_COLLECTION_ID?.trim() || "",
    name: env.ELEVENLABS_MENU_COLLECTION_NAME?.trim() || MENU_COLLECTION_DEFAULT_NAME,
  };
}

/** A collection as GET /v1/voices/collections describes it. */
export interface CollectionInfo { collection_id?: string | null; title?: string | null }

/** The wanted collection in the list: first by its id, then (collection re-created) by its name. */
export function findCollection(list: CollectionInfo[], cfg: CollectionConfig): { id: string; name: string; foundBy: "id" | "name" } | null {
  const byId = cfg.id ? list.find((c) => c.collection_id === cfg.id) : undefined;
  if (byId) return { id: cfg.id, name: byId.title?.trim() || cfg.name, foundBy: "id" };
  const want = cfg.name.trim().toLowerCase();
  const byName = list.filter((c) => c.collection_id && (c.title ?? "").trim().toLowerCase() === want);
  // Two collections with the same name: no guessing (fallback + reason).
  if (byName.length === 1) return { id: byName[0].collection_id!, name: byName[0].title!.trim(), foundBy: "name" };
  return null;
}

/** Where the menu voices come from. `ids` stays server-side; publicMenuSource() is what a UI receives. */
export type MenuSource =
  | { kind: "collection"; id: string; name: string; foundBy: "id" | "name"; ids: Set<string>; count: number }
  | { kind: "fallback"; id: string; name: string; reason: string };

export type PublicMenuSource =
  | { kind: "collection"; id: string; name: string; foundBy: "id" | "name"; count: number }
  | { kind: "fallback"; id: string; name: string; reason: string };

export function publicMenuSource(s: MenuSource): PublicMenuSource {
  return s.kind === "collection" ? { kind: "collection", id: s.id, name: s.name, foundBy: s.foundBy, count: s.count } : s;
}

/** Voice returned by GET /v2/voices?collection_id=… */
export interface CollectionVoice extends OwnershipFields { voice_id?: string | null; collection_ids?: string[] | null }

/** Guard: a voice returned by the filter is kept only if nothing proves it is outside the collection.
 *  collection_ids given → it must contain the collection; absent → kept, except a default voice. */
export function inCollection(v: CollectionVoice, collectionId: string): boolean {
  if (Array.isArray(v.collection_ids)) return v.collection_ids.includes(collectionId);
  return !isDefaultVoice(v);
}

export interface CollectionReaders {
  /** GET /v1/voices/collections → the list (throws if ElevenLabs refuses). */
  listCollections: () => Promise<CollectionInfo[]>;
  /** GET /v1/voices/collections/{id} (backup when the list is refused). */
  getCollection: (id: string) => Promise<CollectionInfo>;
  /** One page of GET /v2/voices?collection_id={id}. */
  voicesPage: (collectionId: string, token: string | null) => Promise<VoicePage<CollectionVoice>>;
}

const short = (e: unknown) => String((e as Error)?.message ?? e).slice(0, 200);

/** Reads the menu collection. Never throws: any failure gives { kind: "fallback", reason } (menus = fallback
 *  rule), so an unreadable collection never empties the menus. "Read and empty" = kind collection, count 0. */
export async function readMenuCollection(r: CollectionReaders, cfg: CollectionConfig = menuCollectionConfig()): Promise<MenuSource> {
  const fallback = (reason: string): MenuSource => ({ kind: "fallback", id: cfg.id, name: cfg.name, reason });
  let target: { id: string; name: string; foundBy: "id" | "name" } | null;
  try {
    target = findCollection(await r.listCollections(), cfg);
    if (!target) return fallback(`No collection named ${cfg.name}${cfg.id ? ` (id ${cfg.id})` : ""} on ElevenLabs: it may have been deleted or renamed.`);
  } catch (e) {
    // List refused (key rights, route changed): try the collection by its id.
    if (!cfg.id) return fallback(`ElevenLabs did not return the collections: ${short(e)}`);
    try {
      const c = await r.getCollection(cfg.id);
      target = { id: cfg.id, name: c.title?.trim() || cfg.name, foundBy: "id" };
    } catch (e2) {
      return fallback(`ElevenLabs did not return the collection: ${short(e2) || short(e)}`);
    }
  }
  const t = target;
  try {
    const voices = await readAllVoicePages<CollectionVoice>((token) => r.voicesPage(t.id, token));
    const ids = new Set(voices.filter((v) => v.voice_id && inCollection(v, t.id)).map((v) => v.voice_id!));
    return { kind: "collection", id: t.id, name: t.name, foundBy: t.foundBy, ids, count: ids.size };
  } catch (e) {
    return fallback(`ElevenLabs did not return the voices of the collection: ${short(e)}`);
  }
}

/** THE menu rule: in the collection if it was read, else the fallback rule (all of My Voices except defaults). */
export function isMenuVoice(v: OwnershipFields & { voice_id: string }, source: MenuSource): boolean {
  return source.kind === "collection" ? source.ids.has(v.voice_id) : isPickableVoice(v);
}

/** Lines shown to the manager ({name} = collection name, {voice} = voice name). */
export const MENU_SOURCE_TEXT = {
  fallback: "The {name} collection on ElevenLabs could not be read: showing every voice of My Voices for now.",
  empty: "Add voices to the {name} collection on ElevenLabs to pick them here.",
  addFailed: "{voice} was created but could not be added to the {name} collection on ElevenLabs: add it there to pick it in the menus.",
} as const;

/** The line to show the manager, or null when all is well (collection read, at least one voice). */
export function menuSourceNotice(s: PublicMenuSource | null | undefined): { key: keyof typeof MENU_SOURCE_TEXT; name: string } | null {
  if (!s) return null;
  if (s.kind === "fallback") return { key: "fallback", name: s.name };
  return s.count === 0 ? { key: "empty", name: s.name } : null;
}

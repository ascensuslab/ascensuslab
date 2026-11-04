// Done marks for ANY source (E2, 2026-10-12 — docs/HAIRLINE_PLAN.md E2; supabase/phase-as-source-marks.sql). SERVER-ONLY.
// "Already made for Elena" was a hand-kept done.json: the agency's done-by (models_done, by the agency's model NAME)
// exists only for its feed items, and a reel the agent scraped itself or a local file had nothing. One row of
// `source_marks` = one source made for one of the user's characters (Fable's call: a table, not jsonb on the user's
// row — two marks at once never lose one, it never grows a row read on every list, a character's marks cascade).
//
// The source, canonical (sourceKey): a post — { network, post_id } (handle kept as data: a handle can change, a post id
// cannot) — is `post:<network>:<post id>`; a feed item is that same key when its id is `profile:<network>:<code>` or
// its original_url is an Instagram / TikTok post (the same reel, whichever way it reached us), else
// `trending:<item id>` (a Telegram pick with no post link). Marks are read by every key an item has (keysOfItem).
//
// The agency mirror (Fable, 2026-10-12): a mark on a FEED item (`trending_id`) also adds the character's agency name
// to the item's models_done (unmark takes it off) — the character's `agency_names` (characters.agency_names, slice U5's
// phase-aq; the read tolerates the column's absence), else its own name, matched case-insensitively against the
// item's models so the agency's spelling is kept. The agency's answer rides in an `agency` field and never fails the
// call. done_for (list_trending / list_profile_library) = our marks ∪ the characters whose agency name (or name) is in
// the item's models_done.
// The store is an interface (MarksStore) so the MCP golden runs it in memory; dbMarks(admin) is the real one.

import type { SupabaseClient } from "@supabase/supabase-js";
import { HANDLE_RE, ITEM_ID_RE, NETWORK_RE } from "@/lib/trending/shape";
import type { TrendingItem } from "@/lib/trending/types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

export const MARKS_MIGRATION = "run supabase/phase-as-source-marks.sql";
/** a post id as the networks spell them (Instagram shortcodes, TikTok digits, a local file's own name) */
export const POST_ID_RE = /^[A-Za-z0-9._:-]{1,200}$/;

export type MarkRow = {
  user_id: string;
  source_key: string;
  character_id: string;
  handle: string | null;
  network: string | null;
  post_id: string | null;
  trending_id: string | null;
  run_id: string | null;
  marked_at: string;
};
/** agency_names: null = the column is not there yet (phase-aq) → the name stands in; [] = the agency knows it by none */
export type MarkCharacter = { id: string; name: string; agency_names: string[] | null };

/** what mark_done / unmark_done / the lists reach the table through (the golden passes an in-memory one) */
export type MarksStore = {
  /** the user's marks on any of these keys */
  read(userId: string, keys: string[]): Promise<MarkRow[]>;
  /** insert, or refresh run_id / marked_at of the same (user, source, character) */
  upsert(row: Omit<MarkRow, "marked_at">): Promise<MarkRow>;
  /** → true when a mark went */
  remove(userId: string, key: string, characterId: string): Promise<boolean>;
  /** the user's characters: id, name, agency_names (null = the column is not there yet, or none) */
  characters(userId: string): Promise<MarkCharacter[]>;
  /** the id is one of the user's workflow runs or jobs */
  ownsRun(userId: string, id: string): Promise<boolean>;
};

export type MarkSource =
  | { kind: "post"; key: string; network: string; post_id: string; handle: string | null }
  | { kind: "trending"; trending_id: string };

/** the `source` argument → which source, or the refusal in words */
export function readMarkSource(v: unknown): MarkSource | { error: string } {
  if (!isObj(v)) return { error: "source must be { trending_id } or { handle, network, post_id }." };
  const tid = typeof v.trending_id === "string" ? v.trending_id.trim() : "";
  const hasPost = v.post_id !== undefined || v.network !== undefined || v.handle !== undefined;
  if (tid && hasPost) return { error: "Give source as ONE of { trending_id } or { handle, network, post_id } — not both." };
  if (tid) {
    if (!ITEM_ID_RE.test(tid)) return { error: "source.trending_id is not an item id (list_trending / list_profile_library give them)." };
    return { kind: "trending", trending_id: tid };
  }
  const network = typeof v.network === "string" ? v.network.trim().toLowerCase() : "";
  const postId = typeof v.post_id === "string" ? v.post_id.trim() : "";
  const handle = typeof v.handle === "string" ? v.handle.trim().replace(/^@/, "") : "";
  if (!NETWORK_RE.test(network)) return { error: 'source.network must be a network name, e.g. "instagram", "tiktok" (or "local" for a file of your own).' };
  if (!POST_ID_RE.test(postId)) return { error: "source.post_id must be the post's id (its shortcode or number; letters, digits, . _ : -; ≤ 200)." };
  if (handle && !HANDLE_RE.test(handle)) return { error: "source.handle is not valid: letters, digits, . _ - (1–64), with or without the @." };
  return { kind: "post", key: postKey(network, postId), network, post_id: postId, handle: handle || null };
}

export const postKey = (network: string, postId: string): string => `post:${network.toLowerCase()}:${postId}`;
export const trendingKey = (id: string): string => `trending:${id}`;

const PROFILE_ID = /^profile:([a-z][a-z0-9_-]{0,23}):([A-Za-z0-9._-]{1,200})$/;
/** an Instagram / TikTok post URL → its post key (null = not one) */
export function postKeyOfUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^www\.|^m\./, "");
  if (host === "instagram.com") {
    const m = u.pathname.match(/^\/(?:[A-Za-z0-9._-]+\/)?(?:reel|reels|p|tv)\/([A-Za-z0-9_-]{5,64})/);
    return m ? postKey("instagram", m[1]) : null;
  }
  if (host === "tiktok.com") {
    const m = u.pathname.match(/\/(?:video|photo)\/(\d{5,30})/);
    return m ? postKey("tiktok", m[1]) : null;
  }
  return null;
}

/** the post key of a feed / library item: its `profile:<network>:<code>` id, else its original_url; null = none */
export function postKeyOfItem(item: Pick<TrendingItem, "id" | "original_url">): string | null {
  const m = item.id.match(PROFILE_ID);
  if (m) return postKey(m[1], m[2]);
  return postKeyOfUrl(item.original_url);
}

/** every key an item's marks can sit under (its post first) */
export function keysOfItem(item: Pick<TrendingItem, "id" | "original_url">): string[] {
  const post = postKeyOfItem(item);
  return post ? [post, trendingKey(item.id)] : [trendingKey(item.id)];
}

/** the names the agency knows a character by: its agency_names once the column exists (an empty list = none — the
 *  agency does not know it), else (before phase-aq) its own name */
export const agencyNamesOf = (c: MarkCharacter): string[] =>
  (c.agency_names ?? [c.name]).map((n) => n.trim()).filter(Boolean);

/** done_for per item: our marks (by any of its keys) ∪ the characters whose agency name is in its models_done.
 *  Character ids in the user's list order; an item no one made → []. */
export async function doneForItems(store: MarksStore, userId: string, items: TrendingItem[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!items.length) return out;
  const keys = [...new Set(items.flatMap(keysOfItem))];
  const [marks, characters] = await Promise.all([store.read(userId, keys), store.characters(userId)]);
  const byKey = new Map<string, Set<string>>();
  for (const m of marks) {
    const set = byKey.get(m.source_key) ?? new Set<string>();
    set.add(m.character_id);
    byKey.set(m.source_key, set);
  }
  const order = new Map(characters.map((c, i) => [c.id, i]));
  for (const it of items) {
    const ids = new Set<string>();
    for (const k of keysOfItem(it)) for (const id of byKey.get(k) ?? []) ids.add(id);
    const done = new Set(it.models_done.map((n) => n.trim().toLowerCase()));
    if (done.size) for (const c of characters) if (agencyNamesOf(c).some((n) => done.has(n.toLowerCase()))) ids.add(c.id);
    out.set(it.id, [...ids].sort((a, b) => (order.get(a) ?? 1e9) - (order.get(b) ?? 1e9) || (a < b ? -1 : 1)));
  }
  return out;
}

/** the agency's spelling of a character's name for an item: a name the item already carries (models / models_done,
 *  case-insensitive), else the character's first agency name */
export function agencyNameFor(c: MarkCharacter, item: Pick<TrendingItem, "models" | "models_done">): string | null {
  const names = agencyNamesOf(c);
  const known = [...item.models, ...item.models_done];
  for (const n of names) {
    const hit = known.find((k) => k.trim().toLowerCase() === n.toLowerCase());
    if (hit) return hit.trim();
  }
  return names[0] ?? null;
}

// ── the real store ───────────────────────────────────────────────────────────────────────────────────────────────
const MISSING = new Set(["42P01", "PGRST205", "42703", "PGRST204"]);
const MARK_COLS = "user_id, source_key, character_id, handle, network, post_id, trending_id, run_id, marked_at";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function dbError(e: { code?: string | null; message: string }): Error {
  return new Error(MISSING.has(e.code ?? "") && /source_marks/.test(e.message) ? MARKS_MIGRATION : e.message);
}

/** TM1: `by` = the person who marks (source_marks.marked_by on a new mark or a refreshed one — team.ts actorOf: null before
 *  phase-by, then nothing is stamped) */
export function dbMarks(admin: SupabaseClient, team: { by?: string | null } = {}): MarksStore {
  const stamp = team.by ? { marked_by: team.by } : {};
  return {
    async read(userId, keys) {
      if (!keys.length) return [];
      const out: MarkRow[] = [];
      // a list page is ≤ 100 items × 2 keys; chunked so the URL stays short
      for (let i = 0; i < keys.length; i += 100) {
        const { data, error } = await admin.from("source_marks").select(MARK_COLS).eq("user_id", userId).in("source_key", keys.slice(i, i + 100));
        if (error) throw dbError(error);
        out.push(...((data ?? []) as unknown as MarkRow[]));
      }
      return out;
    },
    async upsert(row) {
      const { data, error } = await admin
        .from("source_marks")
        .upsert({ ...row, ...stamp, marked_at: new Date().toISOString() }, { onConflict: "user_id,source_key,character_id" })
        .select(MARK_COLS)
        .single();
      if (error) throw dbError(error);
      return data as unknown as MarkRow;
    },
    async remove(userId, key, characterId) {
      const { data, error } = await admin
        .from("source_marks")
        .delete()
        .eq("user_id", userId)
        .eq("source_key", key)
        .eq("character_id", characterId)
        .select("source_key");
      if (error) throw dbError(error);
      return !!data?.length;
    },
    async characters(userId) {
      // agency_names arrives with phase-aq (slice U5): read with it, and without it while the column is not there
      const read = (cols: string) => admin.from("characters").select(cols).eq("user_id", userId).order("created_at", { ascending: false }).limit(1000);
      let { data, error } = await read("id, name, agency_names");
      if (error && MISSING.has(error.code ?? "")) ({ data, error } = await read("id, name"));
      if (error) throw new Error(error.message);
      return ((data ?? []) as unknown as Obj[]).map((r) => ({
        id: String(r.id),
        name: typeof r.name === "string" ? r.name : "",
        // the column there: its list ([] when null); not there: null (the name stands in)
        agency_names: "agency_names" in r ? (Array.isArray(r.agency_names) ? r.agency_names.filter((n): n is string => typeof n === "string") : []) : null,
      }));
    },
    async ownsRun(userId, id) {
      if (!UUID_RE.test(id)) return false;
      const lower = id.toLowerCase();
      for (const table of ["workflow_runs", "generations"]) {
        const { data, error } = await admin.from(table).select("id").eq("id", lower).eq("user_id", userId).maybeSingle();
        if (error) throw new Error(error.message);
        if (data) return true;
      }
      return false;
    },
  };
}

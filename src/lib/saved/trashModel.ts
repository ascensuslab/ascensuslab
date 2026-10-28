// Trash — the pure parts (slice AR5, 2026-10-24 — opus5-changes/2026-10-24-adam-review/BRIEFS.md "AR5"; docs/SAVED.md
// "Trash (AR5)"). CLIENT-SAFE: the Feed, the Saved tab, the routes, the store, the MCP tools and the goldens read it.
// Daniel: "nobody can really delete — you can just move it from the feed to the saved … failed generations: fine
// [hidden]". Nothing is ever deleted: Move to Trash sets generations.trashed_at and adds a POINTER (saved_items
// .generation_id) in the owner's Trash folder (saved_folders.system = 'trash'); Restore clears both. No file is touched.
//   the words        TRASH_COPY (the Feed's set bar, the Saved tab's Trash, the toasts) · TRASH_ERR (the refusals)
//   the Feed's rule  FEED_HIDDEN_STATUSES — failed / error / cancelled rows never show in the Feed (History keeps them);
//                    feedShowsRow — a row the Feed shows (not hidden, not trashed); the query's filter words
//   the bodies       readTrashIds — { ids: [generation uuids] } (1–200, deduped)
//   the schema       isMissingColumn — PostgREST's "column … does not exist" (phase-bk not applied yet: fail soft)

/** the Feed's own words for Select mode and the Trash (AR5) */
export const TRASH_COPY = {
  trash: "Trash",
  select: "Select",
  selectNone: "Click outputs to select them",
  selectNonePhone: "Tap outputs to select them",
  /** the Feed's one verb */
  move: (n: number) => (n > 0 ? `Move ${n.toLocaleString("en-US")} to Trash` : "Move to Trash"),
  moveTip: "Out of the Feed into Saved › Trash — nothing is deleted; Restore brings it back",
  moved: (n: number) => `Moved ${n.toLocaleString("en-US")} to Trash`,
  notMoved: "Not moved to Trash",
  open: "Open",
  /** the Trash view (Saved › Trash) */
  meta: (n: number) => `${n.toLocaleString("en-US")} in Trash`,
  restore: (n: number) => (n > 0 ? `Restore ${n.toLocaleString("en-US")}` : "Restore"),
  restoreTip: "Back into the Feed",
  restored: (n: number) => `${n.toLocaleString("en-US")} restored to the Feed`,
  notRestored: "Not restored",
  empty: "Nothing in Trash. Outputs moved out of the Feed land here — Restore brings them back.",
  /** DL1 (2026-10-27): Download — the Feed's and the Trash's set bars (Saved's reads SAVED_COPY.download) */
  download: (n: number) => (n > 0 ? `Download ${n.toLocaleString("en-US")}` : "Download"),
  zipping: "Zipping…",
  downloadTip: "A zip of the originals, 50 files at a time",
  notDownloaded: "Not downloaded",
  /** History's chip */
  inTrash: "in Trash",
  inTrashN: (n: number) => `${n.toLocaleString("en-US")} in Trash`,
} as const;

/** the refusals (the routes, the MCP — words, each says what is wrong) */
export const TRASH_ERR = {
  missing: "The Trash migration is not applied yet — nothing was moved.",
  missingList: "The Trash migration is not applied yet — nothing is in Trash.",
  badIds: (max: number) => `ids: 1–${max} job ids (as list_feed / list_jobs give them).`,
  badBody: "Send { ids: [job ids] }.",
} as const;

export const TRASH_MAX_IDS = 200;
/** the Trash view reads up to this many rows (newest trashed first) */
export const TRASH_LIST_MAX = 500;

// ── the Feed's rule ──────────────────────────────────────────────────────────────────────────────────────────────────
/** a generations status the Feed never shows (History keeps these rows, its Failed pill as before) */
export const FEED_HIDDEN_STATUSES: readonly string[] = ["failed", "error", "cancelled"];
/** the PostgREST filter value for `.not("status", "in", …)` */
export const FEED_HIDDEN_IN = `(${FEED_HIDDEN_STATUSES.join(",")})`;
/** a row (or a Realtime payload) the Feed shows: not failed / error / cancelled, not in Trash (a running row stays until
 *  it settles) */
export function feedShowsRow(row: { status: string; trashed_at?: string | null }): boolean {
  return !FEED_HIDDEN_STATUSES.includes(row.status) && !row.trashed_at;
}

// ── the bodies ───────────────────────────────────────────────────────────────────────────────────────────────────────
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** POST /api/saved/trash · /api/saved/trash/restore { ids } → the generation ids (lower case, deduped, in order) */
export function readTrashIds(b: unknown): { ok: string[] } | { error: string } {
  const ids = b && typeof b === "object" && !Array.isArray(b) ? (b as { ids?: unknown }).ids : undefined;
  if (!Array.isArray(ids)) return { error: TRASH_ERR.badBody };
  if (ids.length < 1 || ids.length > TRASH_MAX_IDS) return { error: TRASH_ERR.badIds(TRASH_MAX_IDS) };
  const out: string[] = [];
  for (const x of ids) {
    if (typeof x !== "string" || !UUID_RE.test(x.trim())) return { error: TRASH_ERR.badIds(TRASH_MAX_IDS) };
    const id = x.trim().toLowerCase();
    if (!out.includes(id)) out.push(id);
  }
  return { ok: out };
}

// ── the schema ───────────────────────────────────────────────────────────────────────────────────────────────────────
/** PostgREST's answer when a column is not there (phase-bk not applied; PI1: phase-bq's media_index): Postgres'
 *  undefined_column, or PostgREST's own "column not found in the schema cache" */
export function isMissingColumn(e: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!e) return false;
  if (e.code === "42703" || e.code === "PGRST204") return true;
  return /column .*(trashed_at|generation_id|system|media_index).* (does not exist|not find|could not find)/i.test(e.message ?? "");
}

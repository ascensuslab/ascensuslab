// The own-file rule's OWNER-ID SET (OF1, 2026-11-05 — docs/TEAM.md "Storage keys use the account's id",
// docs/changes/2026-11-05-owner-ids-of1.md). SERVER ONLY; imports only a type — the Trigger worker bundles this file through
// the runner (never teamStore.ts here: it pulls in the mail).
//
// Why: content moved between accounts by SQL (supabase/team-2026-11/04: daniel → admin on 2026-11-04; 08 + 09: admin → the
// team on 2026-11-05) keeps its ORIGINAL account id in every storage key — characters/<admin id>/…, wardrobe/<admin id>/…,
// uploads/<admin id>/…, generations/<admin id>/… (some under daniel's id) — because files never move (originals are
// sacred). Every ownership-by-path check compared the key's id with the account running the request, so inside the team
// every moved picture and video was refused ("must be one of your own files on our storage").
// The rule now: a file is the account's when its key root is one of storagePath.OWN_STORAGE_ROOTS and its second segment
// (lower-cased) is the account's own id OR one of the ids in public.account_file_owners (account_id, owner_id) — an
// ALLOWLIST of the former owners whose content was moved into the account (supabase/phase-cb-account-file-owners.sql; a
// future move adds its row there). Seats are NOT read for this rule: a seat's personal files never become the team's, and
// a person seated on two teams never carries one team's files into the other. `trending/` and `trends/` stay everyone's.
//
//   ownerIdsFromRows(accountId, rows)  PURE: [the account, …the rows' UUID-shaped owner_ids], lower-cased, each once —
//                                      never empty (the account is always first)
//   ownerIdsOf(admin, accountId)       ONE read of the account's rows → ownerIdsFromRows; the table missing (42P01 /
//                                      PGRST205 — the migration not applied yet) → [account] (today's rule: nothing
//                                      widens); ANY other error (a sync throw included) → throws OwnerIdsUnread — fails
//                                      CLOSED with a reason, never a silent narrowing that would read like the bug
//   ownerSetOf(c)                      a ctx's set: c.ownerIds when the field is there (an EMPTY array stays empty — it
//                                      refuses everything, a wiring bug shows); ABSENT → [c.userId] (a golden's bare ctx,
//                                      a settle's ctx — no node checks files at settle)
// Where the set is read, once per unit of work:
//   the web     apiRoute.requireActiveUser → SessionUser.ownerIds, cached with the identity (ACTIVE_TTL_MS, 10 s);
//               OwnerIdsUnread → 503 OWNER_IDS_UNREAD
//   the engine  runner.ts: RunnerDeps.ownerIds, at most ONE read per advance call, just before its first node start →
//               NodeCtx.ownerIds; OwnerIdsUnread → the step stays pending, the pass stops, the run is due again (never
//               failed)
//   the MCP     mcp/auth.checkToken → ResolvedToken.ownerIds → McpCtx.ownerIds; OwnerIdsUnread → the route's 503
// The WRITE prefixes of NEW files stay the account's id (uploads/<account>, characterPrefix(account, …),
// wardrobePrefix(account), every r2_prefix) — the set always holds the account. The one write a former id still gets:
// a video's poster is put NEXT TO the video (posterServer — <video key>.poster.jpg), so a moved generation's still lands
// under its former id, in the same bucket.

import type { SupabaseClient } from "@supabase/supabase-js";

/** the allowlist (supabase/phase-cb-account-file-owners.sql) */
export const OWNERS_TABLE = "account_file_owners";
/** the words every gate answers (503) when the set could not be read */
export const OWNER_IDS_UNREAD = "Could not read the account's files rule — try again.";

/** The set could not be read (any error but the table missing): the caller refuses (503) or retries — never narrows. */
export class OwnerIdsUnread extends Error {
  constructor(readonly reason: string) {
    super(OWNER_IDS_UNREAD);
    this.name = "OwnerIdsUnread";
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type DbError = { code?: string | null; message?: string | null } | null | undefined;

/** account_file_owners is not there (phase-cb not applied): Postgres 42P01, PostgREST PGRST205 / their words */
export function isMissingOwnersTable(e: DbError): boolean {
  if (!e) return false;
  if (e.code === "42P01" || e.code === "PGRST205") return true;
  return /relation .*account_file_owners.* does not exist|could not find the table .*account_file_owners/i.test(e.message ?? "");
}

/** The account first, then every UUID-shaped owner_id of `rows`, lower-cased, each once. Pure; never empty. */
export function ownerIdsFromRows(accountId: string, rows: readonly { owner_id?: unknown }[] | null | undefined): string[] {
  const out = [String(accountId ?? "").toLowerCase()];
  for (const r of rows ?? []) {
    const id = r?.owner_id;
    if (typeof id !== "string" || !UUID_RE.test(id)) continue;
    const low = id.toLowerCase();
    if (!out.includes(low)) out.push(low);
  }
  return out;
}

/** The account's owner-id set: ONE read of account_file_owners (see the header). An account id that is not a UUID has no
 *  rows (nothing read). Throws OwnerIdsUnread on any error but the table missing. */
export async function ownerIdsOf(admin: SupabaseClient, accountId: string): Promise<string[]> {
  const account = String(accountId ?? "").toLowerCase();
  if (!UUID_RE.test(account)) return [account];
  let res: { data: unknown; error: DbError };
  try {
    res = await admin.from(OWNERS_TABLE).select("owner_id").eq("account_id", account);
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    console.error(`storageOwners: the ${OWNERS_TABLE} read for ${account} threw (refused): ${why}`);
    throw new OwnerIdsUnread(why);
  }
  if (res.error) {
    if (isMissingOwnersTable(res.error)) return [account];
    const why = res.error.message ?? "the read failed";
    console.error(`storageOwners: the ${OWNERS_TABLE} read for ${account} failed (refused): ${why}`);
    throw new OwnerIdsUnread(why);
  }
  return ownerIdsFromRows(account, Array.isArray(res.data) ? (res.data as { owner_id?: unknown }[]) : []);
}

/** A ctx's owner-id set: its `ownerIds` when the field is there (an empty array stays empty — it refuses), else
 *  [userId] (a golden's bare ctx; a settle's ctx). */
export const ownerSetOf = (c: { userId: string; ownerIds?: readonly string[] }): readonly string[] => c.ownerIds ?? [c.userId];

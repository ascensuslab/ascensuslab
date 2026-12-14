// RV-OWN (2026-12-12): the RealVoice preview gate, server side — SERVER ONLY. A login reaches RealVoice and the Voice engine when
// it is on RV_PREVIEW_EMAILS (gate.ts, the list Adam keeps as a repository secret) OR it is an OWNER of the agency's
// team account (Daniel, 12-12: "can u just add it so i can see it too"). Managers of the team and every other account
// stay off; client accounts never pass (rvAllowed's client check runs first). An unreadable seat = off (fails closed).
// VA1 (2026-12-12): while the owner views the site as a manager (viewAs.ts — the rs_view_as cookie), both gates answer
// off, the listed emails too; only the mode's own switch asks the real seat (agencyOwnerSeat).
// Wave 4 A13 (12-12): the seat's answer is kept a minute per person (the (app) layout asks on every page), and the
// agency account can come from env AGENCY_TEAM_ACCOUNT_ID (staging); production's stays the default.
import { cache } from "react";
import { BRAND } from "@/lib/brand";
import { isClientEmail } from "@/lib/trending/hubAuto";
import { createAdminClient } from "@/lib/supabase/server";
import { AGENCY_TEAM_ACCOUNT_ID, clientDomains, isOwnerSeat, rvAllowed } from "@/lib/voice/gate";
import { viewingAsManager } from "@/lib/viewAsServer";

/** The agency's team account: env AGENCY_TEAM_ACCOUNT_ID when it is a uuid (staging's own team account — wave 4 A13),
 *  else the production one (gate.ts). Read at each call. */
export function agencyAccountId(env: Record<string, string | undefined> = process.env): string {
  const v = (env.AGENCY_TEAM_ACCOUNT_ID ?? "").trim().toLowerCase();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v) ? v : AGENCY_TEAM_ACCOUNT_ID;
}

/** wave 4 A13 (12-12): the (app) layout asks the RV gate on every page, so a seat's answer is kept this long per person
 *  on this server instance (a page after a page reads nothing); an unreadable seat is never kept */
const SEAT_KEEP_MS = 60_000;
const SEAT_KEEP_MAX = 500;
const kept = new Map<string, { yes: boolean; until: number }>();

/** true when this person holds a live OWNER seat on the agency's team account (or is that account itself) — one read
 *  of account_members, fails closed, the answer kept a minute (SEAT_KEEP_MS). `fresh` reads it now (the models sync's
 *  POST: a removed seat stops it at once). Also the gate of the models sync (POST /api/models/updates, wave 4 A2):
 *  only the agency's owners start it, never a solo account (every solo account is its own "owner"). VA1: off while the
 *  browser views the site as a manager. */
export async function agencyOwner(personId: string, o: { fresh?: boolean } = {}): Promise<boolean> {
  if (await viewingAsManager()) return false;
  return o.fresh ? readSeat(personId, true) : agencyOwnerSeat(personId);
}

/** the seat itself, whatever the view — only "View as a manager"'s own switch asks it (the (app) layout: who is offered
 *  the mode); every gate asks agencyOwner. One look per server render (React cache — the layout asks it twice: the RV
 *  gate and the switch), and the kept answer across pages (A13). */
export const agencyOwnerSeat = cache(async (personId: string): Promise<boolean> => readSeat(personId, false));

/** agencyOwnerSeat's rule over a seat row already read (the agency account's members row of this person, or null) —
 *  readSeat's, without the read. Pure over the env (agencyAccountId). */
export function agencySeatOf(personId: string, row: { role?: unknown; removed_at?: unknown } | null | undefined, env: Record<string, string | undefined> = process.env): boolean {
  const id = personId.trim().toLowerCase();
  if (!id) return false;
  if (id === agencyAccountId(env)) return true;
  return isOwnerSeat(row);
}

/** OP9 (ii), 2026-12-12: the seat row the (app) layout's one call (shell_seed) already read, kept as readSeat keeps its
 *  own answer — so this render's RV gate and "View as a manager" switch (and the next minute's) read nothing more. */
export function keepSeat(personId: string, row: { role?: unknown; removed_at?: unknown } | null | undefined): void {
  const id = personId.trim().toLowerCase();
  if (!id) return;
  if (kept.size >= SEAT_KEEP_MAX) kept.clear();
  kept.set(`${agencyAccountId()}:${id}`, { yes: agencySeatOf(id, row), until: Date.now() + SEAT_KEEP_MS });
}

/** the goldens' reset (a new process: nothing kept) */
export const resetKeptSeats = () => kept.clear();

async function readSeat(personId: string, fresh: boolean): Promise<boolean> {
  const id = personId.trim().toLowerCase();
  if (!id) return false;
  const agency = agencyAccountId();
  if (id === agency) return true;
  const key = `${agency}:${id}`;
  const hit = fresh ? undefined : kept.get(key);
  if (hit && hit.until > Date.now()) return hit.yes;
  try {
    const { data, error } = await createAdminClient()
      .from("account_members")
      .select("role, removed_at")
      .eq("account_id", agency)
      .eq("member_user_id", id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    const yes = isOwnerSeat(data as { role?: unknown; removed_at?: unknown } | null);
    if (kept.size >= SEAT_KEEP_MAX) kept.clear();
    kept.set(key, { yes, until: Date.now() + SEAT_KEEP_MS });
    return yes;
  } catch (e) {
    console.error("voice gate: the agency seat could not be read (off):", e instanceof Error ? e.message : e);
    return false;
  }
}

/** AU1 (2026-12-12, Bartolic on the Video Studio's "Her voice" row: "for now just hide this"): only a login named on
 *  RV_PREVIEW_EMAILS (Adam's list) — an agency owner off the list passes the RV gate but not this. Pure over the env;
 *  the caller has already asked rvAllowedFor (so "View as a manager" is off it too). */
export function rvListed(email: string | null | undefined): boolean {
  return rvAllowed(email, process.env.RV_PREVIEW_EMAILS, clientDomains(BRAND.clientEmailDomain));
}

/** The whole RV gate for a signed-in person: listed, or an agency owner — never a client account. */
export async function rvAllowedFor(email: string | null | undefined, personId: string | null | undefined): Promise<boolean> {
  if (await viewingAsManager()) return false; // VA1: viewing as a manager — the listed emails too
  const domains = clientDomains(BRAND.clientEmailDomain);
  if (rvAllowed(email, process.env.RV_PREVIEW_EMAILS, domains)) return true;
  // the same client check as the list's: a client login is off whatever its seat
  const e = (email ?? "").trim().toLowerCase();
  if (!e || isClientEmail(e, domains)) return false;
  return agencyOwner(personId ?? "");
}

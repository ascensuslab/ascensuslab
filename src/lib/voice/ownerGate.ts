// RV-OWN (2026-12-12): the RealVoice preview gate, server side — SERVER ONLY. A login reaches RealVoice and Dubbing when
// it is on RV_PREVIEW_EMAILS (gate.ts, the list Adam keeps as a repository secret) OR it is an OWNER of the agency's
// team account (Daniel, 12-12: "can u just add it so i can see it too"). Managers of the team and every other account
// stay off; client accounts never pass (rvAllowed's client check runs first). An unreadable seat = off (fails closed).
// VA1 (2026-12-12): while the owner views the site as a manager (viewAs.ts — the rs_view_as cookie), both gates answer
// off, the listed emails too; only the mode's own switch asks the real seat (agencyOwnerSeat).
import { cache } from "react";
import { BRAND } from "@/lib/brand";
import { isClientEmail } from "@/lib/trending/hubAuto";
import { createAdminClient } from "@/lib/supabase/server";
import { AGENCY_TEAM_ACCOUNT_ID, clientDomains, isOwnerSeat, rvAllowed } from "@/lib/voice/gate";
import { viewingAsManager } from "@/lib/viewAsServer";

/** true when this person holds a live OWNER seat on the agency's team account (or is that account itself) — one read
 *  of account_members, fails closed. Also the gate of the models sync (POST /api/models/updates, wave 4 A2): only
 *  the agency's owners start it, never a solo account (every solo account is its own "owner"). VA1: off while the
 *  browser views the site as a manager. */
export async function agencyOwner(personId: string): Promise<boolean> {
  if (await viewingAsManager()) return false;
  return agencyOwnerSeat(personId);
}

/** the seat itself, whatever the view — only "View as a manager"'s own switch asks it (the (app) layout: who is offered
 *  the mode); every gate asks agencyOwner. One read per server render (React cache — the layout asks it twice: the RV
 *  gate and the switch); a route handler reads each time. */
export const agencyOwnerSeat = cache(async (personId: string): Promise<boolean> => {
  const id = personId.trim().toLowerCase();
  if (!id) return false;
  if (id === AGENCY_TEAM_ACCOUNT_ID) return true;
  try {
    const { data, error } = await createAdminClient()
      .from("account_members")
      .select("role, removed_at")
      .eq("account_id", AGENCY_TEAM_ACCOUNT_ID)
      .eq("member_user_id", id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return isOwnerSeat(data as { role?: unknown; removed_at?: unknown } | null);
  } catch (e) {
    console.error("voice gate: the agency seat could not be read (off):", e instanceof Error ? e.message : e);
    return false;
  }
});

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

// SB1 (2026-12-13, Adam — OWNER ONLY): who may see the Sheet builder — PURE (scripts/sheet-builder-golden.mts). A login
// passes only when it is LISTED here AND holds a live owner seat on the agency's team account AND the browser is not
// "viewing as a manager" (the last two are server reads: server.ts sheetAllowedFor; the (app) layout asks the same with
// the seat it already read). The list: SHEET_BUILDER_EMAILS (comma list) when it is set, else RV_PREVIEW_EMAILS — Adam's
// own preview list (AU1 uses it the same way for the Video Studio's "Her voice" row: the agency's other owners are not on
// it). Nothing set = nobody (fails closed). A client account never passes, listed or not.
import { BRAND } from "@/lib/brand";
import { isClientEmail } from "@/lib/trending/hubAuto";
import { clientDomains, previewEmails } from "@/lib/voice/gate";

/** the list the gate reads: SHEET_BUILDER_EMAILS when it names anyone, else RV_PREVIEW_EMAILS */
export function sheetListRaw(env: Record<string, string | undefined> = process.env): string {
  const own = (env.SHEET_BUILDER_EMAILS ?? "").trim();
  return previewEmails(own).size ? own : env.RV_PREVIEW_EMAILS ?? "";
}

/** this email is on the Sheet builder's list (and not a client account). Pure over the env. */
export function sheetListed(email: string | null | undefined, env: Record<string, string | undefined> = process.env): boolean {
  const e = (email ?? "").trim().toLowerCase();
  if (!e || isClientEmail(e, clientDomains(BRAND.clientEmailDomain))) return false;
  return previewEmails(sheetListRaw(env)).has(e);
}

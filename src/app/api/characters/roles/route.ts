import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { CHARACTER_ROLES, SHEET_ROLES, SHEET_ROLES_MIGRATION } from "@/lib/characters";
import { sheetRolesApplied } from "@/lib/charactersServer";

// The roles a character picture can have (AR1, 2026-10-24 — opus5-changes/2026-10-24-adam-review/BRIEFS.md "AR1"):
//   GET → { roles: ["face", "body", "expressions", "solo", "full"], sheets: true }
//       → { roles, sheets: false, words: "the sheet-roles migration is not applied yet" } until Fable applies
//         supabase/phase-bi-sheet-roles.sql — the character page then answers an upload to Solo sheet / Full sheet in
//         those words instead of uploading (nothing goes to storage, nothing is written).
// The check is a no-write probe (charactersServer.sheetRolesApplied); once true it is remembered for the process.

export async function GET() {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  try {
    const sheets = await sheetRolesApplied(createAdminClient(), user.id);
    return NextResponse.json({ roles: CHARACTER_ROLES, sheetRoles: SHEET_ROLES, sheets, ...(sheets ? {} : { words: SHEET_ROLES_MIGRATION }) });
  } catch (e) {
    return failed(e);
  }
}

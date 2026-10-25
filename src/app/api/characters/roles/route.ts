import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { CHARACTER_ROLES, EXTRAS_MIGRATION } from "@/lib/characters";
import { extrasApplied } from "@/lib/charactersServer";

// The kinds a character picture can have (AR1, 2026-10-24; EX1, 2026-10-25 — opus5-changes/2026-10-25-extras/BRIEFS.md
// "EX1": Face · Body · Expressions · Extras):
//   GET → { roles: ["face", "body", "expressions", "extra"], extras: true }
//       → { roles, extras: false, words: "the extras migration is not applied yet" } until Fable applies
//         supabase/phase-bp-extras.sql — the character page then answers an upload to Extras in those words instead of
//         uploading (nothing goes to storage, nothing is written).
// The check is a no-write probe (charactersServer.extrasApplied); once true it is remembered for the process.

export async function GET() {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  try {
    const extras = await extrasApplied(createAdminClient(), user.id);
    return NextResponse.json({ roles: CHARACTER_ROLES, extras, ...(extras ? {} : { words: EXTRAS_MIGRATION }) });
  } catch (e) {
    return failed(e);
  }
}

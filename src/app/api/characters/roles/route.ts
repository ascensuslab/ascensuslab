import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { CHARACTER_ROLES, EXTRAS_MIGRATION, SLOTS_MIGRATION } from "@/lib/characters";
import { extrasApplied, slotsApplied } from "@/lib/charactersServer";

// The kinds a character picture can have (Face · Body · Expressions · Extras):
//   GET → { roles: ["face", "body", "expressions", "extra"], extras: true, slots: true }
//       → { roles, extras: false, words: "the extras migration is not applied yet", … } while supabase/phase-bp-extras.sql
//         is missing — the page then answers an upload to Extras in those words instead of uploading.
//       → { …, slots: false, slotsWords } while supabase/phase-cf-character-asset-slots.sql is missing — a slot is then
//         refused (409) by /api/characters/assets, so the page says it before uploading.
// Each check is a no-write probe (charactersServer.extrasApplied / slotsApplied); once true it is remembered per process.

export async function GET() {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  try {
    const admin = createAdminClient();
    const [extras, slots] = await Promise.all([extrasApplied(admin, user.id), slotsApplied(admin, user.id)]);
    return NextResponse.json({
      roles: CHARACTER_ROLES,
      extras,
      ...(extras ? {} : { words: EXTRAS_MIGRATION }),
      slots,
      ...(slots ? {} : { slotsWords: SLOTS_MIGRATION }),
    });
  } catch (e) {
    return failed(e);
  }
}

import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { readGenerationsSaveBody } from "@/lib/saved/model";
import { dbSaved, saveToGenerations } from "@/lib/saved/store";
import { bad, savedFail } from "@/lib/saved/route";
import { actorOf } from "@/lib/team";

// Saved · the Studio's Save (SS3, 2026-12-03; docs/SAVED.md "Generations"). The outputs named by their files → each
// into its character's "<her folder>/Generations" (made when missing) — pointers only, nothing copied, a second save
// is `already`. Session auth; service-role writes scoped to the account.
//   POST { urls: string[] (1–200) } → { saved, already, missing, folders: [{ id, path, saved, already }] }

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const b = readGenerationsSaveBody(await req.json().catch(() => null));
  if ("error" in b) return bad(b.error);
  try {
    return NextResponse.json(await saveToGenerations(dbSaved(createAdminClient(), { by: actorOf(user) }), user.id, b.ok.urls));
  } catch (err) {
    return savedFail(err);
  }
}

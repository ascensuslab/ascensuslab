import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { readRunTray } from "@/lib/runTray/server";

// NT1 · the running-jobs tray (src/lib/runTray/server.ts): the signed-in person's runs of the last day, in words.
//   GET → { runs: [{ id, status, title, makes, characterName, still, href, createdAt, startedAt, finishedAt, error }] }
// Session auth; reads only (the account's runs that this person started). Never cached.

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    return NextResponse.json(await readRunTray(createAdminClient(), user.id, user.actorId), { headers: NO_STORE });
  } catch (err) {
    return failed(err);
  }
}

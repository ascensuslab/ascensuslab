import { NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { readBatch } from "@/lib/blueprintMode/server";

// One batch of Blueprint mode (Create · Studio slice 4): GET → { batch: BatchRead } (its reels, their steps' states and
// outputs, the checks OK'd, what each step costs for one reel) · 404. The page polls it while reels run.

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const { id } = await ctx.params;
    const batch = /^[0-9a-f-]{36}$/i.test(id) ? await readBatch(createAdminClient(), user.id, id.toLowerCase()) : null;
    if (!batch) return NextResponse.json({ error: "No batch with that id." }, { status: 404, headers: NO_STORE });
    return NextResponse.json({ batch }, { headers: NO_STORE });
  } catch (err) {
    return failed(err);
  }
}

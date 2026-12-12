import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { createAdminClient } from "@/lib/supabase/server";
import { getHiddenMetas, setHiddenMetas } from "@/lib/studio/describeMetaHidden";

// DG12: the meta prompts kept out of Describe & generate's menu (lib/studio/describeMetaHidden). Session auth; the
// account's own row; never cached.
//   GET               → { ids }
//   POST { ids }      → { ids } (the whole list, as kept)

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    return NextResponse.json({ ids: await getHiddenMetas(createAdminClient(), user.id) }, { headers: NO_STORE });
  } catch (err) {
    return failed(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user, refusal } = await requireActiveUser();
    if (!user) return refusal;
    const body = (await req.json().catch(() => null)) as { ids?: unknown } | null;
    if (!body || !Array.isArray(body.ids)) return NextResponse.json({ error: "Send { ids: [...] }." }, { status: 400, headers: NO_STORE });
    return NextResponse.json({ ids: await setHiddenMetas(createAdminClient(), user.id, body.ids) }, { headers: NO_STORE });
  } catch (err) {
    return failed(err);
  }
}

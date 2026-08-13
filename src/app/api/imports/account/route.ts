import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { deletePrefix } from "@/lib/r2";

// Remove an imported account: the R2 prefix is wiped and the DB row deleted
// (jobs + items cascade). Refused while an import is running. (The Models
// preserve-before-wipe step died with the Models feature, 2026-08-13.)

export const maxDuration = 60;

export async function DELETE(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const { accountId } = (await req.json()) as { accountId?: string };
    if (!accountId) return NextResponse.json({ error: "missing accountId" }, { status: 400 });

    const admin = createAdminClient();
    const { data: account } = await admin
      .from("import_accounts")
      .select("id, platform, handle")
      .eq("id", accountId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!account) return NextResponse.json({ error: "unknown account" }, { status: 404 });

    const { data: live } = await admin
      .from("import_jobs")
      .select("id")
      .eq("account_id", account.id)
      .in("status", ["running", "fetching"])
      .limit(1);
    if (live?.length) {
      return NextResponse.json(
        { error: "an import is running for this account — wait for it to finish" },
        { status: 409 },
      );
    }

    const accountPrefix = `imports/${user.id}/${account.platform}/${account.handle}/`;
    const files = await deletePrefix(accountPrefix);
    const { error } = await admin.from("import_accounts").delete().eq("id", account.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json({ ok: true, files, handle: account.handle });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { copyObject, deletePrefix, R2_PUBLIC } from "@/lib/r2";

// Remove an imported account: media referenced by Models is preserved first
// (drop 9's promise — removing an account never empties a model), then the
// R2 prefix is wiped and the DB row deleted (jobs + items cascade; the
// model_items soft FKs null out = the UI's "source removed" state).
// Refused while an import is running.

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

    // Preserve model-referenced media BEFORE the wipe. Idempotent: URLs
    // already rewritten to preserved/ are skipped, so a crashed run can just
    // be retried. Copies are server-side (no egress) and account removal is
    // rare — a handful of class-A ops.
    const accountPrefix = `imports/${user.id}/${account.platform}/${account.handle}/`;
    const publicBase = `${R2_PUBLIC()}/`;
    const { data: referenced } = await admin
      .from("model_items")
      .select("id, media_url, poster_url, source_avatar_url")
      .eq("user_id", user.id)
      .eq("source_account_id", account.id);
    let preserved = 0;
    for (const row of referenced ?? []) {
      const patch: Record<string, string> = {};
      for (const col of ["media_url", "poster_url", "source_avatar_url"] as const) {
        const url = row[col];
        if (!url?.startsWith(publicBase)) continue;
        const key = url.slice(publicBase.length);
        if (!key.startsWith(accountPrefix)) continue; // already preserved / foreign
        const dest = `preserved/${user.id}/${account.platform}-${account.handle}/${key.slice(accountPrefix.length)}`;
        await copyObject(key, dest);
        patch[col] = `${publicBase}${dest}`;
        preserved++;
      }
      if (Object.keys(patch).length) {
        await admin.from("model_items").update(patch).eq("id", row.id).eq("user_id", user.id);
      }
    }

    const files = await deletePrefix(accountPrefix);
    const { error } = await admin.from("import_accounts").delete().eq("id", account.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json({ ok: true, files, preserved, handle: account.handle });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

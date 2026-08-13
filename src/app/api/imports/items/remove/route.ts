import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { deleteKeys, R2_PUBLIC } from "@/lib/r2";

// Remove Library items: delete the stored R2 objects, then SOFT-delete the
// rows (status 'removed', urls nulled, bytes zeroed). The row must survive —
// unique (account_id, post_id, media_idx) is the incremental-sync dedupe, so
// a kept tombstone is what stops the next re-sync from re-importing the post.

export const maxDuration = 60;

const MAX_IDS = 500;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const { ids } = (await req.json()) as { ids?: unknown };
    if (!Array.isArray(ids) || ids.length === 0 || !ids.every((i) => typeof i === "string" && UUID_RE.test(i))) {
      return NextResponse.json({ error: "ids must be a non-empty array of item ids" }, { status: 400 });
    }
    if (ids.length > MAX_IDS) {
      return NextResponse.json({ error: `at most ${MAX_IDS} items per call` }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data: items, error: readErr } = await admin
      .from("import_items")
      .select("id, r2_url, poster_url, bytes")
      .eq("user_id", user.id)
      .neq("status", "removed")
      .in("id", ids);
    if (readErr) return NextResponse.json({ error: readErr.message }, { status: 500 });
    if (!items?.length) return NextResponse.json({ ok: true, removed: 0, files: 0, bytes: 0 });

    // Only ever delete objects inside this user's own import space.
    const publicBase = `${R2_PUBLIC()}/`;
    const userPrefix = `imports/${user.id}/`;
    const keys: string[] = [];
    let freedBytes = 0;
    for (const it of items) {
      for (const url of [it.r2_url, it.poster_url]) {
        if (!url?.startsWith(publicBase)) continue;
        const key = url.slice(publicBase.length);
        if (key.startsWith(userPrefix)) keys.push(key);
      }
      freedBytes += it.bytes ?? 0;
    }
    if (keys.length) await deleteKeys(keys);

    // Files are gone — flip the tombstones. Realtime UPDATE events carry the
    // new status to open Library pages, which drop the rows from view.
    const { error: updErr } = await admin
      .from("import_items")
      .update({ status: "removed", r2_url: null, poster_url: null, media_url: null, bytes: 0, error: null })
      .eq("user_id", user.id)
      .in(
        "id",
        items.map((i) => i.id),
      );
    if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });

    return NextResponse.json({ ok: true, removed: items.length, files: keys.length, bytes: freedBytes });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

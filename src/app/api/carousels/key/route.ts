import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { validateAtlasKey } from "@/lib/atlas";
import {
  AtlasKeyConfigError,
  deleteAtlasKeyForUser,
  getAtlasKeyMeta,
  setAtlasKeyForUser,
} from "@/lib/atlasKeyStore";

// The user's Atlas key (Phase Z3 BYOK). The full key goes IN here exactly
// once and never comes back out — GET returns only {set, last4, savedAt}.
// POST validates the key against Atlas before storing it encrypted.

async function requireUser() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user;
}

export async function GET() {
  try {
    const user = await requireUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
    const meta = await getAtlasKeyMeta(createAdminClient(), user.id);
    return NextResponse.json(meta);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
    const { key } = (await req.json()) as { key?: string };
    const trimmed = typeof key === "string" ? key.trim() : "";
    if (trimmed.length < 8) {
      return NextResponse.json({ error: "that doesn't look like an API key" }, { status: 400 });
    }
    const check = await validateAtlasKey(trimmed);
    if (!check.valid) {
      return NextResponse.json({ error: check.reason ?? "Atlas rejected this key" }, { status: 400 });
    }
    await setAtlasKeyForUser(createAdminClient(), user.id, trimmed);
    return NextResponse.json({ set: true, last4: trimmed.slice(-4) });
  } catch (err) {
    if (err instanceof AtlasKeyConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    const msg = err instanceof Error ? err.message : String(err);
    // table not migrated yet reads as a store failure — say which SQL to run
    const hint = /atlas_keys/.test(msg) || /relation .* does not exist/i.test(msg)
      ? " — run supabase/phase-z3-atlas-keys.sql first"
      : "";
    return NextResponse.json({ error: msg + hint }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const user = await requireUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
    await deleteAtlasKeyForUser(createAdminClient(), user.id);
    return NextResponse.json({ set: false });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}

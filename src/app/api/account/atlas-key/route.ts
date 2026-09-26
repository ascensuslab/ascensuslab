import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { errorMessage, failed, requireUser, unauthorized } from "@/lib/apiRoute";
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
// Moved from /api/carousels/key on 2026-09-26 (the image pipeline and Carousels were removed;
// Wan 3.0 is the key's only user). Bodies and status codes unchanged.

export async function GET() {
  try {
    const user = await requireUser();
    if (!user) return unauthorized();
    const meta = await getAtlasKeyMeta(createAdminClient(), user.id);
    return NextResponse.json(meta);
  } catch (err) {
    return failed(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    if (!user) return unauthorized();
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
      return failed(err, 503);
    }
    const msg = errorMessage(err);
    // table not migrated yet reads as a store failure — say which SQL to run
    const hint = /atlas_keys/.test(msg) || /relation .* does not exist/i.test(msg)
      ? " — run supabase/phase-z3-atlas-keys.sql first"
      : "";
    return failed(msg + hint);
  }
}

export async function DELETE() {
  try {
    const user = await requireUser();
    if (!user) return unauthorized();
    await deleteAtlasKeyForUser(createAdminClient(), user.id);
    return NextResponse.json({ set: false });
  } catch (err) {
    return failed(err);
  }
}

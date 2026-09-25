import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import {
  DevModeDbError,
  devAllowed,
  isMissingDevModeColumn,
  readDevMode,
} from "@/lib/devModeServer";

// Dev mode (2026-09-25c): the account's own switch for the image features.
//   GET  → { allowed, on }   allowed = the email is on the server allowlist;
//                             on = allowed AND profiles.dev_mode (false otherwise,
//                             whatever the column says).
//   POST { on: boolean } → 403 unless allowed; writes profiles.dev_mode with the
//                             service role (profiles has no user UPDATE policy on
//                             purpose) → { allowed, on }.
// Before phase-ae-dev-mode.sql runs, both answer 500 with the migration's name.

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

export async function GET() {
  try {
    const user = await requireUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
    if (!devAllowed(user.email)) return NextResponse.json({ allowed: false, on: false });
    const on = await readDevMode(createAdminClient(), user.id);
    return NextResponse.json({ allowed: true, on });
  } catch (err) {
    // DevModeDbError's message is the migration's name — surfaced verbatim.
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
    if (!devAllowed(user.email)) return NextResponse.json({ error: "not allowed" }, { status: 403 });

    const body = (await req.json().catch(() => null)) as { on?: unknown } | null;
    if (typeof body?.on !== "boolean") {
      return NextResponse.json({ error: "on must be true or false" }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data, error } = await admin
      .from("profiles")
      .update({ dev_mode: body.on })
      .eq("id", user.id)
      .select("dev_mode")
      .maybeSingle();
    if (error) {
      if (isMissingDevModeColumn(error)) throw new DevModeDbError();
      throw new Error(error.message);
    }
    if (!data) return NextResponse.json({ error: "profile not found" }, { status: 404 });
    return NextResponse.json({ allowed: true, on: (data as { dev_mode?: unknown }).dev_mode === true });
  } catch (err) {
    // DevModeDbError's message is the migration's name — surfaced verbatim.
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}

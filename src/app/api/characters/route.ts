import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { checkHfLora } from "@/lib/hf-lora";

// Characters (Phase K §3): saved HF-URL LoRAs, per account. Reads are scoped
// by user_id explicitly; writes validate the HF link (regex + HEAD) BEFORE
// touching the DB, so a bad character can't exist to fail a batch later.
// The bulk batch route re-validates at batch start — validate on save AND run.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Migration not applied yet: raw Postgres says 42P01, PostgREST's schema cache
// says PGRST205 — Supabase surfaces the latter.
const MISSING_TABLE = new Set(["42P01", "PGRST205"]);

type CharacterInput = {
  id?: string;
  name?: string;
  hfUrl?: string;
  trigger?: string;
  features?: string;
  strength?: number;
};

const COLUMNS = "id, name, hf_url, trigger, features, strength, created_at";

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

function cleanFields(body: CharacterInput):
  | { name: string; hf_url: string; trigger: string; features: string; strength: number }
  | { error: string } {
  const name = body.name?.trim() ?? "";
  const hf_url = body.hfUrl?.trim() ?? "";
  const trigger = body.trigger?.trim() ?? "";
  const features = body.features?.trim() ?? "";
  const strength = Number(body.strength ?? 1);
  if (!name || name.length > 60) return { error: "name required (max 60 chars)" };
  if (!trigger || trigger.length > 80) return { error: "trigger required (max 80 chars)" };
  if (!features || features.length > 2000) return { error: "features required (max 2000 chars)" };
  if (!Number.isFinite(strength) || strength < 0 || strength > 2) {
    return { error: "strength must be between 0 and 2" };
  }
  if (!hf_url) return { error: "hfUrl required" };
  return { name, hf_url, trigger, features, strength };
}

export async function GET() {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("characters")
    .select(COLUMNS)
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });
  if (error) {
    if (MISSING_TABLE.has(error.code)) {
      return NextResponse.json({ characters: [], migrationPending: true });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ characters: data ?? [] });
}

export async function POST(req: NextRequest) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

  const fields = cleanFields((await req.json()) as CharacterInput);
  if ("error" in fields) return NextResponse.json({ error: fields.error }, { status: 400 });

  const check = await checkHfLora(fields.hf_url);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("characters")
    .insert({ user_id: user.id, ...fields })
    .select(COLUMNS)
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ character: data });
}

export async function PATCH(req: NextRequest) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

  const body = (await req.json()) as CharacterInput;
  if (!body.id || !UUID_RE.test(body.id)) {
    return NextResponse.json({ error: "bad character id" }, { status: 400 });
  }
  const fields = cleanFields(body);
  if ("error" in fields) return NextResponse.json({ error: fields.error }, { status: 400 });

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("characters")
    .select("id, hf_url")
    .eq("id", body.id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!existing) return NextResponse.json({ error: "character not found" }, { status: 404 });

  if (existing.hf_url !== fields.hf_url) {
    const check = await checkHfLora(fields.hf_url);
    if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
  }

  const { data, error } = await admin
    .from("characters")
    .update(fields)
    .eq("id", body.id)
    .eq("user_id", user.id)
    .select(COLUMNS)
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ character: data });
}

export async function DELETE(req: NextRequest) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

  const { id } = (await req.json()) as { id?: string };
  if (!id || !UUID_RE.test(id)) {
    return NextResponse.json({ error: "bad character id" }, { status: 400 });
  }
  const admin = createAdminClient();
  const { error } = await admin
    .from("characters")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

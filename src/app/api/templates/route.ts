import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { checkHfLora } from "@/lib/hf-lora";
import { KSAMPLER_SAMPLERS, KSAMPLER_SCHEDULERS } from "@/lib/options";
import { sanitizeDetailer, type StoredDetailer } from "@/lib/detailer";

// Templates (Phase R): a character + its tuned generation settings, saved from
// the studio's i2i testing ground and consumed read-only by /bulk. Same shape
// as the characters route: reads scoped by user_id, writes validate the HF link
// (regex + HEAD) and every setting BEFORE touching the DB. The bulk batch route
// re-validates at batch start — validate on save AND run.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Migration not applied yet: raw Postgres says 42P01, PostgREST's schema cache
// says PGRST205 — Supabase surfaces the latter. 42703/PGRST204 = the table
// exists but a later column migration (mp, detailer) hasn't run yet.
const MISSING_TABLE = new Set(["42P01", "PGRST205", "42703", "PGRST204"]);

type TemplateInput = {
  id?: string;
  name?: string;
  hfUrl?: string;
  strength?: number;
  trigger?: string;
  features?: string;
  steps?: number;
  cfg?: number;
  denoise?: number;
  sampler?: string;
  scheduler?: string;
  turboLoraStrength?: number;
  mp?: number; // Phase R2: generation resolution in megapixels
  detailer?: unknown; // Phase T2: face-detailer block (null/absent = no face pass)
  // Phase X: character WAN-video LoRA. undefined = leave stored value alone
  // (image-side overwrite-saves must not wipe it); "" = clear; url = set.
  wanHfUrl?: string;
  wanStrength?: number;
};

// (was a fixed COLUMNS list — replaced by select("*") everywhere so reads and
// write-returns survive a not-yet-run column migration; see GET comment.)

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

type CleanTemplate = {
  name: string;
  hf_url: string;
  strength: number;
  trigger: string;
  features: string;
  steps: number;
  cfg: number;
  denoise: number;
  sampler: string;
  scheduler: string;
  turbo_lora_strength: number;
  mp: number;
  detailer: StoredDetailer | null;
  wan_hf_url?: string | null; // absent key = don't touch the stored value
  wan_strength?: number;
};

function cleanFields(body: TemplateInput): CleanTemplate | { error: string } {
  const name = body.name?.trim() ?? "";
  const hf_url = body.hfUrl?.trim() ?? "";
  const trigger = body.trigger?.trim() ?? "";
  const features = body.features?.trim() ?? "";
  const strength = Number(body.strength ?? 1);
  const steps = Number(body.steps);
  const cfg = Number(body.cfg);
  const denoise = Number(body.denoise);
  const sampler = body.sampler?.trim() ?? "";
  const scheduler = body.scheduler?.trim() ?? "";
  const turbo_lora_strength = Number(body.turboLoraStrength);

  if (!name || name.length > 60) return { error: "name required (max 60 chars)" };
  if (!trigger || trigger.length > 80) return { error: "trigger required (max 80 chars)" };
  if (!features || features.length > 2000) return { error: "features required (max 2000 chars)" };
  if (!hf_url) return { error: "hfUrl required" };
  if (!Number.isFinite(strength) || strength < 0 || strength > 2) {
    return { error: "strength must be between 0 and 2" };
  }
  if (!Number.isInteger(steps) || steps < 1 || steps > 30) {
    return { error: "steps must be an integer between 1 and 30" };
  }
  if (!Number.isFinite(cfg) || cfg < 0 || cfg > 30) {
    return { error: "cfg must be between 0 and 30" };
  }
  if (!Number.isFinite(denoise) || denoise < 0.05 || denoise > 1) {
    return { error: "denoise must be between 0.05 and 1" };
  }
  if (!KSAMPLER_SAMPLERS.includes(sampler)) {
    return { error: `unknown sampler "${sampler}"` };
  }
  if (!KSAMPLER_SCHEDULERS.includes(scheduler)) {
    return { error: `unknown scheduler "${scheduler}"` };
  }
  if (!Number.isFinite(turbo_lora_strength) || turbo_lora_strength < 0 || turbo_lora_strength > 1.5) {
    return { error: "turboLoraStrength must be between 0 and 1.5" };
  }
  const mp = Number(body.mp ?? 2.2);
  if (!Number.isFinite(mp) || mp < 0.25 || mp > 16) {
    return { error: "mp must be between 0.25 and 16" };
  }
  // Phase T2: the face-detailer block — absent/null stores null ("no face
  // pass"); present blocks are stripped to known keys and validated.
  let detailer: StoredDetailer | null = null;
  if (body.detailer != null) {
    const d = sanitizeDetailer(body.detailer);
    if ("error" in d) return { error: d.error };
    detailer = d;
  }
  const out: CleanTemplate = {
    name, hf_url, strength, trigger, features,
    steps, cfg, denoise, sampler, scheduler, turbo_lora_strength, mp, detailer,
  };
  // Phase X: WAN LoRA fields ride along only when the client sent them.
  if (body.wanHfUrl !== undefined) {
    const wan = body.wanHfUrl.trim();
    if (wan.length > 600) return { error: "wanHfUrl too long" };
    const ws = Number(body.wanStrength ?? 1);
    if (!Number.isFinite(ws) || ws < 0 || ws > 3) {
      return { error: "wanStrength must be between 0 and 3" };
    }
    out.wan_hf_url = wan || null;
    out.wan_strength = ws;
  }
  return out;
}

export async function GET() {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

  const admin = createAdminClient();
  // select("*"), not COLUMNS: reads must keep working when a later column
  // migration (e.g. phase-x wan_hf_url) hasn't run yet — extra columns are
  // harmless, a missing named column would 42703 the whole read.
  const { data, error } = await admin
    .from("templates")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });
  if (error) {
    if (MISSING_TABLE.has(error.code)) {
      return NextResponse.json({ templates: [], migrationPending: true });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ templates: data ?? [] });
}

export async function POST(req: NextRequest) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

  const fields = cleanFields((await req.json()) as TemplateInput);
  if ("error" in fields) return NextResponse.json({ error: fields.error }, { status: 400 });

  const check = await checkHfLora(fields.hf_url);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
  if (fields.detailer?.loraUrl && fields.detailer.loraUrl !== fields.hf_url) {
    const dCheck = await checkHfLora(fields.detailer.loraUrl);
    if (!dCheck.ok) {
      return NextResponse.json({ error: `detailer LoRA: ${dCheck.error}` }, { status: 400 });
    }
  }
  if (fields.wan_hf_url) {
    const wCheck = await checkHfLora(fields.wan_hf_url);
    if (!wCheck.ok) {
      return NextResponse.json({ error: `WAN LoRA: ${wCheck.error}` }, { status: 400 });
    }
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("templates")
    .insert({ user_id: user.id, ...fields })
    .select("*")
    .single();
  if (error) {
    if (MISSING_TABLE.has(error.code)) {
      return NextResponse.json(
        {
          error:
            "templates migration not applied — run supabase/phase-r-templates.sql, phase-r2-template-mp.sql, phase-t2-template-detailer.sql and phase-x-template-wan-lora.sql",
        },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ template: data });
}

export async function PATCH(req: NextRequest) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

  const body = (await req.json()) as TemplateInput;
  if (!body.id || !UUID_RE.test(body.id)) {
    return NextResponse.json({ error: "bad template id" }, { status: 400 });
  }
  const fields = cleanFields(body);
  if ("error" in fields) return NextResponse.json({ error: fields.error }, { status: 400 });

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("templates")
    .select("*")
    .eq("id", body.id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!existing) return NextResponse.json({ error: "template not found" }, { status: 404 });

  if (existing.hf_url !== fields.hf_url) {
    const check = await checkHfLora(fields.hf_url);
    if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
  }
  const existingDtUrl = (existing.detailer as StoredDetailer | null)?.loraUrl;
  if (
    fields.detailer?.loraUrl &&
    fields.detailer.loraUrl !== fields.hf_url &&
    fields.detailer.loraUrl !== existingDtUrl
  ) {
    const dCheck = await checkHfLora(fields.detailer.loraUrl);
    if (!dCheck.ok) {
      return NextResponse.json({ error: `detailer LoRA: ${dCheck.error}` }, { status: 400 });
    }
  }
  if (fields.wan_hf_url && fields.wan_hf_url !== existing.wan_hf_url) {
    const wCheck = await checkHfLora(fields.wan_hf_url);
    if (!wCheck.ok) {
      return NextResponse.json({ error: `WAN LoRA: ${wCheck.error}` }, { status: 400 });
    }
  }

  const { data, error } = await admin
    .from("templates")
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq("id", body.id)
    .eq("user_id", user.id)
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ template: data });
}

export async function DELETE(req: NextRequest) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

  const { id } = (await req.json()) as { id?: string };
  if (!id || !UUID_RE.test(id)) {
    return NextResponse.json({ error: "bad template id" }, { status: 400 });
  }
  const admin = createAdminClient();
  const { error } = await admin
    .from("templates")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

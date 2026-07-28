import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { checkHfLora } from "@/lib/hf-lora";
import { getGenerationCost } from "@/lib/credits";
import { normalizeBulkDenoise } from "@/lib/bulk-defaults";

// Bulk batch lifecycle (Phase K §4/§5).
//
// POST creates the batch AFTER the client has staged every source image to R2
// (phase 1a). This is the fail-fast gate — nothing is spent yet, so it
// re-validates the character's HF LoRA (HEAD) and refuses to start unless the
// balance covers the WHOLE batch. It snapshots trigger/features/strength/
// aspect into bulk_batches.params: §3 wants per-run overrides that don't
// mutate the saved character, and every later per-image call reads only the
// snapshot, so a mid-run character edit can't skew a running batch.
//
// PATCH moves batch status (running → done, or → cancelled). Cancel stops
// further submissions server-side: caption + generate both refuse cancelled
// batches; already-submitted jobs finish via webhook as usual.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_ITEMS = 120; // "~100" per spec, with headroom

type ItemInput = { sourceUrl?: string; width?: number; height?: number };
type CreateBody = {
  characterId?: string;
  name?: string;
  trigger?: string;
  features?: string;
  aspect?: string; // "3:4" | "source"
  denoise?: number; // per-run §1 override; invalid/absent falls back to the calibrated default
  items?: ItemInput[];
};

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const body = (await req.json()) as CreateBody;
    const trigger = body.trigger?.trim() ?? "";
    const features = body.features?.trim() ?? "";
    const aspect = body.aspect === "source" ? "source" : "3:4";
    const denoise = normalizeBulkDenoise(body.denoise);
    const items = Array.isArray(body.items) ? body.items : [];

    if (!body.characterId || !UUID_RE.test(body.characterId)) {
      return NextResponse.json({ error: "characterId required" }, { status: 400 });
    }
    if (!trigger) return NextResponse.json({ error: "trigger required" }, { status: 400 });
    if (!features) return NextResponse.json({ error: "features required" }, { status: 400 });
    if (items.length === 0) {
      return NextResponse.json({ error: "no images in the batch" }, { status: 400 });
    }
    if (items.length > MAX_ITEMS) {
      return NextResponse.json({ error: `too many images (max ${MAX_ITEMS})` }, { status: 400 });
    }
    for (const it of items) {
      const url = it.sourceUrl?.trim() ?? "";
      if (!/^https:\/\//.test(url) || url.length > 600) {
        return NextResponse.json({ error: "every item needs an https sourceUrl" }, { status: 400 });
      }
    }

    const admin = createAdminClient();

    const { data: character } = await admin
      .from("characters")
      .select("id, hf_url, strength")
      .eq("id", body.characterId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!character) {
      return NextResponse.json({ error: "character not found" }, { status: 404 });
    }

    // Validate the LoRA again at batch start (§3) — fail fast, spend nothing.
    const check = await checkHfLora(character.hf_url);
    if (!check.ok) {
      return NextResponse.json({ error: `character LoRA: ${check.error}` }, { status: 400 });
    }

    // Pre-flight: the balance must cover the WHOLE batch (§4).
    const cost = (await getGenerationCost(admin)) * items.length;
    const { data: profile } = await admin
      .from("profiles")
      .select("credits")
      .eq("id", user.id)
      .single();
    const balance = profile?.credits ?? 0;
    if (balance < cost) {
      return NextResponse.json(
        {
          error: `insufficient credits: this batch costs ${cost}, you have ${balance}`,
          cost,
          balance,
        },
        { status: 402 },
      );
    }

    const { data: batch, error: batchErr } = await admin
      .from("bulk_batches")
      .insert({
        user_id: user.id,
        character_id: character.id,
        name: body.name?.trim() || null,
        total: items.length,
        status: "preparing",
        params: {
          trigger,
          features,
          hfUrl: character.hf_url,
          strength: Number(character.strength) || 1,
          aspect,
          denoise,
        },
      })
      .select("id")
      .single();
    if (batchErr || !batch) {
      throw new Error(`bulk_batches insert: ${batchErr?.message ?? "no row"}`);
    }

    const { error: itemsErr } = await admin.from("bulk_items").insert(
      items.map((it, i) => ({
        batch_id: batch.id,
        user_id: user.id,
        idx: i,
        source_url: it.sourceUrl!.trim(),
        width: Number.isFinite(it.width) && it.width! > 0 ? Math.round(it.width!) : null,
        height: Number.isFinite(it.height) && it.height! > 0 ? Math.round(it.height!) : null,
      })),
    );
    if (itemsErr) {
      await admin.from("bulk_batches").delete().eq("id", batch.id);
      throw new Error(`bulk_items insert: ${itemsErr.message}`);
    }

    return NextResponse.json({ batchId: batch.id, total: items.length, cost, balance });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

const TRANSITIONS: Record<string, string[]> = {
  running: ["preparing"],
  done: ["preparing", "running"],
  cancelled: ["preparing", "running"],
};

export async function PATCH(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const { batchId, status } = (await req.json()) as { batchId?: string; status?: string };
    if (!batchId || !UUID_RE.test(batchId)) {
      return NextResponse.json({ error: "bad batchId" }, { status: 400 });
    }
    const from = TRANSITIONS[status ?? ""];
    if (!from) return NextResponse.json({ error: "bad status" }, { status: 400 });

    const admin = createAdminClient();
    await admin
      .from("bulk_batches")
      .update({ status })
      .eq("id", batchId)
      .eq("user_id", user.id)
      .in("status", from);

    const { data: row } = await admin
      .from("bulk_batches")
      .select("id, status")
      .eq("id", batchId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!row) return NextResponse.json({ error: "batch not found" }, { status: 404 });
    return NextResponse.json({ batchId: row.id, status: row.status });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

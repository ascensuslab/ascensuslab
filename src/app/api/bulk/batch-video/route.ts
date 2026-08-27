import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { checkHfLora } from "@/lib/hf-lora";
import { getVideoCost } from "@/lib/credits";
import {
  SKY_MAX_SECONDS,
  SKY_PRESET_SET,
  checkPoseOverride,
  checkVideoPrompt,
} from "@/lib/video-submit";

// Bulk VIDEO batch create (Phase Z6 — the Videos mode on /bulk).
//
// One batch = N video+image PAIRS, one SKY generation per pair, ever — no
// repeats for video (Daniel, 2026-08-19). Output settings are PER PAIR
// (MotionBoard bundles carry their own resolution/fps): each item row stores
// its own width/height (OUTPUT preset dims), fps and max_seconds. The WAN
// character LoRA is batch-global and lives in bulk_batches.params.
//
// POST only — nothing is spent here; this is the fail-fast gate (every pair
// validated, LoRA HEAD-probed, balance must cover the WHOLE batch). Status
// transitions stay in /api/bulk/batch PATCH (batch-generic).

const MAX_PAIRS = 50;

type PairInput = {
  videoUrl?: string; // driving video (already on R2)
  imageUrl?: string; // character reference image (already on R2)
  width?: number; // OUTPUT preset dims — must be a SKY ladder entry
  height?: number;
  fps?: number; // 20 | 30
  maxSeconds?: number; // int 1–20 (client derives it from the clip's duration)
  // Optional generation prompt (node 283) — PER PAIR like resolution/fps.
  // Stored in bulk_items.prompt (the caption column, unused by video batches).
  prompt?: string;
};
type CreateBody = {
  name?: string;
  wanLoraUrl?: string;
  wanLoraStrength?: number;
  // Advanced source-identity controls, batch-global like the WAN LoRA.
  poseStrength?: number;
  poseEnd?: number;
  pairs?: PairInput[];
};

function badUrl(u: unknown): boolean {
  return typeof u !== "string" || !/^https:\/\//.test(u) || u.length > 600;
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const body = (await req.json()) as CreateBody;
    const pairs = Array.isArray(body.pairs) ? body.pairs : [];
    if (pairs.length === 0) {
      return NextResponse.json({ error: "no pairs in the batch" }, { status: 400 });
    }
    if (pairs.length > MAX_PAIRS) {
      return NextResponse.json({ error: `too many pairs (max ${MAX_PAIRS})` }, { status: 400 });
    }

    // Every pair is fully validated before anything is created — a bad pair
    // fails the whole batch here, by index, spending nothing.
    for (let i = 0; i < pairs.length; i++) {
      const p = pairs[i];
      if (!p || typeof p !== "object") {
        return NextResponse.json({ error: `pair ${i + 1}: not an object` }, { status: 400 });
      }
      if (badUrl(p.videoUrl)) {
        return NextResponse.json({ error: `pair ${i + 1}: videoUrl must be an https URL` }, { status: 400 });
      }
      if (badUrl(p.imageUrl)) {
        return NextResponse.json({ error: `pair ${i + 1}: imageUrl must be an https URL` }, { status: 400 });
      }
      const w = Number(p.width);
      const h = Number(p.height);
      if (!SKY_PRESET_SET.has(`${w}x${h}`)) {
        return NextResponse.json(
          { error: `pair ${i + 1}: resolution must be one of 576×1024, 704×1280, 864×1536, 960×1696` },
          { status: 400 },
        );
      }
      const fps = Number(p.fps);
      if (fps !== 20 && fps !== 30) {
        return NextResponse.json({ error: `pair ${i + 1}: fps must be 20 or 30` }, { status: 400 });
      }
      const ms = Number(p.maxSeconds);
      if (!Number.isInteger(ms) || ms < 1 || ms > SKY_MAX_SECONDS) {
        return NextResponse.json(
          { error: `pair ${i + 1}: maxSeconds must be an integer between 1 and ${SKY_MAX_SECONDS}` },
          { status: 400 },
        );
      }
      const promptCheck = checkVideoPrompt(p.prompt);
      if (!promptCheck.ok) {
        return NextResponse.json({ error: `pair ${i + 1}: ${promptCheck.error}` }, { status: 400 });
      }
    }

    // Batch-global WAN character LoRA — same rules as /api/video. Type-check
    // first: the body is untrusted, `.trim()` on a number would 500.
    if (body.wanLoraUrl != null && typeof body.wanLoraUrl !== "string") {
      return NextResponse.json({ error: "wanLoraUrl must be a string" }, { status: 400 });
    }
    if (body.name != null && typeof body.name !== "string") {
      return NextResponse.json({ error: "name must be a string" }, { status: 400 });
    }
    const wanLoraUrl = body.wanLoraUrl?.trim() || undefined;
    let wanLoraStrength: number | undefined;
    if (wanLoraUrl) {
      wanLoraStrength = Number(body.wanLoraStrength ?? 1);
      if (!Number.isFinite(wanLoraStrength) || wanLoraStrength < 0 || wanLoraStrength > 3) {
        return NextResponse.json({ error: "wanLoraStrength must be between 0 and 3" }, { status: 400 });
      }
      const check = await checkHfLora(wanLoraUrl);
      if (!check.ok) {
        return NextResponse.json({ error: `WAN LoRA: ${check.error}` }, { status: 400 });
      }
    }

    const poseStrengthCheck = checkPoseOverride("poseStrength", body.poseStrength);
    if (!poseStrengthCheck.ok) {
      return NextResponse.json({ error: poseStrengthCheck.error }, { status: 400 });
    }
    const poseEndCheck = checkPoseOverride("poseEnd", body.poseEnd);
    if (!poseEndCheck.ok) {
      return NextResponse.json({ error: poseEndCheck.error }, { status: 400 });
    }
    const admin = createAdminClient();

    // Pre-flight: the balance must cover the WHOLE batch.
    const costPerItem = await getVideoCost(admin);
    const cost = costPerItem * pairs.length;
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
        name: body.name?.trim() || null,
        total: pairs.length,
        status: "preparing",
        params: {
          kind: "video",
          ...(wanLoraUrl ? { wanLoraUrl, wanLoraStrength } : {}),
          ...(poseStrengthCheck.value != null && poseStrengthCheck.value !== 1
            ? { poseStrength: poseStrengthCheck.value }
            : {}),
          ...(poseEndCheck.value != null && poseEndCheck.value !== 1
            ? { poseEnd: poseEndCheck.value }
            : {}),
          costPerItem, // snapshot — monitor cost math must not assume the image unit
        },
      })
      .select("id")
      .single();
    if (batchErr || !batch) {
      throw new Error(`bulk_batches insert: ${batchErr?.message ?? "no row"}`);
    }

    // 'captioned' = "nothing to caption; ready to submit" — the engine skips
    // the caption phase by params.kind, this status keeps pending-scans away.
    const { error: itemsErr } = await admin.from("bulk_items").insert(
      pairs.map((p, i) => ({
        batch_id: batch.id,
        user_id: user.id,
        idx: i,
        source_url: p.videoUrl!.trim(),
        pair_url: p.imageUrl!.trim(),
        width: Number(p.width),
        height: Number(p.height),
        fps: Number(p.fps),
        max_seconds: Number(p.maxSeconds),
        prompt: p.prompt?.trim() || null,
        status: "captioned",
      })),
    );
    if (itemsErr) {
      await admin.from("bulk_batches").delete().eq("id", batch.id);
      if (["42703", "PGRST204"].includes(itemsErr.code ?? "")) {
        return NextResponse.json(
          { error: "video-pairs migration not applied — run supabase/phase-z6-bulk-video-pairs.sql" },
          { status: 400 },
        );
      }
      throw new Error(`bulk_items insert: ${itemsErr.message}`);
    }

    return NextResponse.json({ batchId: batch.id, total: pairs.length, cost, balance });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

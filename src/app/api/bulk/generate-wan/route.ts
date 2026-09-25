import { NextRequest, NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { getAtlasKeyForUser } from "@/lib/atlasKeyStore";
import { loadWanItem, wanItemJob, type WanItemParams } from "@/lib/bulkWan";
import { ownsCharacter } from "@/lib/charactersServer";
import { readWanJob } from "@/lib/wan/request";
import type { WanSettingsInput } from "@/lib/wan/types";
import { startWanJob } from "@/lib/wanStart";

// Bulk · Wan 3.0 — POST /api/bulk/generate-wan { itemId } → { generationId, jobRef, usd }
// (docs/CHARACTERS_BULK_WAN.md §8.3): submits ONE clip of a Wan batch as a Wan 3.0 video on the
// user's own Atlas key, through startWanJob (src/lib/wanStart.ts) — the same core as the
// Studio's POST /api/video: compose server-side, measure the clip, insert the generations row
// FIRST (batch_id + params.bulk, the character's folder), upload to Atlas, submit.
// Checks: signed in (401) · the user's Wan item (404) · the batch not cancelled (409) · an item
// whose generation is pending / processing / completed → { generationId, skipped: true }
// (re-running a batch never pays twice) · an Atlas key (428 no_atlas_key: the engine stops and
// says so) · a batch that asked for Gemini's analysis submits only analyzed clips (400).
// The job = the item's merged job (params.job, stored by analyze-wan) or, without an analysis,
// the plain job (the clip + the batch's character snapshot), read like a Studio job; the length
// is the clip's own, else the batch's. The character: the batch's, while it still exists — a
// character deleted since the batch started → the video is made without the link (its row goes
// under generations/…), never a failure. Gemini's cost rides on the first generations row only
// (params.analysisBilled). A refusal or failure → bulk_items.error "submit: <error>" and the
// status startWanJob gave (400 / 502 / 500); a generations row it had already written stays
// linked (a 502 row is failed; a stamp-failure row is a running prediction and must not be sent
// twice). Success → the item links the generation, the batch goes preparing → running.

export const maxDuration = 300;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

export async function POST(req: NextRequest) {
  const deadline = Date.now() + (maxDuration - 20) * 1000;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

    const body = await req.json().catch(() => null);
    const admin = createAdminClient();
    const found = await loadWanItem(admin, user.id, isObj(body) ? body.itemId : undefined);
    if (!found.ok) return NextResponse.json({ error: found.error }, { status: found.status });
    const { item, batch } = found;
    const p: WanItemParams = item.params ?? {};
    const bp = batch.params;

    // idempotent re-run: a live or finished generation is never sent again
    if (item.generation_id) {
      const { data: gen } = await admin
        .from("generations")
        .select("id, status")
        .eq("id", item.generation_id)
        .maybeSingle();
      if (gen && ["pending", "processing", "completed"].includes(gen.status)) {
        return NextResponse.json({ generationId: gen.id, skipped: true });
      }
      // failed → fall through and submit again
    }

    const key = await getAtlasKeyForUser(admin, user.id);
    if (!key) return NextResponse.json({ error: "no_atlas_key" }, { status: 428 });

    // phase order, enforced here too: a batch that asked for the analysis never sends a clip without it
    if (bp.analyze && !p.analysis) {
      return NextResponse.json(
        { error: "item not analyzed yet — the analysis must finish before it is submitted" },
        { status: 400 },
      );
    }

    const failed = async (status: number, error: string, generationId?: string) => {
      const { error: writeErr } = await admin
        .from("bulk_items")
        .update({ error: `submit: ${error}`, ...(generationId ? { generation_id: generationId } : {}) })
        .eq("id", item.id);
      if (writeErr) console.error(`generate-wan: item ${item.id} could not record its failure: ${writeErr.message}`);
      return NextResponse.json({ error }, { status });
    };

    const read = readWanJob(p.job ?? wanItemJob(item, bp));
    if (!read.ok) return failed(400, read.error);
    const settings: WanSettingsInput = { ...bp.settings, duration: p.duration ?? bp.settings?.duration };
    // a character deleted since the batch started: the video is still made, without the link
    const characterId = bp.characterId && (await ownsCharacter(admin, user.id, bp.characterId)) ? bp.characterId : null;

    const started = await startWanJob(admin, user.id, {
      job: read.job,
      settings,
      analysisUsd: p.analysisBilled ? 0 : p.analysisUsd,
      analysis: p.analysis,
      characterId,
      batch: { batchId: batch.id, itemId: item.id, idx: item.idx },
      key,
      deadlineMs: deadline,
    });
    if (!started.ok) return failed(started.status, started.error, started.generationId);

    const link = () =>
      admin
        .from("bulk_items")
        .update({ generation_id: started.generationId, error: null, params: { ...p, analysisBilled: true } })
        .eq("id", item.id);
    let { error: linkErr } = await link();
    if (linkErr) ({ error: linkErr } = await link());
    if (linkErr) console.error(`generate-wan: item ${item.id} could not link generation ${started.generationId}: ${linkErr.message}`);

    // the first submit flips the batch out of "preparing" (idempotent)
    await admin.from("bulk_batches").update({ status: "running" }).eq("id", batch.id).eq("status", "preparing");

    return NextResponse.json({ generationId: started.generationId, jobRef: started.jobRef, usd: started.usd });
  } catch (err) {
    // a CharactersDbError (ownsCharacter) lands here: "run supabase/phase-ab-characters.sql"
    // when the characters tables are missing
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}

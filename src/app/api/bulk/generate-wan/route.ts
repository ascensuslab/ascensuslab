import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireUser, unauthorized } from "@/lib/apiRoute";
import { getActiveAtlasKey } from "@/lib/atlasKeyStore";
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
// One submitter per clip (2026-09-26, batch b85b73d2 paid twice for clips 2 and 3): the link to a
// new generation lands only after startWanJob returns (~10 s: probe, upload, submit), so a second
// request in that window — another tab, or the same tab after a reload, whose run the per-tab
// `running` guard cannot see — still read the OLD failed link and submitted again. Now, after the
// cheap checks and right before startWanJob: (1) a live generation for this item it is not linked
// to yet (created in the last CLAIM_TTL) → { generationId, skipped: true }; (2) ONE conditional
// UPDATE claims the item (params.submitClaim = now) only while its generation_id is the one read
// and no fresh claim exists — Postgres' row lock gives exactly one winner; the loser answers
// { skipped: true, claimed: true } (200, never 409: 409 = "batch cancelled" to the engine). Every
// exit after the claim drops params.submitClaim (the link, the failure write, a throw); a claim
// older than CLAIM_TTL is a dead function's and may be taken over.

export const maxDuration = 300;
/** a claim (and an unlinked live generation) older than one function lifetime is a dead request's */
const CLAIM_TTL_MS = maxDuration * 1000;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

export async function POST(req: NextRequest) {
  const deadline = Date.now() + (maxDuration - 20) * 1000;
  try {
    const user = await requireUser();
    if (!user) return unauthorized();

    const body = await req.json().catch(() => null);
    const admin = createAdminClient();
    const found = await loadWanItem(admin, user.id, isObj(body) ? body.itemId : undefined);
    if (!found.ok) return NextResponse.json({ error: found.error }, { status: found.status });
    const { item, batch } = found;
    const p: WanItemParams = item.params ?? {};
    // what every write after the claim stores: the params as read, minus any claim (ours, or a
    // dead request's stale one)
    const base: WanItemParams = { ...p };
    delete base.submitClaim;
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

    // the ACTIVE key (several per account since 2026-09-26) — none → 428 as before
    const active = await getActiveAtlasKey(admin, user.id);
    if (!active) return NextResponse.json({ error: "no_atlas_key" }, { status: 428 });
    const { key, ...keyInfo } = active;

    // phase order, enforced here too: a batch that asked for the analysis never sends a clip without it
    if (bp.analyze && !p.analysis) {
      return NextResponse.json(
        { error: "item not analyzed yet — the analysis must finish before it is submitted" },
        { status: 400 },
      );
    }

    let claimed = false;
    const failed = async (status: number, error: string, generationId?: string) => {
      const { error: writeErr } = await admin
        .from("bulk_items")
        .update({
          error: `submit: ${error}`,
          ...(generationId ? { generation_id: generationId } : {}),
          // the claim goes with the failure, so an immediate Retry can take the clip again
          ...(claimed ? { params: base } : {}),
        })
        .eq("id", item.id);
      if (writeErr) console.error(`generate-wan: item ${item.id} could not record its failure: ${writeErr.message}`);
      return NextResponse.json({ error }, { status });
    };

    const read = readWanJob(p.job ?? wanItemJob(item, bp));
    if (!read.ok) return failed(400, read.error);
    const settings: WanSettingsInput = { ...bp.settings, duration: p.duration ?? bp.settings?.duration };
    // a character deleted since the batch started: the video is still made, without the link
    const characterId = bp.characterId && (await ownsCharacter(admin, user.id, bp.characterId)) ? bp.characterId : null;

    const now = Date.now();
    const claimIso = new Date(now).toISOString();
    const staleIso = new Date(now - CLAIM_TTL_MS).toISOString();

    // second belt: a live generation for this clip the item does not link yet = another request
    // is submitting it, or submitted it and died before the link (that prediction runs, billed)
    const { data: live, error: liveErr } = await admin
      .from("generations")
      .select("id")
      .eq("batch_id", batch.id)
      .eq("params->bulk->>itemId", item.id)
      .in("status", ["pending", "processing"])
      .gte("created_at", staleIso)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (liveErr) return NextResponse.json({ error: `generations read: ${liveErr.message}` }, { status: 500 });
    if (live) return NextResponse.json({ generationId: live.id, skipped: true });

    // the claim: one conditional UPDATE — the link unchanged since the read and no fresh claim.
    // ISO strings from toISOString compare correctly as text.
    const claim = admin
      .from("bulk_items")
      .update({ params: { ...base, submitClaim: claimIso } })
      .eq("id", item.id)
      .or(`params->>submitClaim.is.null,params->>submitClaim.lt."${staleIso}"`);
    const { data: won, error: claimErr } = await (item.generation_id
      ? claim.eq("generation_id", item.generation_id)
      : claim.is("generation_id", null)
    ).select("id");
    if (claimErr) return NextResponse.json({ error: `bulk_items claim: ${claimErr.message}` }, { status: 500 });
    if (!won || won.length === 0) return NextResponse.json({ skipped: true, claimed: true });
    claimed = true;

    let started: Awaited<ReturnType<typeof startWanJob>>;
    try {
      started = await startWanJob(admin, user.id, {
        job: read.job,
        settings,
        analysisUsd: p.analysisBilled ? 0 : p.analysisUsd,
        analysis: p.analysis,
        characterId,
        batch: { batchId: batch.id, itemId: item.id, idx: item.idx },
        key,
        keyInfo,
        deadlineMs: deadline,
      });
    } catch (err) {
      // a throw past startWanJob's own handling: release the clip, then answer as before
      const { error: releaseErr } = await admin.from("bulk_items").update({ params: base }).eq("id", item.id);
      if (releaseErr) console.error(`generate-wan: item ${item.id} could not release its claim: ${releaseErr.message}`);
      throw err;
    }
    if (!started.ok) return failed(started.status, started.error, started.generationId);
    const generationId = started.generationId;

    // the link drops the claim: base, never p
    const link = () =>
      admin
        .from("bulk_items")
        .update({ generation_id: generationId, error: null, params: { ...base, analysisBilled: true } })
        .eq("id", item.id);
    let { error: linkErr } = await link();
    if (linkErr) ({ error: linkErr } = await link());
    if (linkErr) console.error(`generate-wan: item ${item.id} could not link generation ${generationId}: ${linkErr.message}`);

    // the first submit flips the batch out of "preparing" (idempotent)
    await admin.from("bulk_batches").update({ status: "running" }).eq("id", batch.id).eq("status", "preparing");

    return NextResponse.json({ generationId, jobRef: started.jobRef, usd: started.usd });
  } catch (err) {
    // a CharactersDbError (ownsCharacter) lands here: "run supabase/phase-ab-characters.sql"
    // when the characters tables are missing
    return failed(err);
  }
}

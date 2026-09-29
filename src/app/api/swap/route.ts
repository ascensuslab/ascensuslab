import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireUser, unauthorized } from "@/lib/apiRoute";
import { SWAP_USD_PER_IMAGE } from "@/lib/pricing";
import { SWAP_DEFAULTS, SWAP_LIMITS } from "@/lib/swapGraph";
import { parseRefAssets } from "@/lib/swapSlots";
import { startSwapJob, type StartSwapInput } from "@/lib/swapStart";

// Swap — Qwen 2.1 BFS full-body swap on RunPod serverless (docs/SWAP_QWEN21.md). App spend (the
// app's RunPod account), creditCost 0.
//   GET  → { usdPerImage: Record<40|60|80, number>, defaults: {batch, steps, lutStrength,
//          megapixels}, limits } — the cost line's per-image estimates and the form's defaults.
//   POST { id?, characterId, canvasUrl, task? | prompt?, seed?, batch? (or batchSize), steps?,
//          lutStrength?, outfitId?, extraUrls?, refAssets?, promptMeta? }
//          → { generationId, jobRef, seed, usd } — `seed` is what ran (random when none was sent),
//          `usd` the estimate for this swap (estSwapUsd).
//   `task` (the Notes, ≤ 2 000 characters, may be "") = the ONE-CLICK path (the Studio's Image
//   tab, 2026-09-29): the row goes in first ("writing prompt"), Gemini writes the prompt on the
//   server, then the job is submitted — ≈ 20–30 s in all, and the page may close meanwhile.
//   `prompt` (the finished text) = the prompt path; it wins when both are sent. Neither → 400.
//   `refAssets` { face?, body?, expressions? } = a picked version (character_assets id) per role
//   instead of the ★ default (the Image tab's own pick); the row keeps the ids that ran.
// POST: auth (401) → the body's types (400) → startSwapJob (src/lib/swapStart.ts), which checks
// the character (its default face / body / expressions), the outfit, every URL (our storage), the
// ranges (400s), inserts the generations row FIRST under the card's `id` (taken → 409, nothing
// written), writes the prompt on the one-click path (a refusal fails the row: 422; another
// failure: 502), submits the graph to RunPod (a failure fails the row: 502) and stamps the job.
// An answer after the row went in names it (`generationId`); `refused: true` on a refusal.
// Settling: the RunPod webhook, GET /api/swap/status (the card's poll), reconcile and the cron.

// the one-click path: Gemini (≈ 20 s, one retry allowed) + picture fetches + the submit
export const maxDuration = 300;
/** startSwapJob's budget: maxDuration less a margin for the answer */
const DEADLINE_MS = 285_000;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

export async function GET() {
  const user = await requireUser();
  if (!user) return unauthorized();
  return NextResponse.json({ usdPerImage: SWAP_USD_PER_IMAGE, defaults: SWAP_DEFAULTS, limits: SWAP_LIMITS });
}

/** absent / null → undefined; a number → it; anything else → false (the caller answers 400) */
function optNumber(v: unknown): number | undefined | false {
  if (v === undefined || v === null) return undefined;
  return typeof v === "number" && Number.isFinite(v) ? v : false;
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    if (!user) return unauthorized();

    const body = (await req.json().catch(() => null)) as unknown;
    if (!isObj(body)) return bad("The request must be a JSON object.");
    if (typeof body.characterId !== "string" || !body.characterId) return bad("characterId is missing.");
    if (typeof body.canvasUrl !== "string" || !body.canvasUrl) return bad("canvasUrl is missing.");
    const prompt = body.prompt ?? undefined;
    const task = body.task ?? undefined;
    if (prompt !== undefined && typeof prompt !== "string") return bad("The prompt must be text.");
    if (task !== undefined && typeof task !== "string") return bad("The notes (task) must be text.");
    if (prompt === undefined && task === undefined) return bad("Send the notes (task) or a finished prompt.");

    const seed = optNumber(body.seed);
    const batch = optNumber(body.batch ?? body.batchSize);
    const steps = optNumber(body.steps);
    const lutStrength = optNumber(body.lutStrength);
    if (seed === false) return bad("seed must be a number.");
    if (batch === false) return bad("batch must be a number.");
    if (steps === false) return bad("steps must be a number.");
    if (lutStrength === false) return bad("lutStrength must be a number.");
    const outfitId = body.outfitId;
    if (outfitId !== undefined && outfitId !== null && typeof outfitId !== "string") return bad("outfitId must be text.");
    const extraUrls = body.extraUrls;
    if (extraUrls !== undefined && extraUrls !== null && !(Array.isArray(extraUrls) && extraUrls.every((u) => typeof u === "string"))) {
      return bad("extraUrls must be a list of URLs.");
    }

    const refAssets = parseRefAssets(body.refAssets);
    if (refAssets === false) return bad("refAssets must be an object of up to 3 picture ids (face, body, expressions).");

    const input: StartSwapInput = {
      id: typeof body.id === "string" ? body.id : undefined,
      characterId: body.characterId,
      canvasUrl: body.canvasUrl,
      ...(prompt !== undefined ? { prompt } : {}),
      ...(task !== undefined ? { task } : {}),
      seed,
      batch,
      steps,
      lutStrength,
      outfitId: typeof outfitId === "string" ? outfitId : null,
      ...(Array.isArray(extraUrls) ? { extraUrls: extraUrls as string[] } : {}),
      ...(refAssets ? { refAssets } : {}),
      ...(body.promptMeta !== undefined ? { promptMeta: body.promptMeta } : {}),
      deadlineMs: DEADLINE_MS,
    };
    const started = await startSwapJob(createAdminClient(), user.id, input);
    if (!started.ok) {
      return NextResponse.json(
        {
          error: started.error,
          ...(started.generationId ? { generationId: started.generationId } : {}),
          ...(started.refused ? { refused: true } : {}),
        },
        { status: started.status },
      );
    }
    const { generationId, jobRef, seed: ran, usd } = started;
    return NextResponse.json({ generationId, jobRef, seed: ran, usd });
  } catch (err) {
    return failed(err);
  }
}

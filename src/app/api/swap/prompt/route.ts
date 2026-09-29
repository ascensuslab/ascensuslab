import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireUser, unauthorized } from "@/lib/apiRoute";
import { SWAP_TASK_MAX, writeSwapPrompt } from "@/lib/swapPrompt";
import { MAX_SWAP_EXTRAS, parseRefAssets, resolveSwapSlots } from "@/lib/swapSlots";

// Swap prompt writer (docs/SWAP_PROMPT.md): the bfs_fullbody template + the pictures + the user's
// task → Gemini 3.8 Flash (OpenRouter, app spend ≈ $0.01) → the finished Qwen prompt, which the
// user may edit before POST /api/swap. Synchronous, no credits, nothing written.
//   POST { characterId, canvasUrl, task, outfitId?, extraUrls?, refAssets?, megapixels? }
//     → { prompt, geminiOutput, usd, model, slots: [{ n, role, url }] }
// Slots, in <imageN> order — resolveSwapSlots (src/lib/swapSlots.ts), the SAME function
// POST /api/swap wires the graph from (swapStart), so both always agree:
//   1 canvas · 2 head (the character's default face) · 3 body · 4 expressions ·
//   5 clothing (the outfit, when one is named; absent / null / "" = none — the canvas clothes stay)
//   · then the extras (≤ 5). `megapixels` = the canvas resize the swap will use (default 1.4).
//   `refAssets` { face?, body?, expressions? } = a picked version per role instead of the ★ default
//   (character_assets ids of this character — the same pick POST /api/swap takes).
// Since 2026-09-29 the Studio's one-click path (POST /api/swap with `task`) runs this same writer
// on the server; this route stays for callers that want the prompt before sending it.
// Order of checks: auth (401) → the body's types and limits (400) → the character with a default
// face, body and expressions picture (400 naming the missing one), or the picked version of a role
// (400 when it isn't this character's picture of that role) → the outfit (400) → our storage
// for every picture (400) → the call: a refusal is a 422, an upstream failure a 502.

export const maxDuration = 120; // image prep + one vision call that can think for a while

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

/** the canvas megapixels POST /api/swap accepts (613 + 619) */
const MP_MIN = 0.25;
const MP_MAX = 2.5;

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    if (!user) return unauthorized();

    const body = (await req.json().catch(() => null)) as unknown;
    if (!isObj(body)) return bad("The request must be a JSON object.");
    if (typeof body.characterId !== "string" || !body.characterId) return bad("characterId is missing.");
    if (typeof body.canvasUrl !== "string" || !body.canvasUrl) return bad("canvasUrl is missing.");
    const task = body.task ?? "";
    if (typeof task !== "string") return bad("The task must be text.");
    if (task.length > SWAP_TASK_MAX) return bad(`The task is longer than ${SWAP_TASK_MAX} characters.`);
    const outfitId = body.outfitId;
    if (outfitId !== undefined && outfitId !== null && typeof outfitId !== "string") return bad("outfitId must be text.");
    const extraUrls = body.extraUrls ?? [];
    if (!Array.isArray(extraUrls) || !extraUrls.every((u) => typeof u === "string")) {
      return bad("extraUrls must be a list of URLs.");
    }
    if (extraUrls.length > MAX_SWAP_EXTRAS) return bad(`At most ${MAX_SWAP_EXTRAS} extra pictures.`);
    const refAssets = parseRefAssets(body.refAssets);
    if (refAssets === false) return bad("refAssets must be an object of up to 3 picture ids (face, body, expressions).");
    const mp = body.megapixels;
    if (mp !== undefined && mp !== null && !(typeof mp === "number" && mp >= MP_MIN && mp <= MP_MAX)) {
      return bad(`megapixels must be a number from ${MP_MIN} to ${MP_MAX}.`);
    }

    const resolved = await resolveSwapSlots(createAdminClient(), user.id, {
      characterId: body.characterId,
      canvasUrl: body.canvasUrl,
      outfitId,
      extraUrls,
      refAssets,
    });
    if (!resolved.ok) return bad(resolved.error);
    const { slots } = resolved.value;

    const r = await writeSwapPrompt({
      imageUrls: slots.map((s) => s.url),
      task,
      ...(typeof mp === "number" ? { megapixels: [mp] } : {}),
    });
    if (!r.ok) {
      return NextResponse.json({ error: r.error, ...(r.refused ? { refused: true } : {}) }, { status: r.status });
    }
    return NextResponse.json({ prompt: r.prompt, geminiOutput: r.geminiOutput, usd: r.usd, model: r.model, slots });
  } catch (err) {
    return failed(err);
  }
}

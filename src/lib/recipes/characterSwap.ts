// Recipe · Character swap (CSW1, 2026-12-01) — the Image Studio's custom engine: one picture and her three pictures →
// her in that picture, as one press. CSW6 (2026-12-01): the owner's two templates (src/lib/characterSwap/templates.ts,
// docs/character-swap/*.md) as the run's `match`:
//   Body (template B, the default): Depth Anything V2 → SAM 3 (the woman's mask) → the room-only depth map (the media
//     node's room op, on the worker) → Neon with [the picture, her bust, her body] → Seedream 5.5 Edit once per try with
//     [room-only depth map, face, bust, body] and HEADER_R + "The photo: " + Neon's text + FOOTER.
//   Pose (template A): Depth Anything V2 → Neon with the picture alone → Seedream 5.5 Edit with [depth map, face, bust,
//     body] and HEADER + Neon's text + FOOTER.
// Her words are her look (`look`: the character's settings.look; none = no look words). The outline is
// src/lib/characterSwap/definition.ts. The runtime runs one step at a time (its waits are never side by side).
// "Swap again": a new run given the depth map, the mask and room-only map, the paragraph or the whole prompt reuses
// them — the steps they stand for are skipped and nothing already paid runs twice. A run of version 1 (before the
// templates: no mask or room step) carries on with Pose's steps and the reel's prompt words (no `match` reaches promptOf).
import { SWAP_DEPTH, SWAP_MAX_TAKES, SWAP_MODEL, SWAP_NEON, SWAP_SAM, SWAP_SLUG, SWAP_VERSION } from "@/lib/characterSwap/definition";
import { lookOf } from "@/lib/characterSwap/look";
import { samFields, neonFields, readMatch, swapPromptFor } from "@/lib/characterSwap/templates";
import { readLook, swapPrompt } from "@/lib/reels/prompts";
import { descCheck } from "./reel";
import type { Recipe } from "./runtime";

/** what you change most */
export const SETTINGS = {
  neon: SWAP_NEON,
  depthModel: SWAP_DEPTH,
  maskModel: SWAP_SAM,
  swapModel: SWAP_MODEL,
  maxTakes: SWAP_MAX_TAKES,
  swapFormat: "png",
} as const;

/** CS3: the bar's Seedream rows a run may carry (plain values; never what the engine fills). Pure. */
const SEEDREAM_OWN = new Set(["model", "prompt", "reference_images", "images", "size", "output_format", "characterId", "enable_sync_mode", "enable_base64_output"]);
export function seedreamParams(v: unknown): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    if (SEEDREAM_OWN.has(k) || !/^[a-z][a-z0-9_]{0,40}$/.test(k)) continue;
    if (typeof x === "string" ? x.trim() !== "" && x.length <= 200 : typeof x === "number" ? Number.isFinite(x) : typeof x === "boolean") out[k] = x as string | number | boolean;
  }
  return out;
}
/** CS3: the output format the bar picked (png or jpeg), else the engine's own. Pure. */
export const seedreamFormat = (v: unknown): string => {
  const f = v && typeof v === "object" ? (v as Record<string, unknown>).output_format : null;
  return f === "png" || f === "jpeg" ? f : SETTINGS.swapFormat;
};

type Obj = Record<string, unknown>;
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : []);
const takesOf = (v: unknown) => Math.max(1, Math.min(SWAP_MAX_TAKES, Math.round(num(v) ?? 1)));

/** Neon's paragraph in use: the one given (Swap again with a changed or kept paragraph), else Neon's, checked as the
 *  reel checks it; a whole prompt given needs none. Pure. */
export function paragraphOf(i: { text?: unknown; given?: unknown; prompt?: unknown }): Obj {
  const given = str(i.given).trim();
  if (given) return { paragraph: given, from: "given" };
  if (str(i.prompt).trim()) return { paragraph: "", from: "prompt" };
  return { paragraph: descCheck({ text: i.text }).description, from: "neon" };
}

/** the swap prompt: the one written by hand, else the template's with her look and the paragraph; one take per try.
 *  No match = the reel's words, as before the templates: a version-1 run (its outline's step has no `match` port) and
 *  the video swap (recipes/characterSwapVideo.ts, which keeps the reel's wording). Pure. */
export function promptOf(i: { match?: unknown; look?: unknown; paragraph?: unknown; prompt?: unknown; takes?: unknown }): Obj {
  const own = str(i.prompt).trim();
  return {
    prompt: own || (i.match === undefined || i.match === null || i.match === "" ? swapPrompt(readLook(i.look), str(i.paragraph)) : swapPromptFor(readMatch(i.match), lookOf(i.look), str(i.paragraph))),
    takes: Array.from({ length: takesOf(i.takes) }, (_, k) => k + 1),
  };
}

/** the takes that came back, in order (a refused one is null); none = the run fails with the words, and the model's
 *  own reason when it gave one (`errors`: the map's skippedErrors — e.g. GPT Image's "blocked by the safety policy").
 *  Pure. */
export function swapCheck(i: { urls?: unknown; errors?: unknown }): Obj {
  const urls = Array.isArray(i.urls) ? i.urls.map((u) => (typeof u === "string" && u ? u : null)) : [];
  const count = urls.filter(Boolean).length;
  if (!count) {
    const why = [...new Set((Array.isArray(i.errors) ? i.errors : []).filter((e): e is string => typeof e === "string" && !!e.trim()))].join(" · ");
    throw new Error(`${urls.length > 1 ? "Every try of the swap failed." : "The swap failed."}${why ? ` The model said: ${why}` : ""}`);
  }
  return { urls, count };
}

export const characterSwap: Recipe = {
  slug: SWAP_SLUG,
  name: "Character swap",
  settings: SETTINGS,
  outline: { slug: SWAP_SLUG, version: SWAP_VERSION },
  finals: ["swaps"],
  async run({ input, node, code, map, skip, outline }) {
    // version 1's outline has no mask / room step: it carries on as Pose match
    const hasRoom = outline.steps.some((s) => s.key === "room") && outline.steps.some((s) => s.key === "mask");
    const match = hasRoom ? readMatch(input("match")) : "pose";
    const look = input("look") ?? null;
    const place = input("place");
    const bodyRefs = strs(input("bodyRefs"));
    const characterId = input("characterId") ?? null;
    const givenDepth = str(input("depth"));
    const givenParagraph = str(input("paragraph")).trim();
    const givenPrompt = str(input("prompt")).trim();
    const givenRefs = strs(input("refs"));

    let depthUrl = givenDepth;
    if (givenDepth) await skip("depth");
    else depthUrl = str((await node("depth", { model: SETTINGS.depthModel, image: place })).url);

    // image 1 for Seedream: the room-only depth map (Body), else the depth map (Pose)
    let image1 = depthUrl;
    let maskUrl = "";
    if (hasRoom && match === "body") {
      // a room-only map stands only with the depth map it was made from
      const givenRoom = givenDepth ? str(input("room")) : "";
      maskUrl = str(input("mask"));
      if (maskUrl || givenRoom) await skip("mask");
      else maskUrl = str((await node("mask", { model: SETTINGS.maskModel, image: place, ...samFields(input("samPrompt")) })).url);
      if (givenRoom) {
        await skip("room");
        image1 = givenRoom;
      } else image1 = str((await node("room", { op: "room", depth: depthUrl, mask: maskUrl })).url);
    } else if (hasRoom) {
      await skip("mask");
      await skip("room");
    }

    let neonText = "";
    if (givenParagraph || givenPrompt) await skip("describe");
    else neonText = str((await node("describe", neonFields(match, place, bodyRefs))).text);
    const para = await code("paragraph", paragraphOf, { text: neonText, given: givenParagraph, prompt: givenPrompt });
    const sp = await code("swapPrompt", promptOf, { match, look, paragraph: para.paragraph, prompt: givenPrompt, takes: input("takes") });

    const swaps = await map<number>("swaps", sp.takes, () => ({
      model: SETTINGS.swapModel,
      // SS1: the pictures changed on a try go as they are, in their order
      // CS3: Seedream's other rows as the bar set them (its Atlas schema: output format, background …), under what the engine fills
      ...seedreamParams(input("params")),
      reference_images: givenRefs.length ? givenRefs : [image1, input("face"), ...bodyRefs],
      prompt: sp.prompt,
      size: input("size"),
      output_format: seedreamFormat(input("params")),
      characterId,
    }));
    const got = await code("swapCheck", swapCheck, { urls: swaps.url, errors: swaps.skippedErrors });
    return {
      swaps: got.urls ?? [], depth: depthUrl || null, mask: maskUrl || null, room: image1 !== depthUrl ? image1 : null,
      paragraph: para.paragraph ?? null, prompt: sp.prompt ?? null,
    };
  },
};

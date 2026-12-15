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
// PC1 (2026-12-14, "Pose control" in the Studio): the Controls Depth map (pose) · Skeleton · Previs, each with Pose
// control's words (templates.ts pcPromptFor: her body only from her bust and body pictures, the realism ending); the
// writer is Gemini 3.8 Flash (POSE_WRITER) with the bar's Note after its user message; an outfit from her Library goes
// to Seedream after her body picture, the prompt naming its image and its Library words. PC2: the writer sees the outfit
// as its last picture and writes it in full instead of the photo's clothes (Describe & generate's clothing).
// PM1 (2026-12-14, the owner: "make the pose control be able to take more models … the favorites"): the swap is made by
// the picked model (`maker`, its fields `makerSpec` as the Studio read them: Describe & generate's makers); Seedream 5.5
// Edit (none picked) keeps exactly its fields; another model gets its own pictures field, the prompt, its size when it
// takes a "W*H" and its own rows as the bar set them (`params`: aspect ratio, resolution, quality …).
import { makerFields, makerForRun, type Maker } from "@/lib/describeGenerate/generators";
import { POSE_WRITER, SWAP_DEPTH, SWAP_MAX_TAKES, SWAP_MODEL, SWAP_NEON, SWAP_SAM, SWAP_SLUG, SWAP_VERSION } from "@/lib/characterSwap/definition";
import { lookOf } from "@/lib/characterSwap/look";
import { PREVIS_PROMPT, pcNoteOf, pcPromptFor, samFields, neonFields, readMatch, swapPromptFor } from "@/lib/characterSwap/templates";
import { readLook, swapPrompt } from "@/lib/reels/prompts";
import { descCheck } from "./reel";
import type { RunMachine } from "@/lib/workflows/worker";
import type { Recipe } from "./runtime";

/** what you change most */
export const SETTINGS = {
  neon: SWAP_NEON,
  /** PC1 (the owner 12-14: "the writer is Gemini 3.8"): Pose control's prompt writer */
  writer: POSE_WRITER,
  depthModel: SWAP_DEPTH,
  maskModel: SWAP_SAM,
  swapModel: SWAP_MODEL,
  maxTakes: SWAP_MAX_TAKES,
  swapFormat: "png",
  /** PC1 Skeleton: her dark area grown by this many px with a soft edge (Motion control's HW_GROW_PX, the owner's "~10 px") */
  skeletonGrow: 10,
} as const;

/** OM1 (2026-12-14): the Controls that run DWPose on the worker (the media node's `still`: driver.py, onnxruntime +
 *  OpenCV on the full picture). It outgrows the task's default small-1x (0.5 GB): every Skeleton step on it was killed
 *  for memory and sat out its 600 s claim before a retry ran on medium-1x in ≈ 5 s, so these runs ask for medium-1x
 *  from the start; the other Controls only wait on Atlas and keep the default. */
export const POSE_STILL_CONTROLS: readonly string[] = ["skeleton"];
export const poseMachineOf = (inputs: Readonly<Record<string, unknown>>): RunMachine | undefined =>
  POSE_STILL_CONTROLS.includes(readMatch(inputs.match)) ? "medium-1x" : undefined;

/** PC4 (the owner, 12-14: "previs needs to use lowest possible setting to save on cost right? 1k", then "1k"): Seedream
 *  5.5 Edit's 1K presets (its Atlas schema; $0.028 a picture against 2K's $0.043) */
export const PREVIS_SIZES = ["1024*1024", "1152*864", "864*1152", "1424*800", "800*1424", "1248*832", "832*1248", "1568*672"] as const;
/** the 1K preset nearest the swap's shape ("1776*2368" → "864*1152"; PM1: another model's "3:4" too); a size that does
 *  not read = square. Pure. */
export function previsSizeOf(size: unknown): string {
  const m = typeof size === "string" ? /^(\d+(?:\.\d+)?)\s*[*x×:]\s*(\d+(?:\.\d+)?)(?:@\w+)?$/.exec(size.trim()) : null;
  const want = m && +m[1] > 0 && +m[2] > 0 ? Math.log(+m[1] / +m[2]) : 0;
  const ratio = (s: string) => { const [w, h] = s.split("*").map(Number); return Math.log(w / h); };
  return PREVIS_SIZES.reduce((best, s) => (Math.abs(ratio(s) - want) < Math.abs(ratio(best) - want) ? s : best), PREVIS_SIZES[0] as string);
}
/** PC1 Previs: Seedream 5.5 Edit's call for the map — the picture alone, PREVIS_PROMPT, PNG; PC4: at 1K in the swap's
 *  shape (previsSizeOf). Pure. */
export const previsFields = (place: unknown, size: unknown, characterId: unknown): Record<string, unknown> => ({
  model: SETTINGS.swapModel,
  prompt: PREVIS_PROMPT,
  reference_images: [place],
  size: previsSizeOf(size),
  output_format: "png",
  characterId: characterId ?? null,
});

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
/** PM1: how many pictures a call makes — never a row a run sends (each try is its own call) */
const COUNT_FIELDS = new Set(["n", "num_images", "num_outputs", "batch_size", "number_of_images"]);
/** PM1: the picked model's call for one take: Seedream 5.5 Edit's fields exactly as before when it is the model; another
 *  model's pictures field (at most what it takes), the prompt, its "W*H" size when it takes one, its fixed fields
 *  (Describe & generate's table), then its own rows as the bar set them (never its pictures, never a count). Pure. */
export function swapCallFields(maker: Maker, r: { refs: readonly unknown[]; prompt: unknown; size: unknown; params: unknown; characterId: unknown }): Record<string, unknown> {
  if (maker.id === SETTINGS.swapModel) {
    return { model: SETTINGS.swapModel, ...seedreamParams(r.params), reference_images: r.refs, prompt: r.prompt, size: r.size, output_format: seedreamFormat(r.params), characterId: r.characterId ?? null };
  }
  const own = Object.fromEntries(Object.entries(seedreamParams(r.params)).filter(([k]) => k !== maker.images && k !== maker.lead && !COUNT_FIELDS.has(k)));
  const base = makerFields(maker, { refs: r.refs as readonly string[], prompt: r.prompt, size: maker.size === "wh" ? r.size : "", characterId: r.characterId });
  const { characterId, ...call } = base;
  return { ...call, ...own, characterId };
}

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
 *  the video swap (recipes/characterSwapVideo.ts, which keeps the reel's wording). PC1: `pc` = Pose control's words
 *  (pcPromptFor), with the outfit line when `outfitAt` names its image (its Library words `outfit`); NG1: `circle`
 *  false = her body picture has no white circle (absent = it has: a run from before NG1). Pure. */
export function promptOf(i: { match?: unknown; look?: unknown; paragraph?: unknown; prompt?: unknown; takes?: unknown; pc?: unknown; outfit?: unknown; outfitAt?: unknown; circle?: unknown }): Obj {
  const own = str(i.prompt).trim();
  const at = num(i.outfitAt);
  const outfit = at !== null && at >= 2 ? { words: str(i.outfit), n: Math.round(at) } : null;
  const templated = (m: unknown) => (i.pc === true ? pcPromptFor(readMatch(m), lookOf(i.look), str(i.paragraph), outfit, i.circle !== false) : swapPromptFor(readMatch(m), lookOf(i.look), str(i.paragraph)));
  return {
    prompt: own || (i.match === undefined || i.match === null || i.match === "" ? swapPrompt(readLook(i.look), str(i.paragraph)) : templated(i.match)),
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
  name: "Pose control",
  settings: SETTINGS,
  outline: { slug: SWAP_SLUG, version: SWAP_VERSION },
  finals: ["swaps"],
  machine: poseMachineOf,
  async run({ input, node, code, map, skip, outline }) {
    const has = (k: string) => outline.steps.some((s) => s.key === k);
    // version 1's outline has no mask / room step: it carries on as Pose match; PC1: an outline without a Control's
    // own step (made before version 3) carries on as Pose match too
    const hasRoom = has("room") && has("mask");
    const asked = hasRoom ? readMatch(input("match")) : "pose";
    const match = (asked === "skeleton" && !has("skeleton")) || (asked === "previs" && !has("previs")) ? "pose" : asked;
    const look = input("look") ?? null;
    const place = input("place");
    const bodyRefs = strs(input("bodyRefs"));
    const characterId = input("characterId") ?? null;
    const givenDepth = str(input("depth"));
    const givenParagraph = str(input("paragraph")).trim();
    const givenPrompt = str(input("prompt")).trim();
    const givenRefs = strs(input("refs"));
    // PC1: an outfit from her Library (Seedream's last picture, its Library words in the prompt) and the Note to the writer
    const outfitUrl = str(input("outfit"));
    const outfitWords = str(input("outfitWords"));
    const note = pcNoteOf(input("note"));
    /** the steps this run's Control does not use are skipped (once each, in the outline's order) */
    const skipAll = async (...keys: string[]) => {
      for (const k of keys) if (has(k)) await skip(k);
    };
    const mask = async (): Promise<string> => {
      const given = str(input("mask"));
      if (given) {
        await skip("mask");
        return given;
      }
      return str((await node("mask", { model: SETTINGS.maskModel, image: place, ...samFields(input("samPrompt")) })).url);
    };

    // image 1 for Seedream: the Control's map — the depth map (Pose), the room-only depth map (Body), PC1 her skeleton
    // over the room (Skeleton) or the grey clay render (Previs); a map given is reused as it is
    let depthUrl = "";
    let image1 = "";
    let maskUrl = "";
    if (match === "skeleton" || match === "previs") {
      if (match === "skeleton") {
        // PC4 (the owner: "blurred depthmap just as before + skeleton"): the depth map, SAM 3's mask, then her DWPose
        // skeleton drawn on the depth map; PC5 ("It's supposed to be just a depth map and blurred … remove the black
        // thing"): the still op blurs her area of the depth map itself (Room only's fill went near-black where the room
        // behind her is far), so the room step is skipped
        if (givenDepth) await skipAll("depth", "mask", "room", "skeleton");
        else {
          const depth = str((await node("depth", { model: SETTINGS.depthModel, image: place })).url);
          maskUrl = await mask();
          await skipAll("room");
          image1 = str((await node("skeleton", { op: "still", image: place, mask: maskUrl, base: depth, grow: SETTINGS.skeletonGrow })).url);
        }
        await skipAll("previs");
      } else {
        await skipAll("depth");
        await skipAll("mask", "room", "skeleton");
        if (givenDepth) await skip("previs");
        else image1 = str((await node("previs", previsFields(place, input("size"), characterId))).url);
      }
      if (givenDepth) image1 = givenDepth;
      if (!image1) throw new Error(match === "skeleton" ? "The skeleton was not made." : "The previs was not made.");
      depthUrl = image1;
    } else {
      depthUrl = givenDepth;
      if (givenDepth) await skip("depth");
      else depthUrl = str((await node("depth", { model: SETTINGS.depthModel, image: place })).url);
      image1 = depthUrl;
      if (hasRoom && match === "body") {
        // a room-only map stands only with the depth map it was made from
        const givenRoom = givenDepth ? str(input("room")) : "";
        if (givenRoom) {
          maskUrl = str(input("mask"));
          await skip("mask");
          await skip("room");
          image1 = givenRoom;
        } else {
          maskUrl = await mask();
          image1 = str((await node("room", { op: "room", depth: depthUrl, mask: maskUrl })).url);
        }
      } else if (hasRoom) await skipAll("mask", "room");
      await skipAll("skeleton", "previs");
    }

    let neonText = "";
    // Seedream's pictures: the Control's map, her face, bust and body, then the outfit (its number said in the prompt)
    const refs = givenRefs.length ? givenRefs : [image1, input("face"), ...bodyRefs, ...(outfitUrl ? [outfitUrl] : [])];
    const outfitAt = outfitUrl && !givenRefs.length ? refs.length : null;
    // PC2: the writer sees the outfit last and writes it in full (Describe & generate's clothing)
    if (givenParagraph || givenPrompt) await skip("describe");
    else neonText = str((await node("describe", neonFields(match, place, bodyRefs, { model: SETTINGS.writer, note, outfit: outfitAt ? { url: outfitUrl, n: outfitAt } : null }))).text);
    const para = await code("paragraph", paragraphOf, { text: neonText, given: givenParagraph, prompt: givenPrompt });
    const sp = await code("swapPrompt", promptOf, { match, look, paragraph: para.paragraph, prompt: givenPrompt, takes: input("takes"), pc: true, outfit: outfitWords, outfitAt, ...(input("circle") === false ? { circle: false } : {}) });

    // SS1: the pictures changed on a try go as they are, in their order
    // CS3: Seedream's other rows as the bar set them (its Atlas schema: output format, background …), under what the engine fills
    // PM1: the picked model (none = Seedream 5.5 Edit), its own fields
    const maker = makerForRun(input("maker") ?? SETTINGS.swapModel, input("makerSpec"));
    const swaps = await map<number>("swaps", sp.takes, () => swapCallFields(maker, { refs, prompt: sp.prompt, size: input("size"), params: input("params"), characterId }));
    const got = await code("swapCheck", swapCheck, { urls: swaps.url, errors: swaps.skippedErrors });
    return {
      swaps: got.urls ?? [], depth: depthUrl || null, mask: maskUrl || null, room: match === "body" && image1 !== depthUrl ? image1 : null,
      paragraph: para.paragraph ?? null, prompt: sp.prompt ?? null,
    };
  },
};

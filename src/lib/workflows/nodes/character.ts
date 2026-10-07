// Workflows node `character` (docs/WORKFLOWS.md §4 NN, 2026-10-07) — instant, free, reads only: 1–3 of the user's
// characters (+ the clip, the background, the labelled references, the texts) → the Wan job, through the SAME builder
// the MCP's generate_video / write_video_prompt use (buildWanJob, src/lib/mcp/wanJobBuild.ts — characterToWan on the
// character's ★ default face / body / expression sheet or the per-role picks, the outfit (absent = the character's
// default, null = none), the wardrobe background, readWanProps' references, the character's saved notes / extra when
// blank, readWanJob + checkJob). One build per person (buildWanJob takes one); the people are joined in order, the
// clip / background / references / texts are the first build's. Every problem the caller can fix comes back as one
// 400 in buildWanJob's words; a database failure is a 500.
//   → job (the WanJob), characterId (Subject 1's — the row's character), characterIds (every person's, R15),
//     refs (the pictures in @ order: token, role, subject, url, label), settings (Subject 1's saved video settings:
//     resolution / ratio / describe — the Studio's applyCharacter defaults), refAssets (Subject 1's picture ids per
//     role, { face, body, expressions }: a picked id as given, a picked URL → that picture's id when it is one of the
//     user's, else the character's ★ default's — startSwapJob's params.swap.refAssets, so a raw Image run's row keeps
//     what Reuse restores; RB2). The pictures themselves: job.characters[0].face.url / .body.url / .expressions.url /
//     .outfit.url — what the Image and Carousel built-ins read. `need` (RB2): the roles Subject 1 must have a picture
//     for — the Image built-in needs all three (the swap's rule), so a missing one is refused HERE, before the prompt
//     writer is paid, in the swap's words ("Ana has no body picture yet — …").
// With several people the targets are the analysis's to fill: the joined job is checked as compose() will see it
// once they are (a stand-in target per person, as startWanJob does for a hand-edited prompt) — so the 10-picture
// cap and the rest are judged now, not at the paid step.
// The character's own pictures as typed media ports (slice AD, Daniel 2026-10-08 — the node's ports are what it holds):
// `image1` = Subject 1's face, `image2` = body, `image3` = expressions (own-storage URLs, type image; null when the
// character has none of that role), the same under the role names `face` / `body` / `expressions` — a definition wires
// either into a model's picture slot. Only the character's OWN pictures: the outfit and the background are not character
// outputs (they are image inputs of their own — wardrobe pictures — wired straight into the model; Daniel). Future: a
// `voice` / `audio1` port when characters get a voice — not built.
// Asset-backed values may come as an id OR one of the user's own storage URLs (a preset resolved at run time): a
// person's refAssets (buildWanJob reads both), an outfitId / backgroundId (a URL → the wardrobe item with that URL,
// else — still one of the user's files — that picture as it is). assetIdByUrl / wardrobeIdByUrl: the same reads,
// exported.

import type { SupabaseClient } from "@supabase/supabase-js";
import { defaultAsset } from "@/lib/characters";
import { charactersDbError, getCharacterForUser, readUuid } from "@/lib/charactersServer";
import { buildWanJob, isUserFile, type WanJobInput } from "@/lib/mcp/wanJobBuild";
import { MAX_PEOPLE, checkJob, uploads } from "@/lib/wan/compose";
import { CLIP_MISSING, readWanJob } from "@/lib/wan/request";
import { WanJobError, hasPic, picUrl, type WanJob } from "@/lib/wan/types";
import type { NodeDef, NodeInput, NodeStartResult } from "@/lib/workflows/types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const F = (name: string, kind: NodeInput["kind"], label: string, description: string, more: Partial<NodeInput> = {}): NodeInput =>
  ({ name, label, description, kind, required: false, ...more });

/** one person of the step: a character of the user's, its outfit (absent = its default, null = none), its picks */
export type CharacterPick = { characterId: string; outfitId?: string | null; refAssets?: { face?: string; body?: string; expressions?: string } };

/** the step's `characters` → the picks, or the refusal (pure) */
export function readPicks(v: unknown, fallbackId?: string | null): { ok: true; picks: CharacterPick[] } | { ok: false; error: string } {
  const list = v === undefined || v === null ? (fallbackId ? [{ characterId: fallbackId }] : []) : v;
  if (!Array.isArray(list) || !list.length) return { ok: false, error: "Pick a character (the step's `characters`)." };
  if (list.length > MAX_PEOPLE) return { ok: false, error: `Wan replaces at most ${MAX_PEOPLE} people per video.` };
  const picks: CharacterPick[] = [];
  for (const [i, raw] of list.entries()) {
    const item = typeof raw === "string" ? { characterId: raw } : raw;
    if (!isObj(item) || typeof item.characterId !== "string" || !item.characterId.trim()) {
      return { ok: false, error: `characters[${i}] must be { characterId, outfitId?, refAssets? }.` };
    }
    const pick: CharacterPick = { characterId: item.characterId.trim() };
    if (item.outfitId !== undefined) {
      if (item.outfitId !== null && typeof item.outfitId !== "string") return { ok: false, error: `characters[${i}].outfitId must be an id or null.` };
      pick.outfitId = item.outfitId === "" ? null : (item.outfitId as string | null);
    }
    if (item.refAssets !== undefined && item.refAssets !== null) {
      if (!isObj(item.refAssets)) return { ok: false, error: `characters[${i}].refAssets must be { face?, body?, expressions? }.` };
      const r: CharacterPick["refAssets"] = {};
      for (const role of ["face", "body", "expressions"] as const) {
        const x = item.refAssets[role];
        if (typeof x === "string" && x.trim()) r[role] = x.trim();
      }
      pick.refAssets = r;
    }
    picks.push(pick);
  }
  return { ok: true, picks };
}

// ── an asset-backed value given as one of the user's URLs → its id ─────────────────────────────────────────────────
const isUrl = (v: unknown): v is string => typeof v === "string" && /^https?:\/\//i.test(v.trim());
async function firstId(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<string | null> {
  const { data, error } = await q;
  if (error || !Array.isArray(data)) return null;
  const row = data[0] as { id?: unknown } | undefined;
  return row && typeof row.id === "string" ? row.id : null;
}
/** One of the user's character pictures by its URL (of `role`, of `characterId` when given) → its id; null = none. */
export async function assetIdByUrl(admin: SupabaseClient, userId: string, url: string, role: string, characterId?: string | null): Promise<string | null> {
  let q = admin.from("character_assets").select("id").eq("user_id", userId).eq("role", role).eq("url", url.trim());
  if (characterId) q = q.eq("character_id", characterId);
  return firstId(q.limit(1));
}
/** One of the user's wardrobe items by its URL (of `kind`) → its id; null = none. */
export async function wardrobeIdByUrl(admin: SupabaseClient, userId: string, url: string, kind: "outfit" | "background" | "misc"): Promise<string | null> {
  return firstId(admin.from("wardrobe_items").select("id").eq("user_id", userId).eq("kind", kind).eq("url", url.trim()).limit(1));
}
/** an id stays; a URL → the user's wardrobe item with that URL (its id), else — one of the user's own files — the
 *  picture as it is (`{ url }`); anything else is handed on as it is (the builder answers it in its words) */
async function wardrobeValue(admin: SupabaseClient, userId: string, v: string, kind: "outfit" | "background"): Promise<{ id: string } | { url: string }> {
  if (!isUrl(v)) return { id: v };
  const id = await wardrobeIdByUrl(admin, userId, v, kind);
  if (id) return { id };
  return isUserFile(v.trim(), userId) ? { url: v.trim() } : { id: v };
}

const PICTURE_ROLES = ["face", "body", "expressions"] as const;
/** Subject 1's picture ids per role (startSwapJob's params.swap.refAssets): a picked id as given; a picked URL → the
 *  user's picture of that role with that URL (its id), none found → left out; no pick → the character's ★ default. */
async function pictureIds(admin: SupabaseClient, userId: string, characterId: string, pick: CharacterPick): Promise<Record<string, string>> {
  const character = characterId ? await getCharacterForUser(admin, userId, characterId) : null;
  const out: Record<string, string> = {};
  for (const role of PICTURE_ROLES) {
    const v = pick.refAssets?.[role];
    if (v) {
      const id = isUrl(v) ? await assetIdByUrl(admin, userId, v, role, characterId || null) : v;
      if (id) out[role] = id;
      continue;
    }
    const a = character ? defaultAsset(character, role) : null;
    if (a) out[role] = a.id;
  }
  return out;
}

/** Subject 1's saved video settings (the character row's `settings`: resolution, ratio, describe). */
async function savedSettings(admin: SupabaseClient, userId: string, characterId: string): Promise<Obj> {
  const cid = readUuid(characterId);
  if (!cid) return {};
  const { data, error } = await admin.from("characters").select("settings").eq("id", cid).eq("user_id", userId).maybeSingle();
  if (error) throw charactersDbError(error);
  const s = isObj(data) && isObj(data.settings) ? data.settings : {};
  const out: Obj = {};
  if (typeof s.resolution === "string") out.resolution = s.resolution;
  if (typeof s.ratio === "string") out.ratio = s.ratio;
  if (typeof s.describe === "boolean") out.describe = s.describe;
  return out;
}

export const characterNode: NodeDef = {
  kind: "character",
  title: "Characters",
  description: "Builds the video job from 1–3 of your characters: their pictures (or the versions you pick), outfits, the "
    + "background, labelled references and their saved notes — the same job the Studio and the agent build. Free; reads only.",
  paid: false,
  timeoutS: 30,
  maxTimeoutS: 120,
  retryable: true,
  inputs: [
    F("characters", "json", "People", "1–3 entries { characterId, outfitId? (an id or the picture's URL; absent = the character's default, null = none), refAssets? { face?, body?, expressions? } (ids or URLs) }; empty = the run's character.", {
      minItems: 1,
      maxItems: MAX_PEOPLE,
      widget: "character",
    }),
    F("clip", "upload", "Clip", "The clip whose person is replaced (one of your files).", { accept: "video", nullable: true, widget: "clip" }),
    F("backgroundId", "text", "Background", "A wardrobe background (its id, or the picture's URL); empty = the clip's background stays.", { nullable: true, widget: "background" }),
    F("props", "json", "References", "Labelled pictures [{ url, label }] Wan keeps as pictured (≤ 6).", { nullable: true, maxItems: 6, widget: "misc" }),
    F("notes", "textarea", "Notes", "What the analysis should make happen or keep; empty = the character's saved notes.", { nullable: true, maxLength: 10_000, widget: "notes" }),
    F("extra", "textarea", "Extra instruction", "Appended to the prompt as written; empty = the character's saved one.", { nullable: true, maxLength: 10_000, widget: "extra" }),
    F("describe", "boolean", "Describe the clip", "Add the clip's description to the prompt; empty = the character's saved setting.", { nullable: true, widget: "checkbox" }),
    F("need", "json", "Pictures needed", "The roles Subject 1 must have a picture for (face · body · expressions); a missing one is refused before anything is spent.", { nullable: true, maxItems: 3, advanced: true }),
  ],
  outputs: [
    { key: "job", type: "job", description: "the video job (every file one of yours)" },
    { key: "characterId", type: "text", description: "Subject 1's character" },
    { key: "characterIds", type: "json", description: "every person's character, in order" },
    { key: "refs", type: "json", description: "the pictures in @ order: token, role, subject, url, label" },
    { key: "settings", type: "json", description: "Subject 1's saved video settings" },
    { key: "refAssets", type: "json", description: "Subject 1's picture ids per role { face, body, expressions } (picked, else the ★ default)" },
    // the character's own pictures as media ports (slice AD): image1–3 in role order + the role names; null = none
    // (a future `voice` / `audio1` port goes here when characters get a voice)
    { key: "image1", type: "image", description: "Subject 1's face picture (the version picked, else the ★ default)" },
    { key: "image2", type: "image", description: "Subject 1's body picture" },
    { key: "image3", type: "image", description: "Subject 1's expression sheet" },
    { key: "face", type: "image", description: "= image1: Subject 1's face picture" },
    { key: "body", type: "image", description: "= image2: Subject 1's body picture" },
    { key: "expressions", type: "image", description: "= image3: Subject 1's expression sheet" },
  ],
  estimate: () => ({ usd: 0, estimated: false, text: "free", paidBy: "none" }),
  start: async (ctx, w): Promise<NodeStartResult> => {
    const picks = readPicks(w.characters, ctx.characterId ?? null);
    if (!picks.ok) return { ok: false, status: 400, error: picks.error };
    const clip = typeof w.clip === "string" ? w.clip.trim() : "";
    const text = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
    try {
      const builds = [];
      const outfitUrls = new Map<number, string>(); // a person's outfit given as a picture of the user's, not an item
      let backgroundUrl: string | null = null;
      let backgroundId: string | null = null;
      if (typeof w.backgroundId === "string" && w.backgroundId) {
        const b = await wardrobeValue(ctx.admin, ctx.userId, w.backgroundId, "background");
        if ("url" in b) backgroundUrl = b.url;
        else backgroundId = b.id;
      }
      for (const [i, p] of picks.picks.entries()) {
        let outfit = p.outfitId;
        if (typeof outfit === "string" && outfit) {
          const o = await wardrobeValue(ctx.admin, ctx.userId, outfit, "outfit");
          if ("url" in o) {
            outfitUrls.set(i, o.url);
            outfit = null; // built without one, the picture set on the person below
          } else outfit = o.id;
        }
        const input: WanJobInput = {
          clip_url: clip,
          character_id: p.characterId,
          ...(outfit !== undefined ? { outfit_id: outfit } : {}),
          ...(p.refAssets ? { ref_assets: p.refAssets } : {}),
          // the job's own parts ride on Subject 1's build
          ...(i === 0 && backgroundId ? { background_id: backgroundId } : {}),
          ...(i === 0 && Array.isArray(w.props) ? { misc: w.props as WanJobInput["misc"] } : {}),
          ...(i === 0 && text(w.notes) !== undefined ? { notes: text(w.notes) } : {}),
          ...(i === 0 && text(w.extra) !== undefined ? { extra: text(w.extra) } : {}),
        };
        builds.push(await buildWanJob(ctx.admin, ctx.userId, input));
      }
      // a step without a clip builds the people alone (the clip may come in later — the analysis's `video`)
      const blockers = [...new Set(builds.flatMap((b) => b.blockers).filter((b) => clip || b !== CLIP_MISSING))];
      if (blockers.length) return { ok: false, status: 400, error: blockers.join(" ") };
      const first = builds[0].job;
      const joined: WanJob = {
        ...first,
        characters: builds.flatMap((b, i) => b.job.characters.slice(0, 1).map((c) => (outfitUrls.has(i) ? { ...c, outfit: { url: outfitUrls.get(i)! } } : c))),
        ...(backgroundUrl ? { background: { url: backgroundUrl } } : {}),
        ...(typeof w.describe === "boolean" ? { describe: w.describe } : {}),
      };
      const read = readWanJob(joined);
      if (!read.ok) return { ok: false, status: 400, error: read.error };
      const job = read.job;
      // the pictures the next steps need (the Image built-in: all three — the swap's rule, in its words)
      const need = Array.isArray(w.need) ? w.need.filter((r): r is "face" | "body" | "expressions" => r === "face" || r === "body" || r === "expressions") : [];
      const subject1 = job.characters[0];
      const lacking = need.find((role) => !subject1 || !hasPic(subject1[role]));
      if (lacking) {
        const words = need.join(", ").replace(/, ([^,]*)$/, " and $1");
        return { ok: false, status: 400, error: `${subject1?.name || "The character"} has no ${lacking} picture yet — this needs the ${words} pictures.` };
      }
      try {
        // what compose() will judge once the targets are in (a stand-in for anyone without one): the 10-picture cap …
        checkJob({ ...job, characters: job.characters.map((c) => (c.target ? c : { ...c, target: `the ${c.gender} in @Video1` })) });
      } catch (e) {
        if (e instanceof WanJobError) return { ok: false, status: 400, error: e.message };
        throw e;
      }
      const characterIds = builds.map((b) => b.characterId || null);
      const refs = uploads(job).map((u) => ({
        token: u.token,
        role: u.role,
        subject: u.char === null ? null : u.char + 1,
        url: u.url,
        ...(u.label ? { label: u.label } : {}),
      }));
      const settings = await savedSettings(ctx.admin, ctx.userId, builds[0].characterId);
      const refAssets = await pictureIds(ctx.admin, ctx.userId, builds[0].characterId, picks.picks[0]);
      // the character's own pictures, in role order (the job's — the versions picked, else the ★ defaults)
      const pic = (role: (typeof PICTURE_ROLES)[number]): string | null => (subject1 && hasPic(subject1[role]) ? picUrl(subject1[role]) || null : null);
      const [face, body, expressions] = PICTURE_ROLES.map(pic);
      return {
        ok: true,
        outputs: {
          job, characterId: builds[0].characterId, characterIds, refs, settings, refAssets,
          image1: face, image2: body, image3: expressions, face, body, expressions,
        },
      };
    } catch (e) {
      // a database failure (CharactersDbError / WardrobeDbError: their words name the migration)
      return { ok: false, status: 500, error: e instanceof Error ? e.message : String(e), transient: true };
    }
  },
};

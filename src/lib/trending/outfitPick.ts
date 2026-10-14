// The outfit pick (slice H2, 2026-10-14 — design/handoff-trending-2026-10-14/CHANGES.md §4 "Outfit · Auto",
// reference-data/outfit-pick.json; docs/TRENDING_HUB_PLAN.md "Decisions": the one call that runs without Queue, named,
// "under $0.01"; Fable's call 2: a failed pick → "Couldn't pick an outfit."). SERVER-ONLY.
// POST /api/trending/outfit-pick { reel_id, character_id, again?, exclude? } →
//   { pick_id, outfit_id, outfit: { id, name, url }, reason, frames, cost_usd, reused? } | { pick_id, outfit_id: null, reason }
// The work, in order:
//   1. the budget: the in-app agent's daily cap (profiles.agent_daily_cap_usd, $2 by default) covers these calls too —
//      today's Σ agent_messages.cost_usd + Σ outfit_picks.cost_usd must be under it (the agent loop is not touched; Fable's
//      call on point 10 of the migration hand-off). Over it → PickRefusal 429 with the cap's words (cost.ts capWords).
//   2. a pick already made for this reel + character (no Try again): answered from outfit_picks, no call, no cost — the
//      sheet opening twice, the arrows coming back, a reload never pay twice.
//   3. our copy of the reel (copy.ts copyMany: the store's shared copy when it landed — instant — else the per-user copy
//      the copy route makes), its length (the feed's, the copy's, else ffmpeg's Duration line — sight.ts videoSeconds).
//   4. 6 frames at even spacing (attachments.ts frameTimes, sight.ts frameAt — THE ffmpeg path for stills), each ≤ 480 px
//      as a small JPEG next to the copy on R2 (`<copy key>.pick-<i>.jpg`; a HEAD finds them on Try again — made once).
//   5. the character's wardrobe: the outfits filed under a folder named like the character (any level, case-insensitive),
//      else the whole outfit library — `exclude` taken out (Try again: every outfit already offered for this reel +
//      character, read from outfit_picks; when none is left the round starts over). The first 24 go as pictures (the
//      Library's 400 px variant), the rest by name.
//   6. Claude Haiku 5.5 (agent/model.ts — the agent's model, pinned there) answers strict JSON { outfit_id, reason }: the
//      id constrained to the wardrobe's ids (structured outputs, an enum), thinking off, effort low, 300 tokens.
//   7. the row in outfit_picks (frames, excluded, the usage, cost_usd = cost.ts's Haiku table) — a failed call writes no
//      row and answers "Couldn't pick an outfit.".

import Anthropic from "@anthropic-ai/sdk";
import { HeadObjectCommand } from "@aws-sdk/client-s3";
import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AGENT_MODEL, agentClient } from "@/lib/agent/provider";
import { capWords, underCap, usageCostUsd, usageRecord, type UsageLike } from "@/lib/agent/cost";
import { agentCap, agentSpentToday } from "@/lib/agent/store";
import { frameAt, videoSeconds } from "@/lib/agent/sight";
import { frameTimes, ownKey } from "@/lib/agent/attachments";
import { R2_BUCKET, putBytesToR2, r2Client } from "@/lib/r2";
import { thumbUrl } from "@/lib/thumb";
import { listWardrobeForUser } from "@/lib/wardrobeServer";
import type { WardrobeItem } from "@/lib/wardrobe";
import { copyMany } from "@/lib/trending/copy";
import { getSource } from "@/lib/trending/source";
import { CS_COPY } from "@/components/trending/copy/copyModel";

/** the instruction (reference-data/outfit-pick.json, verbatim) */
export const PICK_INSTRUCTION = "Pick one outfit from the wardrobe that fits the setting of the reel. Say why in one line, naming the setting first.";
export const PICK_FRAMES = 6;
/** the wardrobe pictures sent at most (the rest by name — brief §2) */
export const PICK_MAX_PICTURES = 24;
export const PICK_MAX_TOKENS = 300;
/** a frame's long edge on R2 (the sheet draws them 20 × 36; Haiku reads them at this size) */
const FRAME_EDGE_PX = 480;
/** a pick older than this is not reused on open (the wardrobe may have changed) */
const REUSE_MS = 7 * 24 * 3600_000;

export class PickRefusal extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export type PickAnswer =
  | { pick_id: string; outfit_id: string; outfit: { id: string; name: string; url: string }; reason: string; frames: string[]; cost_usd: number; reused?: boolean }
  | { pick_id: string | null; outfit_id: null; reason: string; frames?: string[] };

const utcDayStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();

/** Σ outfit_picks.cost_usd of this user since 00:00 UTC (the cap's second half) */
export async function picksSpentToday(admin: SupabaseClient, userId: string, now = new Date()): Promise<number> {
  const { data, error } = await admin.from("outfit_picks").select("cost_usd").eq("user_id", userId).gte("created_at", utcDayStart(now)).gt("cost_usd", 0).limit(5000);
  if (error) throw new Error(`the outfit picks' spend could not be read (${error.message})`);
  return ((data ?? []) as { cost_usd: unknown }[]).reduce((s, r) => s + (Number(r.cost_usd) || 0), 0);
}

const nameOf = (w: Pick<WardrobeItem, "name" | "id">) => (w.name ?? "").trim() || "Outfit";
const low = (s: string) => s.trim().toLowerCase();

/** the character's outfits: a folder segment named like the character (or its first name — "Elena/Valentine" → "elena"),
 *  else the whole outfit library (pure) */
export function wardrobeOf(all: readonly WardrobeItem[], characterName: string): WardrobeItem[] {
  const outfits = all.filter((w) => w.kind === "outfit");
  const names = new Set([low(characterName), low(characterName.split(/[/·,]/)[0] ?? "")].filter(Boolean));
  const mine = outfits.filter((w) => w.folder.split("/").some((seg) => names.has(low(seg))));
  return mine.length ? mine : outfits;
}

/** what is offered this time: the wardrobe less `exclude`; nothing left → the whole wardrobe again (start over) */
export function candidatesOf(wardrobe: readonly WardrobeItem[], exclude: readonly string[]): { list: WardrobeItem[]; startedOver: boolean } {
  const ex = new Set(exclude.map((x) => x.toLowerCase()));
  const left = wardrobe.filter((w) => !ex.has(w.id.toLowerCase()));
  return left.length ? { list: left, startedOver: false } : { list: [...wardrobe], startedOver: ex.size > 0 };
}

/** the reason as the sheet shows it: one line, ≤ 200 characters, ending in a full stop */
export function cleanReason(s: string): string {
  const one = s.replace(/\s+/g, " ").trim().slice(0, 200);
  return one && !/[.!?]$/.test(one) ? `${one}.` : one;
}

async function exists(key: string): Promise<boolean> {
  try {
    await r2Client().send(new HeadObjectCommand({ Bucket: R2_BUCKET(), Key: key }), { abortSignal: AbortSignal.timeout(8_000) });
    return true;
  } catch {
    return false;
  }
}

/** the 6 frames of our copy as small JPEGs on R2 (made once, then found by a HEAD) */
async function framesOf(copyUrl: string, seconds: number): Promise<string[]> {
  const key = ownKey(copyUrl);
  if (!key) throw new Error("the copy is not on our storage");
  const base = copyUrl.slice(0, copyUrl.length - key.length);
  const keys = Array.from({ length: PICK_FRAMES }, (_, i) => `${key}.pick-${i}.jpg`);
  const have = await Promise.all(keys.map(exists));
  if (have.every(Boolean)) return keys.map((k) => `${base}${k}`);
  const duration = seconds > 0 ? seconds : await videoSeconds(copyUrl);
  if (!(duration > 0)) throw new Error("the reel's length is unknown");
  const times = frameTimes(duration, PICK_FRAMES);
  const out: string[] = [];
  for (let i = 0; i < times.length; i += 3) {
    const got = await Promise.all(
      times.slice(i, i + 3).map(async (t, j) => {
        const k = i + j;
        if (have[k]) return `${base}${keys[k]}`;
        const still = await frameAt(copyUrl, t);
        if (!still) return null;
        const small = await sharp(still).resize({ width: FRAME_EDGE_PX, height: FRAME_EDGE_PX, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 78 }).toBuffer();
        return (await putBytesToR2(keys[k]!, small, "image/jpeg")).url;
      }),
    );
    for (const g of got) if (g) out.push(g);
  }
  if (out.length < 3) throw new Error("no frames could be taken from the reel");
  return out;
}

type PickRow = { id: string; outfit_id: string | null; reason: string; frames: unknown; excluded: string[] | null; created_at: string };

export async function pickOutfit(admin: SupabaseClient, userId: string, args: { reelId: string; characterId: string; again?: boolean; exclude?: string[] }): Promise<PickAnswer> {
  const fail = (frames?: string[]): PickAnswer => ({ pick_id: null, outfit_id: null, reason: CS_COPY.couldntPick, ...(frames ? { frames } : {}) });

  // the character, the earlier picks, the wardrobe (reads)
  const { data: ch, error: chErr } = await admin.from("characters").select("id, name").eq("id", args.characterId).eq("user_id", userId).maybeSingle();
  if (chErr) throw new Error(chErr.message);
  if (!ch) throw new PickRefusal(404, "No character with that id in your account.");
  const { data: earlierRaw, error: eErr } = await admin
    .from("outfit_picks")
    .select("id, outfit_id, reason, frames, excluded, created_at")
    .eq("user_id", userId)
    .eq("item_id", args.reelId)
    .eq("character_id", args.characterId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (eErr) throw new Error(eErr.message);
  const earlier = (earlierRaw ?? []) as PickRow[];
  const wardrobe = wardrobeOf(await listWardrobeForUser(admin, userId, "outfit"), String((ch as { name?: unknown }).name ?? ""));
  if (!wardrobe.length) return fail();
  const byId = new Map(wardrobe.map((w) => [w.id.toLowerCase(), w]));
  const framesFrom = (r: PickRow) => (Array.isArray(r.frames) ? r.frames.filter((f): f is string => typeof f === "string") : []);

  // 2. reuse the newest pick on open
  if (!args.again && !args.exclude) {
    const last = earlier.find((r) => r.outfit_id && byId.has(r.outfit_id.toLowerCase()) && Date.now() - Date.parse(r.created_at) < REUSE_MS);
    if (last) {
      const w = byId.get(last.outfit_id!.toLowerCase())!;
      return { pick_id: last.id, outfit_id: w.id, outfit: { id: w.id, name: nameOf(w), url: w.url }, reason: last.reason, frames: framesFrom(last), cost_usd: 0, reused: true };
    }
  }

  // 1. the budget (only a call that will be made is checked)
  const [{ capUsd, active }, agentUsd, picksUsd] = await Promise.all([agentCap(admin, userId), agentSpentToday(admin, userId), picksSpentToday(admin, userId)]);
  if (!active) throw new PickRefusal(403, "This account is not active.");
  if (!underCap(agentUsd + picksUsd, capUsd)) throw new PickRefusal(429, capWords(capUsd));

  // 3. our copy of the reel
  const source = getSource(userId);
  const item = await source.get(args.reelId);
  const media = item?.media[0];
  if (!item || !media || media.kind !== "video" || item.type !== "reel") throw new PickRefusal(404, "This reel is gone from the feed (or it is not a reel).");
  const [file] = await copyMany(userId, [{ item, which: [0] }]);
  if (!file?.url) throw new Error("the reel was not copied");

  // 4. the frames
  let frames: string[];
  try {
    frames = await framesOf(file.url, media.duration_seconds ?? file.seconds ?? 0);
  } catch (e) {
    console.error(`outfit pick ${args.reelId}: ${e instanceof Error ? e.message : String(e)}`);
    return fail();
  }

  // 5. what is offered (Try again: every outfit offered before; an explicit [] = start over)
  const offered = args.again ? earlier.map((r) => r.outfit_id).filter((x): x is string => !!x) : [];
  const exclude = args.exclude && args.exclude.length === 0 && args.again ? [] : [...new Set([...offered, ...(args.exclude ?? [])])];
  const { list } = candidatesOf(wardrobe, exclude);

  // 6. Haiku
  const content: Anthropic.ContentBlockParam[] = [{ type: "text", text: `Six frames of a reel, in order (${item.author_handle}):` }];
  for (const f of frames) content.push({ type: "image", source: { type: "url", url: f } });
  content.push({ type: "text", text: "The wardrobe — each outfit's id and name, then its picture:" });
  const pictured = list.slice(0, PICK_MAX_PICTURES);
  for (const w of pictured) {
    content.push({ type: "text", text: `${w.id} · ${nameOf(w)}` });
    content.push({ type: "image", source: { type: "url", url: thumbUrl(w.url, 400) } });
  }
  if (list.length > pictured.length) content.push({ type: "text", text: `More outfits (by name):\n${list.slice(PICK_MAX_PICTURES).map((w) => `${w.id} · ${nameOf(w)}`).join("\n")}` });
  content.push({
    type: "text",
    text: `${PICK_INSTRUCTION} Answer with outfit_id = one of the ids above, and reason = that one line: the setting, a colon, then why — e.g. "Sunny park path, an easy walk: a white tee and denim shorts keep it casual."`,
  });
  type Answer = { outfit_id?: unknown; reason?: unknown };
  let answer = null as Answer | null;
  let usage: UsageLike | null = null;
  try {
    const res = await agentClient().messages.create({
      model: AGENT_MODEL,
      max_tokens: PICK_MAX_TOKENS,
      thinking: { type: "disabled" },
      output_config: {
        effort: "low",
        format: {
          type: "json_schema",
          schema: {
            type: "object",
            properties: { outfit_id: { type: "string", enum: list.map((w) => w.id) }, reason: { type: "string" } },
            required: ["outfit_id", "reason"],
            additionalProperties: false,
          },
        },
      },
      messages: [{ role: "user", content }],
    });
    usage = res.usage as unknown as UsageLike;
    const text = res.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text ?? "";
    if (res.stop_reason !== "refusal") answer = JSON.parse(text) as Answer;
  } catch (e) {
    if (e instanceof Anthropic.APIError) console.error(`outfit pick ${args.reelId}: the model call failed (${e.status ?? "?"}): ${e.message}`);
    else console.error(`outfit pick ${args.reelId}: ${e instanceof Error ? e.message : String(e)}`);
  }
  const costUsd = usageCostUsd(usage);
  const picked = typeof answer?.outfit_id === "string" ? byId.get(answer.outfit_id.toLowerCase()) : undefined;
  const reason = cleanReason(typeof answer?.reason === "string" ? answer.reason : "");

  // 7. the row (a call that was made is always recorded — its cost counts against the cap)
  if (!usage) return fail(frames);
  const { data: row, error: insErr } = await admin
    .from("outfit_picks")
    .insert({
      user_id: userId,
      item_id: args.reelId,
      character_id: args.characterId,
      outfit_id: picked?.id ?? null,
      reason: picked ? reason : CS_COPY.couldntPick,
      frames,
      excluded: exclude,
      model: AGENT_MODEL,
      usage: usageRecord(usage) ?? {},
      cost_usd: costUsd,
    })
    .select("id")
    .single();
  if (insErr) console.error(`outfit pick ${args.reelId}: the row was not written: ${insErr.message}`);
  const pickId = (row as { id?: string } | null)?.id ?? null;
  if (!picked || !reason) return { pick_id: pickId, outfit_id: null, reason: CS_COPY.couldntPick, frames };
  return { pick_id: pickId ?? "", outfit_id: picked.id, outfit: { id: picked.id, name: nameOf(picked), url: picked.url }, reason, frames, cost_usd: costUsd };
}

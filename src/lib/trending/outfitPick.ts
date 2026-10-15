// The outfit pick (slice H2, 2026-10-14 — design/handoff-trending-2026-10-14/CHANGES.md §4 "Outfit · Auto",
// reference-data/outfit-pick.json; docs/TRENDING_HUB_PLAN.md "Decisions": the one call that runs without Queue, named,
// "under $0.01"; Fable's call 2: a failed pick shows its words + Try again — H4: the words say why). SERVER-ONLY.
// POST /api/trending/outfit-pick { reel_id, character_id, again?, exclude? } →
//   { pick_id, outfit_id, outfit: { id, name, url }, reason, frames, cost_usd, reused? } | { pick_id, outfit_id: null, reason }
// The work, in order:
//   1. the budget: the daily cap (profiles.agent_daily_cap_usd, $2 by default — the column kept its name when the in-app
//      agent was retired, R1 2026-10-15; it caps the picks alone since) — today's Σ outfit_picks.cost_usd must be under it.
//      Over it → PickRefusal 429 with the cap's words (haiku/cost.ts capWords).
//   2. a pick already made for this reel + character (no Try again): answered from outfit_picks, no call, no cost — the
//      sheet opening twice, the arrows coming back, a reload never pay twice.
//   3. our copy of the reel (copy.ts copyMany: the store's shared copy when it landed — instant — else the per-user copy
//      the copy route makes), its length (the feed's, the copy's, else ffmpeg's Duration line — haiku/sight.ts videoSeconds).
//   4. 6 frames at even spacing (haiku/sight.ts frameTimes + frameAt — THE ffmpeg path for stills), each ≤ 480 px
//      as a small JPEG next to the copy on R2 (`<copy key>.pick-<i>.jpg`; a HEAD finds them on Try again — made once).
//   5. the character's wardrobe: the outfits filed under a folder named like the character (any level, case-insensitive),
//      else the whole outfit library — `exclude` taken out (Try again: every outfit already offered for this reel +
//      character, read from outfit_picks; when none is left the round starts over). NO wardrobe pictures (H4 addendum,
//      Daniel: "we obviously can't feed the images … work with descriptions"): every candidate as `id · description`
//      (wardrobe_items.description — derived from its labels, else Haiku's line; none yet → the line its labels give,
//      else its name, and describeLater queues the describe after the answer). At most 600 offered (PICK_MAX_NAMES —
//      the first of the wardrobe's order: the character's folder when it has one).
//   6. Claude Haiku 5.5 (haiku/model.ts — pinned there) answers strict JSON { outfit_id, reason }:
//      structured outputs with a PLAIN STRING id (slice H4: an enum of every id made a 281-outfit wardrobe's schema "too
//      complex for compilation" → 400 → every pick failed); the id is checked in code (case-insensitive) and an id not in
//      the list gets ONE correction turn (PICK_CORRECTION), then the pick fails. Thinking off, effort low, 300 tokens.
//   7. the row in outfit_picks (frames, excluded, the usage, cost_usd = haiku/cost.ts's table). EVERY failure writes a
//      row too (H4): outfit_id null, reason = the cause in the user's words (CS_COPY: pickNone · pickFailed · pickFrames ·
//      pickNoOutfits, or the copy's own words "@handle: fetch failed"), the usage of any call made (else {} and $0), one
//      console.error line with the stage (copy · frames · wardrobe · model · none); the answer is { pick_id, outfit_id:
//      null, reason } (200).

import Anthropic from "@anthropic-ai/sdk";
import { HeadObjectCommand } from "@aws-sdk/client-s3";
import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";
import { HAIKU_MODEL, haikuClient } from "@/lib/haiku/client";
import { capWords, underCap, usageCostUsd, usageRecord, type UsageLike } from "@/lib/haiku/cost";
import { frameAt, frameTimes, ownKey, videoSeconds } from "@/lib/haiku/sight";
import { R2_BUCKET, putBytesToR2, r2Client } from "@/lib/r2";
import { listWardrobeForUser } from "@/lib/wardrobeServer";
import { displayNameOf, pickLineOf } from "@/lib/wardrobeDescribe";
import { describeLater } from "@/lib/wardrobeDescribeServer";
import type { WardrobeItem } from "@/lib/wardrobe";
import { copyMany } from "@/lib/trending/copy";
import { getSource } from "@/lib/trending/source";
import { CS_COPY } from "@/components/trending/copy/copyModel";

/** the instruction (reference-data/outfit-pick.json, verbatim) */
export const PICK_INSTRUCTION = "Pick one outfit from the wardrobe that fits the setting of the reel. Say why in one line of at most 25 words, naming the setting first.";
export const PICK_FRAMES = 6;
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

/** the picks' daily cap: profiles.agent_daily_cap_usd (default 2.00 — the column kept the agent's name, R1 2026-10-15)
 *  + whether the account is active */
export const DEFAULT_PICKS_CAP_USD = 2;
export async function picksCap(admin: SupabaseClient, userId: string): Promise<{ capUsd: number; active: boolean }> {
  const { data, error } = await admin.from("profiles").select("agent_daily_cap_usd, is_active").eq("id", userId).maybeSingle();
  if (error) throw new Error(`the outfit picks' budget could not be read (${error.message})`);
  const r = data as { agent_daily_cap_usd?: unknown; is_active?: unknown } | null;
  const cap = Number(r?.agent_daily_cap_usd);
  return { capUsd: Number.isFinite(cap) && cap >= 0 ? cap : DEFAULT_PICKS_CAP_USD, active: r?.is_active !== false };
}

/** Σ outfit_picks.cost_usd of this user since 00:00 UTC (the cap's sum) */
export async function picksSpentToday(admin: SupabaseClient, userId: string, now = new Date()): Promise<number> {
  const { data, error } = await admin.from("outfit_picks").select("cost_usd").eq("user_id", userId).gte("created_at", utcDayStart(now)).gt("cost_usd", 0).limit(5000);
  if (error) throw new Error(`the outfit picks' spend could not be read (${error.message})`);
  return ((data ?? []) as { cost_usd: unknown }[]).reduce((s, r) => s + (Number(r.cost_usd) || 0), 0);
}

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
  const flat = s.replace(/\s+/g, " ").trim();
  if (flat.length <= 200) return flat && !/[.!?]$/.test(flat) ? `${flat}.` : flat;
  // over the cap (Fable, H4 review: the model wrote a paragraph — "…in ." / "comfortabl." on production): cut at the
  // last sentence end inside the cap, else the last word, and say it was cut
  const head = flat.slice(0, 200);
  const sentence = Math.max(head.lastIndexOf(". "), head.lastIndexOf("! "), head.lastIndexOf("? "));
  if (sentence > 80) return head.slice(0, sentence + 1);
  const word = head.lastIndexOf(" ");
  return `${head.slice(0, word > 80 ? word : 199).replace(/[,;:—-]$/, "")}…`;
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

// ── the Haiku request (pure — slice H4: no enum; the golden builds it for a 300-outfit wardrobe) ──────────────────────
/** the answer's shape (structured outputs): a plain string id — an enum of every id made a big wardrobe's schema "too
 *  complex for compilation" (281 outfits → 400, H4); the id is checked in code (pickedOf) */
export const PICK_SCHEMA = {
  type: "object",
  properties: { outfit_id: { type: "string" }, reason: { type: "string" } },
  required: ["outfit_id", "reason"],
  additionalProperties: false,
} as const;
/** the outfits offered at most (one `id · description` line each, ≈ 35 tokens — 600 ≈ 21 K tokens ≈ $0.002) */
export const PICK_MAX_NAMES = 600;
/** the one correction turn after an id that is not in the list (H4) */
export const PICK_CORRECTION = "That id is not in the wardrobe — answer with one of the ids listed.";

/** what is offered: the candidates in the wardrobe's order (the character's folder when it has one), the first 600 */
export const offeredOf = <T,>(list: readonly T[]): T[] => list.slice(0, PICK_MAX_NAMES);

/** the user turn: the 6 frames (the only pictures), the wardrobe as `id · description` lines, the instruction */
export function pickContentOf(frames: readonly string[], handle: string, list: readonly WardrobeItem[]): Anthropic.ContentBlockParam[] {
  const content: Anthropic.ContentBlockParam[] = [{ type: "text", text: `Six frames of a reel, in order (${handle}):` }];
  for (const f of frames) content.push({ type: "image", source: { type: "url", url: f } });
  content.push({ type: "text", text: `The wardrobe — one outfit a line, its id · what it is:\n${list.map((w) => `${w.id} · ${pickLineOf(w)}`).join("\n")}` });
  content.push({
    type: "text",
    text: `${PICK_INSTRUCTION} Answer with outfit_id = one of the ids above, and reason = that one line: the setting, a colon, then why — e.g. "Sunny park path, an easy walk: a white tee and denim shorts keep it casual."`,
  });
  return content;
}

/** the request: Haiku, thinking off, effort low, 300 tokens, the plain-string schema */
export function pickRequestOf(messages: Anthropic.MessageParam[]): Anthropic.MessageCreateParamsNonStreaming {
  return {
    model: HAIKU_MODEL,
    max_tokens: PICK_MAX_TOKENS,
    thinking: { type: "disabled" },
    output_config: { effort: "low", format: { type: "json_schema", schema: PICK_SCHEMA as unknown as Record<string, unknown> } },
    messages,
  } as Anthropic.MessageCreateParamsNonStreaming;
}

/** the answer's id against the candidates (case-insensitive, trimmed) — undefined = not one of them */
export function pickedOf<T extends { id: string }>(answer: unknown, list: readonly T[]): T | undefined {
  const id = typeof (answer as { outfit_id?: unknown } | null)?.outfit_id === "string" ? low((answer as { outfit_id: string }).outfit_id) : "";
  return id ? list.find((w) => w.id.toLowerCase() === id) : undefined;
}

/** two calls' usage as one record: the counts summed, each call kept as an iteration (cost.ts prices each on its own tier) */
export function usageOfCalls(calls: readonly UsageLike[]): UsageLike | null {
  if (!calls.length) return null;
  if (calls.length === 1) return calls[0]!;
  const sum = (k: "input_tokens" | "output_tokens" | "cache_read_input_tokens" | "cache_creation_input_tokens") => calls.reduce((s, u) => s + (Number(u[k]) || 0), 0);
  return {
    input_tokens: sum("input_tokens"),
    output_tokens: sum("output_tokens"),
    cache_read_input_tokens: sum("cache_read_input_tokens"),
    cache_creation_input_tokens: sum("cache_creation_input_tokens"),
    iterations: calls.map((u) => ({ ...u, type: "message" })),
  };
}

/** what a pick call answers — `create` is the client's messages.create (the golden passes a stand-in) */
export type PickCreate = (params: Anthropic.MessageCreateParamsNonStreaming) => Promise<Pick<Anthropic.Message, "content" | "usage" | "stop_reason">>;
export type PickAsk =
  | { cause: "picked"; outfit: WardrobeItem; reason: string; usage: UsageLike; calls: number }
  /** the model answered, but no id of the list (twice) / a refusal / no reason */
  | { cause: "none"; usage: UsageLike | null; calls: number; detail: string }
  /** the API call failed (status in the log) */
  | { cause: "model"; usage: UsageLike | null; calls: number; detail: string; status: number | string };

/** Ask Haiku; an id not in the list → ONE retry with the correction turn, then "none". An API error → "model". */
export async function askForPick(create: PickCreate, content: Anthropic.ContentBlockParam[], list: readonly WardrobeItem[]): Promise<PickAsk> {
  const usages: UsageLike[] = [];
  const messages: Anthropic.MessageParam[] = [{ role: "user", content }];
  let detail = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Awaited<ReturnType<PickCreate>>;
    try {
      res = await create(pickRequestOf(messages));
    } catch (e) {
      // the SDK's APIError carries the HTTP status (read by shape: the SDK can load twice — ESM + CJS — under tsx)
      const st = (e as { status?: unknown } | null)?.status;
      const status = typeof st === "number" ? st : "?";
      return { cause: "model", usage: usageOfCalls(usages), calls: usages.length, detail: e instanceof Error ? e.message : String(e), status };
    }
    if (res.usage) usages.push(res.usage as unknown as UsageLike);
    if (res.stop_reason === "refusal") return { cause: "none", usage: usageOfCalls(usages), calls: usages.length, detail: "the model refused" };
    const text = res.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text ?? "";
    let answer: { outfit_id?: unknown; reason?: unknown } | null = null;
    try {
      answer = JSON.parse(text) as { outfit_id?: unknown; reason?: unknown };
    } catch {
      answer = null;
    }
    const outfit = pickedOf(answer, list);
    if (outfit) {
      const reason = cleanReason(typeof answer?.reason === "string" ? answer.reason : "");
      if (!reason) return { cause: "none", usage: usageOfCalls(usages), calls: usages.length, detail: "no reason given" };
      return { cause: "picked", outfit, reason, usage: usageOfCalls(usages)!, calls: usages.length };
    }
    detail = answer ? `an id not in the wardrobe (${String(answer.outfit_id ?? "none").slice(0, 60)})` : `not JSON (${text.slice(0, 60)})`;
    messages.push({ role: "assistant", content: text || "{}" }, { role: "user", content: PICK_CORRECTION });
  }
  return { cause: "none", usage: usageOfCalls(usages), calls: usages.length, detail };
}

/** the words a failed pick answers and writes on its row (H4 — never a host, never a stack) */
export type PickStage = "copy" | "frames" | "wardrobe" | "model" | "none";
export const pickWordsOf = (stage: Exclude<PickStage, "copy">): string =>
  stage === "wardrobe" ? CS_COPY.pickNoOutfits : stage === "frames" ? CS_COPY.pickFrames : stage === "model" ? CS_COPY.pickFailed : CS_COPY.pickNone;

export async function pickOutfit(admin: SupabaseClient, userId: string, args: { reelId: string; characterId: string; again?: boolean; exclude?: string[] }): Promise<PickAnswer> {
  // a failed pick: one log line with its stage, one outfit_picks row (outfit_id null, the words as its reason) — SQL shows
  // every failure — and the answer { pick_id, outfit_id: null, reason } (200; the sheet shows the words + Try again)
  const failWith = async (stage: PickStage, reason: string, detail: string, o: { frames?: string[]; excluded?: string[]; usage?: UsageLike | null } = {}): Promise<PickAnswer> => {
    console.error(`outfit pick ${args.reelId} · ${stage}: ${detail}`);
    const { data: row, error } = await admin
      .from("outfit_picks")
      .insert({
        user_id: userId,
        item_id: args.reelId,
        character_id: args.characterId,
        outfit_id: null,
        reason,
        frames: o.frames ?? [],
        excluded: o.excluded ?? [],
        model: HAIKU_MODEL,
        usage: usageRecord(o.usage) ?? {},
        cost_usd: usageCostUsd(o.usage),
      })
      .select("id")
      .single();
    if (error) console.error(`outfit pick ${args.reelId}: the row was not written: ${error.message}`);
    return { pick_id: (row as { id?: string } | null)?.id ?? null, outfit_id: null, reason, ...(o.frames ? { frames: o.frames } : {}) };
  };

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
  if (!wardrobe.length) return failWith("wardrobe", pickWordsOf("wardrobe"), "no outfits in the Library");
  const byId = new Map(wardrobe.map((w) => [w.id.toLowerCase(), w]));
  const framesFrom = (r: PickRow) => (Array.isArray(r.frames) ? r.frames.filter((f): f is string => typeof f === "string") : []);

  // 2. reuse the newest pick on open
  if (!args.again && !args.exclude) {
    const last = earlier.find((r) => r.outfit_id && byId.has(r.outfit_id.toLowerCase()) && Date.now() - Date.parse(r.created_at) < REUSE_MS);
    if (last) {
      const w = byId.get(last.outfit_id!.toLowerCase())!;
      return { pick_id: last.id, outfit_id: w.id, outfit: { id: w.id, name: displayNameOf(w), url: w.url }, reason: last.reason, frames: framesFrom(last), cost_usd: 0, reused: true };
    }
  }

  // 1. the budget (only a call that will be made is checked)
  const [{ capUsd, active }, picksUsd] = await Promise.all([picksCap(admin, userId), picksSpentToday(admin, userId)]);
  if (!active) throw new PickRefusal(403, "This account is not active.");
  if (!underCap(picksUsd, capUsd)) throw new PickRefusal(429, capWords(capUsd));

  // 3. our copy of the reel (a failed copy keeps its own words — "@lena.moves: fetch failed")
  const source = getSource(userId);
  const item = await source.get(args.reelId);
  const media = item?.media[0];
  if (!item || !media || media.kind !== "video" || item.type !== "reel") throw new PickRefusal(404, "This reel is gone from the feed (or it is not a reel).");
  let file: Awaited<ReturnType<typeof copyMany>>[number] | undefined;
  try {
    [file] = await copyMany(userId, [{ item, which: [0] }]);
  } catch (e) {
    const words = e instanceof Error ? e.message : String(e);
    return failWith("copy", words, words);
  }
  if (!file?.url) return failWith("copy", `${item.author_handle}: the reel was not copied.`, "copyMany answered no file");

  // 4. the frames
  let frames: string[];
  try {
    frames = await framesOf(file.url, media.duration_seconds ?? file.seconds ?? 0);
  } catch (e) {
    return failWith("frames", pickWordsOf("frames"), e instanceof Error ? e.message : String(e));
  }

  // 5. what is offered (Try again: every outfit offered before; an explicit [] = start over), the first 400
  const offered = args.again ? earlier.map((r) => r.outfit_id).filter((x): x is string => !!x) : [];
  const exclude = args.exclude && args.exclude.length === 0 && args.again ? [] : [...new Set([...offered, ...(args.exclude ?? [])])];
  const list = offeredOf(candidatesOf(wardrobe, exclude).list);
  // the candidates with no description yet: described after the answer (labels → free; else ≤ 8 Haiku calls)
  describeLater(admin, list);

  // 6. Haiku (the id checked in code; one correction turn)
  const client = haikuClient();
  const ask = await askForPick((p) => client.messages.create(p), pickContentOf(frames, item.author_handle, list), list);
  if (ask.cause === "model") return failWith("model", pickWordsOf("model"), `the model call failed (${ask.status}): ${ask.detail}`, { frames, excluded: exclude, usage: ask.usage });
  if (ask.cause === "none") return failWith("none", pickWordsOf("none"), `${ask.detail} after ${ask.calls} ${ask.calls === 1 ? "call" : "calls"}`, { frames, excluded: exclude, usage: ask.usage });

  // 7. the row (a call that was made is always recorded — its cost counts against the cap)
  const costUsd = usageCostUsd(ask.usage);
  const picked = ask.outfit;
  const { data: row, error: insErr } = await admin
    .from("outfit_picks")
    .insert({
      user_id: userId,
      item_id: args.reelId,
      character_id: args.characterId,
      outfit_id: picked.id,
      reason: ask.reason,
      frames,
      excluded: exclude,
      model: HAIKU_MODEL,
      usage: usageRecord(ask.usage) ?? {},
      cost_usd: costUsd,
    })
    .select("id")
    .single();
  if (insErr) console.error(`outfit pick ${args.reelId}: the row was not written: ${insErr.message}`);
  const pickId = (row as { id?: string } | null)?.id ?? "";
  return { pick_id: pickId, outfit_id: picked.id, outfit: { id: picked.id, name: displayNameOf(picked), url: picked.url }, reason: ask.reason, frames, cost_usd: costUsd };
}

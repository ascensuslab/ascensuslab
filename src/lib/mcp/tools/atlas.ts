// MCP tools · atlas (2026-10-03, opus5-changes/2026-10-03-mcp-atlas) — the agent SEES and CHANGES the owner's Atlas
// keys (docs/ATLAS_KEYS.md: several named keys per account, exactly one active — every Wan video and upscale bills
// the active one). Daniel: "make the agent through the MCP able to use and see the Atlas keys, name them and change
// them." Tools: list_keys, key_balance (reads) · add_key, rename_key, activate_key, remove_key (writes).
// 2026-10-06 (docs/MODELS.md §3 E — Daniel: "don't mention Atlas anywhere — we are Realstagram and Atlas just enables
// us"): the six tools were list_atlas_keys / atlas_balance / add_atlas_key / rename_atlas_key / activate_atlas_key /
// remove_atlas_key; the answers' week_atlas_usd / total_atlas_usd are week_key_usd / total_key_usd; no title,
// description, refusal or answer word names the provider (the refusal code is no_key; the HTTP routes keep
// no_atlas_key for the app). A key added without a name is named here ("API key", "API key N" — the key dialog's
// and the store's default).
//
// PK1 (2026-10-30 — docs/PROVIDER_KEYS.md: every provider on the user's own key): every tool takes an optional
// `provider` — absent = the media key (as before, word for word; the MCP still never names that provider), "openrouter"
// = the LLM key, "runpod" = the GPU key (add_key then takes `endpoint`, the account's endpoint id for the swap worker).
// The refusal codes: no_key (media) · no_openrouter_key · no_runpod_key (src/lib/mcp/keyWords.ts). Still 92 tools.
// Every tool runs the SAME store as /api/account/keys and /api/account/key-balances (providerKeyStore.ts — before PK1
// atlasKeyStore.ts:
// listAtlasKeys / getAtlasKeyState / addAtlasKey / renameAtlasKey / activateAtlasKey / softDeleteAtlasKey /
// getActiveAtlasKey / getAtlasKeyBalances) on the service-role client scoped to ctx.userId — never our own HTTP.
// THE KEY NEVER COMES BACK OUT: answers carry id · name · last4 · active · created_at · balances; the raw key exists
// only in add_atlas_key's input, is never logged, and every add answer is scrubbed of it (belt and braces — the store
// never returns it). Rules that differ from the route, on purpose:
//   • writes (add / rename / activate / remove) are refused while the token is switched off (the guard's
//     budget().paused); reads are not. All are free: no cap, no slot.
//   • remove needs `confirm: true` (only after the owner asked in the chat), and is refused while videos are still
//     running on that key (a deleted key's ciphertext is gone, so they could only settle through the webhook).
// Week spend per key = the Costs page's "This week" rule (CostsNext.tsx useSpendLedger + WeekBreakdown): the last 7
// days (rolling), completed, not archived, Wan / upscale / carousel-slide rows, Σ params.atlasUsd, attributed by params.atlasKey.id
// else atlas_key_id. One paged read, only the JSON paths it needs.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  PROVIDER_KEY_NAME_MAX as ATLAS_KEY_NAME_MAX,
  ProviderKeyConfigError as AtlasKeyConfigError,
  ProviderKeyInputError as AtlasKeyInputError,
  activateProviderKey,
  addProviderKey,
  getActiveProviderKey,
  getProviderKeyBalances,
  getProviderKeyState,
  renameProviderKey,
  softDeleteProviderKey,
} from "@/lib/providerKeyStore";
import { getAtlasBalance } from "@/lib/atlas";
import { getOpenrouterKeyInfo } from "@/lib/openrouter";
import type { KeyBalance, KeyInfo, KeyState, KeySummary, OpenrouterBalance } from "@/lib/providerKeys";
import type { ProviderId } from "@/lib/providers";
import { DEFAULT_RUNPOD_WORKER } from "@/lib/workflows/runpodWorkerList";
import { answer } from "@/lib/mcp/tools/read";
import { McpRefusal, type McpCtx } from "@/lib/mcp/types";
import { TEAM_COPY, isMemberActor } from "@/lib/team";
import { WAN_USD_PER_SECOND } from "@/lib/pricing";

type Obj = Record<string, unknown>;

export const ATLAS_TOOL_NAMES = [
  "list_keys",
  "key_balance",
  "add_key",
  "rename_key",
  "activate_key",
  "remove_key",
] as const;

// ── words ────────────────────────────────────────────────────────────────────────────────────────────
export const ATLAS_PAUSED =
  "The agent is switched off (Settings › Claude connector › Safety) — no key was changed. The owner switches it on again there.";
export const ATLAS_CONFIRM_WORDS =
  "confirm must be true — set it only after the owner asked for this key to be removed in the chat. Nothing was removed.";
const NOT_YOURS = "That key is not one of yours (list_keys has the ids).";
const NO_ACTIVE = "This account has no active key: every generate is refused (no_key, HTTP 428) until one is added or activated.";
/** PK1: the providers an agent names (absent = the media key — never named here) */
export type KeyProvider = "openrouter" | "runpod";
const providerOfArg = (p: KeyProvider | undefined): ProviderId => p ?? "atlas";
/** what a provider's active key pays for, in the agent's words */
const WHAT: Record<ProviderId, { next: string; noActive: string; running: string }> = {
  atlas: { next: "generate", noActive: NO_ACTIVE, running: "Videos already running stay on the key they were sent with." },
  openrouter: {
    next: "LLM call",
    noActive: "This account has no active OpenRouter key: every LLM call (the clip analysis, the photo reading, the prompt writer, a workflow's llm step) is refused (no_openrouter_key, HTTP 428) until one is added or activated.",
    running: "LLM calls already made keep their record.",
  },
  runpod: {
    next: "swap",
    noActive: "This account has no active RunPod key: every swap is refused (no_runpod_key, HTTP 428) until one is added (with its endpoint id) or activated.",
    running: "Swaps already running stay on the key they were sent with.",
  },
};
const WEEK_DAYS = 7;
const round2 = (n: number) => Math.round(n * 100) / 100;
const round4 = (n: number) => Math.round(n * 10_000) / 10_000;
const keyText = (k: KeySummary) => `${k.name} ····${k.last4}`;
/** A key added without a name: "API key" (the account's first), "API key N" after — AtlasKeyPanel's defaultKeyName. */
const defaultKeyName = (liveKeys: number) => (liveKeys === 0 ? "API key" : `API key ${liveKeys + 1}`);

// ── views (never the key) ────────────────────────────────────────────────────────────────────────────
export const keyView = (k: KeyInfo): Obj => ({
  id: k.id, name: k.name, last4: k.last4, active: k.active, created_at: k.createdAt,
  ...(k.extra?.endpoints ? { endpoints: k.extra.endpoints } : {}), // a GPU key's endpoint ids (never secret)
});
const activeView = (s: KeyState): Obj | null => (s.active ? { id: s.active.id, name: s.active.name, last4: s.active.last4 } : null);
const billsNext = (s: KeyState, p: ProviderId = "atlas"): string =>
  s.active ? `The next ${WHAT[p].next} bills ${keyText(s.active)}.` : WHAT[p].noActive;
/** An OpenRouter key's spend (its own shape — PK1): used, the cap, what is left. */
const usageView = (b: OpenrouterBalance | undefined): Obj => {
  if (!b) return { usage: null, usage_error: "no read" };
  if (!b.ok) return { usage: null, usage_error: b.error };
  return { usage: { used: round4(b.usage), cap: b.limit === null ? null : round4(b.limit), left: b.remaining === null ? null : round4(b.remaining), currency: "usd" } };
};
const balanceView = (b: KeyBalance | undefined): Obj => {
  if (!b) return { balance: null, balance_error: "no balance read" };
  if (!b.ok) return { balance: null, balance_error: b.error };
  return {
    balance: {
      available: round4(b.balance),
      ...(b.cash !== undefined ? { cash: round4(b.cash) } : {}),
      ...(b.bonus !== undefined ? { bonus: round4(b.bonus) } : {}),
      ...(b.frozen !== undefined ? { frozen: round4(b.frozen) } : {}),
      currency: b.currency ?? "usd",
    },
  };
};

/** "≈ 9.6 minutes of 480p video" — what `usd` buys at Atlas's 480p unit price. */
export function minutesOf480p(usd: number): { minutes: number; words: string } {
  const minutes = Math.max(0, usd) / WAN_USD_PER_SECOND["480p"] / 60;
  const shown = minutes >= 10 ? Math.floor(minutes) : Math.floor(minutes * 10) / 10;
  return {
    minutes: shown,
    words: `≈ ${shown} minute${shown === 1 ? "" : "s"} of 480p video ($${WAN_USD_PER_SECOND["480p"]}/s)`,
  };
}

/** The store's refusals → words for the agent (McpRefusal: not logged); anything else comes back as is. */
function refusalOf(err: unknown, prefix: string): unknown {
  if (err instanceof AtlasKeyInputError) return new McpRefusal(`${prefix}${err.status === 404 ? NOT_YOURS : err.message}`);
  if (err instanceof AtlasKeyConfigError) return new McpRefusal(`${prefix}The server cannot store or read keys right now (${err.message}).`);
  return err;
}

/** Writes stop while the token is switched off (nothing is spent, so the cap does not apply). TM1 (2026-11-04): and they
 *  are the OWNER's — a member's token is refused in words (list_keys / the balance stay theirs to read). */
async function assertNotPaused(ctx: McpCtx): Promise<void> {
  if (isMemberActor(ctx)) throw new McpRefusal(TEAM_COPY.keysOwnerOnly);
  if ((await ctx.guard.budget()).paused) throw new McpRefusal(ATLAS_PAUSED);
}

/** The key, else a refusal (the live keys only — a removed key is gone). */
function ownKey(state: KeyState, id: string, prefix: string): KeyInfo {
  const k = state.keys.find((x) => x.id === id.toLowerCase() || x.id === id);
  if (!k) throw new McpRefusal(`${prefix}${NOT_YOURS}`);
  return k;
}

// ── this week's Atlas spend per key (the Costs page's rule) ────────────────────────────────────────────
type WeekRow = { atlas_key_id: string | null; keyId?: string | null; atlasUsd?: unknown; wan?: unknown; upscale?: unknown; carousel?: unknown; run?: unknown };
// run: a model run (run_model, 2026-10-06 — params.run, billed to the key like a Wan video)
const WEEK_SELECT =
  "atlas_key_id, keyId:params->atlasKey->>id, atlasUsd:params->atlasUsd, wan:params->wan, upscale:params->upscale, carousel:params->carousel->>id, " +
  "run:params->run->>model";
const pos = (v: unknown): number => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const present = (v: unknown) => v !== undefined && v !== null;

export async function weekSpendByKey(
  ctx: McpCtx,
  now = Date.now(),
): Promise<{ since: string; byKey: Map<string, { usd: number; videos: number }>; unattributedUsd: number; totalUsd: number } | null> {
  const since = new Date(now - WEEK_DAYS * 86_400_000).toISOString();
  const rows: WeekRow[] = [];
  for (let page = 0; page < 20; page++) {
    const { data, error } = await ctx.admin
      .from("generations")
      .select(WEEK_SELECT)
      .eq("user_id", ctx.userId)
      .eq("status", "completed")
      .is("archived_at", null)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .range(rows.length, rows.length + 999);
    if (error) return null; // the figure is a convenience: the keys still list without it
    const got = (data ?? []) as unknown as WeekRow[];
    rows.push(...got);
    if (got.length < 1000) break;
  }
  const byKey = new Map<string, { usd: number; videos: number }>();
  let unattributedUsd = 0;
  let totalUsd = 0;
  for (const r of rows) {
    if (!present(r.wan) && !present(r.upscale) && !present(r.carousel) && !present(r.run)) continue; // not an Atlas row (isWanRow; a carousel slide and a model run count)
    const usd = pos(r.atlasUsd);
    totalUsd += usd;
    const id = (typeof r.keyId === "string" && r.keyId) || r.atlas_key_id || null;
    if (!id) { unattributedUsd += usd; continue; }
    const e = byKey.get(id) ?? { usd: 0, videos: 0 };
    e.usd += usd;
    e.videos++;
    byKey.set(id, e);
  }
  return { since, byKey, unattributedUsd: round4(unattributedUsd), totalUsd: round4(totalUsd) };
}

// ── inputs ───────────────────────────────────────────────────────────────────────────────────────────
const keyId = z
  .string()
  .regex(/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/, "id must be a key id (a UUID from list_keys)")
  .describe("The key's `id` from list_keys.");
const keyName = z
  .string()
  .max(200, `A key name is at most ${ATLAS_KEY_NAME_MAX} characters.`)
  .describe(`The key's name as the owner wants it shown (Settings › Keys, History's "Key:" line), 1–${ATLAS_KEY_NAME_MAX} characters, e.g. "Work key" or "October top-up".`);

const providerArg = z
  .enum(["openrouter", "runpod"])
  .optional()
  .describe(
    'Which key: absent = the media key (videos, pictures, sound — every generate); "openrouter" = the LLM key (the clip analysis, ' +
      'the photo reading, the prompt writer, a workflow\'s llm step); "runpod" = the GPU key (the face swap — with its endpoint id).',
  );

export const ATLAS_SHAPES = {
  list_keys: {
    provider: providerArg,
    balances: z
      .boolean()
      .optional()
      .describe("Read each key's remaining balance, live (one free call per key — nothing is cached). Default true; false = names only, faster."),
  },
  add_key: {
    provider: providerArg,
    key: z
      .string()
      .min(8, "that doesn't look like an API key")
      .max(400, "that doesn't look like an API key")
      .describe(
        "The API key exactly as the owner pasted it in the chat. It is checked first, stored encrypted, and NEVER shown " +
          "again — not in this answer, not in any tool (only its last four characters). Never repeat it in your reply.",
      ),
    name: keyName.optional().describe(`Optional name, 1–${ATLAS_KEY_NAME_MAX} characters. Absent = "API key" (the first) or "API key N".`),
    activate: z
      .boolean()
      .optional()
      .describe("true = make it the active key at once (the next generate bills it). Absent/false = added inactive, unless the account has no active key (then it becomes active)."),
    endpoint: z
      .string()
      .max(64)
      .optional()
      .describe('provider "runpod" only (and required there): the endpoint id the swap worker runs on in the owner\'s GPU account (Serverless › the endpoint). The key is checked against it.'),
  },
  rename_key: {
    provider: providerArg,
    id: keyId,
    name: keyName,
  },
  activate_key: {
    provider: providerArg,
    id: keyId,
  },
  key_balance: {
    provider: providerArg,
  },
  remove_key: {
    provider: providerArg,
    id: keyId,
    confirm: z
      .literal(true, { errorMap: () => ({ message: ATLAS_CONFIRM_WORDS }) })
      .describe("Must be true: set it only after the owner asked for this key to be removed in the chat."),
  },
} as const;

// ── the tools' work (exported for the golden) ────────────────────────────────────────────────────────
export async function listAtlasKeysTool(ctx: McpCtx, args: { balances?: boolean; provider?: KeyProvider }): Promise<Obj> {
  const p = providerOfArg(args.provider);
  if (p !== "atlas") return listOtherKeys(ctx, p, args.balances !== false);
  const state = await getProviderKeyState(ctx.admin, ctx.userId, "atlas");
  const withBalances = args.balances !== false && state.keys.length > 0;
  const [balances, week] = await Promise.all([
    withBalances ? getProviderKeyBalances(ctx.admin, ctx.userId, "atlas").catch((e: unknown) => (e instanceof Error ? e.message : "balance read failed")) : null,
    weekSpendByKey(ctx),
  ]);
  const byId = new Map(Array.isArray(balances) ? balances.map((b) => [b.id, b]) : []);
  const keys = state.keys.map((k) => {
    const w = week?.byKey.get(k.id);
    return {
      ...keyView(k),
      ...(withBalances
        ? typeof balances === "string"
          ? { balance: null, balance_error: "balances could not be read" }
          : balanceView(byId.get(k.id))
        : {}),
      ...(week ? { week_key_usd: round4(w?.usd ?? 0), week_videos: w?.videos ?? 0 } : {}),
    };
  });
  const deletedSpend = week
    ? state.deleted
        .map((d) => ({ d, w: week.byKey.get(d.id) }))
        .filter((x) => x.w)
        .map(({ d, w }) => ({ id: d.id, name: d.name, last4: d.last4, deleted_at: d.deletedAt, week_key_usd: round4(w!.usd), week_videos: w!.videos }))
    : [];
  return {
    active: activeView(state),
    next_generate_bills: billsNext(state),
    keys,
    ...(state.deleted.length ? { removed_keys: state.deleted.map((d) => ({ id: d.id, name: d.name, last4: d.last4, deleted_at: d.deletedAt })) } : {}),
    ...(week
      ? {
          week: {
            since: week.since,
            rule: "the last 7 days, completed Wan videos and upscales, Σ the cost on each key (the Costs page's 'This week')",
            total_key_usd: week.totalUsd,
            ...(deletedSpend.length ? { removed_keys: deletedSpend } : {}),
            ...(week.unattributedUsd > 0 ? { key_not_recorded_usd: week.unattributedUsd } : {}),
          },
        }
      : { week: null, week_note: "this week's spend could not be read" }),
    ...(state.keys.length === 0 ? { note: "No API keys yet. add_key adds one (the owner pastes it in the chat, or in Settings › Keys)." } : {}),
  };
}

/** list_keys for the LLM / GPU key: the keys, the OpenRouter keys' spend (read live, free), the removed ones. */
async function listOtherKeys(ctx: McpCtx, p: Exclude<ProviderId, "atlas">, reads: boolean): Promise<Obj> {
  const state = await getProviderKeyState(ctx.admin, ctx.userId, p);
  const withUsage = p === "openrouter" && reads && state.keys.length > 0;
  const usage = withUsage ? await getProviderKeyBalances(ctx.admin, ctx.userId, "openrouter").catch(() => null) : null;
  const byId = new Map((usage ?? []).map((b) => [b.id, b]));
  return {
    provider: p,
    active: activeView(state),
    next_bills: billsNext(state, p),
    keys: state.keys.map((k) => ({ ...keyView(k), ...(withUsage ? (usage ? usageView(byId.get(k.id)) : { usage: null, usage_error: "could not be read" }) : {}) })),
    ...(state.deleted.length ? { removed_keys: state.deleted.map((d) => ({ id: d.id, name: d.name, last4: d.last4, deleted_at: d.deletedAt })) } : {}),
    ...(state.keys.length === 0
      ? { note: `No ${p === "openrouter" ? "OpenRouter" : "RunPod"} keys yet. add_key with provider "${p}" adds one (the owner pastes it in the chat, or in Settings › Keys).` }
      : {}),
  };
}

export async function atlasBalanceTool(ctx: McpCtx, args: { provider?: KeyProvider } = {}): Promise<Obj> {
  const p = providerOfArg(args.provider);
  if (p === "runpod") throw new McpRefusal("A RunPod key has no balance read — list_keys with provider \"runpod\" shows the key and its endpoint.");
  const active = await getActiveProviderKey(ctx.admin, ctx.userId, p);
  if (!active) {
    const state = await getProviderKeyState(ctx.admin, ctx.userId, p);
    const a = state.active;
    throw new McpRefusal(
      a
        ? `The active key ${keyText(a)} cannot be read on this server (stored under another secret) — the owner pastes it again in Settings › Keys.`
        : WHAT[p].noActive,
    );
  }
  if (p === "openrouter") {
    const i = await getOpenrouterKeyInfo(active.key);
    const key = { id: active.id, name: active.name, last4: active.last4 };
    if (!i.ok) throw new McpRefusal(`The spend of ${keyText(key)} could not be read: ${i.status === 0 ? "no answer" : i.error}.`);
    const row: OpenrouterBalance = { id: active.id, ok: true, usage: i.usage, limit: i.limit, remaining: i.limit === null ? null : i.limitRemaining };
    return {
      provider: p,
      key,
      ...usageView(row),
      summary: i.limit === null || i.limitRemaining === null
        ? `${keyText(key)}: $${round2(i.usage)} used (no cap on this key).`
        : `${keyText(key)}: $${round2(i.limitRemaining)} left of a $${round2(i.limit)} cap ($${round2(i.usage)} used).`,
    };
  }
  const b = await getAtlasBalance(active.key);
  const key = { id: active.id, name: active.name, last4: active.last4 };
  if (!b.ok) throw new McpRefusal(`The balance of ${keyText(key)} could not be read: ${b.error}.`);
  const m = minutesOf480p(b.balance);
  return {
    key,
    ...balanceView({ id: active.id, ...b }),
    minutes_of_480p: m.minutes,
    summary: `${keyText(key)}: $${round2(b.balance)} available — ${m.words}.`,
  };
}

/** The raw key, scrubbed from any words (never expected — the store's messages carry none). */
function scrub(words: string, key: string): string {
  const k = key.trim();
  return k.length >= 4 ? words.split(k).join("[the key]") : words;
}

export async function addAtlasKeyTool(
  ctx: McpCtx,
  args: { key: string; name?: string; activate?: boolean; provider?: KeyProvider; endpoint?: string },
): Promise<Obj> {
  await assertNotPaused(ctx);
  const p = providerOfArg(args.provider);
  try {
    const name = args.name ?? defaultKeyName((await getProviderKeyState(ctx.admin, ctx.userId, p)).keys.length);
    // a GPU key's endpoint → its worker's (runpod.json has one worker today); the store refuses one on another key
    const extra = args.endpoint !== undefined ? { endpoints: { [DEFAULT_RUNPOD_WORKER]: args.endpoint } } : undefined;
    const added = await addProviderKey(ctx.admin, ctx.userId, p, { key: args.key, name, activate: args.activate === true, ...(extra ? { extra } : {}) });
    const state = await getProviderKeyState(ctx.admin, ctx.userId, p);
    return {
      ...(p !== "atlas" ? { provider: p } : {}),
      added: keyView(added),
      active: activeView(state),
      ...(p === "atlas" ? { next_generate_bills: billsNext(state) } : { next_bills: billsNext(state, p) }),
      keys: state.keys.map(keyView),
      note: "Stored encrypted; only its last four characters are ever shown. Do not repeat the key in the chat.",
    };
  } catch (err) {
    const e = refusalOf(err, "Not added: ");
    if (e instanceof McpRefusal) throw new McpRefusal(scrub(e.message, args.key));
    // an unexpected failure (a database error may quote the row): fixed words, never the store's message
    throw new Error("Not added: the key could not be stored (a server error). list_keys shows whether it is there.");
  }
}

export async function renameAtlasKeyTool(ctx: McpCtx, args: { id: string; name: string; provider?: KeyProvider }): Promise<Obj> {
  await assertNotPaused(ctx);
  const p = providerOfArg(args.provider);
  try {
    await renameProviderKey(ctx.admin, ctx.userId, p, args.id.toLowerCase(), args.name);
  } catch (err) {
    throw refusalOf(err, "Not renamed: ");
  }
  const state = await getProviderKeyState(ctx.admin, ctx.userId, p);
  const k = ownKey(state, args.id, "");
  return { key: keyView(k), active: activeView(state), keys: state.keys.map(keyView) };
}

export async function activateAtlasKeyTool(ctx: McpCtx, args: { id: string; provider?: KeyProvider }): Promise<Obj> {
  await assertNotPaused(ctx);
  const p = providerOfArg(args.provider);
  const bills = (s: KeyState) => (p === "atlas" ? { next_generate_bills: billsNext(s) } : { next_bills: billsNext(s, p) });
  const id = args.id.toLowerCase();
  const before = await getProviderKeyState(ctx.admin, ctx.userId, p);
  const k = ownKey(before, id, "Not switched: ");
  if (k.active) {
    return { key: keyView(k), already_active: true, active: activeView(before), ...bills(before), keys: before.keys.map(keyView) };
  }
  try {
    await activateProviderKey(ctx.admin, ctx.userId, p, id);
  } catch (err) {
    throw refusalOf(err, "Not switched: ");
  }
  const state = await getProviderKeyState(ctx.admin, ctx.userId, p);
  return {
    key: keyView(ownKey(state, id, "")),
    previous: before.active ? { id: before.active.id, name: before.active.name, last4: before.active.last4 } : null,
    active: activeView(state),
    ...bills(state),
    note: WHAT[p].running,
    keys: state.keys.map(keyView),
  };
}

export async function removeAtlasKeyTool(ctx: McpCtx, args: { id: string; confirm: true; provider?: KeyProvider }): Promise<Obj> {
  if (args.confirm !== true) throw new McpRefusal(ATLAS_CONFIRM_WORDS);
  await assertNotPaused(ctx);
  const p = providerOfArg(args.provider);
  const id = args.id.toLowerCase();
  const before = await getProviderKeyState(ctx.admin, ctx.userId, p);
  const k = ownKey(before, id, "Not removed: ");
  // a deleted key's ciphertext is gone: a job still running on it could only settle through the webhook (an LLM call is
  // never left running: nothing to check for the LLM key)
  const running = p === "openrouter"
    ? { count: 0, error: null }
    : await ctx.admin
      .from("generations")
      .select("id", { count: "exact", head: true })
      .eq("user_id", ctx.userId)
      .eq(p === "atlas" ? "atlas_key_id" : "params->providerKey->>id", id)
      .in("status", ["pending", "processing"]);
  const { count, error } = running;
  if (error) throw new Error(`could not check the key's running jobs: ${error.message}`);
  if ((count ?? 0) > 0) {
    throw new McpRefusal(
      `Not removed: ${count} job${count === 1 ? " is" : "s are"} still running on ${keyText(k)} — wait until ${count === 1 ? "it finishes" : "they finish"} (wait_for_job / reconcile), then remove it.`,
    );
  }
  try {
    await softDeleteProviderKey(ctx.admin, ctx.userId, p, id);
  } catch (err) {
    throw refusalOf(err, "Not removed: ");
  }
  const state = await getProviderKeyState(ctx.admin, ctx.userId, p);
  const warnings: string[] = [];
  if (k.active && state.active) warnings.push(`It was the active key: ${keyText(state.active)} (the newest remaining key) is active now.`);
  if (!state.active) warnings.push(WHAT[p].noActive);
  return {
    removed: { id: k.id, name: k.name, last4: k.last4, was_active: k.active },
    active: activeView(state),
    ...(p === "atlas" ? { next_generate_bills: billsNext(state) } : { next_bills: billsNext(state, p) }),
    ...(warnings.length ? { warnings } : {}),
    note: "Removed for good (the key itself is erased). Videos made with it keep saying which key made them, marked (deleted).",
    keys: state.keys.map(keyView),
  };
}

// ── registration ─────────────────────────────────────────────────────────────────────────────────────
const WRITE_WORDS = "Free (nothing is charged to the key); refused while the agent is switched off.";

export function registerAtlas(server: McpServer, ctx: McpCtx): void {
  server.registerTool(
    "list_keys",
    {
      title: "List the API keys",
      description:
        "The owner's API keys — every Wan video and upscale is billed to the ONE active key. Each key: id, name, last four characters, " +
        "active, created_at, its remaining balance read live (available · cash · bonus · frozen, USD; free) and this week's " +
        "spend on it (week_key_usd, week_videos — the last 7 days, as the Costs page). Also which key the next generate bills, and the removed " +
        "keys (names only). The key itself is never shown.",
      inputSchema: ATLAS_SHAPES.list_keys,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) => answer("list_keys", () => listAtlasKeysTool(ctx, args)),
  );

  server.registerTool(
    "key_balance",
    {
      title: "Active key's balance",
      description:
        "The ACTIVE key's remaining balance (read live, free) and what it buys: ≈ N minutes of 480p Wan video at the model's unit " +
        "price. Refused (in words) when the account has no active key. provider \"openrouter\": the LLM key's spend instead (used, " +
        "its cap, what is left — free).",
      inputSchema: ATLAS_SHAPES.key_balance,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) => answer("key_balance", () => atlasBalanceTool(ctx, args)),
  );

  server.registerTool(
    "add_key",
    {
      title: "Add an API key",
      description:
        "Add an API key the owner gave in the chat. It is checked first (a refused key is not stored — the answer says why); it is " +
        "stored encrypted and never shown again, only its last four. It becomes the active key when activate is true or the account has none " +
        "active; otherwise it is added inactive (activate_key switches later). The key passes through this chat — the owner can instead add " +
        `it in Settings › Keys. ${WRITE_WORDS} Answers the stored key (id, name, last4, active) and which key the next generate bills.`,
      inputSchema: ATLAS_SHAPES.add_key,
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async (args) => answer("add_key", () => addAtlasKeyTool(ctx, args)),
  );

  server.registerTool(
    "rename_key",
    {
      title: "Rename an API key",
      description:
        `Give one of the owner's API keys a new name (1–${ATLAS_KEY_NAME_MAX} characters). The new name shows everywhere the key is named, ` +
        `old videos included. ${WRITE_WORDS} Answers the key.`,
      inputSchema: ATLAS_SHAPES.rename_key,
      annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => answer("rename_key", () => renameAtlasKeyTool(ctx, args)),
  );

  server.registerTool(
    "activate_key",
    {
      title: "Switch the active API key",
      description:
        "Make this key the active one (exactly one is active): from now on every generate — Wan videos and upscales, from the Studio, Bulk and " +
        "this agent — bills it. Videos already running stay on their key. " +
        `${WRITE_WORDS} Answers which key the next generate bills.`,
      inputSchema: ATLAS_SHAPES.activate_key,
      annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => answer("activate_key", () => activateAtlasKeyTool(ctx, args)),
  );

  server.registerTool(
    "remove_key",
    {
      title: "Remove an API key",
      description:
        "Remove one of the owner's API keys for good: the key itself is erased (name and last four stay, so old videos still say which key made " +
        "them). Only after the owner asked for this removal in the chat (confirm: true). Removing the ACTIVE key makes the newest remaining key " +
        "active; removing the ONLY key leaves none — then every generate is refused (no_key, HTTP 428) until another key is added or " +
        `activated. Refused while a job is still running on that key. ${WRITE_WORDS} Answers which key the next generate bills.`,
      inputSchema: ATLAS_SHAPES.remove_key,
      annotations: { destructiveHint: true, idempotentHint: false, openWorldHint: false },
    },
    async (args) => answer("remove_key", () => removeAtlasKeyTool(ctx, args)),
  );
}

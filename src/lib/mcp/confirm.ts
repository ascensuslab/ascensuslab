// AO4 (2026-12-18, Bartolic: "it just started the video on its own that should never happen … i need to always see the
// inputs and confirm before"): the connector's run spends only on a code its own dry run gave for the SAME request.
// SERVER ONLY.
//
// The dry run answers with `confirm` = <seconds since 1970, base 36>.<HMAC-SHA256, 24 hex> over the token, the account,
// the time and the request as it would be SENT (the engine, the inputs the model gets, her id, the tries): what costs
// money and what the person was shown (AO4c: and the original it is made from, or "none"). run without it, with a changed request or after CONFIRM_TTL_MIN is refused
// before anything is written. claude.ai shows no elicitation form (the server cannot ask the person itself), so the
// dry run's answer and the tool's words tell the agent to show the person the request and wait for a yes in the chat;
// the code makes skipping the dry run impossible and binds the yes to what was shown.
// AO5 (2026-12-19): the Content Tracker send (appTracker.ts) spends no provider money but sends the agency's content out, so
// it asks the same way: its dry run's code stands for the files, her, her model and the Native Export settings (ConfirmSend).
// The key: MCP_CONFIRM_SECRET, else derived from the service-role key (server-only on every deploy); neither (a golden)
// = a key made per process.

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const CONFIRM_TTL_MIN = 60;

let processKey: Buffer | null = null;
function keyOf(): Buffer {
  const given = process.env.MCP_CONFIRM_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (given) return createHash("sha256").update(`ascensus-mcp-confirm|${given}`).digest();
  processKey ??= randomBytes(32);
  return processKey;
}

/** JSON with object keys sorted (the same request → the same text) */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

export type ConfirmScope = { tokenId: string; userId: string };
/** what a confirm code stands for: the request as it would be sent */
export type ConfirmRequest = { engine: string; inputs: unknown; characterId: string | null; tries: number; /** AO4c: the original (or "none") */ source?: string | null };
/** AO5: what a Content Tracker send's code stands for (appTracker.ts): the files that go (their labIds, in order), the
 *  character asked for, the Native Export settings, the replace switch and her Content Tracker model when the send sets
 *  it. Its `action` key keeps its codes apart from a run's. */
export type ConfirmSend = { action: "content-tracker"; items: string[]; characterId: string | null; nativeExport: unknown; replace: boolean; ctModel: string | null };
export type Confirmable = ConfirmRequest | ConfirmSend;

const macOf = (scope: ConfirmScope, at: number, req: Confirmable): string =>
  createHmac("sha256", keyOf()).update(`${scope.tokenId}|${scope.userId}|${at}|${canonical(req)}`).digest("hex").slice(0, 24);

/** the code a dry run gives for this request */
export function confirmCodeOf(scope: ConfirmScope, req: Confirmable, nowMs: number = Date.now()): string {
  const at = Math.floor(nowMs / 1000);
  return `${at.toString(36)}.${macOf(scope, at, req)}`;
}

export type ConfirmCheck = { ok: true } | { ok: false; why: "missing" | "changed" | "expired" };

/** is `code` a dry run's code for exactly this request, made within CONFIRM_TTL_MIN? */
export function checkConfirm(scope: ConfirmScope, req: Confirmable, code: string | undefined | null, nowMs: number = Date.now()): ConfirmCheck {
  const c = (code ?? "").trim();
  if (!c) return { ok: false, why: "missing" };
  const m = /^([0-9a-z]{1,10})\.([0-9a-f]{24})$/.exec(c);
  if (!m) return { ok: false, why: "changed" };
  const at = parseInt(m[1], 36);
  const want = Buffer.from(macOf(scope, at, req), "hex");
  const got = Buffer.from(m[2], "hex");
  if (want.length !== got.length || !timingSafeEqual(want, got)) return { ok: false, why: "changed" };
  const age = nowMs / 1000 - at;
  if (age < -120 || age > CONFIRM_TTL_MIN * 60) return { ok: false, why: "expired" };
  return { ok: true };
}

/** the refusal for a run that has no valid code (nothing is written before it) */
export function confirmRefusal(why: "missing" | "changed" | "expired"): string {
  const how =
    "Call run with dry_run: true (free), show the person what it returns — the model, the files (view_media shows them), the prompt, the " +
    "settings and the price — and wait for their yes in the chat. Then call run again with the same request and confirm = the dry run's code.";
  if (why === "missing") return `A run spends money only after the person has seen it and said yes. ${how} Nothing was run.`;
  if (why === "expired") return `That confirm code is older than ${CONFIRM_TTL_MIN} minutes. ${how} Nothing was run.`;
  return `The request is not the one the person saw (the engine, the files, the prompt, the settings, her, the original or the tries changed), or the code is not a dry run's. ${how} Nothing was run.`;
}

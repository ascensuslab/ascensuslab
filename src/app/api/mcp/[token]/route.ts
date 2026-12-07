import { NextResponse, after, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { errorMessage } from "@/lib/apiRoute";
import { API_TOKENS_MIGRATION, checkToken, isMachineTokenName, touch, type TokenCheck, type TokenRefusal } from "@/lib/mcp/auth";
import { OWNER_IDS_UNREAD, OwnerIdsUnread } from "@/lib/storageOwners";
import { createGuard } from "@/lib/mcp/guard";
import { capGuard, checkMemberCap } from "@/lib/memberCap";
import { mcpMethodNotAllowed, serveMcpPost } from "@/lib/mcp/http";
import { buildServer } from "@/lib/mcp/server";
import type { McpCtx } from "@/lib/mcp/types";

// The MCP endpoint: https://<app host>/api/mcp/<token>, the URL a claude.ai connector (no auth) or a Claude Code routine
// is given. The token in the path IS the credential (src/lib/mcp/auth.ts): hashed and looked up on every request; this
// file never logs or echoes it. The middleware lets /api/mcp through without a session cookie.
//   malformed / unknown / revoked token → 401 {error}   (one answer: no oracle)
//   the owner's account deactivated     → 403 {error}
//   the table missing                   → 503 {error: run supabase/phase-ak-api-tokens.sql}
//   the account's owner ids unread      → 503 {error: OWNER_IDS_UNREAD} (storageOwners.ts; fails closed)
//   GET / DELETE (valid token)          → 405: stateless — no SSE stream, no session to end
//   POST                                → a fresh McpServer + transport (stateless, JSON answers; src/lib/mcp/http.ts)
// maxDuration 300: the cores the tools call run in 300 s routes (/api/video uploads every file to Atlas,
// /api/video/analyze waits on Gemini); ctx.deadlineMs = start + 280 s.

export const maxDuration = 300;
export const dynamic = "force-dynamic";

const DEADLINE_MARGIN_S = 20;
/** last_used_at is stamped at most once a minute */
const TOUCH_EVERY_MS = 60_000;

const REFUSED: Record<TokenRefusal, { status: number; error: string }> = {
  malformed: { status: 401, error: "unknown or revoked token" },
  unknown: { status: 401, error: "unknown or revoked token" },
  revoked: { status: 401, error: "unknown or revoked token" },
  inactive: { status: 403, error: "account deactivated" },
  "not-set-up": { status: 503, error: API_TOKENS_MIGRATION },
};

async function handle(req: NextRequest, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  const started = Date.now();
  const { token: raw } = await params;
  const db = createAdminClient();

  let check: TokenCheck;
  try {
    check = await checkToken(raw, db);
  } catch (err) {
    if (err instanceof OwnerIdsUnread) return NextResponse.json({ error: OWNER_IDS_UNREAD }, { status: 503 });
    console.error(`mcp: the token could not be checked: ${errorMessage(err)}`);
    return NextResponse.json({ error: "the token could not be checked — try again" }, { status: 500 });
  }
  if (!check.ok) {
    const r = REFUSED[check.reason];
    return NextResponse.json({ error: r.error }, { status: r.status });
  }
  const t = check.token;
  // a machine key serves one pipeline only (auth.ts MACHINE_TOKEN_PREFIX): never the MCP's tools
  if (isMachineTokenName(t.tokenName)) return NextResponse.json({ error: "this key is a machine key — it cannot use the connector" }, { status: 403 });
  if (!t.lastUsedAt || !(started - Date.parse(t.lastUsedAt) < TOUCH_EVERY_MS)) {
    after(() => touch(t.tokenId, db));
  }

  if (req.method !== "POST") return mcpMethodNotAllowed();

  // the data are the ACCOUNT's (t.userId); the token's person is the actor (the actor columns; a member's daily cap,
  // checked in the guard every paid tool already calls first — memberCap.capGuard)
  const guard = createGuard(db, t);
  const ctx: McpCtx = {
    userId: t.userId,
    ownerIds: t.ownerIds,
    actorId: t.actorId,
    actorColumns: t.actorColumns,
    role: t.role,
    tokenId: t.tokenId,
    tokenName: t.tokenName,
    admin: db,
    guard: t.role === "manager" ? capGuard(guard, (est) => checkMemberCap(db, { id: t.userId, actorId: t.actorId, role: t.role }, est)) : guard,
    deadlineMs: started + (maxDuration - DEADLINE_MARGIN_S) * 1000,
  };
  return serveMcpPost(req, buildServer(ctx), (err) =>
    console.error(`mcp: request failed (token ${t.tokenId}): ${errorMessage(err)}`),
  );
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;

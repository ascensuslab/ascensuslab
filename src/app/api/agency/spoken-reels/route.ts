import { NextResponse, after, type NextRequest } from "next/server";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createAdminClient } from "@/lib/supabase/server";
import { errorMessage } from "@/lib/apiRoute";
import { ctCaller, ctConfigured } from "@/lib/ctExport/crm";
import { readPendingCtNativeStatus } from "@/lib/ctExport/nativeDispatch";
import { dbCt, statusOfOutputs } from "@/lib/ctExport/server";
import { API_TOKENS_MIGRATION, checkToken, type TokenCheck, type TokenRefusal } from "@/lib/mcp/auth";
import { SPOKEN_TOKEN_NAME, isSpokenTokenName } from "@/lib/mcp/machineKey";
import { ensurePoster } from "@/lib/posterServer";
import { R2_BUCKET, R2_PUBLIC, headR2, presignSigning, r2Client } from "@/lib/r2";
import { SpokenRefusal, readSpokenBody, spokenReel, type SpokenCode, type SpokenDeps } from "@/lib/saved/spokenReels";
import { UnreadableVideo, probeVideo, remuxToMp4 } from "@/lib/saved/spokenVideo";
import { SavedMissingError } from "@/lib/saved/store";
import { TrashMissingError } from "@/lib/saved/trash";
import { OWNER_IDS_UNREAD, OwnerIdsUnread } from "@/lib/storageOwners";
import { actorOf } from "@/lib/team";

// SP1 (2026-12-30, Adam): a reel a real model filmed speaking her language → Saved, her character's folder, Imported — a
// MACHINE route (no session), called by the agency's CRM. The rules: src/lib/saved/spokenReels.ts; the doc:
// docs/changes/2026-12-30-spoken-reels-sp1.md. Its key, as saved-reels' (SR1), under its own name.
//   POST  Authorization: Bearer rs_<32> — the api_tokens row named EXACTLY machineKey.SPOKEN_TOKEN_NAME, an owner's, switched on.
//     { action: "start", source_id, model, name, type, bytes }  → { ok, state: "upload", put_url, key, headers } | { ok, state: "done", id }
//     { action: "done", source_id, model, key, name, title? }   → { ok, state: "done", id, already }
//     { action: "remove", source_id }                           → { ok, state: "removed" | "used" | "absent" }
//   Errors: { ok: false, error, code } — 401 bad_token · 403 wrong_key (another key, a manager's, one switched off) /
//   account_inactive · 400 bad_body · 404 character_not_found / not_found · 413 too_big · 503 not_set_up · 500 server_error.
// The video never comes through here (the PUT goes to the storage). `done` on a MOV copies it once in /tmp: up to 400 MB
// of the 500 there, one at a time (spokenVideo.ts), streamed both ways. It never stamps api_tokens.last_used_at.

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const BODY_MAX = 16_384;
/** the PUT has to START within this */
const PUT_SECONDS = 1800;
const NO_STORE = { "Cache-Control": "no-store" };
const no = (status: number, code: SpokenCode, error: string) => NextResponse.json({ ok: false, error, code }, { status, headers: NO_STORE });

const BAD_TOKEN = { status: 401, code: "bad_token", error: "unknown or revoked token" } as const;
const REFUSED: Record<TokenRefusal, { status: number; code: SpokenCode; error: string }> = {
  malformed: BAD_TOKEN,
  unknown: BAD_TOKEN,
  revoked: BAD_TOKEN,
  inactive: { status: 403, code: "account_inactive", error: "account deactivated" },
  "not-set-up": { status: 503, code: "not_set_up", error: API_TOKENS_MIGRATION },
};

const bearerOf = (req: NextRequest): string => /^Bearer\s+(\S+)\s*$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";

export async function POST(req: NextRequest) {
  const db = createAdminClient();
  let check: TokenCheck;
  try {
    check = await checkToken(bearerOf(req), db);
  } catch (err) {
    if (err instanceof OwnerIdsUnread) return no(503, "not_set_up", OWNER_IDS_UNREAD);
    console.error(`spoken-reels: the token could not be checked: ${errorMessage(err)}`);
    return no(500, "server_error", "the token could not be checked — try again");
  }
  if (!check.ok) {
    const r = REFUSED[check.reason];
    return no(r.status, r.code, r.error);
  }
  const t = check.token;
  if (!isSpokenTokenName(t.tokenName)) return no(403, "wrong_key", `this key cannot send spoken reels — the one named "${SPOKEN_TOKEN_NAME}" does`);
  if (t.role !== "owner") return no(403, "wrong_key", "only an owner's key sends spoken reels");
  if (t.paused) return no(403, "wrong_key", "this key is switched off");

  const account = t.userId;
  const deps: SpokenDeps = {
    base: R2_PUBLIC(),
    sign: (key, type, bytes) =>
      getSignedUrl(r2Client(), new PutObjectCommand({ Bucket: R2_BUCKET(), Key: key, ContentType: type, ContentLength: bytes }), { expiresIn: PUT_SECONDS, ...presignSigning() }),
    head: headR2,
    probe: probeVideo,
    remux: remuxToMp4,
    sentToCt: async (rowId) => {
      if (!ctConfigured()) return false; // no Content Tracker on this deployment: nothing was ever sent
      const r = await statusOfOutputs(dbCt(db), ctCaller(), account, [{ generation_id: rowId, media_index: 0 }], { pendingNativeStatus: readPendingCtNativeStatus });
      if (!r.ok) throw new Error(`the Content Tracker did not say whether it has this reel (${r.error})`);
      return r.items.some((x) => !!x.state);
    },
  };

  try {
    const raw = await req.text();
    if (raw.length > BODY_MAX) return no(400, "bad_body", "the body is too long");
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return no(400, "bad_body", "expected a JSON body");
    }
    const out = await spokenReel(db, { account, actor: actorOf(t) }, readSpokenBody(json), deps);
    // the tile's still, after the answer (it never throws; missing, the page asks for it)
    if (out.state === "done" && out.already === false) {
      const id = out.id;
      after(async () => {
        const { data } = await db.from("generations").select("image_urls").eq("user_id", account).eq("id", id);
        const url = ((data ?? []) as { image_urls: string[] | null }[])[0]?.image_urls?.[0];
        if (url) await ensurePoster(url);
      });
    }
    return NextResponse.json(out, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof SpokenRefusal) return no(err.status, err.code, err.message);
    if (err instanceof UnreadableVideo) return no(400, "bad_body", err.message);
    if (err instanceof SavedMissingError || err instanceof TrashMissingError) return no(503, "not_set_up", err.message);
    console.error(`spoken-reels: failed (token ${t.tokenId}): ${errorMessage(err)}`);
    return no(500, "server_error", "the reel could not be handled — try again");
  }
}

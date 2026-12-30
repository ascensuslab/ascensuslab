import { NextResponse, after, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { errorMessage } from "@/lib/apiRoute";
import { API_TOKENS_MIGRATION, checkToken, type TokenCheck, type TokenRefusal } from "@/lib/mcp/auth";
import { isCostsTokenName, isSavedTokenName, isSpokenTokenName } from "@/lib/mcp/machineKey";
import { OWNER_IDS_UNREAD, OwnerIdsUnread } from "@/lib/storageOwners";
import { R2_PUBLIC, headR2, putBytesToR2 } from "@/lib/r2";
import { actorOf } from "@/lib/team";
import { warmDisplayVariants } from "@/lib/thumb";
import { isRetired } from "@/lib/charactersServer";
import { WARDROBE_COLS, findWardrobeItemByUrl, nextWardrobeSort, toWardrobeItem, wardrobeDbError } from "@/lib/wardrobeServer";
import { linksOf, writeCharacterLinks } from "@/lib/wardrobeLinks";
import { startRawSort } from "@/lib/rawSortServer";
import {
  RAW_INTAKE_FOLDER,
  RAW_INTAKE_MAX_BODY,
  RAW_INTAKE_ERR,
  intakeRawOutfit,
  readRawIntakeBody,
  type RawIntakeCode,
  type RawIntakeDeps,
} from "@/lib/wardrobeRawIntake";

// RI1 (2026-12-07, Adam): the agency's raw-outfit intake — a MACHINE route (no session): the VPS posts each still frame it
// took from a Reels / TikTok link, and it lands in Library › All outfits › Raw as Unassigned. The logic and its rules:
// src/lib/wardrobeRawIntake.ts; the doc: docs/changes/2026-12-07-raw-outfits-intake.md.
//   POST  Authorization: Bearer rs_<32>   (an api_tokens row — the MCP connector's token, made in Settings › Connectors;
//                                          resolved by mcp/auth.checkToken: sha256 of the token, live, the person active)
//         { image: "<base64 JPEG / PNG / WebP ≤ 15 MB>", name?: ≤ 120, source_url?: http(s), note?: ≤ 500, character?: name }
//      → 200 { ok: true, id, url, width, height, already, linked: null | { character_id, name }, warning? }
//   The data are the token's ACCOUNT's (profiles.account_id of the token's person); uploaded_by = the person.
//   Errors: { ok: false, error, code } — 401 bad_token (malformed / unknown / revoked: one answer) · 403 account_inactive / wrong_key (the costs' key) ·
//   400 bad_body / bad_image · 413 too_big · 503 not_set_up (the tokens' table, the owner ids unread) · 500 server_error.
// It never stamps api_tokens.last_used_at: the Studio's "Claude connected" badge reads that column, and this pipeline is
// not Claude. The middleware lets the path through without a session (crossSite.isMachineApiPath).
// Vercel caps a function's request body at ≈ 4.5 MB: past that the platform answers 413 before this code runs — a
// picture of ≈ 3.3 MB at most in practice (a video's still frame is far smaller).

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Obj = Record<string, unknown>;
const no = (status: number, code: RawIntakeCode, error: string) => NextResponse.json({ ok: false, error, code }, { status });

const REFUSED: Record<TokenRefusal, { status: number; code: RawIntakeCode; error: string }> = {
  malformed: { status: 401, code: "bad_token", error: "unknown or revoked token" },
  unknown: { status: 401, code: "bad_token", error: "unknown or revoked token" },
  revoked: { status: 401, code: "bad_token", error: "unknown or revoked token" },
  inactive: { status: 403, code: "account_inactive", error: "account deactivated" },
  "not-set-up": { status: 503, code: "not_set_up", error: API_TOKENS_MIGRATION },
};

/** the raw token from `Authorization: Bearer <token>` ("" when absent) */
const bearerOf = (req: NextRequest): string => /^Bearer\s+(\S+)\s*$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";

export async function POST(req: NextRequest) {
  const db = createAdminClient();
  // the token first: nothing of the body is read for a caller without one
  let check: TokenCheck;
  try {
    check = await checkToken(bearerOf(req), db);
  } catch (err) {
    if (err instanceof OwnerIdsUnread) return no(503, "not_set_up", OWNER_IDS_UNREAD);
    console.error(`raw-outfits: the token could not be checked: ${errorMessage(err)}`);
    return no(500, "server_error", "the token could not be checked — try again");
  }
  if (!check.ok) {
    const r = REFUSED[check.reason];
    return no(r.status, r.code, r.error);
  }
  const t = check.token;
  // CC1: the characters' costs key reads costs and nothing else
  if (isCostsTokenName(t.tokenName)) return no(403, "wrong_key", "this key only reads the characters' costs");
  // SR1: nor does the Saved reels' key write anything
  if (isSavedTokenName(t.tokenName)) return no(403, "wrong_key", "this key only reads the reels in Saved");
  // SP1: the spoken reels' key files nothing in the Library
  if (isSpokenTokenName(t.tokenName)) return no(403, "wrong_key", "this key only sends spoken reels to Saved");
  const account = t.userId;

  const declared = Number(req.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > RAW_INTAKE_MAX_BODY) return no(413, "too_big", RAW_INTAKE_ERR.tooBig);
  let text: string;
  try {
    text = await req.text();
  } catch {
    return no(400, "bad_body", RAW_INTAKE_ERR.badBody);
  }
  if (text.length > RAW_INTAKE_MAX_BODY) return no(413, "too_big", RAW_INTAKE_ERR.tooBig);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return no(400, "bad_body", RAW_INTAKE_ERR.badBody);
  }
  const read = readRawIntakeBody(json);
  if ("error" in read) return no(read.status, read.code, read.error);

  const actor = actorOf({ actorId: t.actorId, actorColumns: t.actorColumns });
  const deps: RawIntakeDeps = {
    base: R2_PUBLIC(),
    findByUrl: (url) => findWardrobeItemByUrl(db, account, url),
    exists: async (key) => (await headR2(key)) !== null,
    put: async (key, bytes, contentType) => {
      await putBytesToR2(key, bytes, contentType);
    },
    // as POST /api/wardrobe records an outfit upload (last in its folder); conflict-safe on the unique (user_id, url)
    // index — a row another call made meanwhile is read back as "already"
    insert: async ({ url, name, width, height, labels }) => {
      const sort = await nextWardrobeSort(db, account, "outfit", RAW_INTAKE_FOLDER);
      const { data, error } = await db
        .from("wardrobe_items")
        .upsert(
          [{ user_id: account, kind: "outfit", folder: RAW_INTAKE_FOLDER, url, name, width, height, sort, labels, made_by: "agent", ...(actor ? { uploaded_by: actor } : {}) }],
          { onConflict: "user_id,url", ignoreDuplicates: true },
        )
        .select(WARDROBE_COLS);
      if (error) throw wardrobeDbError(error);
      const row = ((data ?? []) as Obj[])[0];
      if (row) return toWardrobeItem(row);
      const theirs = await findWardrobeItemByUrl(db, account, url);
      if (!theirs) throw new Error("wardrobe_items insert: the row is missing from the answer");
      return { ...theirs, already: true };
    },
    characters: async () => {
      const { data, error } = await db.from("characters").select("id, name, settings").eq("user_id", account);
      if (error) throw new Error(`characters read: ${error.message}`);
      return ((data ?? []) as Obj[]).map((r) => ({ id: String(r.id), name: typeof r.name === "string" ? r.name : "", retired: isRetired(r.settings) }));
    },
    holders: async (itemId) => new Set(((await linksOf(db, account, [itemId])).get(itemId.toLowerCase()) ?? []).map((l) => l.character.toLowerCase())),
    link: (itemId, characterId, path) => writeCharacterLinks(db, account, actor, { itemIds: [itemId], characterId, on: true, path }),
  };

  try {
    const out = await intakeRawOutfit(deps, account, read.ok);
    if ("error" in out) return no(out.status, out.code, out.error);
    // the display variant warmed after the answer (as Save to Library does) — errors swallowed
    if (!out.already) after(() => warmDisplayVariants([out.url]).then(() => undefined, () => undefined));
    // RS1 (2026-12-08, Adam): every intake picture (linked or not) is sorted once — a person, or the clothes alone (a
    // product picture → Clean); one already sorted or being sorted is left as it is (rawSortServer.ts startRawSort)
    after(() => startRawSort(db, { id: account, actorId: t.actorId, actorColumns: t.actorColumns, role: t.role }, [out.id]).then(() => undefined));
    return NextResponse.json(out);
  } catch (err) {
    console.error(`raw-outfits: the intake failed (token ${t.tokenId}): ${errorMessage(err)}`);
    return no(500, "server_error", errorMessage(err));
  }
}

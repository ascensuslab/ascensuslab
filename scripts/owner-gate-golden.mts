// Owner gate golden (wave 4 A13, 2026-12-12 — docs/changes/2026-12-12-wave4-owner-gate-cache.md): voice/ownerGate.ts
// agencyOwner, the seat read behind the RealVoice / Dubbing gate that the (app) layout asks on EVERY page, and behind
// the models sync. Offline: Supabase's REST is a fake fetch here (nothing leaves the process).   npx tsx scripts/owner-gate-golden.mts
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://owner-gate.golden.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "golden-service-key";
delete process.env.AGENCY_TEAM_ACCOUNT_ID;

let pass = 0;
const fails: string[] = [];
const check = (what: string, ok: boolean, detail?: unknown) => {
  if (ok) pass++;
  else fails.push(`${what}${detail === undefined ? "" : ` — ${JSON.stringify(detail).slice(0, 300)}`}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${what}`);
};

const reads: string[] = [];
let seat: { role: string; removed_at: string | null } | null = null;
let down = false;
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (!url.startsWith("https://owner-gate.golden.test/rest/v1/account_members")) throw new Error(`golden: unexpected fetch ${url}`);
  reads.push(new URL(url).searchParams.get("member_user_id") ?? "");
  if (down) return Response.json({ code: "PGRST000", message: "down" }, { status: 400 });
  return Response.json(seat, { status: 200, headers: { "content-range": "0-0/1" } });
}) as typeof fetch;

const { agencyOwner, rvAllowedFor } = await import("@/lib/voice/ownerGate");
const { AGENCY_TEAM_ACCOUNT_ID } = await import("@/lib/voice/gate");
const owner = agencyOwner as (personId: string, o?: { fresh?: boolean }) => Promise<boolean>;
const P = "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa";
const Q = "bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb";

// the read itself (as before)
seat = { role: "owner", removed_at: null };
check("an owner seat on the agency's account: yes (one read)", (await owner(P)) === true && reads.length === 1, reads);
check("the agency's account itself: yes, no read", (await owner(AGENCY_TEAM_ACCOUNT_ID)) === true && reads.length === 1, reads);

// A13: the (app) layout asks on every page — the answer is kept a minute per person, a page after a page reads nothing
reads.length = 0;
seat = null;
const a = await rvAllowedFor("someone@gmail.com", Q);
const b = await rvAllowedFor("someone@gmail.com", Q);
const c = await rvAllowedFor("someone@gmail.com", Q);
check("A13 three pages in a row for one person: one seat read (the answer kept), the same answer", a === false && b === false && c === false && reads.length === 1, { a, b, c, reads });
reads.length = 0;
check("A13 a kept yes stays yes without a read", (await owner(P)) === true && reads.length === 0, reads);
seat = { role: "owner", removed_at: null };
check("A13 the models sync's POST asks fresh: a read every time", (await owner(P, { fresh: true })) === true && (await owner(P, { fresh: true })) === true && reads.length === 2, reads);
reads.length = 0;
down = true;
const R = "cccccccc-3333-4333-8333-cccccccccccc";
const off1 = await owner(R);
down = false;
seat = { role: "owner", removed_at: null };
const on2 = await owner(R);
check("A13 an unreadable seat is off (fails closed) and NOT kept: the next page reads again", off1 === false && on2 === true && reads.length === 2, { off1, on2, reads });

// A13: the agency account from the env when set (staging's own team account), else the production one
reads.length = 0;
seat = null;
const STAGING = "dddddddd-4444-4444-8444-dddddddddddd";
process.env.AGENCY_TEAM_ACCOUNT_ID = STAGING;
const s1 = await owner(STAGING, { fresh: true });
check("A13 AGENCY_TEAM_ACCOUNT_ID set: that account is the agency (staging can pass)", s1 === true && reads.length === 0, { s1, reads });
process.env.AGENCY_TEAM_ACCOUNT_ID = "not-a-uuid";
const s2 = await owner(STAGING, { fresh: true });
const s3 = await owner(AGENCY_TEAM_ACCOUNT_ID, { fresh: true });
check("A13 a malformed AGENCY_TEAM_ACCOUNT_ID is ignored: the production account", s2 === false && s3 === true, { s2, s3 });
delete process.env.AGENCY_TEAM_ACCOUNT_ID;

console.log(`\nowner-gate golden: ${pass}/${pass + fails.length} passed`);
if (fails.length) {
  for (const f of fails) console.log(`  ✗ ${f}`);
  process.exit(1);
}

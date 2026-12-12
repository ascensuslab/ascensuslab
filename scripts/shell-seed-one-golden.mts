// OP9 (ii) golden (2026-12-12): the (app) layout's reads in ONE call (public.shell_seed, supabase/2026-12-12-op9-shell-seed.sql)
// give exactly what today's reads give — the profile, the key states, the ambient still, the team seed, the RV gate and the
// agency seat — for every kind of person, through the same pure shaping. A fake PostgREST answers both ways from the same
// tables: the REST reads by their real filters (eq / is / not.is / in, order, limit, select), and rpc/shell_seed by a JS
// copy of the SQL (its clauses pinned against the file below; the prod parity script, scripts/shell-seed-parity.mts, runs
// the real SQL against today's reads for every person with a session). And the fallback: the function missing (PGRST202,
// 42883), an error, an answer of another shape or none in time → null, so the layout reads as before; each logged once.

import { readFileSync } from "node:fs";
import type { ShellProfile } from "../src/lib/shell/shellSeed";

let pass = 0;
let fail = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`);
  }
};

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://shellseedonegolden000.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "golden-anon";
process.env.SUPABASE_SERVICE_ROLE_KEY = "golden-service";
process.env.RV_PREVIEW_EMAILS = "bo@agency.test, listed@clients.realstagram.ai";
delete process.env.AGENCY_TEAM_ACCOUNT_ID;
const logs: string[] = [];
console.error = (...a: unknown[]) => void logs.push(a.map(String).join(" "));

const { storageBase } = await import("../src/lib/brand");
const S = await import("../src/lib/shell/shellSeed");
const { agencyAccountId, agencySeatOf, resetKeptSeats } = await import("../src/lib/voice/ownerGate");
const { TEAM_COPY } = await import("../src/lib/team");
const ST = storageBase();
const AG = agencyAccountId();

// ── the tables ──────────────────────────────────────────────────────────────────────────────────────────────────────
type Row = Record<string, unknown>;
const id = (n: number) => `0000000${n.toString(16)}`.slice(-8) + "-0000-4000-8000-00000000000" + (n % 10);
const [P1, P2, P3, P4, P5, P6, P7, P8, P9, P10, P11] = Array.from({ length: 11 }, (_, i) => id(i + 1));
const T = id(0x21), U = id(0x22), V = id(0x23), V2 = id(0x24), W = id(0x25), P12 = id(12);
const at = (d: number, h = 0) => `2026-12-${String(d).padStart(2, "0")}T${String(h).padStart(2, "0")}:00:00.123456+00:00`;
const tables: Record<string, Row[]> = {
  profiles: [
    { id: P1, username: "  Ana  ", is_active: true, account_id: P1 },
    { id: P2, username: "Bo", is_active: true, account_id: T },
    { id: T, username: "Studio T", is_active: true, account_id: T },
    { id: P4, username: "Di", is_active: true, account_id: P4 },
    { id: P5, username: "   ", is_active: true, account_id: P5 },
    { id: P6, username: "Owner Six", is_active: true, account_id: AG },
    { id: P7, username: "Seven", is_active: true, account_id: P7 },
    { id: P8, username: "Eight", is_active: false, account_id: P8 },
    // P9: no profile row at all
    { id: P10, username: "Ten", is_active: null, account_id: P10 },
    { id: P11, username: null, is_active: true, account_id: P11 },
    { id: AG, username: "Agency", is_active: true, account_id: AG },
    { id: P12, username: "Twelve", is_active: true, account_id: P12 },
  ],
  provider_keys: [
    { id: "k1", user_id: P1, name: "Main", key_last4: "1111", active: true, created_at: at(1), deleted_at: null, extra: null, provider: "atlas", key_ciphertext: "SECRET" },
    { id: "k2", user_id: P1, name: "Old", key_last4: "2222", active: false, created_at: at(2), deleted_at: at(3), extra: null, provider: "atlas", key_ciphertext: "SECRET" },
    { id: "k3", user_id: P1, name: null, key_last4: null, active: true, created_at: at(4), deleted_at: null, extra: { region: "eu" }, provider: "openrouter", key_ciphertext: "SECRET" },
    { id: "k4", user_id: P1, name: "Odd", key_last4: "4444", active: true, created_at: at(5), deleted_at: null, extra: null, provider: "zzz-unknown", key_ciphertext: "SECRET" },
    { id: "k5", user_id: T, name: "Team key", key_last4: "5555", active: true, created_at: at(6), deleted_at: null, extra: null, provider: "atlas", key_ciphertext: "SECRET" },
    { id: "k6", user_id: P2, name: "Bo's own", key_last4: "6666", active: true, created_at: at(6), deleted_at: null, extra: null, provider: "atlas", key_ciphertext: "SECRET" },
    { id: "k7", user_id: AG, name: "Agency key", key_last4: "7777", active: true, created_at: at(7), deleted_at: null, extra: null, provider: "atlas", key_ciphertext: "SECRET" },
  ],
  generations: [
    // P1: the newest rows are a failed one, a finished one with no urls, another host's picture, a 3D file, then a video
    { id: "g1", user_id: P1, status: "failed", image_urls: [`${ST}/u/failed.png`], created_at: at(20) },
    { id: "g2", user_id: P1, status: "completed", image_urls: null, created_at: at(19) },
    { id: "g3", user_id: P1, status: "completed", image_urls: ["https://example.com/elsewhere.png"], created_at: at(18) },
    { id: "g4", user_id: P1, status: "completed", image_urls: [`${ST}/u/model.glb`], created_at: at(17) },
    { id: "g5", user_id: P1, status: "completed", image_urls: [`${ST}/u/clip.mp4`, `${ST}/u/pic.png`], created_at: at(16) },
    ...Array.from({ length: 12 }, (_, i) => ({ id: `gp${i}`, user_id: P1, status: "completed", image_urls: [`${ST}/u/p${i}.webp`], created_at: at(15 - i) })),
    // T (the team's rows; Bo's own id holds none — every row's user_id is the account)
    { id: "gt1", user_id: T, status: "completed", image_urls: [`${ST}/t/team.jpg`], created_at: at(10) },
    // P11: only rows past the ten newest have a usable output → no still
    ...Array.from({ length: 10 }, (_, i) => ({ id: `gx${i}`, user_id: P11, status: "completed", image_urls: ["https://example.com/x.png"], created_at: at(20, i) })),
    { id: "gx-old", user_id: P11, status: "completed", image_urls: [`${ST}/u/old.png`], created_at: at(1) },
    { id: "gag", user_id: AG, status: "completed", image_urls: [`${ST}/a/agency.png`], created_at: at(9) },
  ],
  account_members: [
    { id: "m1", account_id: P1, member_user_id: P1, role: "owner", display_name: "Ana's", daily_cap_usd: 25, added_at: at(1), removed_at: null },
    { id: "m2", account_id: T, member_user_id: T, role: "owner", display_name: "Studio T", daily_cap_usd: 25, added_at: at(1), removed_at: null },
    { id: "m3", account_id: T, member_user_id: P2, role: "member", display_name: "Bo", daily_cap_usd: 40.5, added_at: at(3), removed_at: null },
    { id: "m4", account_id: T, member_user_id: P3, role: "member", display_name: "Cy", daily_cap_usd: 25, added_at: at(2), removed_at: at(4) },
    { id: "m5", account_id: U, member_user_id: U, role: "owner", display_name: "  Agency U  ", daily_cap_usd: 25, added_at: at(1), removed_at: null },
    { id: "m6", account_id: U, member_user_id: P4, role: "member", display_name: "Di", daily_cap_usd: 25, added_at: at(2), removed_at: null },
    { id: "m7", account_id: V, member_user_id: P5, role: "member", display_name: "Five", daily_cap_usd: 25, added_at: at(2), removed_at: null },
    { id: "m8", account_id: AG, member_user_id: AG, role: "owner", display_name: "Agency", daily_cap_usd: 25, added_at: at(1), removed_at: null },
    { id: "m9", account_id: AG, member_user_id: P6, role: "owner", display_name: "Owner Six", daily_cap_usd: 25, added_at: at(2), removed_at: null },
    { id: "m10", account_id: AG, member_user_id: P7, role: "owner", display_name: "Seven", daily_cap_usd: 25, added_at: at(3), removed_at: at(5) },
    { id: "m11", account_id: AG, member_user_id: P10, role: "owner", display_name: "Ten", daily_cap_usd: 25, added_at: at(4), removed_at: null },
    { id: "m12", account_id: P8, member_user_id: P8, role: "owner", display_name: "Eight", daily_cap_usd: 25, added_at: at(1), removed_at: null },
    // the names rule (the audit's plant on #362): V2 has NO self row; its id is a member of ANOTHER account (W). Only a
    // seat account's self row names it, so P12's team V2 stays unnamed (that row is W's, not V2's name)
    { id: "m13", account_id: V2, member_user_id: P12, role: "member", display_name: "Twelve", daily_cap_usd: 25, added_at: at(2), removed_at: null },
    { id: "m14", account_id: W, member_user_id: V2, role: "member", display_name: "V2 as a member of W", daily_cap_usd: 25, added_at: at(2), removed_at: null },
  ],
};

// ── the fake PostgREST ──────────────────────────────────────────────────────────────────────────────────────────────
const pick = (r: Row, cols: string[]) => Object.fromEntries(cols.map((c) => [c, r[c] ?? null]));
const byKey = (k: string, dir: "asc" | "desc") => (a: Row, b: Row) => (String(a[k]) < String(b[k]) ? -1 : String(a[k]) > String(b[k]) ? 1 : 0) * (dir === "asc" ? 1 : -1);
const inList = (v: string) => v.slice(4, -1).split(",").map((s) => s.replace(/^"|"$/g, ""));
function restRead(table: string, u: URL): Row[] {
  let rows = [...(tables[table] ?? [])];
  let cols: string[] = [];
  let order: [string, "asc" | "desc"] | null = null;
  let limit = Infinity;
  for (const [k, v] of u.searchParams.entries()) {
    if (k === "select") cols = v.split(",").map((s) => s.trim());
    else if (k === "order") order = v.split(".") as [string, "asc" | "desc"];
    else if (k === "limit") limit = Number(v);
    else if (v.startsWith("eq.")) rows = rows.filter((r) => String(r[k]) === v.slice(3));
    else if (v === "is.null") rows = rows.filter((r) => r[k] == null);
    else if (v === "not.is.null") rows = rows.filter((r) => r[k] != null);
    else if (v.startsWith("in.(")) rows = rows.filter((r) => inList(v).includes(String(r[k])));
    else throw new Error(`the fake does not know the filter ${k}=${v}`);
  }
  if (order) rows.sort(byKey(order[0], order[1]));
  return rows.slice(0, limit).map((r) => pick(r, cols));
}
// the SQL of shell_seed, clause by clause (pinned against the file below)
function shellSeedSql({ p_person, p_agency }: { p_person: string; p_agency: string }) {
  const M = tables.account_members;
  const prof = tables.profiles.find((p) => p.id === p_person) ?? null;
  const acc = (prof?.account_id as string | null | undefined) ?? p_person;
  const myseats = M.filter((m) => m.member_user_id === p_person && m.removed_at == null).slice(0, 50);
  const ag = M.find((a) => a.account_id === p_agency && a.member_user_id === p_person);
  return {
    profile: prof ? pick(prof, ["username", "is_active", "account_id"]) : null,
    keys: tables.provider_keys.filter((k) => k.user_id === acc).sort(byKey("created_at", "asc")).map((k) => pick(k, ["id", "name", "key_last4", "active", "created_at", "deleted_at", "extra", "provider"])),
    ambient: tables.generations.filter((g) => g.user_id === acc && g.status === "completed" && g.image_urls != null).sort(byKey("created_at", "desc")).slice(0, 10).map((g) => ({ image_urls: g.image_urls })),
    members: M.filter((m) => m.account_id === acc).sort(byKey("added_at", "asc")).slice(0, 500).map((m) => pick(m, ["member_user_id", "role", "display_name", "daily_cap_usd", "added_at", "removed_at"])),
    seats: myseats.map((s) => pick(s, ["account_id", "role", "removed_at"])),
    names: M.filter((n) => myseats.some((s) => s.account_id === n.member_user_id) && n.member_user_id === n.account_id).map((n) => pick(n, ["account_id", "member_user_id", "display_name"])),
    agency_seat: ag ? pick(ag, ["role", "removed_at"]) : null,
  };
}

type FnMode = "ok" | "PGRST202" | "42883" | "error" | "shape" | "hang";
let fnMode: FnMode = "ok";
const asked: { path: string; body: unknown; query?: string }[] = [];
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const u = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
  const path = u.pathname.replace("/rest/v1/", "");
  asked.push({ path, body, query: decodeURIComponent(u.search) });
  if (path === "rpc/shell_seed") {
    if (fnMode === "PGRST202") return json({ code: "PGRST202", message: "Could not find the function public.shell_seed(p_agency, p_person) in the schema cache", details: null, hint: null }, 404);
    if (fnMode === "42883") return json({ code: "42883", message: "function public.shell_seed(uuid, uuid) does not exist", details: null, hint: null }, 404);
    if (fnMode === "error") return json({ code: "XX000", message: "boom", details: null, hint: null }, 500);
    if (fnMode === "shape") return json([]);
    if (fnMode === "hang") return new Promise<Response>(() => {});
    return json(shellSeedSql(body));
  }
  const rows = restRead(path, u);
  const one = (new Headers(init?.headers).get("accept") ?? "").includes("vnd.pgrst.object");
  return json(one ? (rows[0] ?? null) : rows);
}) as typeof fetch;

// ── the two ways, as the layout runs them ───────────────────────────────────────────────────────────────────────────
type Who = { id: string; email: string | null };
const whoOf = (p: { name: string | null; accountId: string }, w: Who) => {
  const display = p.name ?? w.email ?? "";
  return { accountId: p.accountId, userId: w.id, display, email: w.email, role: (p.accountId === w.id ? "owner" : "manager") as "owner" | "manager" };
};
async function today(w: Who) {
  resetKeptSeats(); // each way starts as a new process would: no seat kept from the other
  const profile = await S.readShellProfile(w.id);
  return [profile, await S.readShellRest(whoOf(profile, w))];
}
async function oneCall(w: Who) {
  resetKeptSeats();
  const one = await S.readShellOne(w.id);
  if (!one) return "null";
  return [one.profile, await S.shellRestOf(one.rows, whoOf(one.profile, w))];
}
/** the layout's own composition (src/app/(app)/layout.tsx): the one call, else the reads */
async function layout(w: Who) {
  resetKeptSeats();
  const one = await S.readShellOne(w.id);
  const profile = one?.profile ?? (await S.readShellProfile(w.id));
  const who = whoOf(profile, w);
  return [profile, await (one ? S.shellRestOf(one.rows, who) : S.readShellRest(who))];
}

const people: [string, Who][] = [
  ["an owner on their own (a padded name, keys of 3 providers + an unknown one, a deleted key, the still past a failed row / no urls / another host / a 3D file → a video's poster)", { id: P1, email: "ana@gmail.test" }],
  ["a manager in a team (acts for the team: its keys, its still, its people; a removed member; listed for RV)", { id: P2, email: "bo@agency.test" }],
  ["the team account itself (owner; its self row names it)", { id: T, email: "team-t@gmail.test" }],
  ["a person on their own account with a seat on another team (named by that team's self row: the names read)", { id: P4, email: "di@gmail.test" }],
  ["a seat on a team with no self row (the unnamed team) and a blank name", { id: P5, email: null }],
  ["an owner seat on the agency (acts for the agency; the seat → RV)", { id: P6, email: "six@gmail.test" }],
  ["a REMOVED owner seat on the agency (no seat, no RV)", { id: P7, email: "seven@gmail.test" }],
  ["a deactivated account", { id: P8, email: "eight@gmail.test" }],
  ["a person with no profile row and nothing else", { id: P9, email: "nine@gmail.test" }],
  ["a client login with an agency owner seat (seat yes, RV no) and is_active null", { id: P10, email: "ten@clients.realstagram.ai" }],
  ["no usable output in the ten newest rows (no still) and a null username", { id: P11, email: "eleven@gmail.test" }],
  ["the agency account itself (its own seat)", { id: AG, email: "team@gmail.test" }],
  ["a listed email on the client domain (never RV)", { id: P1.replace(/1$/, "0"), email: "listed@clients.realstagram.ai" }],
  ["a seat on a team whose id is only another account's member (no self row: unnamed — the names read finds a row that is not its name)", { id: P12, email: "twelve@gmail.test" }],
];

S.resetShellFn();
fnMode = "ok";
for (const [what, w] of people) {
  asked.length = 0;
  const a = await today(w);
  const nToday = asked.length;
  asked.length = 0;
  const b = await oneCall(w);
  check(`parity: ${what}`, b, a);
  check(`one request instead of ${nToday}: ${what.split(" (")[0]}`, [asked.length, asked[0]?.path, asked[0]?.body], [1, "rpc/shell_seed", { p_person: w.id, p_agency: AG }]);
}
{
  // the answers themselves, so a parity of two wrong answers turns red too
  const [p1, [k1, amb1, team1, rv1, seat1]] = (await oneCall(people[0][1])) as [ShellProfile, [Record<string, { keys: unknown[]; deleted: unknown[] }>, string | null, { mode: boolean }, boolean, boolean]];
  check("Ana: the trimmed name, her own account; Atlas has one live key and the deleted one, OpenRouter one; the still = the video's poster at 400 px; no team, no RV, no seat", [p1.name, p1.accountId === P1, k1.atlas?.keys.length, k1.atlas?.deleted.length, k1.openrouter?.keys.length, !!amb1 && amb1.includes("clip") && amb1.includes("400"), team1.mode, rv1, seat1], ["Ana", true, 1, 1, 1, true, false, false, false]);
  const [p2, [, amb2, team2, rv2]] = (await oneCall(people[1][1])) as [ShellProfile, [unknown, string | null, { mode: boolean; role: string; people: { id: string }[]; account: { name: string } }, boolean]];
  check("Bo: acts for the team (its still, team mode as a member, the removed member left out, the team's name); RV by the list", [p2.accountId === T, !!amb2 && amb2.includes("team"), team2.mode, team2.role, team2.people.map((p) => p.id).includes(P3), team2.account.name, rv2], [true, true, true, "manager", false, "Studio T", true]);
  const [, [, , team4]] = (await oneCall(people[3][1])) as [unknown, [unknown, unknown, { workspaces: { teams: { id: string; name: string }[] } }]];
  const [, [, , team5]] = (await oneCall(people[4][1])) as [unknown, [unknown, unknown, { workspaces: { teams: { id: string; name: string }[] } }]];
  const [, [, , team12]] = (await today(people[13][1])) as [unknown, [unknown, unknown, { workspaces: { teams: { id: string; name: string }[] } }]];
  asked.length = 0;
  await today(people[13][1]);
  check("the reads (the fallback): only a seat account's SELF row names it — a row of another account with that member id does not (and the names read was made)", [team12.workspaces.teams, asked.some((a) => a.path === "account_members" && (a.query ?? "").includes(`member_user_id=in.(${V2})`))], [[{ id: V2, name: TEAM_COPY.unnamedTeam, role: "manager" }], true]);
  check("Di's seat is named by its team's self row; Five's team has none (unnamed)", [team4.workspaces.teams, team5.workspaces.teams.map((t) => t.name)], [[{ id: U, name: "Agency U", role: "manager" }], [TEAM_COPY.unnamedTeam]]);
  const seatOf = async (i: number) => ((await oneCall(people[i][1])) as [unknown, [unknown, unknown, unknown, boolean, boolean]])[1].slice(3);
  check("the agency seat and RV: owner seat [RV, seat] / removed / client login / the agency itself", [await seatOf(5), await seatOf(6), await seatOf(9), await seatOf(11)], [[true, true], [false, false], [false, true], [true, true]]);
  const p8 = (await oneCall(people[7][1])) as [ShellProfile];
  check("a deactivated account reads deactivated (the kill switch has it before the first byte)", p8[0].deactivated, true);
  check("no key ever carries its ciphertext (the rows the function answers have no such column)", JSON.stringify(shellSeedSql({ p_person: P1, p_agency: AG })).includes("SECRET"), false);
}

// ── the fallback: missing / an error / another shape / no answer → null, the layout reads as before; logged once ───────
for (const mode of ["PGRST202", "42883", "error", "shape"] as const) {
  S.resetShellFn();
  logs.length = 0;
  fnMode = mode;
  const w = people[1][1];
  asked.length = 0;
  const first = await S.readShellOne(w.id);
  const asked1 = asked.length;
  const second = await S.readShellOne(w.id);
  const asked2 = asked.length - asked1;
  const missing = mode === "PGRST202" || mode === "42883";
  check(`${mode}: null twice, logged once; the second call ${missing ? "does not ask (asked again only after a minute)" : "asks again"}`, [first, second, asked1, asked2, logs.filter((l) => l.includes("shell_seed")).length], [null, null, 1, missing ? 0 : 1, 1]);
  fnMode = "ok";
  const fresh = await today(w);
  fnMode = mode;
  logs.length = 0;
  check(`${mode}: the layout gives today's values (its reads as before)`, await layout(w), fresh);
  check(`${mode}: … and logs nothing more in this process`, logs.filter((l) => l.includes("shell_seed")).length, 0);
}
{
  // a missing function is asked again after SHELL_FN_RETRY_MS (it appears after the apply without a redeploy)
  S.resetShellFn();
  fnMode = "PGRST202";
  await S.readShellOne(P2);
  fnMode = "ok";
  asked.length = 0;
  const soon = await S.readShellOne(P2, S.SHELL_READ_MS, () => Date.now() + S.SHELL_FN_RETRY_MS - 1000);
  const later = await S.readShellOne(P2, S.SHELL_READ_MS, () => Date.now() + S.SHELL_FN_RETRY_MS + 1000);
  check("missing: not asked within the minute, asked after it (and then used)", [soon, asked.length, later?.profile.accountId === T, S.SHELL_FN_RETRY_MS], [null, 1, true, 60_000]);
}
{
  // the audit's note on #362: a hung call costs its OWN deadline (1.5 s, not the reads' 3 s), once a minute per instance
  S.resetShellFn();
  logs.length = 0;
  fnMode = "hang";
  const t0 = Date.now();
  const hung = await S.readShellOne(P2, 60);
  const ms = Date.now() - t0;
  check("no answer in time → null at the deadline (then the reads, each bounded as before), logged once", [hung, ms >= 55 && ms < 1000, logs.filter((l) => l.includes("shell_seed")).length], [null, true, 1]);
  asked.length = 0;
  const t1 = Date.now();
  const again = await S.readShellOne(P2, 60);
  const soon = await S.readShellOne(P2, 60, () => Date.now() + S.SHELL_FN_RETRY_MS - 1000);
  check("after a timeout: not asked again within the minute (no wait, no request), nothing more logged", [again, soon, asked.length, Date.now() - t1 < 40, logs.filter((l) => l.includes("shell_seed")).length], [null, null, 0, true, 1]);
  const hungAgain = await S.readShellOne(P2, 60, () => Date.now() + S.SHELL_FN_RETRY_MS + 1000);
  check("…asked again after the minute; a second timeout is not logged again", [hungAgain, asked.length, logs.filter((l) => l.includes("shell_seed")).length], [null, 1, 1]);
  fnMode = "ok";
  const later = await S.readShellOne(P2, 60, () => Date.now() + 2 * S.SHELL_FN_RETRY_MS + 5000);
  check("…and once it answers, it is used", [later?.profile.accountId === T, asked.length], [true, 2]);
  check("the one call's own deadline is 1.5 s (the reads keep 3 s), and it is readShellOne's default", [S.SHELL_FN_MS, S.SHELL_READ_MS, /export async function readShellOne\(userId: string, ms = SHELL_FN_MS,/.test(readFileSync("src/lib/shell/shellSeed.ts", "utf8"))], [1500, 3000, true]);
  S.resetShellFn();
}
{
  // a call that answers AFTER the deadline with an error or another shape: no unhandled rejection, nothing more logged
  let unhandled = 0;
  const onUnhandled = () => void unhandled++;
  process.on("unhandledRejection", onUnhandled);
  for (const late of ["error", "shape"] as const) {
    S.resetShellFn();
    logs.length = 0;
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const was = globalThis.fetch;
    globalThis.fetch = (async () => {
      await gate;
      return late === "error" ? json({ code: "XX000", message: "late boom", details: null, hint: null }, 500) : json([]);
    }) as typeof fetch;
    const r = await S.readShellOne(P2, 30);
    release();
    await new Promise((res) => setTimeout(res, 50));
    globalThis.fetch = was;
    check(`a call that fails after the deadline (${late}): null at the deadline, no unhandled rejection, only the timeout logged`, [r, unhandled, logs.filter((l) => l.includes("shell_seed")).length], [null, 0, 1]);
  }
  process.off("unhandledRejection", onUnhandled);
  S.resetShellFn();
  check("the late call's rejection is caught where it is made", /void call\.catch\(\(\) => \{\}\);/.test(readFileSync("src/lib/shell/shellSeed.ts", "utf8")), true);
}
check("the answer's shape is checked (a profile or null, a seat or null, five lists)", [
  S.isShellSeedRows(shellSeedSql({ p_person: P1, p_agency: AG })), S.isShellSeedRows({ ...shellSeedSql({ p_person: P1, p_agency: AG }), names: null }),
  S.isShellSeedRows([]), S.isShellSeedRows(null), S.isShellSeedRows({ ...shellSeedSql({ p_person: P1, p_agency: AG }), profile: "x" }),
], [true, false, false, false, false]);
check("missing = PGRST202 or 42883 only", [S.fnMissing({ code: "PGRST202" }), S.fnMissing({ code: "42883" }), S.fnMissing({ code: "42501" }), S.fnMissing(null)], [true, true, false, false]);
check("agencySeatOf follows the env's agency account (staging) like readSeat", [agencySeatOf(T, null, { AGENCY_TEAM_ACCOUNT_ID: T }), agencySeatOf(T, null, {}), agencySeatOf("", { role: "owner", removed_at: null })], [true, false, false]);

// ── the SQL file: the shape the audit asked for, and the clauses the JS copy above follows ──────────────────────────
{
  const sql = readFileSync("supabase/2026-12-12-op9-shell-seed.sql", "utf8");
  const code = sql.replace(/--.*$/gm, "").replace(/\s+/g, " ").toLowerCase();
  check("the SQL: header, create or replace, stable, security invoker, search_path = public, pg_temp, json", [
    sql.startsWith("-- FOR DANIEL TO REVIEW AND RUN"),
    code.includes("create or replace function public.shell_seed(p_person uuid, p_agency uuid) returns json language sql stable security invoker set search_path = public, pg_temp as $$"),
  ], [true, true]);
  check("the SQL: EXECUTE revoked from public, anon and authenticated, granted to the service role only", [
    code.includes("revoke all on function public.shell_seed(uuid, uuid) from public, anon, authenticated;"),
    code.includes("grant execute on function public.shell_seed(uuid, uuid) to service_role;"),
    (code.match(/\bgrant\b/g) ?? []).length,
  ], [true, true, 1]);
  check("the SQL: read only (no write of any kind) and never the key itself", [/\b(insert|update|delete|truncate|alter|drop|security definer)\b/.test(code), code.includes("ciphertext")], [false, false]);
  const clauses = [
    "select p.username, p.is_active, p.account_id from public.profiles p where p.id = p_person",
    "select coalesce((select account_id from prof), p_person) as id",
    "where m.member_user_id = p_person and m.removed_at is null limit 50",
    "'provider', k.provider) order by k.created_at), '[]'::json) from public.provider_keys k where k.user_id = (select id from acc)",
    "where user_id = (select id from acc) and status = 'completed' and image_urls is not null order by created_at desc limit 10",
    "json_agg(json_build_object('image_urls', g.image_urls) order by g.created_at desc)",
    "from public.account_members where account_id = (select id from acc) order by added_at limit 500",
    "where n.member_user_id in (select account_id from myseats) and n.member_user_id = n.account_id",
    "'member_user_id', n.member_user_id",
    "from public.account_members a where a.account_id = p_agency and a.member_user_id = p_person",
  ];
  check("the SQL holds every clause the JS copy follows", clauses.filter((c) => !code.includes(c)), []);
}

// ── wiring: the layout asks the function first and falls back to the reads ──────────────────────────────────────────
{
  const lay = readFileSync("src/app/(app)/layout.tsx", "utf8").replace(/^\s*\/\/.*$/gm, "");
  const at = (s: string) => lay.indexOf(s);
  const order = [
    "const one = await readShellOne(userId);",
    "const profile = one?.profile ?? (await readShellProfile(userId));",
    'if (profile.deactivated) redirect("/login?error=deactivated");',
    "rows={one?.rows ?? null}",
    "rows ? shellRestOf(rows, who) : readShellRest(who)",
  ].map(at);
  check("wiring: the one call → else the profile read → the kill switch → AppData: the rows' values, else the reads", order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1])), true);
}

console.log(`shell-seed-one golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);

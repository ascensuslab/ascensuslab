// TM1 — the team account golden (2026-11-04 — docs/TEAM.md; opus5-changes/2026-11-04-team-accounts/BRIEF.md §10). Offline,
// free, NO network (every fetch throws), no database: the session and the service-role client are fakes injected through
// apiRoute.setSessionDeps; the stores run on recording / in-memory fakes. The RLS itself cannot be tested offline — Fable
// walks it as the owner AND as a member on the production database.
//   A  requireActor / requireUser on a fake session + profile: an owner → the account is self; a member → the owner's
//      account, the person as the actor, their display name; before phase-by (no account_id column) → the owner of self,
//      actorColumns false; a removed member / a deactivated member / the owner's account off → 403; a read error → 503;
//      no profile → 403; no session → 401; the identity cached for ACTIVE_TTL_MS; currentActor never throws
//   B  team.ts: teamMode, actorOf, the Add form's rules, the cap's reader, create_member's refusals in words, the menu's
//      team line, "Saved by" only in team mode
//   C  the cap: memberCapRefusal (used up · would pass · exactly the cap), checkMemberCap (an owner never read; a member's
//      402 with the code; a read error → 503 in words), memberSpendToday on an in-memory account (each row once: started_by,
//      the person's tokens, the person's runs; the steps' own spend; another person's and yesterday's left out), capGuard
//   D  saved_by: dbSaved writes saved_by / created_by only with a person; the read asks saved_by only once the columns are
//      there; saveItems through the real dbSaved; groupSaves carries saved_by on a SaveRef only when it was read; readPeople
//   E  "Saved by" never on a tile (Daniel, 2026-11-04); once opened: the lightbox's meta line "<folder> · Saved by Daniel ·
//      4 Nov" (savedMetaOf — the line as before outside team mode) and SavedInRows' row (desktop + phone)
//   F  the Members box (MembersBoxView): the list, the role words, the cap, the not-set-up words; EM1: the Invite button and
//      form (Email · Name · Role · Daily cap for a member), no password field anywhere
//   G  the members route: no session → 401; a member → 403 in words on GET / POST / PATCH / DELETE; an owner's bad input → 400;
//      EM1: an invite from a personal account → 403
//   H  the account menu: "<person> · <account>" + the role in team mode; an individual account as before
//   I  the actor-site gate: `user.actorId` appears in exactly the files NOTES.md lists (the per-person tables + the actor
//      resolution); the stamps go through team.ts actorOf
//   K  the keys are the OWNER's to manage: /api/account/keys' writes 403 a member in words (GET stays); the MCP's key writes
//      refuse a member's token the same way (list / balance stay); the owner as before
//   J  the migration: phase-by's header, one transaction, idempotent, the policies by name, acting_account_id, create_member
//      (modelled on create_client: its checks, service_role only), claim_spend's widened lookup; the rollback keeps the data
//   L  (TM1e, 2026-11-04 late) personal / team: the seed's workspaces (a person on one team — in personal and in the team —,
//      a member, a solo person, a removed seat, a failed read), a seat's role from its row (TM1c's browser half), the menu's
//      switch rows (switchRowsOf); POST /api/account/switch through the fake session: personal → the own id written, a team
//      the person is on → its id, idempotent, a foreign id / a removed seat → 403 in words and nothing written, the team's
//      account off → 403, a bad body → 400, before phase-by → 503, the answer's shape, the identity forgotten (forgetSession)
//   M  (EM1, 2026-11-05) invite by email — POST /api/account/members through the fake session + a fake auth admin + a fake
//      anon client (teamStore.setInviteAnon): a new address → inviteUserByEmail with the name + redirectTo (/welcome), the
//      seat, the profile (a free username, the team as its account); an existing login → the sign-in link (shouldCreateUser
//      false, → the Feed) + the seat, nothing created, the profile untouched; a live seat → 409; a removed seat back (the
//      login never touched); a pending invite sent again; Supabase says "exists" after the listing → the existing path; a
//      personal account / a member → 403; bad input → 400 in words; the email rate limit → 429, nothing written;
//      readInviteInput, usernameCandidates; no mail key anywhere in src. EM1 follow-up: Remove never switches a login off — a
//      person acting for the team falls back to their personal account (profiles.account_id = their id), forgetSession
//   npm run team:golden        exit 0 = all passed; otherwise the failures, exit 1

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { SupabaseClient } from "@supabase/supabase-js";

type Obj = Record<string, unknown>;
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
globalThis.fetch = (async (input: unknown) => {
  throw new Error(`the team golden tried the network: ${String(input).slice(0, 80)}`);
}) as typeof fetch;

const ROOT = new URL("..", import.meta.url).pathname;
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");
let pass = 0;
const fails: string[] = [];
function check(name: string, cond: boolean, got?: unknown) {
  if (cond) {
    pass++;
    console.log(`PASS  ${name}`);
  } else {
    fails.push(name);
    console.log(`FAIL  ${name}${got === undefined ? "" : `\n      got ${String(JSON.stringify(got)).slice(0, 700)}`}`);
  }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const section = (s: string) => console.log(`· ${s}`);
// tsx loads a .tsx module as CommonJS: a default import is then the whole module
const pick = <T,>(m: unknown, k: string): T => {
  const o = m as Obj;
  return (o[k] ?? (o.default as Obj | undefined)?.[k]) as T;
};

const OWNER = "11111111-1111-4111-8111-111111111111";
const MEMBER = "22222222-2222-4222-8222-222222222222";
const OTHER = "33333333-3333-4333-8333-333333333333";
const ELSE = "44444444-4444-4444-8444-444444444444";

// ── an in-memory PostgREST-ish client: from(t).select().eq().in().gte().gt().is().order().range().limit() (+ maybeSingle,
//    upsert, insert, update, rpc) over fixture rows; JSON paths ("params->via->>token") read the row's params ──
type Tables = Record<string, Obj[]>;
type Q = { table: string; op: string; cols: string; filters: [string, string, unknown][]; range?: [number, number]; limit?: number; payload?: unknown };
function valueAt(row: Obj, key: string): unknown {
  if (!key.includes("->")) return row[key];
  const parts = key.split(/->>|->/);
  let v: unknown = row[parts[0]];
  for (const p of parts.slice(1)) v = v && typeof v === "object" ? (v as Obj)[p] : undefined;
  return v;
}
function memDb(tables: Tables, opts: { fail?: (q: Q) => { code?: string; message: string } | null } = {}) {
  const log: Q[] = [];
  const db = {
    from(table: string) {
      const q: Q = { table, op: "select", cols: "", filters: [] };
      log.push(q);
      const run = () => {
        const bad = opts.fail?.(q) ?? null;
        if (bad) return { data: null, error: bad };
        let rows = [...(tables[table] ?? [])];
        for (const [op, k, v] of q.filters) {
          rows = rows.filter((r) => {
            const x = valueAt(r, k);
            if (op === "eq") return x === v;
            if (op === "in") return (v as unknown[]).includes(x);
            if (op === "gte") return String(x) >= String(v);
            if (op === "gt") return Number(x) > Number(v);
            if (op === "is") return (x ?? null) === v;
            return true;
          });
        }
        if (q.range) rows = rows.slice(q.range[0], q.range[1] + 1);
        if (q.limit !== undefined) rows = rows.slice(0, q.limit);
        return { data: rows, error: null };
      };
      const api: Any = {
        select: (c: string) => ((q.cols = c), api),
        eq: (k: string, v: unknown) => (q.filters.push(["eq", k, v]), api),
        in: (k: string, v: unknown[]) => (q.filters.push(["in", k, v]), api),
        gte: (k: string, v: unknown) => (q.filters.push(["gte", k, v]), api),
        gt: (k: string, v: unknown) => (q.filters.push(["gt", k, v]), api),
        is: (k: string, v: unknown) => (q.filters.push(["is", k, v]), api),
        not: () => api,
        order: () => api,
        range: (a: number, b: number) => ((q.range = [a, b]), api),
        limit: (n: number) => ((q.limit = n), api),
        upsert: (p: unknown) => ((q.op = "upsert"), (q.payload = p), api),
        insert: (p: unknown) => ((q.op = "insert"), (q.payload = p), api),
        update: (p: unknown) => ((q.op = "update"), (q.payload = p), api),
        single: () => Promise.resolve(q.op === "select" ? { data: run().data?.[0] ?? null, error: run().error } : { data: { id: "new", ...(q.payload as Obj) }, error: null }),
        maybeSingle: () => {
          const r = run();
          return Promise.resolve({ data: r.data?.[0] ?? null, error: r.error });
        },
        then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => {
          if (q.op !== "select") return Promise.resolve({ data: Array.isArray(q.payload) ? q.payload.map((_, i) => ({ id: `s${i}` })) : [{ id: "s0" }], error: null }).then(res, rej);
          return Promise.resolve(run()).then(res, rej);
        },
      };
      return api;
    },
    rpc: async () => ({ data: null, error: { code: "PGRST202", message: "no function" } }),
  };
  return { db: db as unknown as SupabaseClient, log };
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("A requireActor / requireUser on a fake session");
const AR = await import("@/lib/apiRoute");
{
  const profiles = (over: Obj[] = []): Obj[] => [
    { id: OWNER, is_active: true, username: "daniel", account_id: OWNER },
    { id: MEMBER, is_active: true, username: "mia", account_id: OWNER },
    ...over,
  ];
  const members = (over: Partial<Obj> = {}): Obj[] => [
    { account_id: OWNER, member_user_id: OWNER, role: "owner", display_name: "Daniel", removed_at: null },
    { account_id: OWNER, member_user_id: MEMBER, role: "member", display_name: "Mia K.", removed_at: null, ...over },
  ];
  const as = (sub: string | null, tables: Tables, opts: Parameters<typeof memDb>[1] = {}) => {
    const m = memDb(tables, opts);
    AR.setSessionDeps({ claims: async () => (sub ? { sub, email: `${sub.slice(0, 4)}@clients.example.com` } : null), admin: () => m.db });
    return m;
  };

  as(OWNER, { profiles: profiles(), account_members: members() });
  let a = await AR.requireActor();
  check("A an owner → account = self, actor = self, role owner, actorColumns (phase-by there)",
    !a.refusal && a.account.id === OWNER && a.actor.id === OWNER && a.role === "owner" && a.actorColumns === true && a.actor.name === "daniel", a);

  let m = as(MEMBER, { profiles: profiles(), account_members: members() });
  a = await AR.requireActor();
  check("A a member → account = the OWNER's id, actor = the person, role member, their display name",
    !a.refusal && a.account.id === OWNER && a.actor.id === MEMBER && a.role === "member" && a.actor.name === "Mia K.", a);
  check("A a member's identity: the profile, then their account_members row + the account's own switch (three reads)",
    m.log.length === 3 && m.log[0].table === "profiles" && m.log.slice(1).map((q) => q.table).sort().join(",") === "account_members,profiles", m.log.map((q) => q.table));
  const u = await AR.requireActiveUser();
  check("A requireActiveUser keeps its shape: user.id = the ACCOUNT, user.actorId = the person, user.role, user.email the person's",
    !!u.user && u.user.id === OWNER && u.user.actorId === MEMBER && u.user.role === "member" && u.user.email === "2222@clients.example.com", u.user);
  check("A the identity is remembered (ACTIVE_TTL_MS): the second call read nothing", m.log.length === 3 && AR.ACTIVE_TTL_MS === 10_000, m.log.length);

  // before phase-by: profiles.account_id missing → the plain read; the person is the owner of their own account
  m = as(MEMBER, { profiles: profiles(), account_members: members() }, { fail: (q) => (q.table === "profiles" && q.cols.includes("account_id") ? { code: "42703", message: "column profiles.account_id does not exist" } : null) });
  a = await AR.requireActor();
  check("A phase-by not applied (42703 on account_id) → asked again without it; the owner of self, actorColumns false, no members read",
    !a.refusal && a.account.id === MEMBER && a.actor.id === MEMBER && a.role === "owner" && a.actorColumns === false && m.log.length === 2 && m.log.every((q) => q.table === "profiles"), { a, log: m.log.map((q) => q.cols) });
  const team = await import("@/lib/team");
  check("A … and nothing is stamped then (actorOf → null)", team.actorOf({ actorId: MEMBER, actorColumns: false }) === null);

  // the account_members row missing for an owner of self (an account made after the file ran): owner of self, no members read
  m = as(ELSE, { profiles: profiles([{ id: ELSE, is_active: true, username: "solo", account_id: ELSE }]), account_members: [] });
  a = await AR.requireActor();
  check("A no members row (an owner of self) → the owner of their own account; one read", !a.refusal && a.account.id === ELSE && a.role === "owner" && m.log.length === 1, a);

  const refusalOf = async () => {
    const r = await AR.requireActor();
    return r.refusal ? { status: r.refusal.status, body: await r.refusal.json() } : null;
  };
  as(MEMBER, { profiles: profiles(), account_members: members({ removed_at: "2026-11-04T12:00:00Z" }) });
  check("A a REMOVED member (removed_at) → 403 account deactivated", eq(await refusalOf(), { status: 403, body: { error: "account deactivated" } }));
  as(MEMBER, { profiles: profiles().map((p) => (p.id === MEMBER ? { ...p, is_active: false } : p)), account_members: members() });
  check("A a deactivated member (profiles.is_active false) → 403", (await refusalOf())?.status === 403);
  as(MEMBER, { profiles: profiles().map((p) => (p.id === OWNER ? { ...p, is_active: false } : p)), account_members: members() });
  check("A the OWNER's account switched off → the member is refused too (403)", eq(await refusalOf(), { status: 403, body: { error: "account deactivated" } }));
  as(MEMBER, { profiles: profiles(), account_members: members() }, { fail: (q) => (q.table === "account_members" ? { code: "57014", message: "timeout" } : null) });
  check("A a member whose row cannot be read → 503 (fails closed)", (await refusalOf())?.status === 503);
  as(OWNER, { profiles: profiles() }, { fail: (q) => (q.table === "profiles" ? { code: "57014", message: "timeout" } : null) });
  check("A the profile cannot be read → 503 the account could not be checked", eq(await refusalOf(), { status: 503, body: { error: AR.ACCOUNT_UNCHECKED } }));
  as(OTHER, { profiles: profiles() });
  check("A no profile row → 403 account not found", eq(await refusalOf(), { status: 403, body: { error: AR.ACCOUNT_MISSING } }));
  as(null, { profiles: profiles() });
  check("A no session → 401 not signed in", eq(await refusalOf(), { status: 401, body: { error: "not signed in" } }));
  as(null, { profiles: profiles() });
  check("A currentActor(): no session → null (never throws)", (await AR.currentActor()) === null);
  AR.setSessionDeps({ claims: async () => { throw new Error("signing keys unreachable"); }, admin: () => memDb({}).db });
  check("A currentActor(): an unreadable session → null, no throw", (await AR.currentActor()) === null);
  as(MEMBER, { profiles: profiles(), account_members: members() });
  const cur = await AR.currentActor();
  check("A currentActor(): a member's session → { id: the account, actorId: the person, role member }", !!cur && cur.id === OWNER && cur.actorId === MEMBER && cur.role === "member", cur);
  AR.setSessionDeps(null);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("B team.ts");
const T = await import("@/lib/team");
{
  check("B teamMode: 1 person → false; 2 → true", T.teamMode([1]) === false && T.teamMode([1, 2]) === true && T.teamMode([]) === false);
  check("B actorOf: the person once the columns are there; null without them / without a person",
    T.actorOf({ actorId: MEMBER, actorColumns: true }) === MEMBER && T.actorOf({ actorId: MEMBER }) === null && T.actorOf(null) === null && T.actorOf({ actorColumns: true }) === null);
  const ok = T.readMemberInput({ display_name: "  Mia   K. ", username: "Mia.k", password: "secret1", daily_cap_usd: "12.345" });
  check("B readMemberInput: the name folded, the username lower-cased, the cap to the cent", "ok" in ok && eq(ok.ok, { displayName: "Mia K.", username: "mia.k", password: "secret1", dailyCapUsd: 12.35 }), ok);
  const dflt = T.readMemberInput({ display_name: "Mia", username: "mia", password: "secret1" });
  check("B no cap given → the default $25", "ok" in dflt && dflt.ok.dailyCapUsd === 25 && T.MEMBER_CAP_DEFAULT_USD === 25);
  check("B the refusals in words: name, username, password, cap",
    eq(T.readMemberInput({ display_name: "", username: "mia", password: "secret1" }), { error: T.TEAM_COPY.badName }) &&
      eq(T.readMemberInput({ display_name: "Mia", username: "m", password: "secret1" }), { error: T.TEAM_COPY.badUsername }) &&
      eq(T.readMemberInput({ display_name: "Mia", username: "mia k", password: "secret1" }), { error: T.TEAM_COPY.badUsername }) &&
      eq(T.readMemberInput({ display_name: "Mia", username: "mia", password: "12345" }), { error: T.TEAM_COPY.badPassword }) &&
      eq(T.readMemberInput({ display_name: "Mia", username: "mia", password: "secret1", daily_cap_usd: 1001 }), { error: T.TEAM_COPY.badCap }));
  check("B readCapValue: a number or its text ($ allowed), 0 – 1000, else null",
    T.readCapValue("$40") === 40 && T.readCapValue(0) === 0 && T.readCapValue(-1) === null && T.readCapValue("abc") === null && T.readCapValue(1000) === 1000);
  check("B create_member's refusals → the words and the status (taken 409, not an owner 403, a bad value 400; unknown → null)",
    eq(T.memberRefusalOf('ERROR: member: username_taken (P0001)'), { status: 409, error: T.TEAM_COPY.usernameTaken }) &&
      T.memberRefusalOf("member: not_owner")?.status === 403 && T.memberRefusalOf("member: bad_password")?.status === 400 && T.memberRefusalOf("something else") === null);
  const seed = { mode: true, role: "member" as const, account: { id: OWNER, name: "Daniel" }, actor: { id: MEMBER, name: "Mia K." }, people: [] };
  check("B the menu's team line: a member → \"Mia K. · Daniel\" + Member; the owner → the name alone + Owner; not a team → null",
    eq(T.teamLineOf(seed), { line: "Mia K. · Daniel", role: "Member" }) &&
      eq(T.teamLineOf({ ...seed, role: "owner", actor: { id: OWNER, name: "Daniel" } }), { line: "Daniel", role: "Owner" }) && T.teamLineOf({ ...seed, mode: false }) === null);
  const people = { [MEMBER]: "Mia K." };
  check("B saverName: the name in team mode only; an unknown id or no saved_by → null",
    T.saverName(true, MEMBER, people) === "Mia K." && T.saverName(false, MEMBER, people) === null && T.saverName(true, OTHER, people) === null && T.saverName(true, null, people) === null &&
      T.TEAM_COPY.savedBy("Mia K. · 4 Nov") === "Saved by Mia K. · 4 Nov");
  // TM1e REPIN: the seed carries the person's workspaces (a solo person: personal only, no teams, acting for themself)
  check("B soloSeed: one person, not a team, the owner of their own account; workspaces = personal alone (TM1e)", eq(T.soloSeed(OWNER, "daniel"), {
    mode: false, role: "owner", account: { id: OWNER, name: "daniel" }, actor: { id: OWNER, name: "daniel" }, people: [{ id: OWNER, name: "daniel" }],
    workspaces: { personal: { id: OWNER, name: "daniel" }, teams: [], current: OWNER },
  }), T.soloSeed(OWNER, "daniel"));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("C the member cap");
const MC = await import("@/lib/memberCap");
{
  check("C memberCapRefusal: spent ≥ cap → \"used up\" (the brief's words)", MC.memberCapRefusal({ capUsd: 25, spentUsd: 25 }) === "Your daily cap of $25.00 is used up — ask the owner.");
  check("C spent + the run's estimate > cap → \"would pass\" with what is left", MC.memberCapRefusal({ capUsd: 25, spentUsd: 20 }, 6) === "This run (≈ $6.00) would pass your daily cap of $25.00 ($5.00 left today) — ask the owner.",
    MC.memberCapRefusal({ capUsd: 25, spentUsd: 20 }, 6));
  check("C exactly up to the cap is allowed; a bad estimate counts 0", MC.memberCapRefusal({ capUsd: 25, spentUsd: 20 }, 5) === null && MC.memberCapRefusal({ capUsd: 25, spentUsd: 1 }, NaN) === null);
  let reads = 0;
  const deps = (cap: number | null, spent: number | Error) => ({
    capOf: async () => {
      reads++;
      return cap;
    },
    spentToday: async () => {
      reads++;
      if (spent instanceof Error) throw spent;
      return spent;
    },
  });
  const admin = {} as SupabaseClient;
  check("C an owner (or no role — before phase-by, a fake) is never capped and nothing is read",
    (await MC.checkMemberCap(admin, { id: OWNER, actorId: OWNER, role: "owner" }, 999, deps(1, 999))) === null && (await MC.checkMemberCap(admin, { id: OWNER }, 999, deps(1, 999))) === null && reads === 0);
  const no = await MC.checkMemberCap(admin, { id: OWNER, actorId: MEMBER, role: "member" }, 0, deps(25, 25));
  check("C a member at the cap → 402 { error, code: member_cap }", eq(no, { status: 402, error: "Your daily cap of $25.00 is used up — ask the owner.", code: "member_cap" }), no);
  check("C a member within it → null", (await MC.checkMemberCap(admin, { id: OWNER, actorId: MEMBER, role: "member" }, 2, deps(25, 10))) === null);
  check("C no cap row (not a member of this account) → null", (await MC.checkMemberCap(admin, { id: OWNER, actorId: MEMBER, role: "member" }, 2, deps(null, 999))) === null);
  const err = await MC.checkMemberCap(admin, { id: OWNER, actorId: MEMBER, role: "member" }, 2, deps(25, new Error("timeout")));
  check("C the spend cannot be read → 503 in words (fails closed)", eq(err, { status: 503, error: MC.CAP_UNREAD }), err);

  // memberSpendToday on an in-memory account (now = 2026-11-04 15:00Z: today = since 00:00Z, runs since 2026-11-03 00:00Z)
  const NOW = new Date("2026-11-04T15:00:00Z");
  const T1 = "t1000000-0000-4000-8000-000000000001".replace("t", "a");
  const T2 = "t2000000-0000-4000-8000-000000000002".replace("t", "a");
  const today = "2026-11-04T10:00:00Z";
  const g = (id: string, over: Obj) => ({ id, user_id: OWNER, created_at: today, status: "completed", mode: "model", started_by: null, params: {}, ...over });
  const tables: Tables = {
    api_tokens: [{ id: T1, user_id: MEMBER }, { id: T2, user_id: OTHER }],
    workflow_runs: [
      { id: "R1", user_id: OWNER, started_by: MEMBER, created_at: today },
      { id: "R2", user_id: OWNER, started_by: MEMBER, created_at: "2026-11-03T23:00:00Z" },
      { id: "R3", user_id: OWNER, started_by: OTHER, created_at: today },
      { id: "R4", user_id: OWNER, started_by: MEMBER, created_at: "2026-11-01T10:00:00Z" },
    ],
    generations: [
      g("g1", { started_by: MEMBER, atlasUsd: 1 }),
      g("g2", { params: { via: { token: T1 } }, atlasUsd: 0.5 }),
      g("g3", { params: { workflow: { runId: "R1" } }, atlasUsd: 2 }),
      g("g4", { params: { workflow: { runId: "R2" } }, atlasUsd: 0.25 }),
      g("g5", { started_by: MEMBER, params: { via: { token: T1 } }, atlasUsd: 0.1 }),
      g("g6", { params: { via: { token: T2 } }, atlasUsd: 5 }),
      g("g7", { params: { workflow: { runId: "R3" } }, atlasUsd: 7 }),
      g("g8", { started_by: MEMBER, created_at: "2026-11-03T22:00:00Z", atlasUsd: 11 }),
      g("g9", { params: { workflow: { runId: "R1" } }, status: "failed", atlasUsd: 3 }),
      g("g10", { user_id: ELSE, started_by: MEMBER, atlasUsd: 13 }),
      g("g11", { params: { workflow: { runId: "R4" } }, atlasUsd: 17 }),
    ],
    workflow_steps: [
      { id: "s1", user_id: OWNER, run_id: "R1", generation_id: null, usd: 0.03, via_token: null, token: null, created_at: today },
      { id: "s2", user_id: OWNER, run_id: "R3", generation_id: null, usd: 1, via_token: null, token: null, created_at: today },
      { id: "s3", user_id: OWNER, run_id: "RX", generation_id: null, usd: 0.02, via_token: T1, token: T1, created_at: today },
      { id: "s4", user_id: OWNER, run_id: "R1", generation_id: null, usd: 0.04, via_token: T1, token: T1, created_at: today },
      { id: "s5", user_id: OWNER, run_id: "R1", generation_id: "g3", usd: 9, via_token: null, token: null, created_at: today },
    ],
  };
  const spent = await MC.memberSpendToday(memDb(tables).db, OWNER, MEMBER, NOW);
  check("C memberSpendToday: started_by + the person's tokens + the person's runs (one since yesterday) — each row once; the steps' own spend; a failed row 0; another person's, another account's, yesterday's and an old run's left out ($3.94)",
    Math.abs(spent - 3.94) < 1e-9, spent);
  const failing = memDb(tables, { fail: (q) => (q.table === "workflow_runs" ? { message: "timeout" } : null) });
  let threw = false;
  try {
    await MC.memberSpendToday(failing.db, OWNER, MEMBER, NOW);
  } catch {
    threw = true;
  }
  check("C memberSpendToday: a read error throws (the check then answers 503)", threw);

  // capGuard: the member's cap first, in the SAME guard object; a refusal → McpRefusal, the token's own check not reached
  let inner = 0;
  const guard: Any = { assertCanSpend: async () => void inner++, assertSlot: async () => {}, stamp: () => ({ via: { token: "t", tokenName: "n", at: "" } }), budget: async () => ({}) };
  const capped = MC.capGuard(guard, async (est) => (est > 1 ? { status: 402, error: "Your daily cap of $1.00 is used up — ask the owner.", code: "member_cap" } : null));
  let words = "";
  try {
    await capped.assertCanSpend(5, "model run");
  } catch (e) {
    words = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
  }
  check("C capGuard: over the cap → McpRefusal with the words (+ \"Nothing was sent.\"), the token's claim not asked; the same object",
    capped === guard && words === "McpRefusal: Your daily cap of $1.00 is used up — ask the owner. Nothing was sent." && inner === 0, { words, inner });
  await capped.assertCanSpend(0.5, "model run");
  check("C capGuard: within the cap → the token's own assertCanSpend runs", inner === 1);
  check("C the MCP route wraps a MEMBER's guard only (an owner's token is as before)",
    /guard: t\.role === "member" \? capGuard\(guard, \(est\) => checkMemberCap\(db, \{ id: t\.userId, actorId: t\.actorId, role: t\.role \}, est\)\) : guard,/.test(src("src/app/api/mcp/[token]/route.ts")));
  check("C /api/models/run checks the cap before the core and signs the row", /const capped = await checkMemberCap\(admin, user\);/.test(src("src/app/api/models/run/route.ts")) &&
    /\.\.\.\(startedBy \? \{ startedBy \} : \{\}\)/.test(src("src/app/api/models/run/route.ts")) && /\.\.\.\(input\.startedBy \? \{ started_by: input\.startedBy \} : \{\}\)/.test(src("src/lib/models/run.ts")));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("D saved_by");
const S = await import("@/lib/saved/store");
const SM = await import("@/lib/saved/model");
{
  type Call = [string, ...unknown[]];
  const recorder = (answer: (table: string, calls: Call[]) => { data?: unknown; error?: unknown }) => {
    const log: { table: string; calls: Call[] }[] = [];
    const admin = {
      from(table: string) {
        const calls: Call[] = [];
        log.push({ table, calls });
        const q: Obj = {};
        for (const k of ["select", "eq", "in", "is", "not", "order", "range", "limit", "upsert", "insert", "delete", "update", "gt"]) q[k] = (...a: unknown[]) => (calls.push([k, ...a]), q);
        q.single = () => Promise.resolve(answer(table, calls));
        q.then = (res: (v: unknown) => void) => res(answer(table, calls));
        return q;
      },
    } as unknown as SupabaseClient;
    return { admin, log };
  };
  const ans = (table: string, calls: Call[]) => {
    const op = calls.find((c) => ["upsert", "insert"].includes(c[0] as string));
    if (op) return { data: table === "saved_folders" ? { id: "f2", parent_id: null, name: "B", sort: 0, created_at: "x", updated_at: "x" } : [{ id: "s1" }], error: null };
    if (table === "saved_folders") return { data: [{ id: "f1", parent_id: null, name: "A", sort: 0, created_at: "2026-11-01T00:00:00Z", updated_at: "x" }], error: null };
    if (table === "trending_items") return { data: [{ id: "reel1" }], error: null };
    return { data: [], error: null };
  };
  S.resetSavedPicturesProbe();
  let r = recorder(ans);
  const out = await S.saveItems(S.dbSaved(r.admin, { by: MEMBER }), OWNER, "f1", ["reel1"]);
  const up = r.log.find((x) => x.calls.some((c) => c[0] === "upsert"));
  const rows = (up?.calls.find((c) => c[0] === "upsert")?.[1] ?? []) as Obj[];
  check("D saveItems through the real dbSaved: the pointer is the ACCOUNT's (user_id) and carries saved_by = the person",
    out.saved === 1 && rows.length === 1 && rows[0].user_id === OWNER && rows[0].saved_by === MEMBER, { out, rows });
  S.resetSavedPicturesProbe();
  r = recorder(ans);
  await S.saveOutputs(S.dbSaved(r.admin), OWNER, "f1", []);
  await S.dbSaved(r.admin).insertSaves(OWNER, [{ folder_id: "f1", item_id: "reel1", character_id: null, note: null }]);
  const up2 = r.log.find((x) => x.calls.some((c) => c[0] === "upsert"));
  const rows2 = (up2?.calls.find((c) => c[0] === "upsert")?.[1] ?? []) as Obj[];
  check("D no person (the MCP, before phase-by) → no saved_by key at all", rows2.length === 1 && !("saved_by" in rows2[0]), rows2);
  r = recorder(ans);
  await S.dbSaved(r.admin, { by: MEMBER }).insertFolder(OWNER, { parent_id: null, name: "B" });
  const ins = r.log.find((x) => x.calls.some((c) => c[0] === "insert"))?.calls.find((c) => c[0] === "insert")?.[1] as Obj;
  check("D a new folder carries created_by = the person", ins?.user_id === OWNER && ins?.created_by === MEMBER, ins);
  S.resetSavedPicturesProbe();
  r = recorder(ans);
  await S.dbSaved(r.admin, { columns: true }).saves(OWNER, { folderIds: ["f1"] });
  const sel = r.log.filter((x) => x.table === "saved_items").map((x) => x.calls.find((c) => c[0] === "select")?.[1]).filter((c) => typeof c === "string" && c.startsWith("id,"));
  S.resetSavedPicturesProbe();
  const r0 = recorder(ans);
  await S.dbSaved(r0.admin).saves(OWNER, { folderIds: ["f1"] });
  const sel0 = r0.log.filter((x) => x.table === "saved_items").map((x) => x.calls.find((c) => c[0] === "select")?.[1]).filter((c) => typeof c === "string" && c.startsWith("id,"));
  check("D the pointers' read asks saved_by only once phase-by's columns are there", sel.length === 1 && String(sel[0]).endsWith(", saved_by") && sel0.length === 1 && !String(sel0[0]).includes("saved_by"), { sel, sel0 });
  const row = (id: string, by?: string | null): Any => ({ id, folder_id: "f1", item_id: "reel1", generation_id: null, media_index: -1, character_id: null, note: null, sort: 0, created_at: "2026-11-04T10:00:00Z", ...(by !== undefined ? { saved_by: by } : {}) });
  const items = new Map([["reel1", { id: "reel1", media: [{ url: "u" }], type: "reel" } as Any]]);
  const folders = [{ id: "f1", parent_id: null, name: "A", sort: 0, created_at: "x", updated_at: "x" }] as Any;
  const withBy = SM.groupSaves([row("s1", MEMBER)], items, folders);
  const without = SM.groupSaves([row("s1")], items, folders);
  check("D groupSaves: saved_by rides on the SaveRef when it was read; absent when not (the MCP's answers unchanged)",
    withBy[0].saves[0].saved_by === MEMBER && !("saved_by" in without[0].saves[0]), { withBy: withBy[0].saves[0], without: without[0].saves[0] });
  const TS = await import("@/lib/teamStore");
  const people = await TS.readPeople(memDb({ account_members: [
    { account_id: OWNER, member_user_id: OWNER, role: "owner", display_name: "Daniel", daily_cap_usd: 25, added_at: "2026-11-04T01:00:00Z", removed_at: null },
    { account_id: OWNER, member_user_id: MEMBER, role: "member", display_name: "Mia K.", daily_cap_usd: 25, added_at: "2026-11-04T02:00:00Z", removed_at: "2026-11-04T09:00:00Z" },
    { account_id: ELSE, member_user_id: ELSE, role: "owner", display_name: "Else", daily_cap_usd: 25, added_at: "2026-11-04T02:00:00Z", removed_at: null },
  ] }).db, OWNER);
  check("D readPeople: the account's people (a removed one too — what they saved stays signed), never another account's", eq(people, { [OWNER]: "Daniel", [MEMBER]: "Mia K." }), people);
  check("D readPeople: the table missing → {} (no chip), never throws", eq(await TS.readPeople(memDb({}, { fail: () => ({ code: "42P01", message: "relation does not exist" }) }).db, OWNER), {}));
  const route = src("src/app/api/saved/items/route.ts");
  check("D GET /api/saved/items answers `people` (readPeople, once phase-by is there) beside the list; a save is stamped with actorOf(user)",
    /readPeople\(admin, user\.id\)/.test(route) && /NextResponse\.json\(\{ \.\.\.list, people \}\)/.test(route) && /dbSaved\(createAdminClient\(\), \{ by: actorOf\(user\) \}\)/.test(route));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("E \"Saved by\" — only once opened, never on a tile (team mode only)");
{
  const RM = await import("@/components/trending/TrendingReels");
  const Grid = ((RM as Any).default?.default ?? (RM as Any).default) as (p: Any) => ReactElement;
  const tile: Any = {
    platform: null, platformName: "Instagram", region: "US", corner: "0:15", carousel: false, chip: null, mark: null, handle: "@anna", href: null, host: "", caption: "a caption",
    date: "4 Nov", aria: "Open @anna", saved: 0,
  };
  const grid = (phone: boolean) => renderToStaticMarkup(h(Grid, { rows: [{ id: "reel1", t: tile, media: null }], cols: 6, shape: "rows", phone, openKey: null, onOpen: () => {}, onHold: () => {} }));
  const page = src("src/components/saved/SavedPage.tsx");
  check("E the tile: no \"Saved by\" anywhere — the grid draws none (desktop + phone), the page gives a tile none, TrendingReels has no such field",
    !/Saved by/.test(grid(false)) && !/Saved by/.test(grid(true)) && /t: \{ \.\.\.tileOf\(r, char, chars, \{ phone, slide: r\.slide \}\), saved: 0 \},/.test(page) &&
      !/tr-by|data-saved-by=/.test(src("src/components/trending/TrendingReels.tsx")) && !/\bby\?: string/.test(src("src/components/trending/trendingModel.ts")));
  const AT = "2026-11-04T12:00:00Z";
  check("E the lightbox's meta line in team mode: the folder line + \" · Saved by Daniel · 4 Nov\" (a post's picture keeps its i/n)",
    T.savedMetaOf("Anna / walking reels", "Daniel", AT) === "Anna / walking reels · Saved by Daniel · 4 Nov" && T.savedMetaOf("Anna · 2/7", "Mia K.", AT) === "Anna · 2/7 · Saved by Mia K. · 4 Nov",
    T.savedMetaOf("Anna / walking reels", "Daniel", AT));
  check("E an individual account (no name) → the meta line exactly as before; no folder and no name → none",
    T.savedMetaOf("Anna / walking reels", null, AT) === "Anna / walking reels" && T.savedMetaOf(null, null, AT) === null && T.savedMetaOf("Anna", "Daniel", "not a time") === "Anna · Saved by Daniel");
  check("E the Saved page: the reels' AND the outputs' lightbox lines go through metaOf (savedMetaOf over saverName(team.mode, …)) — useTeam() decides",
    /saverName\(team\.mode, s\?\.saved_by, people\)/.test(page) && /const team = useTeam\(\);/.test(page) && /savedMetaOf\(sub, saverOf\(s\), s\?\.saved_at\)/.test(page) &&
      /const sub = metaOf\(where \? \(n > 1 \? `\$\{where\} · \$\{i \+ 1\}\/\$\{n\}` : where\) : null, s0\);/.test(page) && /const sub = metaOf\(s0\?\.folder \?\? null, s0\);/.test(page));
  check("E the rows' value: \"Daniel · 4 Nov\" (saverRowOf); none without a name", T.saverRowOf("Daniel", AT) === "Daniel · 4 Nov" && T.saverRowOf(null, AT) === null && T.savedOnDate("x") === "");
  const SR = await import("@/components/saved/SaveRows");
  const InRows = pick<(p: Any) => ReactElement>(SR, "SavedInRows");
  const ctx = { inOf: () => ({ folderId: "f1", path: "Anna" }), byOf: () => "Daniel · 4 Nov" };
  const withRow = renderToStaticMarkup(h(InRows, { itemId: "reel1", ctx }));
  const noRow = renderToStaticMarkup(h(InRows, { itemId: "reel1", ctx: { inOf: ctx.inOf } }));
  check("E the lightbox's Saved rows: `Saved by | Daniel · 4 Nov` under In: in team mode (desktop); none without byOf",
    /data-saved-in="true"><span class="l">In<\/span><span class="v" title="Anna">Anna<\/span><\/div><div class="kv svd-in svd-by" data-saved-by-row="true"><span class="l">Saved by<\/span><span class="v" title="Daniel · 4 Nov">Daniel · 4 Nov<\/span>/.test(withRow) && !/data-saved-by-row/.test(noRow), withRow);
  const ph = renderToStaticMarkup(h(InRows, { itemId: "reel1", ctx, phone: true }));
  check("E … and on the phone (the sheet's rows)", /class="kv mk svd-in svd-by" data-saved-by-row="true"><span class="l">Saved by<\/span><span class="v" title="Daniel · 4 Nov">Daniel · 4 Nov<\/span>/.test(ph), ph.slice(0, 400));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("F the Members box");
{
  const MB = await import("@/components/costs/MembersBox");
  const View = pick<(p: Any) => ReactElement>(MB, "MembersBoxView");
  const noop = () => {};
  const base = { data: null, error: null, busy: false, form: null, formError: null, capEdit: null, openForm: noop, setForm: noop, cancelForm: noop, submit: noop, editCap: noop, cancelCap: noop, saveCap: noop, remove: noop };
  const data = {
    defaultCapUsd: 25,
    members: [
      { id: OWNER, name: "Daniel", username: "daniel", role: "owner", dailyCapUsd: null, spentTodayUsd: 0, addedAt: "2026-11-04T01:00:00Z", removedAt: null },
      { id: MEMBER, name: "Mia K.", username: "mia", role: "member", dailyCapUsd: 25, spentTodayUsd: 3.94, addedAt: "2026-11-04T02:00:00Z", removedAt: null },
      { id: OTHER, name: "Old", username: "old", role: "member", dailyCapUsd: 10, spentTodayUsd: 0, addedAt: "2026-11-01T02:00:00Z", removedAt: "2026-11-03T02:00:00Z" },
    ],
  };
  const html = renderToStaticMarkup(h(View, { s: { ...base, data }, meId: OWNER }));
  check("F the list: one row per person, the owner first with \"(you)\" and \"no cap\", a member's today and cap, a removed one says so",
    (html.match(/data-member="/g) ?? []).length === 3 && /Daniel<\/b><span class="me">\(you\)<\/span>/.test(html) && /no cap/.test(html) && /\$3\.94 today/.test(html) && /\$25\.00 a day/.test(html) && />removed</.test(html), html.slice(0, 900));
  check("F Set cap / Remove for a live MEMBER only (not the owner, not a removed one)", (html.match(/data-member-set-cap/g) ?? []).length === 1 && (html.match(/data-member-remove/g) ?? []).length === 1);
  // TM1d (2026-11-04): no Add in the product — no password field, ever. EM1 REPIN (2026-11-05): the box INVITES by email —
  // closed, one "Invite by email" button and no form
  check("F closed: the \"Invite by email\" button, no form, no password field anywhere in the box, no Add",
    (html.match(/data-member-invite=/g) ?? []).length === 1 && />Invite by email</.test(html) && !/data-member-form/.test(html) && !/type="password"/.test(html) && !/data-member-add/.test(html) && !/data-member-create/.test(html));
  // EM1 REPIN: the intro loses "Members are added internally for now."
  check("F the intro no longer says members are added internally (EM1)", !html.includes("added internally") && html.includes("Each person signs in with their own login"));
  const nsu = renderToStaticMarkup(h(View, { s: { ...base, data: { members: [], defaultCapUsd: 25, notSetUp: T.TEAM_COPY.notSetUp } }, meId: OWNER }));
  check("F phase-by not applied → the words name the file; nothing to add, nobody to invite", nsu.includes("supabase/phase-by-team-accounts.sql") && !/data-member-add/.test(nsu) && !/data-member-invite/.test(nsu));
  // EM1: the form open — Email · Name · Role (Owner / Member) · Daily cap (a member), the hint, Send invite / Cancel
  const MB2 = await import("@/components/costs/MembersBox");
  const empty = pick<Obj>(MB2, "EMPTY_INVITE");
  const open = renderToStaticMarkup(h(View, { s: { ...base, data, form: { ...empty, email: "nina@example.com", display_name: "Nina" } }, meId: OWNER }));
  const formHtml = open.slice(open.indexOf("<form"), open.indexOf("</form>"));
  check("F the Invite form: Email (type email), Name, Role (two radios: Owner, Member — Member picked), Daily cap $25, the hint, Send invite + Cancel; no password; the button gone while open",
    /aria-label="Invite someone to the team"/.test(open) && /<span class="l">Email<\/span><input class="rs-input" type="email"[^>]*value="nina@example\.com"/.test(formHtml) && /<span class="l">Name<\/span><input class="rs-input" type="text"[^>]*value="Nina"/.test(formHtml) &&
      /role="radiogroup"/.test(formHtml) && /role="radio" aria-checked="false" class="cn-btn" data-member-role-pick="owner">Owner</.test(formHtml) && /role="radio" aria-checked="true" class="cn-btn" data-member-role-pick="member">Member</.test(formHtml) &&
      /<span class="l">Daily cap \(USD\)<\/span><input[^>]*value="25"/.test(formHtml) && formHtml.includes(T.TEAM_COPY.inviteHint) && /type="submit" class="cn-btn pri" data-member-invite-send="true">Send invite</.test(formHtml) &&
      !/type="password"/.test(open) && !/data-member-invite=/.test(open), formHtml.slice(0, 1200));
  check("F the field order: Email · Name · Role · Daily cap", ["Email", "Name", "Role", "Daily cap"].map((l) => formHtml.indexOf(`<span class="l"${l === "Role" ? ' id="mb-role-l"' : ""}>${l}`)).every((i, k, a) => i > 0 && (k === 0 || i > a[k - 1])));
  const asOwner = renderToStaticMarkup(h(View, { s: { ...base, data, form: { ...empty, role: "owner" }, formError: T.TEAM_COPY.tooManyInvites }, meId: OWNER }));
  check("F the role Owner → no Daily cap field (owners are never capped); the refusal's words under the form (role alert)",
    !/Daily cap/.test(asOwner.slice(asOwner.indexOf("<form"))) && /aria-checked="true" class="cn-btn" data-member-role-pick="owner"/.test(asOwner) &&
      /<span class="cn-dim mb-bad" role="alert" data-member-form-error="true">Too many invites in the last hour — try later\.<\/span>/.test(asOwner), asOwner.slice(asOwner.indexOf("<form"), asOwner.indexOf("<form") + 900));
  const costs = src("src/components/costs/CostsNext.tsx");
  // TM1e REPIN: the box mounts only IN A TEAM (team mode) — in a personal account the person is the owner of themself
  check("F Costs mounts the box for an OWNER in a TEAM only — team mode + the role (TM1c, TM1e), desktop + phone, under Trend Hub", /const owner = team\.mode && team\.role === "owner" \? team\.actor\.id : null;/.test(costs) &&
    (costs.match(/\{owner !== null && <MembersBox /g) ?? []).length === 2 && costs.indexOf("<HubConnectBox hub={hub} />") < costs.indexOf("{owner !== null && <MembersBox meId={owner} />}"));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("G the members route");
{
  const { NextRequest } = await import("next/server");
  const R = await import("@/app/api/account/members/route");
  const profiles = [
    { id: OWNER, is_active: true, username: "daniel", account_id: OWNER },
    { id: MEMBER, is_active: true, username: "mia", account_id: OWNER },
  ];
  const members = [{ account_id: OWNER, member_user_id: MEMBER, role: "member", display_name: "Mia K.", removed_at: null }];
  const as = (sub: string | null) => {
    const m = memDb({ profiles, account_members: members });
    AR.setSessionDeps({ claims: async () => (sub ? { sub } : null), admin: () => m.db });
  };
  const req = (method: string, body?: unknown) =>
    new NextRequest("http://localhost/api/account/members", { method, ...(body !== undefined ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}) });
  const ans = async (p: Promise<Response>) => {
    const r = await p;
    return { status: r.status, body: (await r.json().catch(() => null)) as Any };
  };
  as(null);
  check("G no session → 401 (every method)", (await ans(R.GET())).status === 401 && (await ans(R.POST(req("POST", {})))).status === 401);
  as(MEMBER);
  const refused = [await ans(R.GET()), await ans(R.POST(req("POST", { display_name: "X", username: "xx", password: "secret1" }))), await ans(R.PATCH(req("PATCH", { id: OTHER, daily_cap_usd: 5 }))), await ans(R.DELETE(req("DELETE", { id: OTHER })))];
  check("G a MEMBER → 403 \"Only the account's owner manages its members.\" on GET / POST / PATCH / DELETE",
    refused.every((x) => x.status === 403 && x.body?.error === T.TEAM_COPY.notOwner), refused);
  as(OWNER);
  const bad = await ans(R.POST(req("POST", { email: "nina@example.com", display_name: "Nina", role: "member" })));
  // EM1 REPIN (2026-11-05): POST is the invite now — the owner here acts for HIMSELF (a personal account) → 403 in words
  check("G the owner in a PERSONAL account: an invite → 403 \"Invite from inside a team.\" (a personal account invites nobody)", bad.status === 403 && bad.body.error === T.TEAM_COPY.inviteFromTeam, bad);
  as(OWNER);
  const badCap = await ans(R.PATCH(req("PATCH", { id: MEMBER, daily_cap_usd: "lots" })));
  check("G the owner: a bad cap → 400 in words", badCap.status === 400 && badCap.body.error === T.TEAM_COPY.badCap, badCap);
  as(OWNER);
  const self = await ans(R.DELETE(req("DELETE", { id: OWNER })));
  check("G the owner cannot remove themself (400)", self.status === 400 && self.body.error === T.TEAM_COPY.ownerFixed, self);
  AR.setSessionDeps(null);
  const rs = src("src/app/api/account/members/route.ts");
  // EM1 REPIN: the route invites (inviteMember — Supabase sends the email); it still never adds a login with a password
  const post = rs.slice(rs.indexOf("export async function POST"), rs.indexOf("export async function PATCH"));
  check("G POST: the owner gate, then the personal refusal, then readInviteInput (400), then inviteMember; addMember not imported; no password anywhere in the file",
    /const o = await owner\(\);\n  if \(o\.refused\) return o\.refused;\n[^\n]*\n  if \(o\.accountId === o\.actorId\) return answer\(\{ error: TEAM_COPY\.inviteFromTeam \}, 403\);\n  const read = readInviteInput\(await readBody\(req\)\);\n  if \("error" in read\) return answer\(\{ error: read\.error \}, 400\);/.test(post) &&
      /await inviteMember\(admin, inviteAnon\(\), o\.accountId, read\.ok, appUrl, o\.actorId\);/.test(post) && !/addMember/.test(rs) && !/password/.test(rs), post.slice(0, 600));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("K the keys are the owner's to manage (Fable, 2026-11-04)");
{
  const { NextRequest } = await import("next/server");
  const KR = await import("@/app/api/account/keys/route");
  const profiles = [
    { id: OWNER, is_active: true, username: "daniel", account_id: OWNER },
    { id: MEMBER, is_active: true, username: "mia", account_id: OWNER },
  ];
  const members = [{ account_id: OWNER, member_user_id: MEMBER, role: "member", display_name: "Mia K.", removed_at: null }];
  const as = (sub: string) => {
    const m = memDb({ profiles, account_members: members });
    AR.setSessionDeps({ claims: async () => ({ sub }), admin: () => m.db });
  };
  const req = (method: string, body: unknown) => new NextRequest("http://localhost/api/account/keys", { method, body: JSON.stringify(body), headers: { "content-type": "application/json" } });
  const ans = async (p: Promise<Response>) => {
    const r = await p;
    return { status: r.status, body: (await r.json().catch(() => null)) as Any };
  };
  as(MEMBER);
  const refused = [
    await ans(KR.POST(req("POST", { provider: "atlas", key: "sk-golden-1234" }))),
    await ans(KR.PATCH(req("PATCH", { provider: "atlas", id: "k1", active: true }))),
    await ans(KR.DELETE(req("DELETE", { provider: "atlas", id: "k1" }))),
  ];
  check("K /api/account/keys: a MEMBER's POST / PATCH / DELETE → 403 \"Only the owner manages the account's keys.\" (nothing read)",
    refused.every((x) => x.status === 403 && x.body?.error === "Only the owner manages the account's keys.") && T.TEAM_COPY.keysOwnerOnly === "Only the owner manages the account's keys.", refused);
  as(OWNER);
  const own = await ans(KR.POST(req("POST", { key: "sk-golden-1234" })));
  check("K the OWNER's write goes on as before (a body without a provider → the route's own 400)", own.status === 400 && /which provider\?/.test(own.body?.error ?? ""), own);
  AR.setSessionDeps(null);
  const kr = src("src/app/api/account/keys/route.ts");
  const getBody = kr.slice(kr.indexOf("export async function GET"), kr.indexOf("export async function POST"));
  check("K GET (the states) stays for everyone — the gate sits in the three writes only; /api/account/key-balances (GET) untouched",
    (kr.match(/if \(isMemberActor\(user\)\) return ownerOnly\(\);/g) ?? []).length === 3 && !/isMemberActor/.test(getBody) && !/isMemberActor/.test(src("src/app/api/account/key-balances/route.ts")));

  const A = await import("@/lib/mcp/tools/atlas");
  let budgetAsked = 0;
  const guard: Any = { budget: async () => (budgetAsked++, { paused: true, capUsd: null, spentTodayUsd: 0, inFlight: 0, maxInFlight: null }) };
  const memberCtx: Any = { userId: OWNER, actorId: MEMBER, actorColumns: true, role: "member", tokenId: "t", tokenName: "golden", admin: {}, guard };
  const ownerCtx: Any = { ...memberCtx, actorId: OWNER, role: "owner" };
  const words = async (p: Promise<unknown>) => {
    try {
      await p;
      return "";
    } catch (e) {
      return e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    }
  };
  const mw = [
    await words(A.addAtlasKeyTool(memberCtx, { key: "sk-golden-1234" })),
    await words(A.renameAtlasKeyTool(memberCtx, { id: "k1", name: "x" })),
    await words(A.activateAtlasKeyTool(memberCtx, { id: "k1" })),
    await words(A.removeAtlasKeyTool(memberCtx, { id: "k1", confirm: true })),
  ];
  check("K the MCP's add_key / rename_key / activate_key / remove_key through a MEMBER's token → McpRefusal in the same words, before anything is read",
    mw.every((w) => w === "McpRefusal: Only the owner manages the account's keys.") && budgetAsked === 0, { mw, budgetAsked });
  const ow = await words(A.addAtlasKeyTool(ownerCtx, { key: "sk-golden-1234" }));
  check("K the owner's token goes on as before (here: the switched-off agent's words — the next gate)", ow === `McpRefusal: ${A.ATLAS_PAUSED}` && budgetAsked === 1, ow);
  const at = src("src/lib/mcp/tools/atlas.ts");
  check("K list_keys / key_balance stay readable: the member gate is in the writes' one guard (assertNotPaused) only",
    (at.match(/isMemberActor\(ctx\)/g) ?? []).length === 1 && /async function assertNotPaused\(ctx: McpCtx\): Promise<void> \{\n  if \(isMemberActor\(ctx\)\) throw new McpRefusal\(TEAM_COPY\.keysOwnerOnly\);/.test(at));
  check("K isMemberActor: role member, or a person who is not the account; an owner / a golden ctx without a person → false",
    T.isMemberActor({ role: "member" }) && T.isMemberActor({ actorId: MEMBER, userId: OWNER }) && !T.isMemberActor({ actorId: OWNER, userId: OWNER, role: "owner" }) && !T.isMemberActor({ userId: OWNER }) && !T.isMemberActor(null));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("H the account menu");
{
  const AM = await import("@/components/shell/AccountMenu");
  const MenuView = pick<(p: Any) => ReactElement>(AM, "MenuView");
  const base = { name: "mia", email: "mia@clients.ascensuslab.com", spend: "$—", keyLast4: "f3a1", themePref: "light" };
  const team = renderToStaticMarkup(h(MenuView, { ...base, team: { line: "Mia K. · Daniel", role: "Member" } }));
  const solo = renderToStaticMarkup(h(MenuView, base));
  check("H team mode: \"<person> · <account>\" and the role in place of the e-mail", /<b data-team-line="">Mia K\. · Daniel<\/b><span data-team-role="true">Member<\/span>/.test(team) && !team.includes("mia@clients"), team.slice(0, 400));
  check("H an individual account: the name and the e-mail as before, no team line", /<b>mia<\/b><span>mia@clients\.ascensuslab\.com<\/span>/.test(solo) && !/data-team/.test(solo), solo.slice(0, 400));
  const phone = renderToStaticMarkup(h(MenuView, { ...base, phone: true, team: { line: "Mia K. · Daniel", role: "Member" } }));
  check("H the phone's popover: the same team line", /Mia K\. · Daniel/.test(phone) && /data-team-role/.test(phone));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("I the actor-site gate");
{
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx|mts)$/.test(n)) files.push(p);
    }
  };
  walk(join(ROOT, "src"));
  const rel = (p: string) => p.slice(ROOT.length);
  const actorFiles = files.filter((p) => /\buser\.actorId\b/.test(readFileSync(p, "utf8"))).map(rel).sort();
  // NOTES.md "The actorId sites" — the per-person tables (api_tokens, agency_connections), the person's own name (a note's /
  // a sent mark's signature), the owner gate, the actor resolution, apiRoute's own header
  const LISTED = [
    "src/app/api/account/api-tokens/route.ts",
    "src/app/api/account/members/route.ts",
    "src/app/api/account/switch/route.ts", // TM1e REPIN: the switch writes the PERSON's profiles.account_id
    "src/app/api/agency/connection/route.ts",
    "src/app/api/agency/oauth/callback/route.ts",
    "src/app/api/agency/oauth/disconnect/route.ts",
    "src/app/api/agency/oauth/start/route.ts",
    "src/app/api/history/note/route.ts",
    "src/app/api/history/sent/route.ts",
    "src/app/api/trending/hub/route.ts",
    "src/app/api/trending/mark/route.ts",
    "src/app/api/workflows/_lib/handlers.ts",
    "src/lib/apiRoute.ts",
  ];
  check(`I \`user.actorId\` appears in exactly the ${LISTED.length} listed files`, eq(actorFiles, LISTED), actorFiles);
  const tokens = src("src/app/api/account/api-tokens/route.ts");
  check("I api_tokens are the PERSON's (list / create / rotate / update / revoke on user.actorId); the spend and in-flight the ACCOUNT's",
    /listTokens\(user\.actorId, db\), spendTodayByToken\(db, user\.id\), countInFlight\(db, user\.id\)/.test(tokens) && /createToken\(user\.actorId,/.test(tokens) && /rotateToken\(user\.actorId,/.test(tokens) &&
      /revokeToken\(user\.actorId,/.test(tokens) && !/listTokens\(user\.id/.test(tokens));
  const hubRoutes = ["src/app/api/agency/connection/route.ts", "src/app/api/agency/oauth/disconnect/route.ts", "src/app/api/agency/oauth/callback/route.ts", "src/app/api/trending/hub/route.ts"].map(src).join("\n");
  check("I a note / a sent mark is signed with the PERSON's name (userDisplayName of user.actorId), the row the account's",
    ["src/app/api/history/note/route.ts", "src/app/api/history/sent/route.ts"].every((f) => /await userDisplayName\(admin, \{ id: user\.actorId, email: user\.email \}\)/.test(src(f))));
  check("I agency_connections are the PERSON's: no connection call names user.id", !/(getConnectionState|deleteConnection|saveConnection|hubCall)\([^)]*user\.id\b/.test(hubRoutes) && /markTrend\(/.test(src("src/app/api/trending/mark/route.ts")) &&
    /user\.actorId,\n    \);/.test(src("src/app/api/trending/mark/route.ts")));
  const stamps: [string, RegExp][] = [
    ["src/app/api/saved/items/route.ts", /dbSaved\(createAdminClient\(\), \{ by: actorOf\(user\) \}\)/],
    ["src/app/api/saved/folders/route.ts", /dbSaved\(createAdminClient\(\), \{ by: actorOf\(user\) \}\)/],
    ["src/app/api/trending/mark/route.ts", /dbMarks\(admin, \{ by: actorOf\(user\) \}\)/],
    ["src/app/api/trending/copy-run/route.ts", /copyRun\(createAdminClient\(\), user\.id, read\.req, actorOf\(user\)\)/],
    ["src/app/api/wardrobe/route.ts", /uploaded_by: actorOf\(user\)/],
    ["src/app/api/characters/route.ts", /createCharacter\(createAdminClient\(\), user\.id, fields, actorOf\(user\)\)/],
    ["src/app/api/models/run/route.ts", /const startedBy = actorOf\(user\);/],
    ["src/app/api/workflows/_lib/handlers.ts", /const startedBy = actorOf\(who\);/],
    ["src/lib/mcp/tools/workflows.ts", /startedBy: actorOf\(ctx\)/],
    ["src/lib/mcp/tools/models.ts", /startedBy: actorOf\(ctx\)/],
    ["src/lib/mcp/tools/saved.ts", /const by = actorOf\(ctx\);\n  const db = \(\) => d\.saved\(ctx\.admin, \{ by \}\);/],
    ["src/lib/mcp/tools/trending.ts", /\(deps\.marks \?\? dbMarks\)\(c\.admin, \{ by: actorOf\(c\) \}\)/],
  ];
  const missing = stamps.filter(([f, re]) => !re.test(src(f))).map(([f]) => f);
  check("I every actor column is written through team.ts actorOf (null before phase-by): saved · folders · marks · copies · wardrobe · characters · model runs · runs (app + MCP) · the MCP's saves and marks", missing.length === 0, missing);
  check("I the stores write the columns only when given: createRun (started_by on the run and its children), dbMarks, copyRun, createCharacter",
    /const rows = by \? \[parent, \.\.\.children\]\.map\(\(r\) => \(\{ \.\.\.r, started_by: by \}\)\) : \[parent, \.\.\.children\];/.test(src("src/lib/workflows/store.ts")) &&
      /const stamp = team\.by \? \{ marked_by: team\.by \} : \{\};/.test(src("src/lib/trending/marks.ts")) && /\.\.\.\(queuedBy \? \{ queued_by: queuedBy \} : \{\}\)/.test(src("src/lib/trending/copyRun.ts")) &&
      /\.\.\.\(createdBy \? \{ created_by: createdBy \} : \{\}\)/.test(src("src/lib/charactersServer.ts")));
  const ch = src("src/lib/useUserRowsChannel.ts") + src("src/lib/reviews/client.ts");
  check("I the browser's Realtime filters are the ACCOUNT's (accountIdOf), none still on user.id", (ch.match(/user_id=eq\.\$\{accountIdOf\(user\.id\)\}/g) ?? []).length === 2 && !/user_id=eq\.\$\{user\.id\}/.test(ch));
  const U = await import("@/lib/useUser");
  U.seedAccount(MEMBER, OWNER);
  check("I accountIdOf: the seeded person → the account; anyone else → their own id", U.accountIdOf(MEMBER) === OWNER && U.accountIdOf(OTHER) === OTHER);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("L personal / team (TM1e, 2026-11-04 late)");
{
  const TS = await import("@/lib/teamStore");
  const { NextRequest } = await import("next/server");
  const SW = await import("@/app/api/account/switch/route");
  const TEAM = "55555555-5555-4555-8555-555555555555";
  const seat = (account: string, id: string, role: string, name: string, at: string, removed: string | null = null): Obj =>
    ({ account_id: account, member_user_id: id, role, display_name: name, daily_cap_usd: 25, added_at: at, removed_at: removed });
  // the production shape after 05: the team is its own account (its self row "Ascensus Lab"); Daniel an owner seat, Mia a member
  // seat; OTHER another account Daniel is not on; ELSE a solo person
  const members = (over: { dan?: Partial<Obj> } = {}): Obj[] => [
    seat(TEAM, TEAM, "owner", "Ascensus Lab", "2026-11-04T22:45:00Z"),
    { ...seat(TEAM, OWNER, "owner", "Daniel", "2026-11-04T22:45:01Z"), ...(over.dan ?? {}) },
    seat(TEAM, MEMBER, "member", "Mia K.", "2026-11-04T22:45:02Z"),
    seat(OTHER, OTHER, "owner", "Other", "2026-11-01T00:00:00Z"),
    seat(ELSE, ELSE, "owner", "Else", "2026-11-01T00:00:00Z"),
  ];
  const profiles = (danActsFor: string, over: Obj[] = []): Obj[] => [
    { id: OWNER, is_active: true, username: "daniel", account_id: danActsFor },
    { id: TEAM, is_active: true, username: "team", account_id: TEAM },
    { id: MEMBER, is_active: true, username: "mia", account_id: TEAM },
    { id: OTHER, is_active: true, username: "other", account_id: OTHER },
    { id: ELSE, is_active: true, username: "else", account_id: ELSE },
    ...over,
  ];

  // ── the seed's workspaces ──
  let m = memDb({ account_members: members() });
  const personal = await TS.readTeamSeed(m.db, OWNER, { id: OWNER, name: "daniel", role: "owner" });
  check("L the seed in PERSONAL (a person on one team): an individual account (no team mode, owner of self), workspaces = personal + the team named by its self row, current = the own id",
    eq(personal, {
      mode: false, role: "owner", account: { id: OWNER, name: "daniel" }, actor: { id: OWNER, name: "daniel" }, people: [{ id: OWNER, name: "daniel" }],
      workspaces: { personal: { id: OWNER, name: "daniel" }, teams: [{ id: TEAM, name: "Ascensus Lab", role: "owner" }], current: OWNER },
    }), personal);
  check("L … three reads: the account's rows, the person's seats, the teams' names (the self rows)", m.log.length === 3 && m.log.every((q) => q.table === "account_members" && q.op === "select"), m.log.map((q) => q.cols));
  m = memDb({ account_members: members() });
  // the layout passes "member" for anyone acting for another account — the seat's row says owner (TM1c's browser half)
  const inTeam = await TS.readTeamSeed(m.db, TEAM, { id: OWNER, name: "daniel", role: "member" });
  check("L the seed IN THE TEAM: team mode, the seat's role from its row (owner — not the layout's \"member\"), the account \"Ascensus Lab\", the person by the team's name for them, current = the team",
    eq(inTeam, {
      mode: true, role: "owner", account: { id: TEAM, name: "Ascensus Lab" }, actor: { id: OWNER, name: "Daniel" },
      // the team's own self row is the account's name, not a person (teamStore.peopleOf, TM1e)
      people: [{ id: OWNER, name: "Daniel" }, { id: MEMBER, name: "Mia K." }],
      workspaces: { personal: { id: OWNER, name: "Daniel" }, teams: [{ id: TEAM, name: "Ascensus Lab", role: "owner" }], current: TEAM },
    }), inTeam);
  check("L … two reads (the team's name came with its rows — no names read)", m.log.length === 2, m.log.map((q) => q.cols));
  const mia = await TS.readTeamSeed(memDb({ account_members: members() }).db, TEAM, { id: MEMBER, name: "mia", role: "member" });
  check("L a MEMBER seat stays a member; their team carries role member", mia.role === "member" && eq(mia.workspaces, { personal: { id: MEMBER, name: "Mia K." }, teams: [{ id: TEAM, name: "Ascensus Lab", role: "member" }], current: TEAM }), mia);
  const solo = await TS.readTeamSeed(memDb({ account_members: members() }).db, ELSE, { id: ELSE, name: "else", role: "owner" });
  check("L a SOLO person: no teams, acting for themself", eq(solo.workspaces, { personal: { id: ELSE, name: "Else" }, teams: [], current: ELSE }) && solo.mode === false, solo);
  const gone = await TS.readTeamSeed(memDb({ account_members: members({ dan: { removed_at: "2026-11-04T23:00:00Z" } }) }).db, OWNER, { id: OWNER, name: "daniel", role: "owner" });
  check("L a REMOVED seat is not a team to switch into", eq(gone.workspaces.teams, []), gone.workspaces);
  const failed = await TS.readTeamSeed(memDb({}, { fail: (q) => (q.table === "account_members" ? { code: "57014", message: "timeout" } : null) }).db, TEAM, { id: OWNER, name: "daniel", role: "member" });
  check("L a failed read → the individual seed (its rule kept): no teams, current = the account acted for, the layout's role",
    failed.mode === false && failed.role === "member" && eq(failed.workspaces, { personal: { id: OWNER, name: "daniel" }, teams: [], current: TEAM }), failed);

  // ── the menu's rows ──
  check("L switchRowsOf: in personal → the team (\"Ascensus Lab · team\", to = its id); in the team → \"Daniel · personal\" (to = personal); a solo person / soloSeed → none",
    eq(T.switchRowsOf(personal), [{ to: TEAM, label: "Ascensus Lab · team" }]) && eq(T.switchRowsOf(inTeam), [{ to: "personal", label: "Daniel · personal" }]) &&
      eq(T.switchRowsOf(solo), []) && eq(T.switchRowsOf(T.soloSeed(OWNER, "daniel")), []), [T.switchRowsOf(personal), T.switchRowsOf(inTeam), T.switchRowsOf(solo)]);
  check("L … a failed read while in a team still offers personal (the way out)", eq(T.switchRowsOf(failed), [{ to: "personal", label: "daniel · personal" }]), T.switchRowsOf(failed));
  check("L the words: personal, team, the row, the refusal, the switched toast",
    T.TEAM_COPY.personalWord === "personal" && T.TEAM_COPY.teamWord === "team" && T.TEAM_COPY.switchRow("Ascensus Lab", "team") === "Ascensus Lab · team" &&
      T.TEAM_COPY.notOnTeam === "You are not on that team." && T.TEAM_COPY.switched("Ascensus Lab") === "Now in Ascensus Lab");

  // ── POST /api/account/switch through the fake session ──
  const as = (sub: string | null, tables: Tables, opts: Parameters<typeof memDb>[1] = {}) => {
    const mm = memDb(tables, opts);
    AR.setSessionDeps({ claims: async () => (sub ? { sub, email: `${sub.slice(0, 4)}@ascensuslab.com` } : null), admin: () => mm.db });
    return mm;
  };
  const post = async (body: unknown) => {
    const r = await SW.POST(new NextRequest("http://localhost/api/account/switch", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }));
    return { status: r.status, body: (await r.json().catch(() => null)) as Any };
  };
  const writes = (mm: { log: Q[] }) => mm.log.filter((q) => q.op !== "select").map((q) => ({ table: q.table, op: q.op, payload: q.payload, where: q.filters }));
  as(null, { profiles: profiles(TEAM), account_members: members() });
  check("L no session → 401", (await post({ account: "personal" })).status === 401);

  m = as(OWNER, { profiles: profiles(TEAM), account_members: members() });
  let r = await post({ account: "personal" });
  check("L in the team → personal: 200 { ok, account: { id: the own id, name } } — the shape exactly",
    r.status === 200 && eq(r.body, { ok: true, account: { id: OWNER, name: "Daniel" } }), r);
  check("L … ONE write: profiles.account_id = the person's own id, on the person's row", eq(writes(m), [{ table: "profiles", op: "update", payload: { account_id: OWNER }, where: [["eq", "id", OWNER]] }]), writes(m));

  m = as(OWNER, { profiles: profiles(OWNER), account_members: members() });
  r = await post({ account: TEAM.toUpperCase() });
  check("L in personal → the team (a live seat; the id read case-blind): 200, the team's id written, named by its self row",
    r.status === 200 && eq(r.body, { ok: true, account: { id: TEAM, name: "Ascensus Lab" } }) && eq(writes(m), [{ table: "profiles", op: "update", payload: { account_id: TEAM }, where: [["eq", "id", OWNER]] }]), { r, w: writes(m) });

  m = as(OWNER, { profiles: profiles(TEAM), account_members: members() });
  r = await post({ account: TEAM });
  check("L idempotent: already in the team → the team again answers ok (the same value written)", r.status === 200 && r.body?.ok === true && r.body?.account?.id === TEAM && writes(m).length === 1, r);

  m = as(OWNER, { profiles: profiles(OWNER), account_members: members() });
  r = await post({ account: OTHER });
  check("L a FOREIGN account (no seat on it) → 403 \"You are not on that team.\", nothing written", r.status === 403 && r.body?.error === T.TEAM_COPY.notOnTeam && writes(m).length === 0, { r, w: writes(m) });
  m = as(OWNER, { profiles: profiles(OWNER), account_members: members() });
  r = await post({ account: "66666666-6666-4666-8666-666666666666" });
  check("L an id that is no account at all → 403 in the same words, nothing written", r.status === 403 && r.body?.error === T.TEAM_COPY.notOnTeam && writes(m).length === 0, r);
  m = as(OWNER, { profiles: profiles(OWNER), account_members: members({ dan: { removed_at: "2026-11-04T23:00:00Z" } }) });
  r = await post({ account: TEAM });
  check("L a REMOVED seat → 403 in words, nothing written", r.status === 403 && r.body?.error === T.TEAM_COPY.notOnTeam && writes(m).length === 0, { r, w: writes(m) });
  m = as(OWNER, { profiles: profiles(OWNER).map((p) => (p.id === TEAM ? { ...p, is_active: false } : p)), account_members: members() });
  r = await post({ account: TEAM });
  check("L the team's account switched off → 403 \"That team is switched off.\", nothing written", r.status === 403 && r.body?.error === T.TEAM_COPY.teamOff && writes(m).length === 0, r);
  m = as(OWNER, { profiles: profiles(OWNER), account_members: members() });
  const bad = [await post({ account: "nope" }), await post({}), await post(["personal"]), await post({ account: 7 })];
  check("L a body that names no account → 400 in words, nothing written", bad.every((x) => x.status === 400 && x.body?.error === T.TEAM_COPY.badSwitch) && writes(m).length === 0, bad);
  m = as(OWNER, { profiles: profiles(TEAM), account_members: members() }, { fail: (q) => (q.table === "profiles" && q.cols.includes("account_id") ? { code: "42703", message: "column profiles.account_id does not exist" } : null) });
  r = await post({ account: "personal" });
  check("L before phase-by (no profiles.account_id) → 503 with the set-up words, nothing written", r.status === 503 && r.body?.error === T.TEAM_COPY.notSetUp && writes(m).length === 0, r);

  // the identity remembered (ACTIVE_TTL_MS) is dropped for the person by the switch: their next request reads the profile again
  m = as(OWNER, { profiles: profiles(TEAM), account_members: members() });
  await AR.requireActiveUser();
  const before = m.log.length;
  await AR.requireActiveUser();
  const cached = m.log.length === before;
  r = await post({ account: "personal" });
  const afterSwitch = m.log.length;
  await AR.requireActiveUser();
  const reread = m.log.slice(afterSwitch).some((q) => q.table === "profiles" && q.op === "select");
  check("L forgetSession: the switch drops the person's remembered identity — the next request reads the profile again", cached && r.status === 200 && reread, { cached, status: r.status, reread });
  AR.forgetSession(OWNER);
  AR.setSessionDeps(null);

  const sw = src("src/app/api/account/switch/route.ts");
  const fns = Object.entries(SW).filter(([, v]) => typeof v === "function").map(([k]) => k);
  check("L the route: POST only; opens with requireActiveUser; the PERSON (user.actorId) switched, never user.id; forgetSession after the write",
    eq(fns, ["POST"]) && /const \{ user, refusal \} = await requireActiveUser\(\);\n  if \(!user\) return refusal;/.test(sw) &&
      /switchAccount\(sessionAdmin\(\), \{ id: user\.actorId, name: user\.actorName \?\? user\.email \?\? "" \}, target\);\n    forgetSession\(user\.actorId\);/.test(sw), fns);
  const ar = src("src/lib/apiRoute.ts");
  check("L apiRoute: forgetSession deletes the person's activeSeen entry; ACTIVE_TTL_MS is 10 s (the window another instance may answer the old account)",
    /export function forgetSession\(userId: string\): void \{\n  activeSeen\.delete\(userId\);\n\}/.test(ar) && AR.ACTIVE_TTL_MS === 10_000);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("M invite by email (EM1, 2026-11-05)");
{
  const TS = await import("@/lib/teamStore");
  const { NextRequest } = await import("next/server");
  const R = await import("@/app/api/account/members/route");
  const TEAM = "55555555-5555-4555-8555-555555555555";
  const NEW = "77777777-7777-4777-8777-777777777777";
  const PEND = "88888888-8888-4888-8888-888888888888";
  const GONE = "99999999-9999-4999-8999-999999999999";
  const seat = (account: string, id: string, role: string, name: string, removed: string | null = null): Obj =>
    ({ account_id: account, member_user_id: id, role, display_name: name, daily_cap_usd: 25, added_at: "2026-11-04T22:45:00Z", removed_at: removed });
  const tables = (): Tables => ({
    profiles: [
      { id: OWNER, is_active: true, username: "daniel", account_id: TEAM },
      { id: TEAM, is_active: true, username: "team", account_id: TEAM },
      { id: MEMBER, is_active: true, username: "mia", account_id: TEAM },
      { id: ELSE, is_active: true, username: "else", account_id: ELSE },
      // removed earlier (EM1 follow-up: a removal moved them back to their own account; the login stayed on)
      { id: GONE, is_active: true, username: "gone", account_id: GONE },
      { id: PEND, is_active: true, username: "pia", account_id: TEAM },
      { id: NEW, is_active: true, username: null, account_id: NEW },
      { id: "x1", username: "nina.novak" },
    ],
    account_members: [
      seat(TEAM, TEAM, "owner", "Ascensus Lab"), seat(TEAM, OWNER, "owner", "Daniel"), seat(TEAM, MEMBER, "member", "Mia K."),
      seat(TEAM, GONE, "member", "Gone", "2026-11-04T23:00:00Z"), seat(TEAM, PEND, "member", "Pia"), seat(ELSE, ELSE, "owner", "Else"),
    ],
  });
  const USERS = [
    { id: OWNER, email: "daniel@ascensuslab.com", email_confirmed_at: "2026-11-01T00:00:00Z" },
    { id: MEMBER, email: "mia@ascensuslab.com", email_confirmed_at: "2026-11-01T00:00:00Z" },
    { id: ELSE, email: "else@gmail.com", email_confirmed_at: "2026-11-01T00:00:00Z" },
    { id: GONE, email: "gone@gmail.com", email_confirmed_at: "2026-11-01T00:00:00Z" },
    { id: PEND, email: "pia@example.com", email_confirmed_at: null, invited_at: "2026-11-05T00:10:00Z" },
  ];
  type Call = { fn: string; args: unknown[]; writesBefore?: number };
  // the fake: memDb + auth.admin (listUsers · inviteUserByEmail) + the anon client (signInWithOtp), every call recorded
  const world = (o: { sub?: string | null; users?: Obj[][]; invite?: { error?: Obj; id?: string }; otp?: { error?: Obj } } = {}) => {
    const m = memDb(tables());
    const calls: Call[] = [];
    let listing = 0;
    (m.db as Any).auth = {
      admin: {
        listUsers: async (args: unknown) => {
          calls.push({ fn: "listUsers", args: [args] });
          const page = o.users ? (o.users[Math.min(listing++, o.users.length - 1)] ?? []) : USERS;
          return { data: { users: page }, error: null };
        },
        inviteUserByEmail: async (...args: unknown[]) => {
          calls.push({ fn: "inviteUserByEmail", args });
          if (o.invite?.error) return { data: { user: null }, error: o.invite.error };
          return { data: { user: { id: o.invite?.id ?? NEW } }, error: null };
        },
      },
    };
    TS.setInviteAnon(() => ({
      auth: {
        signInWithOtp: (async (...args: unknown[]) => {
          calls.push({ fn: "signInWithOtp", args, writesBefore: m.log.filter((q) => q.op !== "select").length });
          return o.otp?.error ? { data: { user: null, session: null }, error: o.otp.error } : { data: { user: null, session: null }, error: null };
        }) as Any,
      },
    }));
    const sub = o.sub === undefined ? OWNER : o.sub;
    AR.setSessionDeps({ claims: async () => (sub ? { sub, email: "x@ascensuslab.com" } : null), admin: () => m.db });
    return { m, calls };
  };
  const writes = (mm: { log: Q[] }) => mm.log.filter((q) => q.op !== "select").map((q) => ({ table: q.table, op: q.op, payload: q.payload, where: q.filters }));
  const post = async (body: unknown) => {
    const r = await R.POST(new NextRequest("http://localhost/api/account/members", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }));
    return { status: r.status, body: (await r.json().catch(() => null)) as Any };
  };
  const appUrlWas = process.env.APP_URL;
  process.env.APP_URL = "https://www.ascensuslab.com/";
  const strip = (w: ReturnType<typeof writes>) => w.map((x) => (x.payload && typeof x.payload === "object" && "added_at" in (x.payload as Obj) ? { ...x, payload: { ...(x.payload as Obj), added_at: typeof (x.payload as Obj).added_at === "string" ? "<now>" : (x.payload as Obj).added_at } } : x));

  // ── a NEW address ──
  let w = world();
  let r = await post({ email: "  Nina.Novak@Example.com ", display_name: " Nina   Novak ", role: "member", daily_cap_usd: "10" });
  check("M a NEW address → 200 { invited: \"new\", members, defaultCapUsd } (the list as GET)", r.status === 200 && r.body?.invited === "new" && Array.isArray(r.body?.members) && r.body?.defaultCapUsd === 25, r);
  const inv = w.calls.filter((c) => c.fn === "inviteUserByEmail");
  check("M … inviteUserByEmail ONCE: the address trimmed + lower-cased, data.display_name = the folded name, redirectTo = APP_URL's callback → /welcome; no sign-in link",
    inv.length === 1 && eq(inv[0].args, ["nina.novak@example.com", { data: { display_name: "Nina Novak" }, redirectTo: "https://www.ascensuslab.com/auth/callback?next=/welcome" }]) && !w.calls.some((c) => c.fn === "signInWithOtp"), w.calls);
  check("M … the writes: the seat (upsert on account_id,member_user_id — the team, the person, member, the name, the cap, added_by the inviter, live) then the profile (the team as its account, credits 0, the first FREE username — \"nina.novak\" is taken → \"nina.novak2\"; is_active never written)",
    eq(strip(writes(w.m)), [
      { table: "account_members", op: "upsert", payload: { account_id: TEAM, member_user_id: NEW, role: "member", display_name: "Nina Novak", daily_cap_usd: 10, added_by: OWNER, added_at: "<now>", removed_at: null }, where: [] },
      // EM1 follow-up REPIN: no is_active in the profile's write (a new login is on by default; a switched-off one stays off)
      { table: "profiles", op: "update", payload: { account_id: TEAM, credits: 0, username: "nina.novak2" }, where: [["eq", "id", NEW]] },
    ]), strip(writes(w.m)));
  w = world();
  r = await post({ email: "olga@example.com", display_name: "Olga", role: "owner", daily_cap_usd: "lots" });
  check("M an OWNER invite: the cap is not read (a bad one ignored), the column's default written; the username the name's slug",
    r.status === 200 && (writes(w.m)[0]?.payload as Obj)?.role === "owner" && (writes(w.m)[0]?.payload as Obj)?.daily_cap_usd === 25 && (writes(w.m)[1]?.payload as Obj)?.username === "olga", strip(writes(w.m)));
  w = world();
  r = await post({ email: "lea@example.com", display_name: "Léa Müller" });
  check("M no role, no cap → a member at $25; accents dropped from the username (\"lea.muller\")",
    r.status === 200 && eq([(writes(w.m)[0]?.payload as Obj)?.role, (writes(w.m)[0]?.payload as Obj)?.daily_cap_usd, (writes(w.m)[1]?.payload as Obj)?.username], ["member", 25, "lea.muller"]), strip(writes(w.m)));

  // ── an EXISTING login ──
  w = world();
  r = await post({ email: "Else@Gmail.com", display_name: "Else E.", role: "member" });
  check("M an EXISTING login (any account — a gmail one) → 200 { invited: \"existing\" }", r.status === 200 && r.body?.invited === "existing" && Array.isArray(r.body?.members), r);
  const otp = w.calls.filter((c) => c.fn === "signInWithOtp");
  check("M … the sign-in link: signInWithOtp from the ANON client, shouldCreateUser false, → the callback → the Feed; inviteUserByEmail never called (nothing created)",
    otp.length === 1 && eq(otp[0].args, [{ email: "else@gmail.com", options: { shouldCreateUser: false, emailRedirectTo: "https://www.ascensuslab.com/auth/callback?next=/feed" } }]) && !w.calls.some((c) => c.fn === "inviteUserByEmail"), w.calls);
  check("M … the link is sent BEFORE the seat is written (a refused link writes nothing)", otp[0]?.writesBefore === 0, otp[0]);
  check("M … ONE write: the seat; the person's profile untouched (they switch to the team in the menu)",
    eq(strip(writes(w.m)), [{ table: "account_members", op: "upsert", payload: { account_id: TEAM, member_user_id: ELSE, role: "member", display_name: "Else E.", daily_cap_usd: 25, added_by: OWNER, added_at: "<now>", removed_at: null }, where: [] }]), strip(writes(w.m)));
  w = world();
  r = await post({ email: "mia@ascensuslab.com", display_name: "Mia", role: "member" });
  check("M a login with a LIVE seat on the team → 409 \"That person is already on the team.\", nothing written, nothing sent",
    r.status === 409 && r.body?.error === T.TEAM_COPY.alreadyOnTeam && writes(w.m).length === 0 && !w.calls.some((c) => c.fn !== "listUsers"), { r, calls: w.calls });
  w = world();
  r = await post({ email: "daniel@ascensuslab.com", display_name: "Daniel", role: "member" });
  check("M inviting yourself (an owner seat) → 409 too — an owner seat is never turned into a member here", r.status === 409 && writes(w.m).length === 0, r);
  w = world();
  r = await post({ email: "gone@gmail.com", display_name: "Gone Again", role: "member", daily_cap_usd: 5 });
  // EM1 follow-up REPIN: the comeback writes the seat ONLY — no is_active write (a removal never switched the login off)
  check("M a REMOVED seat comes back: the link, then ONE write — the seat upserted live (removed_at null); the login never touched",
    r.status === 200 && r.body?.invited === "existing" && eq(strip(writes(w.m)), [
      { table: "account_members", op: "upsert", payload: { account_id: TEAM, member_user_id: GONE, role: "member", display_name: "Gone Again", daily_cap_usd: 5, added_by: OWNER, added_at: "<now>", removed_at: null }, where: [] },
    ]), strip(writes(w.m)));
  w = world({ invite: { id: PEND } });
  r = await post({ email: "pia@example.com", display_name: "Pia P.", role: "member" });
  check("M an invite never accepted (the login unconfirmed) → the invite again (Supabase re-sends it), the seat re-written, the profile's name KEPT → \"new\"",
    r.status === 200 && r.body?.invited === "new" && w.calls.filter((c) => c.fn === "inviteUserByEmail").length === 1 && !w.calls.some((c) => c.fn === "signInWithOtp") &&
      eq(strip(writes(w.m)).map((x) => [x.table, x.op]), [["account_members", "upsert"], ["profiles", "update"]]) && eq(writes(w.m)[1].payload, { account_id: TEAM, credits: 0 }), { r, w: strip(writes(w.m)) }); // EM1 follow-up REPIN: no is_active
  w = world({ users: [[], [{ id: ELSE, email: "else@gmail.com", email_confirmed_at: "2026-11-01T00:00:00Z" }]], invite: { error: { status: 422, code: "email_exists", message: "A user with this email address has already been registered" } } });
  r = await post({ email: "else@gmail.com", display_name: "Else", role: "member" });
  check("M Supabase says the address exists after the listing said none (a race) → listed again → the existing path (the link + the seat)",
    r.status === 200 && r.body?.invited === "existing" && w.calls.filter((c) => c.fn === "listUsers").length === 2 && w.calls.filter((c) => c.fn === "signInWithOtp").length === 1 &&
      eq(writes(w.m).map((x) => x.table), ["account_members"]), { r, calls: w.calls.map((c) => c.fn) });

  // ── refusals ──
  w = world({ invite: { error: { status: 429, code: "over_email_send_rate_limit", message: "email rate limit exceeded" } } });
  r = await post({ email: "nina@example.com", display_name: "Nina", role: "member" });
  check("M Supabase's email rate limit on the invite → 429 \"Too many invites in the last hour — try later.\", nothing written", r.status === 429 && r.body?.error === T.TEAM_COPY.tooManyInvites && writes(w.m).length === 0, r);
  w = world({ otp: { error: { status: 429, code: "over_email_send_rate_limit", message: "For security purposes, you can only request this after 42 seconds." } } });
  r = await post({ email: "else@gmail.com", display_name: "Else", role: "member" });
  check("M … and on the sign-in link → 429 in the same words, the seat NOT written", r.status === 429 && r.body?.error === T.TEAM_COPY.tooManyInvites && writes(w.m).length === 0, r);
  w = world({ invite: { error: { status: 400, code: "email_address_invalid", message: "Email address is invalid" } } });
  r = await post({ email: "nina@example.com", display_name: "Nina", role: "member" });
  check("M an address Supabase refuses → 400 badEmail, nothing written", r.status === 400 && r.body?.error === T.TEAM_COPY.badEmail && writes(w.m).length === 0, r);
  // the person acting for themself: their own profile (account_id = their id) — the fake auth kept to show nothing reaches it
  w = world({ sub: OWNER });
  const personal = memDb({ profiles: [{ id: OWNER, is_active: true, username: "daniel", account_id: OWNER }], account_members: [seat(OWNER, OWNER, "owner", "Daniel")] });
  (personal.db as Any).auth = (w.m.db as Any).auth;
  AR.setSessionDeps({ claims: async () => ({ sub: OWNER }), admin: () => personal.db });
  r = await post({ email: "nina@example.com", display_name: "Nina", role: "member" });
  check("M a PERSONAL account (the person acts for themself) → 403 \"Invite from inside a team.\", nothing listed, sent or written",
    r.status === 403 && r.body?.error === T.TEAM_COPY.inviteFromTeam && w.calls.length === 0 && writes(personal).length === 0, { r, calls: w.calls });
  w = world({ sub: MEMBER });
  r = await post({ email: "nina@example.com", display_name: "Nina", role: "member" });
  check("M a MEMBER of the team → 403 \"Only the account's owner manages its members.\", nothing sent", r.status === 403 && r.body?.error === T.TEAM_COPY.notOwner && w.calls.length === 0, r);
  w = world();
  const bads = [
    await post({ email: "nina", display_name: "Nina" }), await post({ email: "", display_name: "Nina" }), await post({ display_name: "Nina" }),
    await post({ email: "nina@example.com", display_name: "  " }), await post({ email: "nina@example.com", display_name: "x".repeat(41) }),
    await post({ email: "nina@example.com", display_name: "Nina", role: "admin" }), await post({ email: "nina@example.com", display_name: "Nina", role: "member", daily_cap_usd: 1001 }),
    await post(["nina@example.com"]),
  ];
  check("M bad input → 400 in words (email · email · email · name · name · role · cap · not an object), nothing listed, sent or written",
    eq(bads.map((b) => [b.status, b.body?.error]), [
      [400, T.TEAM_COPY.badEmail], [400, T.TEAM_COPY.badEmail], [400, T.TEAM_COPY.badEmail], [400, T.TEAM_COPY.badName], [400, T.TEAM_COPY.badName],
      [400, T.TEAM_COPY.badRole], [400, T.TEAM_COPY.badCap], [400, T.TEAM_COPY.badEmail],
    ]) && w.calls.length === 0 && writes(w.m).length === 0, bads.map((b) => [b.status, b.body?.error]));
  w = world({ sub: null });
  check("M no session → 401", (await post({ email: "nina@example.com", display_name: "Nina" })).status === 401 && w.calls.length === 0);

  // ── Remove (EM1 follow-up, Fable 2026-11-05): a removal NEVER switches the login off — since TM1f a person has a personal
  //    account beside the team; a person acting for the team falls back to it; their remembered identity is dropped ──
  {
    const m = memDb(tables());
    let who = MEMBER;
    AR.setSessionDeps({ claims: async () => ({ sub: who, email: "x@ascensuslab.com" }), admin: () => m.db });
    await AR.requireActiveUser(); // Mia's identity remembered on this instance (ACTIVE_TTL_MS)
    who = OWNER;
    const del = await R.DELETE(new NextRequest("http://localhost/api/account/members", { method: "DELETE", body: JSON.stringify({ id: MEMBER }), headers: { "content-type": "application/json" } }));
    const body = (await del.json().catch(() => null)) as Any;
    const w2 = writes(m);
    check("M Remove: 200 { members, defaultCapUsd }; TWO writes — the seat's removed_at (a live member's row), then profiles.account_id = the person's OWN id, only where they act for this team; NO is_active anywhere (the login stays on)",
      del.status === 200 && Array.isArray(body?.members) && body?.defaultCapUsd === 25 && w2.length === 2 &&
        w2[0].table === "account_members" && w2[0].op === "update" && Object.keys(w2[0].payload as Obj).join() === "removed_at" &&
        eq(w2[0].where, [["eq", "account_id", TEAM], ["eq", "member_user_id", MEMBER], ["eq", "role", "member"], ["is", "removed_at", null]]) &&
        eq(w2[1], { table: "profiles", op: "update", payload: { account_id: MEMBER }, where: [["eq", "id", MEMBER], ["eq", "account_id", TEAM]] }) &&
        !JSON.stringify(w2).includes("is_active"), { status: del.status, w2 });
    const before = m.log.length;
    who = MEMBER;
    await AR.requireActiveUser();
    check("M … the removed person's remembered identity is dropped (forgetSession, as the switch): their next request reads the profile again — on this instance they land in personal at once",
      m.log.slice(before).some((q) => q.table === "profiles" && q.op === "select"), m.log.slice(before).map((q) => q.table));
    AR.forgetSession(MEMBER);
    const ts2 = src("src/lib/teamStore.ts");
    const rs2 = src("src/app/api/account/members/route.ts");
    check("M no team write switches a login off or on: teamStore never writes profiles.is_active; DELETE calls forgetSession(id) right after removeMember",
      !/update\(\{[^}]*is_active/.test(ts2) && !/is_active: (true|false)/.test(ts2) && /await removeMember\(admin, o\.accountId, id\);\n[^\n]*\n    forgetSession\(id\);/.test(rs2));
    check("M the Remove confirm says they fall back to their personal account (not \"can no longer sign in\")",
      T.TEAM_COPY.removeBody === "They fall back to their personal account. What they made in the team stays, signed with their name.");
  }
  TS.setInviteAnon(null);
  AR.setSessionDeps(null);
  if (appUrlWas === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = appUrlWas;

  // ── the pure parts ──
  check("M readInviteInput: trimmed + lower-cased address, folded name, role (none → member), the cap to the cent (none → $25); an owner's cap = the default",
    eq(T.readInviteInput({ email: " A@B.co ", display_name: " Mia  K. ", role: "member", daily_cap_usd: "$12.345" }), { ok: { email: "a@b.co", displayName: "Mia K.", role: "member", dailyCapUsd: 12.35 } }) &&
      eq(T.readInviteInput({ email: "a@b.co", display_name: "Mia" }), { ok: { email: "a@b.co", displayName: "Mia", role: "member", dailyCapUsd: 25 } }) &&
      eq(T.readInviteInput({ email: "a@b.co", display_name: "Mia", role: "owner", daily_cap_usd: -5 }), { ok: { email: "a@b.co", displayName: "Mia", role: "owner", dailyCapUsd: 25 } }) &&
      eq(T.readInviteInput({ email: `${"a".repeat(250)}@b.co`, display_name: "Mia" }), { error: T.TEAM_COPY.badEmail }) && eq(T.readInviteInput(null), { error: T.TEAM_COPY.badEmail }));
  check("M usernameCandidates: a client-domain address → its local part; else the name's slug, else the address's; then 2 … 9 within 32 characters; nothing usable → []",
    eq(T.usernameCandidates("Zoe Z.", "zoe@ascensuslab.com", "ascensuslab.com").slice(0, 2), ["zoe", "zoe2"]) &&
      eq(T.usernameCandidates("Zoe Z.", "zoe@gmail.com", "ascensuslab.com").slice(0, 2), ["zoe.z", "zoe.z2"]) &&
      eq(T.usernameCandidates("李", "li.wei@gmail.com", "ascensuslab.com")[0], "li.wei") && T.usernameCandidates("x".repeat(40), "a@b.co", "ascensuslab.com")[8] === `${"x".repeat(31)}9` &&
      T.usernameCandidates("x".repeat(40), "a@b.co", "ascensuslab.com").length === 9 && eq(T.usernameCandidates("李", "李@b.co", "ascensuslab.com"), []) &&
      T.usernameCandidates("Ab", "a@b.co", "x.com").every((u) => T.MEMBER_USERNAME_RE.test(u)));
  check("M the words (the brief's)", T.TEAM_COPY.invite === "Invite by email" && T.TEAM_COPY.email === "Email" && T.TEAM_COPY.role === "Role" && T.TEAM_COPY.inviteSend === "Send invite" &&
    T.TEAM_COPY.invited1("Nina") === "Nina invited — the email is on its way" && T.TEAM_COPY.invitedExisting1("Else") === "Else added — a sign-in link is on its way" &&
    T.TEAM_COPY.inviteFromTeam === "Invite from inside a team." && T.TEAM_COPY.tooManyInvites === "Too many invites in the last hour — try later." && !("addInternal" in T.TEAM_COPY));
  const ts = src("src/lib/teamStore.ts");
  check("M the store: addMember kept as is (the internal path); the anon client's flow IMPLICIT (createAnonClient) — the link's #fragment goes through /auth/callback → /auth/confirm",
    /export async function addMember\(admin: SupabaseClient, ownerId: string, input: MemberInput, emailDomain: string\): Promise<string> \{\n  const \{ data, error \} = await admin\.rpc\("create_member", \{/.test(ts) &&
      /export const inviteAnon = \(\): OtpClient => \(anonDeps \? anonDeps\(\) : createAnonClient\(\)\);/.test(ts) && /flowType: "implicit"/.test(src("src/lib/supabase/server.ts")));
  // the app sends no mail itself: no mail key, no mail API, no mail package anywhere in src (Supabase Auth sends every email)
  const all: string[] = [];
  const walkM = (dir: string) => {
    for (const n of readdirSync(dir)) {
      const pth = join(dir, n);
      if (statSync(pth).isDirectory()) walkM(pth);
      else if (/\.(ts|tsx|mts)$/.test(n)) all.push(pth);
    }
  };
  walkM(join(ROOT, "src"));
  const mailers = all.filter((pth) => /RESEND_API_KEY|api\.resend\.com|from "resend"|nodemailer|smtp\.resend\.com/.test(readFileSync(pth, "utf8"))).map((pth) => pth.slice(ROOT.length));
  check("M no mail key, no mail API, no mail package anywhere in src (Supabase Auth sends every email)", mailers.length === 0 && !/"resend"|"nodemailer"/.test(src("package.json")), mailers);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("J the migration");
{
  const sql = src("supabase/phase-by-team-accounts.sql");
  // the second line is "NOT APPLIED YET" until Fable applies it, then the APPLIED line (bc41391: 2026-11-04 16:57Z)
  check("J the review header (phase-bw's) and NOT APPLIED YET / the APPLIED line", sql.startsWith("-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on \"apply\"") &&
    (/^-- NOT APPLIED YET\. \(PITR is OFF on the project: confirm a daily backup in the dashboard first\.\)/m.test(sql) ||
      /^-- APPLIED 20\d\d-\d\d-\d\d \d\d:\d\dZ by Fable on the production project/m.test(sql)));
  const body = sql.replace(/^--.*$/gm, "");
  check("J one transaction (begin … commit), PostgREST told to reload", (body.match(/^begin;$/gm) ?? []).length === 1 && (body.match(/^commit;$/gm) ?? []).length === 1 && /notify pgrst, 'reload schema';/.test(body));
  check("J idempotent: the table / columns / index if not exists, the functions or-replace, the backfill only where null, the self rows on conflict do nothing",
    /create table if not exists public\.account_members/.test(body) && (body.match(/add column if not exists/g) ?? []).length === 9 && /update public\.profiles set account_id = id where account_id is null;/.test(body) &&
      /on conflict \(member_user_id\) do nothing;/.test(body) && /create or replace function public\.create_member\(/.test(body) && /create or replace function public\.acting_account_id\(\)/.test(body));
  check("J profiles.account_id: → auth.users, NOT NULL after the backfill, the BEFORE INSERT default (a new account is its own)",
    /add column if not exists account_id uuid references auth\.users \(id\)/.test(body) && /alter column account_id set not null/.test(body) && /before insert on public\.profiles/.test(body) && /new\.account_id := new\.id;/.test(body));
  check("J account_members: the brief's columns, member_user_id unique, role owner | member, cap default 25; RLS on, read = the same account, writes the service role",
    /member_user_id  uuid not null unique references auth\.users/.test(body) && /role            text not null check \(role in \('owner', 'member'\)\)/.test(body) &&
      /daily_cap_usd   numeric\(10,2\) not null default 25/.test(body) && /alter table public\.account_members enable row level security;/.test(body) &&
      /using \(account_id = \(select public\.acting_account_id\(\)\)\)/.test(body) && /grant all on public\.account_members to service_role;/.test(body));
  const cols = ["saved_items     add column if not exists saved_by", "saved_folders   add column if not exists created_by", "generations     add column if not exists started_by", "workflow_runs   add column if not exists started_by",
    "source_marks    add column if not exists marked_by", "trending_copies add column if not exists queued_by", "wardrobe_items  add column if not exists uploaded_by", "characters      add column if not exists created_by"];
  check("J the eight actor columns, nullable uuid", cols.every((c) => body.includes(c)), cols.filter((c) => !body.includes(c)));
  check("J acting_account_id(): security definer, stable, the person's account (a removed member reads only their own)",
    /returns uuid\s+language sql stable security definer set search_path = public/.test(body) && /when p\.account_id <> p\.id and p\.is_active is false then p\.id else p\.account_id end/.test(body));
  check("J the read policies ALTERED in place by name (same name / command / roles) to the one comparison; the per-person tables kept",
    /pg_get_expr\(pol\.polqual, pol\.polrelid\) in \('\(auth\.uid\(\) = user_id\)', '\(user_id = auth\.uid\(\)\)'\)/.test(body) && /pol\.polcmd in \('r', '\*'\)/.test(body) &&
      /alter policy %I on public\.%I using \(user_id = \(select public\.acting_account_id\(\)\)\)/.test(body) &&
      /not in \('api_tokens', 'agent_threads', 'agent_messages', 'agent_memory', 'credit_transactions'\)/.test(body) && /using \(user_id is null or user_id = \(select public\.acting_account_id\(\)\)\)/.test(body));
  const cm = body.slice(body.indexOf("create or replace function public.create_member("), body.indexOf("-- ── 7"));
  check("J create_member: modelled on create_client — security definer, the auth user + identity with the synthetic e-mail, the profile finished, the row",
    /returns uuid language plpgsql security definer set search_path = public/.test(cm) && /v_email := p_username \|\| '@' \|\| p_email_domain;/.test(cm) && /insert into auth\.users/.test(cm) &&
      /insert into auth\.identities/.test(cm) && /extensions\.crypt\(p_password, extensions\.gen_salt\('bf'\)\)/.test(cm) && /set username = p_username, credits = 0, is_active = true, account_id = p_owner/.test(cm) &&
      /values \(p_owner, v_user, 'member', v_name, round\(p_daily_cap, 2\), p_owner\);/.test(cm));
  check("J create_member refuses: not an owner, a bad username / password / name / cap / domain, the username taken",
    ["not_owner", "bad_username", "bad_password", "bad_name", "bad_cap", "bad_domain", "username_taken"].every((c) => cm.includes(`'member: ${c}'`)) && /p_username !~ '\^\[a-z0-9\._-\]\{2,32\}\$'/.test(cm) && /length\(p_password\) < 6/.test(cm));
  check("J create_member: service_role only", /revoke all on function public\.create_member\(uuid, text, text, text, numeric, text\) from public, anon, authenticated;/.test(body) &&
    /grant execute on function public\.create_member\(uuid, text, text, text, numeric, text\) to service_role;/.test(body));
  const aw = src("supabase/phase-aw-spend-guard.sql");
  const awBody = aw.slice(aw.indexOf("create or replace function public.claim_spend("), aw.indexOf("end $$;", aw.indexOf("create or replace function public.claim_spend(")));
  const byBody = body.slice(body.indexOf("create or replace function public.claim_spend("), body.indexOf("end $$;", body.indexOf("create or replace function public.claim_spend(")));
  const norm = (x: string) => x.replace(/--.*$/gm, "").replace(/\s+/g, " ").trim();
  const widened = "select id, daily_usd_cap, max_in_flight, paused, revoked_at into t from public.api_tokens where id = p_token and (user_id = p_user or user_id in (select m.member_user_id from public.account_members m where m.account_id = p_user and m.removed_at is null)) for update;";
  check("J claim_spend: phase-aw's body with ONE change — a live member's token claims against the account",
    norm(byBody).includes(widened) && norm(byBody).replace(widened, "select id, daily_usd_cap, max_in_flight, paused, revoked_at into t from public.api_tokens where id = p_token and user_id = p_user for update;") === norm(awBody), { by: norm(byBody).slice(0, 300) });
  const rb = src("supabase/phase-by-rollback.sql");
  const rbBody = rb.replace(/^--.*$/gm, "");
  check("J the rollback: the policies and claim_spend back, the functions dropped — the table and the columns KEPT (no drop table / drop column)",
    /alter policy %I on public\.%I using \(auth\.uid\(\) = user_id\)/.test(rbBody) && /drop function if exists public\.create_member/.test(rbBody) && /drop function if exists public\.acting_account_id\(\);/.test(rbBody) &&
      !/drop table/i.test(rbBody) && !/drop column/i.test(rbBody) && norm(rbBody).includes("from public.api_tokens where id = p_token and user_id = p_user for update;") && (rbBody.match(/^begin;$/gm) ?? []).length === 1);
  check("J package.json: npm run team:golden", /"team:golden": "tsx scripts\/team-golden\.mts"/.test(src("package.json")));
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  console.log(fails.map((f) => `  - ${f}`).join("\n"));
  process.exit(1);
}

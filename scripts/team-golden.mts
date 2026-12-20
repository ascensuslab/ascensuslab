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
//   F  (SR2 REPIN, 2026-12-15 — EM1 → EM4's Members box is gone, MembersBox.tsx deleted) Settings › Team (TeamSectionView):
//      the head (Team · "3 people · 2 waiting to join" · ONE black Invite); Members (Person · Role · Today · Daily cap · Last
//      active · ⋯; your own role as text and no ⋯; a manager's spend of the cap + the bar green / amber / red, "Cap reached";
//      owners "No cap"); the ⋯ items on the source; Waiting to join (the state line, Expired, Resend; the invites table
//      missing → the one line); Removed (closed by default; "Was a manager · $25 a day · removed 12 Nov by you" + Add back);
//      the foot; Find someone; the team migration missing; the phone rows; the Invite dialog (Email · Name · Role · a
//      manager's Daily cap, the join-link hint, Send invite; Owner → no cap; the 409's "Resend the invite instead"; Change
//      role or cap); no password anywhere; team.css tokens only; Settings mounts it for an owner in a team only
//   G  (SR2 REPIN) the members routes + the invite routes through the fake session: no session → 401 on all 12; a manager →
//      403 notOwner, nothing written; a personal account → 403 inviteFromTeam on every write; a bad cap / no id → 400; your
//      own seat → notYourself / notYourRole, the team's self row → teamRowFixed; GET's people with removedBy + lastActiveAt;
//      no POST on /api/account/members; no route reads or sets a password; every write behind requireTeamOwner({ inTeam: true })
//   H  the account menu: "<person> · <account>" + the role in team mode; an individual account as before
//   I  the actor-site gate: `user.actorId` appears in exactly the files NOTES.md lists (the per-person tables + the actor
//      resolution); the stamps go through team.ts actorOf
//   K  the keys are the OWNER's to manage: /api/account/keys' writes 403 a member in words (GET stays); the owner as before
//   J  the migration: phase-by's header, one transaction, idempotent, the policies by name, acting_account_id, create_member
//      (modelled on create_client: its checks, service_role only), claim_spend's widened lookup; the rollback keeps the data
//   L  (TM1e, 2026-11-04 late) personal / team: the seed's workspaces (a person on one team — in personal and in the team —,
//      a member, a solo person, a removed seat, a failed read), a seat's role from its row (TM1c's browser half), the menu's
//      switch rows (switchRowsOf); POST /api/account/switch through the fake session: personal → the own id written, a team
//      the person is on → its id, idempotent, a foreign id / a removed seat → 403 in words and nothing written, the team's
//      account off → 403, a bad body → 400, before phase-by → 503, the answer's shape, the identity forgotten (forgetSession)
//   M  (EM1 → EM3; SR2 REPIN 2026-12-15 — EM4's add by email is GONE: POST /api/account/members, addByEmail, teamEmail /
//      inviteEmail; the invites are scripts/invites-golden.mts') through the fake session + a fake auth admin (listUsers ·
//      createUser · updateUserById · deleteUser) + a fake mail transport (mail.setMailDeps: a key + a fetch — every request
//      recorded, nothing leaves). Remove: an owner seat goes too (EM2); removed_at + removed_by (SR2); the route refuses the
//      self row (teamRowFixed) and your own seat; a removal never switches a login off — a person acting for the team falls
//      back to their personal account (profiles.account_id = their id), forgetSession. makeLogin (EM3, `npm run
//      login:make`): createUser's shape, the profile = a personal account, ONE access email with the login and the password,
//      { id, username }; a login that exists → 409; the race → 409; a failed send → 502 + the undo in order (profile,
//      login); no key → 503 first; scripts/make-login.mts imported (main with a fake io). firstPassword(); accessEmail;
//      joinEmail (SR2: a join link, never a password); mail.ts (the request, MailError, the sender; SR2: no address in a log
//      line); the mail service named in src/lib/mail.ts ONLY
//   N  (ST1, 2026-11-05) Settings: the Keys box for a member seat (the keys listed; no add / switch / rename / delete; the one
//      line) and for an owner seat; the key dialog's panel for a member (the line in place of the form) and an owner (→
//      /settings#keys); SettingsPage's boxes in order with their anchors, both layouts; Costs keeps the spend only. K (ST1
//      REPIN): isManagerActor is the seat's role alone — an owner seat in a team manages the team's keys.
//      SR1 REPIN (2026-12-15 — the Settings frame): Settings › API keys' tables per role (In use / Use this key, check again,
//      rename, remove; a manager: none of the writes + "Only owners change keys."); the inline add row's POST; the frame —
//      the sidebar's rows per seat (sectionsFor), the hash → the section (sectionOf: the old anchors, a manager's #members /
//      #activity → Account), the sections mounted by the frame
//   O  (LG1 §6, 2026-11-05 — Daniel: "the name should be the username that they assign it to them freely, so username can be
//      changed in settings for your account too") Settings' "Your account": GET / PATCH /api/account/profile through the fake
//      session — no session → 401 (the body never read); the ACTOR's row (a member seat changes their own, never the team's);
//      the rule (trimmed, lower-cased; 400 in words); 409 when another profile holds it or another LOGIN is <name>@<client
//      domain> (a synthetic login's local part); one's own login's local part taken; the same as now → nothing written; the
//      unique index's race → 409; the identity forgotten (forgetSession); AccountBoxView (Email read only, Username prefilled,
//      the rule, Save); SettingsPage mounts it FIRST in both layouts, for everyone (#account). SR1 REPIN (2026-12-15 — the
//      Settings frame): Settings › Account's rows (Email · Username + Save · Password → the reset email · Team in a team · a
//      manager's Daily cap and its bar) + Sign out; GET's `cap` (memberCap.capToday — a manager seat's only); Account is the
//      frame's default section, for every seat
//   P  (OF1, 2026-11-05 — the own-file rule's owner-id set, src/lib/storageOwners.ts) ownerIdsFromRows (the account first,
//      lower-cased, each once, non-UUID junk dropped, never empty); ownerIdsOf on the in-memory db (ONE read of
//      account_file_owners by account_id, no .limit; the relation missing → [account]; another error or a sync throw →
//      OwnerIdsUnread; a non-UUID account → nothing read); ownerSetOf (absent → [userId], [] stays []); requireActiveUser:
//      user.ownerIds = the ACCOUNT's allowlist (a team's owner and its member seat alike; a personal account its own id
//      alone — the seats are never read for it), unread → 503 in words, the table missing → [account]; remembered with the
//      identity and forgotten with it (forgetSession); currentActor carries it
//   W  (WD1, 2026-11-06 — docs/TEAM.md "Who did it"; opus5-changes/2026-11-06-who-did-it-wd1/BRIEF.md) who did it, shown once
//      the item is opened: team.ts whoRowOf (team mode only; an individual account, a person the seed does not name, nothing
//      recorded → null), peopleNames, missingColumn (42703 / PGRST204 naming the column), the words By / Added by; her
//      references' lightbox with a SEEDED team seed (INT1, 2026-11-11: slotLightboxItems with the team — the LAST Info row "Added
//      by | daniel" after "Added | 5 November" on the picture that carries one, none in an individual account; was withAddedBy's
//      "daniel · 5 Nov") and the phone sheet's row; References' markup outside the lightbox identical in a team and alone
//      (nothing on a tile); the wiring (slotLightboxItems with { mode: team.mode, people }, the server's ASSET_COLS_BY reads and
//      the stamp's retry,
//      the route's and the MCP's actorOf); phase-cd's file (the header, idempotent, no foreign key, one transaction) + rollback
//   X  (WD1 parts 6 + 7, 2026-11-06 — the account's event log + Settings › Activity) accountEvents' pure rules (routeActionOf:
//      ids, slugs and a Trending handle never stored; targetIdsOf ≤ 16, lower-cased, two levels; appEventOf: writes only, the
//      polls / previews left out, status null; mcpEventOf); the APP choke point through the fake session (requireActiveUser with
//      an op: a POST → ONE row — the ACCOUNT, the PERSON, the action, the ids, status null; a GET / no op / a NOT_LOGGED path →
//      none; a member's row is the account's; no query text reaches a row); the writer (the table missing → ONE warning per
//      process; a throwing client never throws); the middleware hands the gate the op and drops a forged one; the MCP choke
//      point (logToolCalls on a real McpServer over InMemoryTransport: a write tool → one row with 200, a refusal → 400, a throw
//      → 500, a read-only tool → none, the answers byte-identical to an unwrapped server; buildServer wraps before every group);
//      GET /api/account/events (no session → 401; a member reads the ACCOUNT's rows, newest first, `before` / `limit`, the
//      names from the account's people, an unknown id → name null, the table missing → []; behind requireActiveUser);
//      activityWords (the brief's phrases, a tool's "· connector", "· failed", an unknown action as stored); ActivityBoxView
//      (loading · "Nothing yet." · the lines · the raw action in mono · Load more only with a next page; no ids drawn);
//      SettingsPage mounts Activity LAST in both layouts with no gate; phase-ce's file (header, idempotent, RLS on, no policy)
//      SR3 REPIN (2026-12-15 — Settings › Activity → export): the list (ActivityBox) and GET /api/account/events are gone; the
//      log is read by the owners' export — GET /api/account/export/events through the fake session (401 · a manager's 403 in
//      words · an owner seat's CSV of the ACCOUNT's rows in words · the table missing → the header line); the words through
//      the export's cells; the section is the export panel; Activity LAST for the owners only. The export's own rules:
//      scripts/activity-export-golden.mts
//   VA (VA1, 2026-12-12 — "View as a manager", lib/viewAs.ts) seenRole (an owner seat in a team → manager while on; a
//      personal account stays its owner; a manager never widens; off = as stored), the cookie line (on a year / off gone,
//      Secure on https only); the account menu's row (offered only, its words on and off, in the switch group even with no
//      workspace to switch to); the notice (the words, the dot, Back to owner view); the wiring: requireUser / currentActor
//      see the role through roleOf, the RV gate and agencyOwner answer off first, only the layout asks the real seat,
//      the notice outside .st-app
//   SG (SP-W5 11, 2026-12-12 — the lock check's miss) an expired entry starts the account's reads beside the profile read;
//      used only for the account the fresh profile names; every refusal as on a cold read; the window from when the reads
//      began; a locked answer never kept; forgetSession (also during a miss); concurrent misses share one set of reads and
//      its refusal; SP-W5 12: early reads that reject leave no unhandled rejection; the account's switch unreadable → 503
//   npm run team:golden        exit 0 = all passed; otherwise the failures, exit 1

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { POST_ROUTES as CRM_VOICE_POSTS } from "@/lib/crmVoices/server";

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
            if (op === "lt") return typeof v === "number" ? Number(x) < v : String(x) < String(v); // WD1: the events' `before`; SR3: the export's range end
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
        lt: (k: string, v: unknown) => (q.filters.push(["lt", k, v]), api),
        not: () => api,
        order: () => api,
        range: (a: number, b: number) => ((q.range = [a, b]), api),
        limit: (n: number) => ((q.limit = n), api),
        upsert: (p: unknown) => ((q.op = "upsert"), (q.payload = p), api),
        insert: (p: unknown) => ((q.op = "insert"), (q.payload = p), api),
        update: (p: unknown) => ((q.op = "update"), (q.payload = p), api),
        delete: () => ((q.op = "delete"), api),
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
    { account_id: OWNER, member_user_id: MEMBER, role: "manager", display_name: "Mia K.", removed_at: null, ...over },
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
    !a.refusal && a.account.id === OWNER && a.actor.id === MEMBER && a.role === "manager" && a.actor.name === "Mia K.", a);
  // OF1 REPIN (2026-11-05): + ONE read of the account's owner-id allowlist (account_file_owners), after the identity (was three)
  check("A a member's identity: the profile, then their account_members row + the account's own switch, then the account's owner ids (four reads)",
    m.log.length === 4 && m.log[0].table === "profiles" && m.log.slice(1, 3).map((q) => q.table).sort().join(",") === "account_members,profiles" &&
      m.log[3].table === "account_file_owners" && m.log[3].filters.some(([op, k, v]) => op === "eq" && k === "account_id" && v === OWNER), m.log.map((q) => q.table));
  const u = await AR.requireActiveUser();
  check("A requireActiveUser keeps its shape: user.id = the ACCOUNT, user.actorId = the person, user.role, user.email the person's",
    !!u.user && u.user.id === OWNER && u.user.actorId === MEMBER && u.user.role === "manager" && u.user.email === "2222@clients.example.com", u.user);
  check("A the identity is remembered (ACTIVE_TTL_MS): the second call read nothing (OF1 REPIN: the owner ids remembered with it — four)", m.log.length === 4 && AR.ACTIVE_TTL_MS === 10_000, m.log.length);

  // before phase-by: profiles.account_id missing → the plain read; the person is the owner of their own account
  m = as(MEMBER, { profiles: profiles(), account_members: members() }, { fail: (q) => (q.table === "profiles" && q.cols.includes("account_id") ? { code: "42703", message: "column profiles.account_id does not exist" } : null) });
  a = await AR.requireActor();
  // OF1 REPIN: + the owner-id read (account_file_owners — a table of its own, read whether or not phase-by is there)
  check("A phase-by not applied (42703 on account_id) → asked again without it; the owner of self, actorColumns false, no members read",
    !a.refusal && a.account.id === MEMBER && a.actor.id === MEMBER && a.role === "owner" && a.actorColumns === false && m.log.length === 3 &&
      m.log.slice(0, 2).every((q) => q.table === "profiles") && m.log[2].table === "account_file_owners" && !m.log.some((q) => q.table === "account_members"), { a, log: m.log.map((q) => q.cols) });
  const team = await import("@/lib/team");
  check("A … and nothing is stamped then (actorOf → null)", team.actorOf({ actorId: MEMBER, actorColumns: false }) === null);

  // the account_members row missing for an owner of self (an account made after the file ran): owner of self, no members read
  m = as(ELSE, { profiles: profiles([{ id: ELSE, is_active: true, username: "solo", account_id: ELSE }]), account_members: [] });
  a = await AR.requireActor();
  // OF1 REPIN: + the owner-id read (was one read)
  check("A no members row (an owner of self) → the owner of their own account; two reads (the profile, the owner ids)",
    !a.refusal && a.account.id === ELSE && a.role === "owner" && m.log.length === 2 && m.log[1].table === "account_file_owners", a);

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
  check("A currentActor(): a member's session → { id: the account, actorId: the person, role member }", !!cur && cur.id === OWNER && cur.actorId === MEMBER && cur.role === "manager", cur);
  AR.setSessionDeps(null);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("SG the lock check's miss (SP-W5 11, 2026-12-12 — gate O1: the account's reads beside the profile read; one set per person)");
{
  const SO = await import("@/lib/storageOwners");
  const TEAM2 = "66666666-6666-4666-8666-666666666666";
  // the gate's clock: Date.now frozen and moved by hand (the 10 s window to the millisecond, without waiting it out); put
  // back at the end
  const realNow = Date.now;
  const base = realNow();
  let skew = 0;
  Date.now = () => base + skew;
  const later = (ms: number) => void (skew += ms);
  const tick = () => new Promise((r) => setTimeout(r, 0));
  // an answer that never comes (a request stuck on a held read) reads as "timed out", never a silent end of the golden
  const within = <T,>(p: Promise<T>): Promise<T | "timed out"> => Promise.race([p, new Promise<"timed out">((r) => setTimeout(() => r("timed out"), 2000))]);
  const deferred = () => {
    let open = () => {};
    const p = new Promise<void>((r) => (open = r));
    return { p, open };
  };
  // Mia (MEMBER) sits on Daniel's account (OWNER, "Mia K.", a manager) and on TEAM2 ("Mia T2", an owner seat); she acts
  // for OWNER. OWNER's files allowlist names ELSE; Mia's own names OTHER.
  const tablesOf = (o: { mia?: Obj; dan?: Obj; seat?: Obj; seat2?: Obj; owners?: Obj[]; drop?: string } = {}): Tables => ({
    profiles: [
      { id: OWNER, is_active: true, username: "daniel", account_id: OWNER, ...o.dan },
      { id: MEMBER, is_active: true, username: "mia", account_id: OWNER, ...o.mia },
      { id: TEAM2, is_active: true, username: "team2", account_id: TEAM2 },
    ].filter((p) => p.id !== o.drop),
    account_members: [
      { account_id: OWNER, member_user_id: OWNER, role: "owner", display_name: "Daniel", removed_at: null },
      { account_id: OWNER, member_user_id: MEMBER, role: "manager", display_name: "Mia K.", removed_at: null, ...o.seat },
      { account_id: TEAM2, member_user_id: MEMBER, role: "owner", display_name: "Mia T2", removed_at: null, ...o.seat2 },
    ],
    account_file_owners: o.owners ?? [{ account_id: OWNER, owner_id: ELSE }, { account_id: MEMBER, owner_id: OTHER }],
  });
  type Fail = NonNullable<Parameters<typeof memDb>[1]>["fail"];
  // a db whose person's-profile answer can be held: `ev` = each read's start, and when the person's profile answered
  const heldDb = (tables: Tables, o: { hold?: () => Promise<void> | null; fail?: Fail; reject?: (q: Q) => boolean } = {}) => {
    const m = memDb(tables, { fail: o.fail });
    const ev: string[] = [];
    const db = {
      from(table: string) {
        const api = (m.db as Any).from(table);
        const q = m.log[m.log.length - 1];
        ev.push(`start ${table}`);
        const single = api.maybeSingle;
        api.maybeSingle = () => {
          if (o.reject?.(q)) return Promise.reject(new Error("socket hang up"));
          const p = single();
          if (!(q.table === "profiles" && q.cols.includes("username"))) return p;
          return (o.hold?.() ?? Promise.resolve()).then(() => (ev.push("profile answered"), p));
        };
        return api;
      },
    };
    return { db: db as unknown as SupabaseClient, log: m.log, ev };
  };
  let cur = heldDb(tablesOf());
  const signIn = (sub: string, tables: Tables = tablesOf(), o: Parameters<typeof heldDb>[1] = {}) => {
    cur = heldDb(tables, o);
    AR.setSessionDeps({ claims: async () => ({ sub, email: `${sub.slice(0, 4)}@clients.example.com` }), admin: () => cur.db });
  };
  /** the same instance, the database now `tables` (the remembered entry kept) */
  const dbNow = (tables: Tables, o: Parameters<typeof heldDb>[1] = {}) => void (cur = heldDb(tables, o));
  const answer = async () => {
    const r = await AR.requireActiveUser();
    return r.user ? { id: r.user.id, role: r.user.role, name: r.user.actorName, ownerIds: r.user.ownerIds } : { status: r.refusal.status, error: (await r.refusal.json()).error };
  };
  const MIA_K = { id: OWNER, role: "manager", name: "Mia K.", ownerIds: [OWNER, ELSE] };
  const reads = (log: Q[]) => log.map((q) => (q.table === "profiles" ? `profiles:${q.filters.find(([, k]) => k === "id")?.[2] === MEMBER ? "mia" : "account"}` : q.table));

  // 1 — the early start (red before SP-W5 11: the account's reads waited for the profile)
  signIn(MEMBER);
  const first = await answer();
  const coldEv = cur.ev.slice();
  later(AR.ACTIVE_TTL_MS);
  let gate = deferred();
  dbNow(tablesOf(), { hold: () => gate.p });
  let pending = answer();
  await tick();
  await tick();
  const beforeAnswer = cur.ev.slice();
  gate.open();
  const missed = await pending;
  check("SG a cold read (nothing remembered) as before: the profile, then — once it answered — the seat's row, the account's switch, its owner ids",
    eq(first, MIA_K) && eq(coldEv, ["start profiles", "profile answered", "start account_members", "start profiles", "start account_file_owners"]), coldEv);
  check("SG an expired entry: the seat's row, the account's switch and its owner ids START before the profile answers (one trip, not two); the same answer, four reads",
    eq(beforeAnswer, ["start account_members", "start profiles", "start account_file_owners", "start profiles"]) && eq(missed, MIA_K) && cur.log.length === 4, { beforeAnswer, missed, n: cur.log.length });
  signIn(OWNER);
  await answer();
  later(AR.ACTIVE_TTL_MS);
  gate = deferred();
  dbNow(tablesOf(), { hold: () => gate.p });
  pending = answer();
  await tick();
  await tick();
  const ownerBefore = cur.ev.slice();
  gate.open();
  const ownerMissed = await pending;
  check("SG … an owner of their own account: the owner-id read starts before the profile answers; two reads, the same answer",
    eq(ownerBefore, ["start account_file_owners", "start profiles"]) && eq(ownerMissed, { id: OWNER, role: "owner", name: "daniel", ownerIds: [OWNER, ELSE] }) && cur.log.length === 2, { ownerBefore, ownerMissed });

  // 2 — the account changed since the entry (a switch on another instance: nothing forgotten here)
  const afterSwitch = async (sub: string, before: Tables, now: Tables) => {
    signIn(sub, before);
    await answer();
    later(AR.ACTIVE_TTL_MS);
    dbNow(now);
    const warm = await answer();
    const warmReads = reads(cur.log);
    signIn(sub, now);
    return { warm, warmReads, cold: await answer() };
  };
  const toPersonal = await afterSwitch(MEMBER, tablesOf(), tablesOf({ mia: { account_id: MEMBER } }));
  check("SG a switch to her personal account: the early reads (Daniel's account) dropped, her own owner ids read again — her answer alone, as a cold read gives",
    eq(toPersonal.warm, { id: MEMBER, role: "owner", name: "mia", ownerIds: [MEMBER, OTHER] }) && eq(toPersonal.warm, toPersonal.cold) &&
      eq(toPersonal.warmReads, ["account_members", "profiles:account", "account_file_owners", "profiles:mia", "account_file_owners"]), toPersonal);
  const toTeam2 = await afterSwitch(MEMBER, tablesOf(), tablesOf({ mia: { account_id: TEAM2 } }));
  check("SG a switch to another team: its seat (an owner seat \"Mia T2\"), its switch and its owner ids read again — never the old seat's name or role",
    eq(toTeam2.warm, { id: TEAM2, role: "owner", name: "Mia T2", ownerIds: [TEAM2] }) && eq(toTeam2.warm, toTeam2.cold) &&
      eq(toTeam2.warmReads.slice(3), ["profiles:mia", "account_members", "profiles:account", "account_file_owners"]), toTeam2);
  const toRemoved = await afterSwitch(MEMBER, tablesOf(), tablesOf({ mia: { account_id: TEAM2 }, seat2: { removed_at: "2026-12-12T16:00:00Z" } }));
  const fromPersonal = await afterSwitch(MEMBER, tablesOf({ mia: { account_id: MEMBER } }), tablesOf({ seat: { removed_at: "2026-12-12T16:00:00Z" } }));
  check("SG … the new account's seat removed → 403 from ITS fresh row (the old account's live seat never answers); from personal to a removed team seat → 403",
    eq(toRemoved.warm, { status: 403, error: AR.ACCOUNT_DEACTIVATED }) && eq(toRemoved.cold, toRemoved.warm) &&
      eq(fromPersonal.warm, { status: 403, error: AR.ACCOUNT_DEACTIVATED }) && eq(fromPersonal.cold, fromPersonal.warm), { toRemoved, fromPersonal });

  // 3 — every refusal, in today's order, the same with an entry remembered as without
  const on = (pred: (q: Q) => boolean): Fail => (q) => (pred(q) ? { code: "57014", message: "timeout" } : null);
  const miaProfile = (q: Q) => q.table === "profiles" && q.cols.includes("username");
  const ownerIdsRead = (q: Q) => q.table === "account_file_owners";
  const removed = { removed_at: "2026-12-12T16:00:00Z" };
  const cases: [string, string, Tables, Fail | undefined, unknown][] = [
    ["a deactivated person (her seat's reads failing too)", MEMBER, tablesOf({ mia: { is_active: false } }), on((q) => q.table === "account_members"), { status: 403, error: AR.ACCOUNT_DEACTIVATED }],
    ["her profile unreadable (the owner ids too) → the profile's words", MEMBER, tablesOf(), on((q) => miaProfile(q) || ownerIdsRead(q)), { status: 503, error: AR.ACCOUNT_UNCHECKED }],
    ["no profile row (the owner ids failing)", MEMBER, tablesOf({ drop: MEMBER }), on(ownerIdsRead), { status: 403, error: AR.ACCOUNT_MISSING }],
    ["a removed seat (the owner ids failing)", MEMBER, tablesOf({ seat: removed }), on(ownerIdsRead), { status: 403, error: AR.ACCOUNT_DEACTIVATED }],
    ["the account switched off", MEMBER, tablesOf({ dan: { is_active: false } }), undefined, { status: 403, error: AR.ACCOUNT_DEACTIVATED }],
    ["the account's profile gone", MEMBER, tablesOf({ drop: OWNER }), undefined, { status: 403, error: AR.ACCOUNT_MISSING }],
    ["her seat's row unreadable", MEMBER, tablesOf(), on((q) => q.table === "account_members"), { status: 503, error: AR.ACCOUNT_UNCHECKED }],
    // SP-W5 12 (the audit's plant on 369: dropping the `or.error` line stayed green)
    ["the account's own switch unreadable", MEMBER, tablesOf(), on((q) => q.table === "profiles" && q.cols === "is_active"), { status: 503, error: AR.ACCOUNT_UNCHECKED }],
    ["the account's owner ids unreadable", MEMBER, tablesOf(), on(ownerIdsRead), { status: 503, error: SO.OWNER_IDS_UNREAD }],
    ["the owners changed (a former owner added) → the fresh set", MEMBER, tablesOf({ owners: [{ account_id: OWNER, owner_id: ELSE }, { account_id: OWNER, owner_id: OTHER }] }), undefined, { ...MIA_K, ownerIds: [OWNER, ELSE, OTHER] }],
    ["an owner deactivated (the owner ids failing)", OWNER, tablesOf({ dan: { is_active: false } }), on(ownerIdsRead), { status: 403, error: AR.ACCOUNT_DEACTIVATED }],
    ["an owner's owner ids unreadable", OWNER, tablesOf(), on(ownerIdsRead), { status: 503, error: SO.OWNER_IDS_UNREAD }],
    ["an owner's profile unreadable", OWNER, tablesOf(), on((q) => q.table === "profiles"), { status: 503, error: AR.ACCOUNT_UNCHECKED }],
  ];
  const off: unknown[] = [];
  for (const [what, sub, tables, fail, want] of cases) {
    signIn(sub, tables, { fail });
    const cold = await answer();
    signIn(sub);
    await answer();
    later(AR.ACTIVE_TTL_MS);
    dbNow(tables, { fail });
    const warm = await answer();
    if (!eq(cold, want) || !eq(warm, want)) off.push({ what, cold, warm, want });
  }
  check(`SG every refusal and its order as today — the same answer with an expired entry (the early reads) as on a cold read (${cases.length} cases: a deactivated person, her profile unreadable, no profile, a removed seat, the account off, the account gone, the seat unreadable, the account's switch unreadable, the owner ids unreadable, the owners changed; an owner's three)`,
    off.length === 0, off);

  // 4 — nothing kept longer than ACTIVE_TTL_MS from when its reads began; a refusal never kept
  signIn(MEMBER);
  gate = deferred();
  dbNow(tablesOf(), { hold: () => gate.p });
  pending = answer();
  await tick();
  later(3000); // the reads take 3 s
  gate.open();
  await pending;
  later(AR.ACTIVE_TTL_MS - 3000 - 1);
  let n = cur.log.length;
  await answer();
  const keptJustUnder = cur.log.length === n;
  later(1);
  await answer();
  const readAtTen = cur.log.length > n;
  check("SG the entry lasts ACTIVE_TTL_MS from when its reads BEGAN (reads that took 3 s: kept 9.999 s after they began, read again at 10 s — never 10 s after they ended)",
    keptJustUnder && readAtTen && AR.ACTIVE_TTL_MS === 10_000, { keptJustUnder, readAtTen });
  signIn(MEMBER);
  await answer();
  later(AR.ACTIVE_TTL_MS);
  dbNow(tablesOf({ mia: { is_active: false } }));
  const locked = await answer();
  n = cur.log.length;
  const lockedAgain = await answer();
  const readAgain = cur.log.length > n;
  dbNow(tablesOf());
  const back = await answer();
  check("SG a locked answer is never kept: the next request (at once) reads again and is refused again; switched back on → active from fresh reads",
    eq(locked, { status: 403, error: AR.ACCOUNT_DEACTIVATED }) && eq(lockedAgain, locked) && readAgain && eq(back, MIA_K) && cur.log.length > 0, { locked, lockedAgain, readAgain, back });

  // 5 — forgetSession
  signIn(MEMBER);
  await answer();
  AR.forgetSession(MEMBER);
  gate = deferred();
  dbNow(tablesOf(), { hold: () => gate.p });
  pending = answer();
  await tick();
  await tick();
  const forgotEv = cur.ev.slice();
  gate.open();
  const forgot = await pending;
  check("SG forgetSession drops the entry: the next request reads the profile again, and the account's reads wait for it (nothing remembered to start them early)",
    eq(forgotEv, ["start profiles"]) && eq(forgot, MIA_K) && cur.log.length === 4, { forgotEv, forgot });
  signIn(MEMBER);
  await answer();
  later(AR.ACTIVE_TTL_MS);
  gate = deferred();
  dbNow(tablesOf(), { hold: () => gate.p });
  const begunBefore = answer(); // a miss being read …
  await tick();
  AR.forgetSession(MEMBER); // … the switch writes her personal account and forgets her
  dbNow(tablesOf({ mia: { account_id: MEMBER } }));
  const afterForget = await within(answer());
  const ownReads = cur.log.length;
  gate.open();
  const old = await begunBefore;
  const next = await answer();
  check("SG forgetSession during a miss being read: a request after it never joins that read (its own reads: her personal account); the earlier read answers its own request and remembers nothing — the next request is the personal one, from memory",
    eq(afterForget, { id: MEMBER, role: "owner", name: "mia", ownerIds: [MEMBER, OTHER] }) && ownReads === 2 && eq(old, MIA_K) && eq(next, afterForget) && cur.log.length === ownReads,
    { afterForget, ownReads, old, next, n: cur.log.length });

  // 6 + 7 — concurrent misses: one set of reads; a refusal is each waiter's
  signIn(MEMBER);
  const coldThree = await Promise.all([answer(), answer(), answer()]);
  const coldReads = cur.log.length;
  later(AR.ACTIVE_TTL_MS);
  gate = deferred();
  dbNow(tablesOf(), { hold: () => gate.p });
  const warmP = Promise.all([answer(), answer(), answer()]);
  await tick();
  gate.open();
  const warmThree = await warmP;
  check("SG concurrent misses for one person make ONE set of reads (three requests at once: four reads, cold or with an expired entry), each the same answer",
    coldThree.every((a) => eq(a, MIA_K)) && coldReads === 4 && warmThree.every((a) => eq(a, MIA_K)) && cur.log.length === 4, { coldReads, warm: cur.log.length });
  signIn(MEMBER, tablesOf(), { fail: on(miaProfile) });
  const failedThree = await Promise.all([answer(), answer(), answer(), AR.currentActor()]);
  const failedReads = cur.log.length;
  dbNow(tablesOf());
  const recovered = await answer();
  signIn(MEMBER);
  await answer();
  later(AR.ACTIVE_TTL_MS);
  dbNow(tablesOf({ seat: removed }));
  const removedThree = await Promise.all([answer(), answer(), answer()]);
  const removedReads = cur.log.length;
  check("SG … a failure there fails EACH waiter closed: her profile unreadable → every request 503 (one profile read; currentActor null), nothing kept (the next reads again); a removed seat → every request 403 from one set of reads",
    failedThree.slice(0, 3).every((a) => eq(a, { status: 503, error: AR.ACCOUNT_UNCHECKED })) && failedThree[3] === null && failedReads === 1 && eq(recovered, MIA_K) &&
      removedThree.every((a) => eq(a, { status: 403, error: AR.ACCOUNT_DEACTIVATED })) && removedReads === 4, { failedThree, failedReads, recovered, removedThree, removedReads });

  // SP-W5 12 (the audit's plant on 369: the member's early read not settled stayed green) — early reads that REJECT
  let unhandled = 0;
  const onUnhandled = () => void unhandled++;
  process.on("unhandledRejection", onUnhandled);
  const ownersSeat = (q: Q) => q.table === "account_members" && q.filters.some(([, k, v]) => k === "account_id" && v === OWNER);
  const rejectOld = async (now: Tables) => {
    signIn(MEMBER);
    await answer();
    later(AR.ACTIVE_TTL_MS);
    dbNow(now, { reject: ownersSeat });
    const a = await answer();
    for (let i = 0; i < 3; i++) await tick();
    return a;
  };
  const switched = await rejectOld(tablesOf({ mia: { account_id: TEAM2 } }));
  const lockedEarly = await rejectOld(tablesOf({ mia: { is_active: false } }));
  const usedEarly = await rejectOld(tablesOf());
  process.off("unhandledRejection", onUnhandled);
  check("SG early reads that REJECT (a dropped socket) leave no unhandled rejection: dropped after a switch (her new team's answer), dropped behind a locked profile (403), and read where they are used (503 the account could not be checked)",
    unhandled === 0 && eq(switched, { id: TEAM2, role: "owner", name: "Mia T2", ownerIds: [TEAM2] }) && eq(lockedEarly, { status: 403, error: AR.ACCOUNT_DEACTIVATED }) &&
      eq(usedEarly, { status: 503, error: AR.ACCOUNT_UNCHECKED }), { unhandled, switched, lockedEarly, usedEarly });

  Date.now = realNow;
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
  const seed = { mode: true, role: "manager" as const, account: { id: OWNER, name: "Daniel" }, actor: { id: MEMBER, name: "Mia K." }, people: [] };
  check("B the menu's team line: a member → \"Mia K. · Daniel\" + Member; the owner → the name alone + Owner; not a team → null",
    eq(T.teamLineOf(seed), { line: "Mia K. · Daniel", role: "Manager" }) &&
      eq(T.teamLineOf({ ...seed, role: "owner", actor: { id: OWNER, name: "Daniel" } }), { line: "Daniel", role: "Owner" }) && T.teamLineOf({ ...seed, mode: false }) === null);
  const ws = { personal: { id: MEMBER, name: "Mia K." }, teams: [{ id: OWNER, name: "Daniel", role: "manager" as const }], current: OWNER };
  check("B the menu's TEAM tag: acting in a team (workspaces.current ≠ the person) → tag \"TEAM\"; in personal → no tag key (2026-11-05)",
    eq(T.teamLineOf({ ...seed, workspaces: ws }), { line: "Mia K. · Daniel", role: "Manager", tag: "TEAM" }) && T.TEAM_COPY.teamTag === "TEAM" &&
      eq(T.teamLineOf({ ...seed, workspaces: { ...ws, current: MEMBER } }), { line: "Mia K. · Daniel", role: "Manager" }));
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
  const no = await MC.checkMemberCap(admin, { id: OWNER, actorId: MEMBER, role: "manager" }, 0, deps(25, 25));
  check("C a member at the cap → 402 { error, code: member_cap }", eq(no, { status: 402, error: "Your daily cap of $25.00 is used up — ask the owner.", code: "member_cap" }), no);
  check("C a member within it → null", (await MC.checkMemberCap(admin, { id: OWNER, actorId: MEMBER, role: "manager" }, 2, deps(25, 10))) === null);
  check("C no cap row (not a member of this account) → null", (await MC.checkMemberCap(admin, { id: OWNER, actorId: MEMBER, role: "manager" }, 2, deps(null, 999))) === null);
  const err = await MC.checkMemberCap(admin, { id: OWNER, actorId: MEMBER, role: "manager" }, 2, deps(25, new Error("timeout")));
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
    /guard: t\.role === "manager" \? capGuard\(guard, \(est\) => checkMemberCap\(db, \{ id: t\.userId, actorId: t\.actorId, role: t\.role \}, est\)\) : guard,/.test(src("src/app/api/mcp/[token]/route.ts")));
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
    { account_id: OWNER, member_user_id: MEMBER, role: "manager", display_name: "Mia K.", daily_cap_usd: 25, added_at: "2026-11-04T02:00:00Z", removed_at: "2026-11-04T09:00:00Z" },
    { account_id: ELSE, member_user_id: ELSE, role: "owner", display_name: "Else", daily_cap_usd: 25, added_at: "2026-11-04T02:00:00Z", removed_at: null },
  ] }).db, OWNER);
  check("D readPeople: the account's people (a removed one too — what they saved stays signed), never another account's", eq(people, { [OWNER]: "Daniel", [MEMBER]: "Mia K." }), people);
  check("D readPeople: the table missing → {} (no chip), never throws", eq(await TS.readPeople(memDb({}, { fail: () => ({ code: "42P01", message: "relation does not exist" }) }).db, OWNER), {}));
  const route = src("src/app/api/saved/items/route.ts");
  check("D GET /api/saved/items answers `people` (readPeople, once phase-by is there) beside the list; a save is stamped with actorOf(user)",
    // SP-W5 15 REPIN: the same body, stringified once so its size goes in the Server-Timing header (lib/saved/timing.ts)
    /readPeople\(admin, user\.id\)/.test(route) && /const body = JSON\.stringify\(\{ \.\.\.list, people \}\);/.test(route) && /dbSaved\(createAdminClient\(\), \{ by: actorOf\(user\) \}\)/.test(route));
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
section("F the Team section (SR2)");
{
  // SR2 REPIN (2026-12-15 — Bartolic approved the mock-up: "managing the members, adding new, sending invites and so on —
  // that part needs to be good and sound logic"): Settings › Team (src/components/settings/team/TeamSection.tsx) replaces
  // EM4's Members box (MembersBox.tsx deleted). TeamSectionView is pure — every value a prop; the menus are closed in a
  // static render, so their items are pinned on the source.
  const TS = await import("@/components/settings/team/TeamSection");
  const View = pick<(p: Any) => ReactElement>(TS, "TeamSectionView");
  const Dlg = pick<(p: Any) => ReactElement>(TS, "InviteDialogView");
  const IV = await import("@/lib/invites");
  const I = IV.INVITE_COPY;
  const ADAM = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const INV1 = "44444444-4444-4444-8444-444444444441";
  const INV2 = "44444444-4444-4444-8444-444444444442";
  const NOW = new Date("2026-12-15T12:00:00Z");
  const seat = (o: Obj) => ({ username: null, dailyCapUsd: null, spentTodayUsd: 0, addedAt: "2026-11-04T01:00:00Z", removedAt: null, removedBy: null, lastActiveAt: null, ...o });
  const members = [
    seat({ id: OWNER, name: "Daniel", username: "daniel", role: "owner", spentTodayUsd: 4.5, lastActiveAt: "2026-12-15T11:58:00Z" }),
    seat({ id: ADAM, name: "Adam", username: "adam", role: "owner" }),
    seat({ id: MEMBER, name: "Mia K.", username: "mia", role: "manager", dailyCapUsd: 100, spentTodayUsd: 63.1 }),
    seat({ id: OTHER, name: "Old", username: "old", role: "manager", dailyCapUsd: 25, removedAt: "2026-11-12T10:00:00Z", removedBy: { id: OWNER, name: "daniel" } }),
  ];
  const invites = [
    { id: INV1, email: "nina@example.com", name: "Nina", role: "manager", dailyCapUsd: 25, state: "open", sentAt: "2026-12-15T09:00:00Z", expiresAt: "2026-12-22T09:00:00Z", sendCount: 1, invitedBy: { id: OWNER, name: "daniel" } },
    { id: INV2, email: "eva@example.com", name: "Eva", role: "owner", dailyCapUsd: null, state: "expired", sentAt: "2026-12-02T09:00:00Z", expiresAt: "2026-12-09T09:00:00Z", sendCount: 2, invitedBy: { id: ADAM, name: "adam" } },
  ];
  const base = { meId: OWNER, phone: false, members, invites, notSetUp: null, invitesNotSetUp: false, error: null, query: "", removedOpen: false, busy: null, now: NOW };
  const html = renderToStaticMarkup(h(View, base));
  const rowOf = (attr: string, id: string) => {
    const i = html.indexOf(`${attr}="${id}"`);
    const j = html.indexOf(`<div class="tm-tr" role="row"`, i + 1);
    return i < 0 ? "" : html.slice(i, j < 0 ? undefined : j);
  };
  check("F the head: \"Team\", \"3 people · 2 waiting to join\" (live seats + invites), ONE black main action — Invite",
    /<h1 class="sx-title">Team<\/h1><span class="sx-meta">3 people · 2 waiting to join<\/span>/.test(html) && (html.match(/class="se-btn pri"/g) ?? []).length === 1 &&
      /<button type="button" class="se-btn pri" data-team-invite="true">[\s\S]*?<span>Invite<\/span><\/button>/.test(html) && T.TEAM_COPY.peopleMeta(1, 0) === "1 person", html.slice(0, 600));
  check("F Members: the group label + its count (3) + Find someone; the columns Person · Role · Today · Daily cap · Last active",
    /<h2 class="sx-gtitle">Members<\/h2><span class="sx-count">3<\/span>/.test(html) && /aria-label="Find someone" data-team-find="true"/.test(html) &&
      /<span role="columnheader">Person<\/span><span role="columnheader">Role<\/span><span role="columnheader">Today<\/span><span role="columnheader">Daily cap<\/span><span role="columnheader">Last active<\/span>/.test(html));
  const me = rowOf("data-member-row", OWNER), adam = rowOf("data-member-row", ADAM), mia = rowOf("data-member-row", MEMBER);
  check("F one row per LIVE seat (3; the removed one is not in Members); the order as listed; the tile's initial",
    (html.match(/data-member-row="/g) ?? []).length === 3 && html.indexOf(`data-member-row="${OWNER}"`) < html.indexOf(`data-member-row="${ADAM}"`) &&
      html.indexOf(`data-member-row="${ADAM}"`) < html.indexOf(`data-member-row="${MEMBER}"`) && !html.includes(`data-member-row="${OTHER}"`) && /<span class="tm-tile" aria-hidden="true">M<\/span>/.test(mia));
  check("F your own row: \"(you)\", the role as TEXT (nobody changes their own), no ⋯; another owner's and the manager's: the role menu and ⋯",
    /Daniel<span class="se-mute"> \(you\)<\/span>/.test(me) && /<span class="tm-roletext" title="You cannot change your own role">Owner<\/span>/.test(me) && !/data-team-role|data-team-more/.test(me) &&
      /aria-label="Role for Adam"[^>]*data-team-role="owner"/.test(adam) && /data-team-more="true"/.test(adam) && /aria-label="Role for Mia K\."[^>]*data-team-role="manager"/.test(mia) && /aria-label="More for Mia K\."/.test(mia), me);
  check("F Today: an owner's spend alone (tabular), a manager's \"$63.10 of $100\" + the 2 px bar (63 % green); Daily cap: owners \"No cap\", the manager's button \"$100 a day\"",
    /data-team-today="owner"><span class="tm-todayline"><b class="se-num">\$4\.50<\/b><\/span>/.test(me) && /<span class="se-mute tm-nocap">No cap<\/span>/.test(me) && /<span class="se-mute tm-nocap">No cap<\/span>/.test(adam) &&
      /data-team-today="green"><span class="tm-todayline"><b class="se-num">\$63\.10<\/b><span class="se-mute se-num">of \$100<\/span><\/span>/.test(mia) && /<i class="green" style="width:63%"><\/i>/.test(mia) &&
      /aria-label="Daily cap for Mia K\."[^>]*data-team-cap="100">\$100 a day<\/button>/.test(mia), mia);
  const TO = pick<(m: Any) => Any>(TS, "todayOf");
  check("F todayOf: green under 80 %, amber from 80 %, red + \"Cap reached\" at 100 % (and over: the bar stays full); a cap of 0 is reached; an owner none",
    TO({ role: "manager", dailyCapUsd: 100, spentTodayUsd: 79.99 }).tone === "green" && TO({ role: "manager", dailyCapUsd: 100, spentTodayUsd: 80 }).tone === "amber" &&
      eq(TO({ role: "manager", dailyCapUsd: 25, spentTodayUsd: 30 }), { spent: "$30.00", of: "of $25", pct: 100, tone: "red", reached: true }) && TO({ role: "manager", dailyCapUsd: 0, spentTodayUsd: 0 }).reached &&
      eq(TO({ role: "owner", dailyCapUsd: null, spentTodayUsd: 2 }), { spent: "$2.00", of: null, pct: 0, tone: null, reached: false }) &&
      /data-team-today="reached"[\s\S]*<span class="se-tag tm-red">Cap reached<\/span>/.test(renderToStaticMarkup(h(View, { ...base, members: [seat({ id: MEMBER, name: "Mia", role: "manager", dailyCapUsd: 10, spentTodayUsd: 10 })] }))));
  check("F the cap's words: whole dollars without cents, else the cents (capUsd / capLabel)", pick<(n: number) => string>(TS, "capLabel")(100) === "$100 a day" && pick<(n: number) => string>(TS, "capUsd")(12.5) === "$12.50");
  check("F Last active: \"Now\" within 5 minutes, \"—\" with nothing recorded; lastActiveWord's steps (a time today, Yesterday, N days ago)",
    /<span role="cell" class="se-mute se-num">Now<\/span>/.test(me) && /<span role="cell" class="se-mute se-num">—<\/span>/.test(adam) &&
      IV.lastActiveWord(null, NOW) === "—" && IV.lastActiveWord(new Date(NOW.getTime() - 26 * 3600e3).toISOString(), NOW).match(/^(Yesterday|2 days ago)$/) !== null &&
      IV.lastActiveWord(new Date(NOW.getTime() - 5 * 24 * 3600e3).toISOString(), NOW) === "5 days ago" && /^\d\d:\d\d$/.test(IV.lastActiveWord(new Date(NOW.getTime() - 10 * 60e3).toISOString(), NOW)));
  const ts = src("src/components/settings/team/TeamSection.tsx");
  const more = ts.slice(ts.indexOf("function MemberRow("), ts.indexOf("function InviteRow("));
  check("F a member's ⋯: Change role › (Owner / Manager, the flyout), Set daily cap (a manager's — opens the row's cap popover), Send password reset, Export their activity (→ Activity filtered to the person), a hairline, Remove from team (red)",
    ["T.changeRole", "T.setCap", "T.sendReset", "T.exportActivity", 'className="tm-hair"', "T.removeFromTeam} danger"].map((k) => more.indexOf(k)).every((i, k, a) => i > 0 && (k === 0 || i > a[k - 1])) &&
      /\{m\.role === "manager" && <Row icon=\{IC\.pencil\} label=\{T\.setCap\} onPick=\{\(\) => \{ close\(\); setCapOpen\(true\); \}\}/.test(more) && /href=\{`\/settings\?person=\$\{encodeURIComponent\(m\.id\)\}#activity`\}/.test(more) &&
      /\{!me && \(\n\s*<MoreMenu/.test(more) && T.TEAM_COPY.changeRole === "Change role" && T.TEAM_COPY.removeFromTeam === "Remove from team");
  const n1 = rowOf("data-invite-row", INV1), n2 = rowOf("data-invite-row", INV2);
  check("F Waiting to join: the label + 2; Invited · Role · Invite · Daily cap; the envelope tile; the open one \"Sent by you · 15 Dec · 7 days left\" + its cap + Resend",
    /<h2 class="sx-gtitle">Waiting to join<\/h2><span class="sx-count">2<\/span>/.test(html) && /<span role="columnheader">Invited<\/span><span role="columnheader">Role<\/span><span role="columnheader">Invite<\/span><span role="columnheader">Daily cap<\/span>/.test(html) &&
      /data-invite-state="open"/.test(n1) && /<b>Nina<\/b><span class="se-mute">nina@example\.com<\/span>/.test(n1) && /<span class="se-mute">Sent by you · 15 Dec · 7 days left<\/span>/.test(n1) &&
      /data-team-cap="25">\$25 a day</.test(n1) && /data-invite-resend="true">[\s\S]*?<span>Resend<\/span>/.test(n1) && /<span class="tm-tile" aria-hidden="true"><svg/.test(n1), n1);
  check("F an expired invite: the amber Expired tag + \"Sent by Adam · 2 Dec\" (the inviter's seat name, capitalised), no days left; an owner invite \"No cap\"; still Resend",
    /data-invite-state="expired"/.test(n2) && /<span class="se-tag amber">Expired<\/span><span class="se-mute">Sent by Adam · 2 Dec<\/span>/.test(n2) && !/days? left/.test(n2) && /No cap/.test(n2) && /data-invite-resend/.test(n2), n2);
  const inv = ts.slice(ts.indexOf("function InviteRow("), ts.indexOf("function PhoneRow("));
  check("F an invite's ⋯: Resend invite, Copy invite link, Change role or cap, a hairline, Cancel invite (red)",
    ["I.resendInvite", "I.copyLink", "I.changeRoleOrCap", 'className="tm-hair"', "I.cancelInvite} danger"].map((k) => inv.indexOf(k)).every((i, k, a) => i > 0 && (k === 0 || i > a[k - 1])));
  const open = renderToStaticMarkup(h(View, { ...base, removedOpen: true }));
  check("F Removed: closed by default (the disclosure + its count 1, no rows); open → \"Was a manager · $25 a day · removed 12 Nov by you\" + Add back",
    /data-team-removed-toggle="true"><span class="tm-dchev">[\s\S]*?<span class="sx-gtitle tm-dtitle">Removed<\/span><span class="sx-count">1<\/span>/.test(html) && /aria-expanded="false"/.test(html.slice(html.indexOf("tm-disc"))) && !/data-removed-row/.test(html) &&
      new RegExp(`data-removed-row="${OTHER}"[\\s\\S]*?<span class="se-mute tm-was">Was a manager · \\$25 a day · removed 12 Nov by you</span><button type="button" class="se-btn sm" data-team-restore="true">[\\s\\S]*?<span>Add back</span>`).test(open), open.slice(open.indexOf("tm-gone"), open.indexOf("tm-gone") + 700));
  const RL = pick<(m: Any, me: string) => string>(TS, "removedLineOf");
  check("F removedLineOf: another remover by name, an owner seat without a cap, no remover recorded (before removed_by) → no \"by\"",
    RL({ role: "manager", dailyCapUsd: 100, removedAt: "2026-11-12T10:00:00Z", removedBy: { id: ADAM, name: "adam" } }, OWNER) === "Was a manager · $100 a day · removed 12 Nov by Adam" &&
      RL({ role: "owner", dailyCapUsd: null, removedAt: "2026-11-12T10:00:00Z", removedBy: null }, OWNER) === "Was an owner · removed 12 Nov");
  check("F the foot line: \"Daily caps reset at midnight UTC. Owners are never capped.\"; no Removed group with nobody removed",
    /<p class="sx-note" data-team-foot="true">Daily caps reset at midnight UTC\. Owners are never capped\.<\/p>/.test(html) && !/data-team-removed/.test(renderToStaticMarkup(h(View, { ...base, members: members.slice(0, 3) }))));
  check("F no password anywhere in the section (no field, no words); no pill (no rounded-full tag class), the tags are the kit's .se-tag",
    !/type="password"|password/i.test(open) && !/pill/i.test(ts));
  const found = renderToStaticMarkup(h(View, { ...base, query: "NINA" }));
  check("F Find someone: case-blind over name · username · email — \"NINA\" keeps Nina's invite, no member", !/data-member-row=/.test(found) && /data-invite-row=/.test(found) && (found.match(/data-invite-row=/g) ?? []).length === 1);
  const nsu = renderToStaticMarkup(h(View, { ...base, members: null, invites: null, notSetUp: T.TEAM_COPY.notSetUp }));
  check("F the team migration missing → its words name the file, Invite off, no tables", nsu.includes("supabase/phase-by-team-accounts.sql") && /class="se-btn pri" disabled="" data-team-invite/.test(nsu) && !/data-member-row|data-team-members/.test(nsu));
  const isu = renderToStaticMarkup(h(View, { ...base, invites: [], invitesNotSetUp: true }));
  check("F the invites table missing → \"Invites are not set up yet.\" in place of Waiting to join (no count, no table), Invite off; Members as before",
    /<h2 class="sx-gtitle">Waiting to join<\/h2><span class="sx-sp"><\/span><\/div><p class="sx-note" data-invites-notsetup="true">Invites are not set up yet\.<\/p>/.test(isu) && /class="se-btn pri" disabled="" data-team-invite/.test(isu) &&
      (isu.match(/data-member-row=/g) ?? []).length === 3 && !/data-invite-row/.test(isu), isu.slice(isu.indexOf("data-team-waiting"), isu.indexOf("data-team-waiting") + 300));
  const ph = renderToStaticMarkup(h(View, { ...base, phone: true }));
  check("F the phone: no tables — 64 px rows (buttons that open a sheet) for the 3 people and the 2 invites; the manager's row carries the bar",
    !/role="table"/.test(ph) && (ph.match(/<button type="button" class="tm-prow" data-member-row="/g) ?? []).length === 3 && (ph.match(/<button type="button" class="tm-prow" data-invite-row="/g) ?? []).length === 2 &&
      /data-member-row="22222222-2222-4222-8222-222222222222">[\s\S]*?<span class="se-bar tm-bar"/.test(ph));
  // the Invite dialog — Email · Name · Role · a manager's Daily cap; the hint: a join link, never a password
  const dl = { mode: "invite", email: "nina@example.com", name: "Nina", role: "manager", cap: "25", errors: {}, resendId: null, busy: false, roleOpen: false, phone: false };
  const d = renderToStaticMarkup(h(Dlg, dl));
  check("F the Invite dialog: \"Invite to the team\", Email · Name · Role (Manager) · Daily cap $ 25 a day, the hint (a link that works once, for 7 days), Cancel + the black Send invite; no password field",
    /data-invite-dialog="invite"/.test(d) && /<h3 id="tm-dlg-title">Invite to the team<\/h3>/.test(d) && ["Email", "Name", "Role", "Daily cap"].map((l) => d.indexOf(`>${l}</span>`)).every((i, k, a) => i > 0 && (k === 0 || i > a[k - 1])) &&
      /type="email"[^>]*data-invite-email="true" value="nina@example\.com"/.test(d) && /data-invite-role="manager"><span>Manager<\/span>/.test(d) && /data-invite-cap="true" value="25"/.test(d) && d.includes('<span class="se-mute tm-aday">a day</span>') &&
      d.includes("Nina gets an email with a link to join. The link works once, for 7 days.") && /<button type="submit" class="se-btn pri" data-invite-send="true">[\s\S]*?<span>Send invite<\/span>/.test(d) &&
      !/type="password"|password/i.test(d) && (d.match(/se-btn pri/g) ?? []).length === 1, d.slice(0, 900));
  const dOwner = renderToStaticMarkup(h(Dlg, { ...dl, role: "owner", name: "" }));
  check("F the role Owner → no Daily cap field (owners are never capped); no name yet → \"They get an email …\"; no email or no name → Send invite off",
    !/data-invite-cap/.test(dOwner) && dOwner.includes("They get an email with a link to join.") && /class="se-btn pri" disabled="" data-invite-send/.test(dOwner));
  const dRe = renderToStaticMarkup(h(Dlg, { ...dl, errors: { email: "Nina is already invited (sent 15 Dec)." }, resendId: INV1 }));
  check("F POST's 409 for a waiting invite: the words under Email (role alert) + the quiet \"Resend the invite instead\"; Send invite off while the email is refused",
    /<span class="se-bad" role="alert" data-invite-error="email">Nina is already invited \(sent 15 Dec\)\.<\/span><button type="button" class="se-btn tm-instead" data-invite-instead="true">[\s\S]*?<span>Resend the invite instead<\/span>/.test(dRe) &&
      /disabled="" data-invite-send/.test(dRe), dRe.slice(dRe.indexOf("se-bad") - 20, dRe.indexOf("se-bad") + 400));
  const dEdit = renderToStaticMarkup(h(Dlg, { ...dl, mode: "edit" }));
  check("F \"Change role or cap\": the same dialog, the email read only, no hint, Save", /<h3 id="tm-dlg-title">Change role or cap<\/h3>/.test(dEdit) && /readOnly=""|readonly=""/.test(dEdit) && !/data-invite-hint/.test(dEdit) && /<span>Save<\/span>/.test(dEdit));
  const IE = pick<(e: string) => Obj>(TS, "inviteErrorsOf");
  check("F a refusal's words go under their field: email · name · cap; any other under the form",
    eq(IE(T.TEAM_COPY.badEmail), { email: T.TEAM_COPY.badEmail }) && eq(IE(T.TEAM_COPY.badName), { name: T.TEAM_COPY.badName }) && eq(IE(T.TEAM_COPY.badCap), { cap: T.TEAM_COPY.badCap }) && eq(IE(I.notSetUp), { form: I.notSetUp }));
  check("F the section's code: no password in a body or a state; MembersBox.tsx is gone; costs.css keeps no Members-box rule but .mb-bad (Activity's)",
    !/type="password"|password:|\.password\b|setPassword|"password"|first_password|firstPassword/i.test(ts) && !existsSync(join(ROOT, "src/components/costs/MembersBox.tsx")) &&
      eq([...new Set(src("src/components/costs/costs.css").match(/\.mb-[a-z-]+/g) ?? [])], [".mb-bad"]));
  const css = src("src/components/settings/team/team.css");
  check("F team.css: tokens only (no hex, no rgb); the corners by role (--r-icon tile, --r-pop dialog); tabular figures for money (.se-num)",
    !/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(css) && /\.tm-tile\{[^}]*border-radius:var\(--r-icon\)/.test(css) && /\.tm-dlg\{[^}]*border-radius:var\(--r-pop\)/.test(css) && /se-num/.test(ts));
  // TM1e REPIN: the box mounts only IN A TEAM (team mode) — in a personal account the person is the owner of themself.
  // ST1 REPIN (2026-11-05 — Costs splits into Costs and Settings): the gate moved, unchanged, from CostsNext to SettingsPage
  // SR1 REPIN (2026-12-15 — the Settings frame; only this line): the frame mounts the Team section (#members, after
  // Connections) and keeps the same gate — the owner role + team mode (sectionsFor)
  // SR4 REPIN (2026-12-15 — Settings › Costs): an owner's last section is Costs (#costs), after Activity
  const settingsSrc = src("src/components/settings/SettingsPage.tsx");
  const SPf = await import("@/components/settings/SettingsPage");
  const forSeat = pick<(seat: Any) => string[]>(SPf, "sectionsFor");
  check("F Settings mounts the Team section for an OWNER in a TEAM only — team mode + the role (TM1c, TM1e), after Connections (ST1: moved from Costs)",
    forSeat({ role: "owner", mode: true }).join() === "account,keys,connect,members,activity,costs" && !forSeat({ role: "owner", mode: false }).includes("members") && !forSeat({ role: "manager", mode: true }).includes("members") &&
    (settingsSrc.match(/<TeamSection meId=/g) ?? []).length === 1 && /<Section id=\{current\} meId=\{team\.actor\.id\} \/>/.test(settingsSrc) &&
    !/MembersBox|useTeam/.test(src("src/components/costs/CostsNext.tsx").replace(/^\s*\/\/.*$/gm, "")));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("G the members routes (SR2)");
{
  // SR2 REPIN (2026-12-15): EM4's POST (add by email) is gone — an owner INVITES (/api/account/invites; scripts/invites-golden.mts
  // walks it); the members routes are GET · PATCH (the cap) · DELETE (remove) + /role · /restore · /reset, every write behind
  // teamGate.requireTeamOwner({ inTeam: true }) (an owner seat INSIDE a team); GET works in a personal account too
  const { NextRequest } = await import("next/server");
  const R = await import("@/app/api/account/members/route");
  const RR = await import("@/app/api/account/members/role/route");
  const RS = await import("@/app/api/account/members/restore/route");
  const RX = await import("@/app/api/account/members/reset/route");
  const RI = await import("@/app/api/account/invites/route");
  const RIR = await import("@/app/api/account/invites/resend/route");
  const RIL = await import("@/app/api/account/invites/link/route");
  const TEAM = "55555555-5555-4555-8555-555555555555";
  const profiles = [
    { id: OWNER, is_active: true, username: "daniel", account_id: TEAM },
    { id: TEAM, is_active: true, username: "team", account_id: TEAM },
    { id: MEMBER, is_active: true, username: "mia", account_id: TEAM },
    { id: OTHER, is_active: true, username: "solo", account_id: OTHER },
  ];
  const seatRow = (id: string, role: string, name: string) => ({ account_id: TEAM, member_user_id: id, role, display_name: name, daily_cap_usd: 25, added_at: "2026-11-04T01:00:00Z", removed_at: null });
  const members = [seatRow(TEAM, "owner", "Ascensus Lab"), seatRow(OWNER, "owner", "Daniel"), seatRow(MEMBER, "manager", "Mia K."), { account_id: OTHER, member_user_id: OTHER, role: "owner", display_name: "Solo", removed_at: null }];
  let m = memDb({ profiles, account_members: members });
  const as = (sub: string | null) => {
    m = memDb({ profiles, account_members: members });
    AR.setSessionDeps({ claims: async () => (sub ? { sub } : null), admin: () => m.db });
  };
  const req = (path: string, method: string, body?: unknown) =>
    new NextRequest(`http://localhost${path}`, { method, ...(body !== undefined ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}) });
  const ans = async (p: Promise<Response>) => {
    const r = await p;
    return { status: r.status, body: (await r.json().catch(() => null)) as Any };
  };
  const writesOf = () => m.log.filter((q) => q.op !== "select").length;
  const allWrites = () => [
    ans(R.PATCH(req("/api/account/members", "PATCH", { id: MEMBER, daily_cap_usd: 5 }))),
    ans(R.DELETE(req("/api/account/members", "DELETE", { id: MEMBER }))),
    ans(RR.PATCH(req("/api/account/members/role", "PATCH", { id: MEMBER, role: "owner" }))),
    ans(RS.POST(req("/api/account/members/restore", "POST", { id: MEMBER }))),
    ans(RX.POST(req("/api/account/members/reset", "POST", { id: MEMBER }))),
    ans(RI.POST(req("/api/account/invites", "POST", { email: "nina@example.com", display_name: "Nina", role: "manager" }))),
    ans(RI.PATCH(req("/api/account/invites", "PATCH", { id: OTHER, role: "owner" }))),
    ans(RI.DELETE(req("/api/account/invites", "DELETE", { id: OTHER }))),
    ans(RIR.POST(req("/api/account/invites/resend", "POST", { id: OTHER }))),
    ans(RIL.POST(req("/api/account/invites/link", "POST", { id: OTHER }))),
  ];
  as(null);
  const none = await Promise.all([ans(R.GET()), ans(RI.GET()), ...allWrites()]);
  check("G no session → 401 on every members / invites route (GET and the 10 writes)", none.length === 12 && none.every((x) => x.status === 401), none.map((x) => x.status));
  as(MEMBER);
  const refused = await Promise.all([ans(R.GET()), ans(RI.GET()), ...allWrites()]);
  check("G a MANAGER → 403 \"Only the account's owner manages its members.\" on all 12, nothing written",
    refused.every((x) => x.status === 403 && x.body?.error === T.TEAM_COPY.notOwner) && writesOf() === 0, refused.map((x) => [x.status, x.body?.error]));
  as(OTHER);
  const personal = await Promise.all(allWrites());
  check("G an owner in a PERSONAL account → 403 \"Add members from inside a team.\" on every write (the reads answer), nothing written",
    personal.every((x) => x.status === 403 && x.body?.error === T.TEAM_COPY.inviteFromTeam) && T.TEAM_COPY.inviteFromTeam === "Add members from inside a team." && writesOf() === 0, personal.map((x) => [x.status, x.body?.error]));
  as(OWNER);
  const badCap = await ans(R.PATCH(req("/api/account/members", "PATCH", { id: MEMBER, daily_cap_usd: "lots" })));
  const noId = await ans(R.PATCH(req("/api/account/members", "PATCH", { daily_cap_usd: 5 })));
  check("G the owner in the team: a bad cap → 400 in words; no id → 400 \"Which person? (id)\"", badCap.status === 400 && badCap.body?.error === T.TEAM_COPY.badCap && noId.status === 400 && noId.body?.error === T.TEAM_COPY.which, { badCap, noId });
  as(OWNER);
  const self = [await ans(R.DELETE(req("/api/account/members", "DELETE", { id: OWNER }))), await ans(RR.PATCH(req("/api/account/members/role", "PATCH", { id: OWNER, role: "manager" })))];
  const teamRow = [await ans(R.DELETE(req("/api/account/members", "DELETE", { id: TEAM }))), await ans(RR.PATCH(req("/api/account/members/role", "PATCH", { id: TEAM, role: "manager" }))), await ans(RS.POST(req("/api/account/members/restore", "POST", { id: TEAM })))];
  const badRole = await ans(RR.PATCH(req("/api/account/members/role", "PATCH", { id: MEMBER, role: "boss" })));
  check("G nobody removes themself or changes their own role (400 notYourself / notYourRole); the team's own row is never changed (400 teamRowFixed); a role that is neither → 400; nothing written",
    self[0].status === 400 && self[0].body?.error === T.TEAM_COPY.notYourself && self[1].status === 400 && self[1].body?.error === T.TEAM_COPY.notYourRole &&
      teamRow.every((x) => x.status === 400 && x.body?.error === T.TEAM_COPY.teamRowFixed) && badRole.status === 400 && badRole.body?.error === T.TEAM_COPY.badRole && writesOf() === 0, { self, teamRow, badRole });
  as(OWNER);
  const list = await ans(R.GET());
  check("G GET: { members, defaultCapUsd } — the people (not the team's self row), each with removedBy + lastActiveAt + today's spend",
    list.status === 200 && list.body?.defaultCapUsd === 25 && eq((list.body?.members ?? []).map((x: Any) => x.id), [OWNER, MEMBER]) &&
      (list.body?.members ?? []).every((x: Any) => "removedBy" in x && "lastActiveAt" in x && typeof x.spentTodayUsd === "number"), list.body);
  AR.setSessionDeps(null);
  const files = ["src/app/api/account/members/route.ts", "src/app/api/account/members/role/route.ts", "src/app/api/account/members/restore/route.ts", "src/app/api/account/members/reset/route.ts",
    "src/app/api/account/invites/route.ts", "src/app/api/account/invites/resend/route.ts", "src/app/api/account/invites/link/route.ts"];
  const rs = src(files[0]);
  const code = (f: string) => src(f).replace(/^\s*\/\/.*$/gm, "");
  check("G the members route: GET · PATCH · DELETE — no POST (EM4's add by email gone); no route reads, sets or answers a password (reset only asks the auth service to email the person); every write opens with requireTeamOwner({ inTeam: true }), the reads with { inTeam: false }",
    !("POST" in R) && !/export async function POST/.test(rs) && files.every((f) => !/\bpassword\s*[:=]|\.password\b|["'`]password["'`]|newPassword|firstPassword/i.test(code(f))) &&
      files.every((f) => {
        const s = src(f);
        const writes = (s.match(/export async function (POST|PATCH|DELETE)\(/g) ?? []).length;
        return writes > 0 && (s.match(/await requireTeamOwner\(\{ inTeam: true \}\)/g) ?? []).length === writes;
      }) && (rs.match(/await requireTeamOwner\(\{ inTeam: false \}\)/g) ?? []).length === 1 && (src(files[4]).match(/await requireTeamOwner\(\{ inTeam: false \}\)/g) ?? []).length === 1);
  const gate = src("src/lib/teamGate.ts");
  check("G teamGate.requireTeamOwner: requireActiveUser first; a manager → 403 notOwner; inTeam and the person acts for themself → 403 inviteFromTeam; → { accountId, actorId, actorName }",
    /export async function requireTeamOwner\(opts: \{ inTeam: boolean \}\)[^\n]*\{\n  const \{ user, refusal \} = await requireActiveUser\(\);\n  if \(!user\) return \{ owner: null, refused: refusal \};\n  if \(user\.role !== "owner"\) return \{ owner: null, refused: answer\(\{ error: TEAM_COPY\.notOwner \}, 403\) \};\n  if \(opts\.inTeam && user\.id === user\.actorId\) return \{ owner: null, refused: answer\(\{ error: TEAM_COPY\.inviteFromTeam \}, 403\) \};\n  return \{ owner: \{ accountId: user\.id, actorId: user\.actorId, actorName: user\.actorName \}, refused: null \};/.test(gate));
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
  const members = [{ account_id: OWNER, member_user_id: MEMBER, role: "manager", display_name: "Mia K.", removed_at: null }];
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
    (kr.match(/if \(isManagerActor\(user\)\) return ownerOnly\(\);/g) ?? []).length === 3 && !/isManagerActor/.test(getBody) && !/isManagerActor/.test(src("src/app/api/account/key-balances/route.ts")));

  // ST1 REPIN (2026-11-05 — Fable: since TM1e the team is its own account nobody signs in as, so "a person who is not the
  // account" made EVERY seat a member and even an owner seat could not add the team's keys): the seat's ROLE alone decides
  check("K isManagerActor: the role alone — member → true; an OWNER SEAT acting in another account (a team) → false; an owner of self, a person with no role (the owner of their own account), null → false",
    T.isManagerActor({ role: "manager" }) && T.isManagerActor({ actorId: MEMBER, id: OWNER, role: "manager" }) && !T.isManagerActor({ actorId: MEMBER, userId: OWNER, role: "owner" }) &&
      !T.isManagerActor({ actorId: MEMBER, id: OWNER, role: "owner" }) && !T.isManagerActor({ actorId: MEMBER, userId: OWNER }) && !T.isManagerActor({ actorId: OWNER, userId: OWNER, role: "owner" }) &&
      !T.isManagerActor({ userId: OWNER }) && !T.isManagerActor(null) && !T.isManagerActor(undefined));
  {
    // ST1: an OWNER SEAT in a team (the team account is its own id; the person is a seat with role owner) passes the keys'
    // gate (the route); a MEMBER seat of the same team is refused
    const TEAM = "55555555-5555-4555-8555-555555555555";
    const SEAT = "77777777-7777-4777-8777-777777777777";
    const teamProfiles = [
      { id: TEAM, is_active: true, username: "team", account_id: TEAM },
      { id: SEAT, is_active: true, username: "daniel", account_id: TEAM },
      { id: MEMBER, is_active: true, username: "mia", account_id: TEAM },
    ];
    const teamMembers = [
      { account_id: TEAM, member_user_id: TEAM, role: "owner", display_name: "Ascensus Lab", removed_at: null },
      { account_id: TEAM, member_user_id: SEAT, role: "owner", display_name: "Daniel", removed_at: null },
      { account_id: TEAM, member_user_id: MEMBER, role: "manager", display_name: "Mia K.", removed_at: null },
    ];
    const asSeat = (sub: string) => {
      const m = memDb({ profiles: teamProfiles, account_members: teamMembers });
      AR.setSessionDeps({ claims: async () => ({ sub }), admin: () => m.db });
    };
    asSeat(SEAT);
    const seatPost = await ans(KR.POST(req("POST", { key: "sk-golden-1234" })));
    const seatPatch = await ans(KR.PATCH(req("PATCH", { id: "k1", active: true })));
    asSeat(MEMBER);
    const memberPost = await ans(KR.POST(req("POST", { provider: "atlas", key: "sk-golden-1234" })));
    AR.setSessionDeps(null);
    check("K ST1: an OWNER SEAT in a team passes the keys' gate (POST / PATCH reach the route's own 400 — no provider); a MEMBER seat of that team → 403 in words",
      seatPost.status === 400 && /which provider\?/.test(seatPost.body?.error ?? "") && seatPatch.status === 400 && seatPatch.body?.error !== T.TEAM_COPY.keysOwnerOnly &&
        memberPost.status === 403 && memberPost.body?.error === T.TEAM_COPY.keysOwnerOnly, { seatPost, seatPatch, memberPost });
  }
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("H the account menu");
{
  const AM = await import("@/components/shell/AccountMenu");
  const MenuView = pick<(p: Any) => ReactElement>(AM, "MenuView");
  const base = { name: "mia", email: "mia@clients.ascensuslab.com", spend: "$—", keyLast4: "f3a1", themePref: "light" };
  const team = renderToStaticMarkup(h(MenuView, { ...base, team: { line: "Mia K. · Daniel", role: "Manager" } }));
  const solo = renderToStaticMarkup(h(MenuView, base));
  check("H team mode: \"<person> · <account>\" and the role in place of the e-mail", /<b data-team-line="">Mia K\. · Daniel<\/b><span data-team-role="true">Manager<\/span>/.test(team) && !team.includes("mia@clients"), team.slice(0, 400));
  check("H an individual account: the name and the e-mail as before, no team line", /<b>mia<\/b><span>mia@clients\.ascensuslab\.com<\/span>/.test(solo) && !/data-team/.test(solo), solo.slice(0, 400));
  const phone = renderToStaticMarkup(h(MenuView, { ...base, phone: true, team: { line: "Mia K. · Daniel", role: "Manager" } }));
  check("H the phone's popover: the same team line", /Mia K\. · Daniel/.test(phone) && /data-team-role/.test(phone));
  // SR1 (2026-12-15 — Bartolic's pick: Connect lives in Settings only): the menu's rows are Costs · Settings · Sign out (the phone
  // leads with Library); /settings#connect still opens Connections (the frame's sectionOf)
  const rowsOf = (html: string) => html.slice(html.indexOf('<div class="rows">'));
  check("H the menu has no Connect row (desktop + phone); Settings → /settings; the sign-out is one hook (useSignOut) the menu and Settings › Account share",
    /<div class="rows"><a href="\/credits">Costs<\/a><a data-menu-settings="true" href="\/settings">Settings<\/a><button type="button" class="dim">Sign out<\/button><\/div>/.test(team) &&
      !/settings#connect|>Connect</.test(rowsOf(team) + rowsOf(phone)) && !("connect" in pick<Any>(AM, "MENU_COPY")) && typeof pick<Any>(AM, "useSignOut") === "function" &&
      /const signOut = useSignOut\(\);/.test(src("src/components/shell/AccountMenu.tsx")), rowsOf(team));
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
    "src/app/api/account/profile/route.ts", // LG1 REPIN (2026-11-05): Settings' "Your account" — the PERSON's username
    "src/app/api/account/switch/route.ts", // TM1e REPIN: the switch writes the PERSON's profiles.account_id
    "src/app/api/agency/connection/route.ts",
    "src/app/api/agency/oauth/callback/route.ts",
    "src/app/api/agency/oauth/disconnect/route.ts",
    "src/app/api/agency/oauth/start/route.ts",
    "src/app/api/history/note/route.ts",
    "src/app/api/history/sent/route.ts",
    "src/app/api/studio/live/route.ts", // MC1: the Studio as Claude sees it is the PERSON's own (values.actor)
    "src/app/api/trending/hub/route.ts",
    "src/app/api/trending/mark/route.ts",
    "src/app/api/workflows/_lib/handlers.ts",
    "src/lib/apiRoute.ts",
    "src/lib/teamGate.ts", // SR2 (2026-12-15): the Team section's owner gate — the person who acts (an invite's / a removal's "by")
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
    // CR2 REPIN (2026-12-13): the copy-run POST (the Queue, trending_copies.queued_by) is gone with the Copy sheet
    ["src/app/api/wardrobe/route.ts", /uploaded_by: actorOf\(user\)/],
    ["src/app/api/characters/route.ts", /createCharacter\(createAdminClient\(\), user\.id, fields, actorOf\(user\)\)/],
    ["src/app/api/models/run/route.ts", /const startedBy = actorOf\(user\);/],
    ["src/app/api/workflows/_lib/handlers.ts", /const startedBy = actorOf\(who\);/],
  ];
  const missing = stamps.filter(([f, re]) => !re.test(src(f))).map(([f]) => f);
  check("I every actor column is written through team.ts actorOf (null before phase-by): saved · folders · marks · wardrobe · characters · model runs · runs", missing.length === 0, missing);
  check("I the stores write the columns only when given: createRun (started_by on the run and its children), dbMarks, createCharacter (CR2: copyRun is gone)",
    /const rows = by \? \[parent, \.\.\.children\]\.map\(\(r\) => \(\{ \.\.\.r, started_by: by \}\)\) : \[parent, \.\.\.children\];/.test(src("src/lib/workflows/store.ts")) &&
      /const stamp = team\.by \? \{ marked_by: team\.by \} : \{\};/.test(src("src/lib/trending/marks.ts")) &&
      /\.\.\.\(createdBy \? \{ created_by: createdBy \} : \{\}\)/.test(src("src/lib/charactersServer.ts")));
  const ch = src("src/lib/useUserRowsChannel.ts");
  check("I the browser's Realtime filters are the ACCOUNT's (accountIdOf), none still on user.id", (ch.match(/user_id=eq\.\$\{accountIdOf\(user\.id\)\}/g) ?? []).length === 1 && !/user_id=eq\.\$\{user\.id\}/.test(ch));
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
    seat(TEAM, MEMBER, "manager", "Mia K.", "2026-11-04T22:45:02Z"),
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
  // the layout passes "manager" for anyone acting for another account — the seat's row says owner (TM1c's browser half)
  const inTeam = await TS.readTeamSeed(m.db, TEAM, { id: OWNER, name: "daniel", role: "manager" });
  check("L the seed IN THE TEAM: team mode, the seat's role from its row (owner — not the layout's \"member\"), the account \"Ascensus Lab\", the person by the team's name for them, current = the team",
    eq(inTeam, {
      mode: true, role: "owner", account: { id: TEAM, name: "Ascensus Lab" }, actor: { id: OWNER, name: "Daniel" },
      // the team's own self row is the account's name, not a person (teamStore.peopleOf, TM1e)
      people: [{ id: OWNER, name: "Daniel" }, { id: MEMBER, name: "Mia K." }],
      workspaces: { personal: { id: OWNER, name: "Daniel" }, teams: [{ id: TEAM, name: "Ascensus Lab", role: "owner" }], current: TEAM },
    }), inTeam);
  check("L … two reads (the team's name came with its rows — no names read)", m.log.length === 2, m.log.map((q) => q.cols));
  const mia = await TS.readTeamSeed(memDb({ account_members: members() }).db, TEAM, { id: MEMBER, name: "mia", role: "manager" });
  check("L a MEMBER seat stays a member; their team carries role member", mia.role === "manager" && eq(mia.workspaces, { personal: { id: MEMBER, name: "Mia K." }, teams: [{ id: TEAM, name: "Ascensus Lab", role: "manager" }], current: TEAM }), mia);
  const solo = await TS.readTeamSeed(memDb({ account_members: members() }).db, ELSE, { id: ELSE, name: "else", role: "owner" });
  check("L a SOLO person: no teams, acting for themself", eq(solo.workspaces, { personal: { id: ELSE, name: "Else" }, teams: [], current: ELSE }) && solo.mode === false, solo);
  const gone = await TS.readTeamSeed(memDb({ account_members: members({ dan: { removed_at: "2026-11-04T23:00:00Z" } }) }).db, OWNER, { id: OWNER, name: "daniel", role: "owner" });
  check("L a REMOVED seat is not a team to switch into", eq(gone.workspaces.teams, []), gone.workspaces);
  const failed = await TS.readTeamSeed(memDb({}, { fail: (q) => (q.table === "account_members" ? { code: "57014", message: "timeout" } : null) }).db, TEAM, { id: OWNER, name: "daniel", role: "manager" });
  check("L a failed read → the individual seed (its rule kept): no teams, current = the account acted for, the layout's role",
    failed.mode === false && failed.role === "manager" && eq(failed.workspaces, { personal: { id: OWNER, name: "daniel" }, teams: [], current: TEAM }), failed);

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
  // SP-W5 11 REPIN (2026-12-12): + the miss being read (missReads) — a request after the switch never joins a read begun before it
  check("L apiRoute: forgetSession deletes the person's activeSeen entry and the miss being read; ACTIVE_TTL_MS is 10 s (the window another instance may answer the old account)",
    /export function forgetSession\(userId: string\): void \{\n  activeSeen\.delete\(userId\);\n  missReads\.delete\(userId\);\n\}/.test(ar) && AR.ACTIVE_TTL_MS === 10_000);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("M Remove, makeLogin, the mail (EM1 → EM3; SR2: the add by email gone)");
{
  const ML = await import("@/lib/mail");
  const MT = await import("@/lib/mailTemplates");
  const FP = await import("@/lib/firstPassword");
  const { BRAND } = await import("@/lib/brand");
  const { NextRequest } = await import("next/server");
  const R = await import("@/app/api/account/members/route");
  const TEAM = "55555555-5555-4555-8555-555555555555";
  const NEW = "77777777-7777-4777-8777-777777777777";
  const PEND = "88888888-8888-4888-8888-888888888888";
  const GONE = "99999999-9999-4999-8999-999999999999";
  const ADAM = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  // EM3: an unconfirmed login with NO seat (an EM1 invite never finished, elsewhere) — the box seats it like any login
  const UNC = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const KEY = "re_golden_not_a_key";
  const seat = (account: string, id: string, role: string, name: string, removed: string | null = null): Obj =>
    ({ account_id: account, member_user_id: id, role, display_name: name, daily_cap_usd: 25, added_at: "2026-11-04T22:45:00Z", removed_at: removed });
  const tables = (): Tables => ({
    profiles: [
      { id: OWNER, is_active: true, username: "daniel", account_id: TEAM },
      { id: TEAM, is_active: true, username: "team", account_id: TEAM },
      { id: MEMBER, is_active: true, username: "mia", account_id: TEAM },
      { id: ADAM, is_active: true, username: "adam", account_id: TEAM },
      { id: ELSE, is_active: true, username: "else", account_id: ELSE },
      // removed earlier (EM1 follow-up: a removal moved them back to their own account; the login stayed on)
      { id: GONE, is_active: true, username: "gone", account_id: GONE },
      { id: PEND, is_active: true, username: "pia", account_id: TEAM },
      { id: NEW, is_active: true, username: null, account_id: NEW },
      { id: UNC, is_active: true, username: "uma", account_id: UNC },
      { id: "x1", username: "nina.novak" },
    ],
    account_members: [
      seat(TEAM, TEAM, "owner", "Ascensus Lab"), seat(TEAM, OWNER, "owner", "Daniel"), seat(TEAM, ADAM, "owner", "Adam"), seat(TEAM, MEMBER, "manager", "Mia K."),
      seat(TEAM, GONE, "manager", "Gone", "2026-11-04T23:00:00Z"), seat(TEAM, PEND, "manager", "Pia"), seat(ELSE, ELSE, "owner", "Else"),
    ],
  });
  const USERS = [
    { id: OWNER, email: "daniel@ascensuslab.com", email_confirmed_at: "2026-11-01T00:00:00Z" },
    { id: MEMBER, email: "mia@ascensuslab.com", email_confirmed_at: "2026-11-01T00:00:00Z" },
    { id: ELSE, email: "else@gmail.com", email_confirmed_at: "2026-11-01T00:00:00Z" },
    { id: GONE, email: "gone@gmail.com", email_confirmed_at: "2026-11-01T00:00:00Z" },
    { id: PEND, email: "pia@example.com", email_confirmed_at: null, invited_at: "2026-11-05T00:10:00Z" },
    { id: UNC, email: "uma@example.com", email_confirmed_at: null, invited_at: "2026-11-05T00:20:00Z" },
  ];
  type Call = { fn: string; args: unknown[]; writesBefore?: number };
  type Sent = { url: string; method?: string; headers: Record<string, string>; body: Obj; signal: unknown };
  type MailFake = { key?: string | null; status?: number; message?: string; throws?: string };
  // the fake: memDb + auth.admin (listUsers · createUser · updateUserById · deleteUser) + the mail transport (mail.setMailDeps:
  // a key + a fetch that records the request and answers as Resend would) — every call recorded, nothing leaves
  const world = (o: { sub?: string | null; users?: Obj[][]; create?: { error?: Obj; id?: string }; update?: { error?: Obj }; mail?: MailFake; fail?: (q: Q) => { code?: string; message: string } | null } = {}) => {
    const m = memDb(tables(), { fail: o.fail });
    const calls: Call[] = [];
    const sent: Sent[] = [];
    const nWrites = () => m.log.filter((q) => q.op !== "select").length;
    let listing = 0;
    (m.db as Any).auth = {
      admin: {
        listUsers: async (args: unknown) => {
          calls.push({ fn: "listUsers", args: [args] });
          const page = o.users ? (o.users[Math.min(listing++, o.users.length - 1)] ?? []) : USERS;
          return { data: { users: page }, error: null };
        },
        createUser: async (attrs: unknown) => {
          calls.push({ fn: "createUser", args: [attrs], writesBefore: nWrites() });
          return o.create?.error ? { data: { user: null }, error: o.create.error } : { data: { user: { id: o.create?.id ?? NEW } }, error: null };
        },
        updateUserById: async (id: unknown, attrs: unknown) => {
          calls.push({ fn: "updateUserById", args: [id, attrs], writesBefore: nWrites() });
          return o.update?.error ? { data: { user: null }, error: o.update.error } : { data: { user: { id } }, error: null };
        },
        deleteUser: async (id: unknown) => {
          calls.push({ fn: "deleteUser", args: [id], writesBefore: nWrites() });
          return { data: { user: null }, error: null };
        },
      },
    };
    ML.setMailDeps({
      key: o.mail && "key" in o.mail ? (o.mail.key ?? null) : KEY,
      fetch: (async (url: unknown, init?: RequestInit) => {
        calls.push({ fn: "mail", args: [String(url)], writesBefore: nWrites() });
        sent.push({ url: String(url), method: init?.method, headers: { ...(init?.headers as Record<string, string>) }, body: JSON.parse(String(init?.body ?? "null")) as Obj, signal: init?.signal });
        if (o.mail?.throws) throw new TypeError(o.mail.throws);
        const status = o.mail?.status ?? 200;
        const answer = status < 300 ? { id: `em_${sent.length}` } : { statusCode: status, name: "validation_error", message: o.mail?.message ?? "nope" };
        return new Response(JSON.stringify(answer), { status, headers: { "content-type": "application/json" } });
      }) as typeof fetch,
    });
    const sub = o.sub === undefined ? OWNER : o.sub;
    AR.setSessionDeps({ claims: async () => (sub ? { sub, email: "x@ascensuslab.com" } : null), admin: () => m.db });
    return { m, calls, sent };
  };
  const writes = (mm: { log: Q[] }) => mm.log.filter((q) => q.op !== "select").map((q) => ({ table: q.table, op: q.op, payload: q.payload, where: q.filters }));
  /** a call with the server's log lines caught (console.info / warn / error) */
  const caught = async <T,>(fn: () => Promise<T>): Promise<{ out: T; logs: string[] }> => {
    const lines: string[] = [];
    const keep = { info: console.info, warn: console.warn, error: console.error };
    console.info = console.warn = console.error = (...a: unknown[]) => void lines.push(a.map(String).join(" "));
    try {
      return { out: await fn(), logs: lines };
    } finally {
      Object.assign(console, keep);
    }
  };
  const appUrlWas = process.env.APP_URL;
  process.env.APP_URL = "https://www.ascensuslab.com/";
  const pwOf = (c: Call | undefined, i: number) => String(((c?.args[i] as Obj | undefined) ?? {}).password ?? "");
  const PW_LIKE = /\b[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}\b/;

  // SR2 REPIN (2026-12-15 — the Team section invites by a JOIN LINK, docs/TEAM.md "Invites (SR2, 2026-12-15)"): EM4's add by
  // email (POST /api/account/members: a login made, a first password emailed, the seat at once) is GONE with its checks —
  // scripts/invites-golden.mts walks the invites; makeLogin (`npm run login:make`) stays, below
  let w = world();
  {
    const rs = src("src/app/api/account/members/route.ts");
    const tss = src("src/lib/teamStore.ts");
    const mt = src("src/lib/mailTemplates.ts");
    check("M SR2: POST /api/account/members is gone (GET / PATCH / DELETE only); teamStore has no addByEmail / writeSeat / undoNewLogin; mailTemplates' emails are accessEmail + joinEmail (teamEmail / inviteEmail gone)",
      !("POST" in R) && typeof R.GET === "function" && typeof R.PATCH === "function" && typeof R.DELETE === "function" && !/export async function POST/.test(rs) &&
        !/addByEmail|writeSeat|undoNewLogin/.test(tss) && !/teamEmail|inviteEmail/.test(mt) && typeof MT.accessEmail === "function" && typeof MT.joinEmail === "function" && w.calls.length === 0);
  }

  // ── Remove (EM1 follow-up, Fable 2026-11-05): a removal NEVER switches the login off — since TM1f a person has a personal
  //    account beside the team; a person acting for the team falls back to it; their remembered identity is dropped.
  //    EM2: an OWNER seat goes too; the route refuses the account's self row and your own seat ──
  {
    const m = memDb(tables());
    let who = MEMBER;
    AR.setSessionDeps({ claims: async () => ({ sub: who, email: "x@ascensuslab.com" }), admin: () => m.db });
    await AR.requireActiveUser(); // Mia's identity remembered on this instance (ACTIVE_TTL_MS)
    who = OWNER;
    const dl = await R.DELETE(new NextRequest("http://localhost/api/account/members", { method: "DELETE", body: JSON.stringify({ id: MEMBER }), headers: { "content-type": "application/json" } }));
    const body = (await dl.json().catch(() => null)) as Any;
    const w2 = writes(m);
    // EM2 REPIN: no role filter on the removal (an owner seat goes too)
    // SR2 REPIN (2026-12-15): the stamp carries who removed the seat (removed_by — the Removed group's "by Daniel")
    check("M Remove: 200 { members, defaultCapUsd }; TWO writes — the seat's removed_at + removed_by (the owner who removed it; a live seat's row, any role), then profiles.account_id = the person's OWN id, only where they act for this team; NO is_active anywhere (the login stays on)",
      dl.status === 200 && Array.isArray(body?.members) && body?.defaultCapUsd === 25 && w2.length === 2 &&
        w2[0].table === "account_members" && w2[0].op === "update" && Object.keys(w2[0].payload as Obj).join() === "removed_at,removed_by" && (w2[0].payload as Obj).removed_by === OWNER &&
        eq(w2[0].where, [["eq", "account_id", TEAM], ["eq", "member_user_id", MEMBER], ["is", "removed_at", null]]) &&
        eq(w2[1], { table: "profiles", op: "update", payload: { account_id: MEMBER }, where: [["eq", "id", MEMBER], ["eq", "account_id", TEAM]] }) &&
        !JSON.stringify(w2).includes("is_active"), { status: dl.status, w2 });
    const before = m.log.length;
    who = MEMBER;
    await AR.requireActiveUser();
    check("M … the removed person's remembered identity is dropped (forgetSession, as the switch): their next request reads the profile again — on this instance they land in personal at once",
      m.log.slice(before).some((q) => q.table === "profiles" && q.op === "select"), m.log.slice(before).map((q) => q.table));
    AR.forgetSession(MEMBER);
    AR.forgetSession(OWNER);
  }
  {
    const m = memDb(tables());
    AR.setSessionDeps({ claims: async () => ({ sub: OWNER, email: "x@ascensuslab.com" }), admin: () => m.db });
    const del2 = async (body: Obj) => {
      const res = await R.DELETE(new NextRequest("http://localhost/api/account/members", { method: "DELETE", body: JSON.stringify(body), headers: { "content-type": "application/json" } }));
      return { status: res.status, body: (await res.json().catch(() => null)) as Any };
    };
    const TS = await import("@/lib/teamStore");
    const adam = await del2({ id: ADAM });
    const wa = writes(m);
    check("M EM2: an OWNER seat (Adam's) is removed by another owner — the same two writes (removed_at; profiles.account_id = their own id where they act for the team)",
      adam.status === 200 && wa.length === 2 && eq(wa[0].where, [["eq", "account_id", TEAM], ["eq", "member_user_id", ADAM], ["is", "removed_at", null]]) &&
        eq(wa[1], { table: "profiles", op: "update", payload: { account_id: ADAM }, where: [["eq", "id", ADAM], ["eq", "account_id", TEAM]] }), { adam, wa });
    const n = writes(m).length;
    const selfRow = await del2({ id: TEAM });
    const mine = await del2({ id: OWNER });
    // the cap stays a member's: setMemberCap on an owner seat (the store — PATCH's own admin client is the real one)
    const m2 = memDb(tables());
    const capOwner = await TS.setMemberCap(m2.db, TEAM, ADAM, 5).then(() => null, (e: unknown) => e);
    // SR2 REPIN (2026-12-15): the self row's words — teamRowFixed ("The team's own row cannot be changed.")
    check("M EM2: the route refuses the account's self row (400 teamRowFixed) and your OWN seat (400 \"You cannot remove yourself.\"), nothing written; an owner seat's cap is still not set (ownerFixed)",
      selfRow.status === 400 && selfRow.body?.error === T.TEAM_COPY.teamRowFixed && mine.status === 400 && mine.body?.error === T.TEAM_COPY.notYourself && T.TEAM_COPY.notYourself === "You cannot remove yourself." &&
        writes(m).length === n && capOwner instanceof TS.TeamRefusal && (capOwner as Error).message === T.TEAM_COPY.ownerFixed && writes(m2).length === 0, { selfRow, mine, capOwner: String(capOwner) });
    AR.forgetSession(OWNER);
    const ts2 = src("src/lib/teamStore.ts");
    const rs2 = src("src/app/api/account/members/route.ts");
    check("M no team write switches a login off or on: teamStore never writes profiles.is_active; DELETE refuses the self row then your own seat, then calls forgetSession(id) right after removeMember",
      !/update\(\{[^}]*is_active/.test(ts2) && !/is_active: (true|false)/.test(ts2) && /await removeMember\(admin, g\.owner\.accountId, id, g\.owner\.actorId\);\n[^\n]*\n    forgetSession\(id\);/.test(rs2) &&
        /if \(id === g\.owner\.accountId\) return answer\(\{ error: TEAM_COPY\.teamRowFixed \}, 400\);\n[^\n]*\n  if \(id === g\.owner\.actorId\) return answer\(\{ error: TEAM_COPY\.notYourself \}, 400\);/.test(rs2) &&
        /export async function removeMember[\s\S]*?await liveSeat\(admin, accountId, id\);[\s\S]*?\.is\("removed_at", null\);/.test(ts2) && !/removeMember[\s\S]{0,400}\.eq\("role", "manager"\)/.test(ts2));
    // SR2 REPIN (2026-12-15 — the approved confirm): the body names the person and says Add back restores them
    check("M the Remove confirm says they go back to their personal account (not \"can no longer sign in\"), what they made stays signed, Add back from Removed",
      T.TEAM_COPY.removeTitle("Mia") === "Remove Mia from the team?" &&
        T.TEAM_COPY.removeBody("Mia") === "Mia loses access right away and goes back to their personal account. What Mia made stays in the team, signed with their name. You can add them back from Removed at any time.");
  }
  // ── EM3 (2026-11-05): makeLogin — a login made INTERNALLY (`npm run login:make`; Fable runs it, on Daniel's word) — on the
  //    same fakes (auth.admin + the mail transport). EM2's new-address checks, moved here from the box ──
  {
    const TS = await import("@/lib/teamStore");
    const APP = "https://www.ascensuslab.com/";
    type Made = { ok: { id: string; username: string | null } | null; e: unknown };
    const mk = async (input: { email: string; displayName: string }) => {
      const { out, logs } = await caught<Made>(() => TS.makeLogin(w.m.db, input, APP).then((ok) => ({ ok, e: null }), (e: unknown) => ({ ok: null, e })));
      return { ...out, logs };
    };
    const refusedWith = (k: Made, status: number, words: string) => k.ok === null && k.e instanceof TS.TeamRefusal && k.e.status === status && k.e.message === words;

    w = world();
    let k = await mk({ email: "  Nina.Novak@Example.com ", displayName: " Nina   Novak " });
    const kMade = w.calls.filter((c) => c.fn === "createUser");
    const kPw = pwOf(kMade[0], 0);
    check("M EM3 makeLogin: a new address → createUser ONCE, before any write: the address trimmed + lower-cased, a FIRST password (FIRST_PASSWORD_RE), email_confirm true, user_metadata { display_name: the folded name, first_password: true }; no updateUserById, no deleteUser",
      !!k.ok && kMade.length === 1 && FP.FIRST_PASSWORD_RE.test(kPw) && kMade[0].writesBefore === 0 &&
        eq({ ...(kMade[0].args[0] as Obj), password: "<pw>" }, { email: "nina.novak@example.com", password: "<pw>", email_confirm: true, user_metadata: { display_name: "Nina Novak", first_password: true } }) &&
        !w.calls.some((c) => c.fn === "updateUserById" || c.fn === "deleteUser"), { e: String(k.e ?? ""), calls: w.calls.map((c) => c.fn) });
    check("M EM3 makeLogin: ONE write — the profile: account_id = the person's OWN id (a personal account), credits 0, the first FREE username (\"nina.novak\" is taken → \"nina.novak2\"); NO seat (the box seats it later); is_active never written",
      eq(writes(w.m), [{ table: "profiles", op: "update", payload: { account_id: NEW, credits: 0, username: "nina.novak2" }, where: [["eq", "id", NEW]] }]), writes(w.m));
    const a0 = w.sent[0];
    const aHtml = String(a0?.body.html ?? "");
    const aText = String(a0?.body.text ?? "");
    check("M EM3 makeLogin: then ONE access email (after the profile) — POST https://api.resend.com/emails, Bearer <the key>, to the login, \"Your <brand> login\"; the login AND that first password in its html and in its text (each on its own line there); Sign in → <appUrl>/login",
      w.sent.length === 1 && w.calls.find((c) => c.fn === "mail")?.writesBefore === 1 && a0.url === "https://api.resend.com/emails" && a0.headers.Authorization === `Bearer ${KEY}` &&
        eq(a0.body.to, ["nina.novak@example.com"]) && a0.body.from === ML.mailFrom() && a0.body.subject === `Your ${BRAND.name} login` &&
        aHtml.includes("nina.novak@example.com") && aHtml.includes(kPw) && aText.split("\n").includes("Login: nina.novak@example.com") && aText.split("\n").includes(`First password: ${kPw}`) &&
        aHtml.includes('href="https://www.ascensuslab.com/login"') && aText.includes("Sign in: https://www.ascensuslab.com/login"), aText);
    check("M EM3 makeLogin: → { id, username } and nothing else — the password neither in the answer nor in any log line (mail's \"<subject> (<id>)\" only — SR2 REPIN: no address in a log line)",
      eq(k.ok, { id: NEW, username: "nina.novak2" }) && !JSON.stringify(k.ok).includes(kPw) && !k.logs.some((l) => l.includes(kPw) || l.includes("@example.com")) && eq(k.logs, [`mail: Your ${BRAND.name} login (em_1)`]), { ok: k.ok, logs: k.logs });
    w = world();
    k = await mk({ email: "lea@example.com", displayName: "Léa Müller" });
    const k2 = await mk({ email: "p2@example.com", displayName: "P" });
    const draws2 = w.calls.filter((c) => c.fn === "createUser").map((c) => pwOf(c, 0));
    check("M EM3 makeLogin: accents dropped from the username (\"lea.muller\"); each login draws its own first password",
      k.ok?.username === "lea.muller" && (writes(w.m)[0]?.payload as Obj)?.username === "lea.muller" && !!k2.ok && draws2.length === 2 && draws2[0] !== draws2[1] && draws2.every((p) => FP.FIRST_PASSWORD_RE.test(p)), { ok: k.ok, n: draws2.length });

    const exists: Made[] = [];
    let quiet = true;
    for (const email of ["Else@Gmail.com", "pia@example.com", "mia@ascensuslab.com"]) {
      w = world();
      exists.push(await mk({ email, displayName: "X" }));
      quiet &&= w.calls.every((c) => c.fn === "listUsers") && writes(w.m).length === 0 && w.sent.length === 0;
    }
    check("M EM3 makeLogin: a login with that email already — confirmed (a gmail one, a team member) or not (an EM1 invite never finished) → 409 \"A login with that email exists.\"; nothing created, written or sent",
      exists.every((x) => refusedWith(x, 409, T.TEAM_COPY.loginExists)) && T.TEAM_COPY.loginExists === "A login with that email exists." && quiet, exists.map((x) => String(x.e)));
    w = world({ users: [[]], create: { error: { status: 422, code: "email_exists", message: "A user with this email address has already been registered" } } });
    k = await mk({ email: "else@gmail.com", displayName: "Else" });
    check("M EM3 makeLogin: Supabase says the address exists after the listing said none (a race) → 409 loginExists; nothing written or sent, no deleteUser (nothing was made here)",
      refusedWith(k, 409, T.TEAM_COPY.loginExists) && writes(w.m).length === 0 && w.sent.length === 0 && !w.calls.some((c) => c.fn === "deleteUser"), String(k.e));
    w = world({ create: { error: { status: 400, code: "email_address_invalid", message: "Email address is invalid" } } });
    k = await mk({ email: "nina@example.com", displayName: "Nina" });
    check("M EM3 makeLogin: an address Supabase refuses → 400 badEmail, nothing written, nothing sent", refusedWith(k, 400, T.TEAM_COPY.badEmail) && writes(w.m).length === 0 && w.sent.length === 0, String(k.e));

    w = world({ mail: { status: 422, message: "Invalid `to` field." } });
    k = await mk({ email: "nina@example.com", displayName: "Nina" });
    const fPw = pwOf(w.calls.find((c) => c.fn === "createUser"), 0);
    const fDel = w.calls.filter((c) => c.fn === "deleteUser");
    check("M EM3 makeLogin: the email fails (Resend 422) → 502 \"The email was not sent — nothing was changed. Try again.\"; undone IN ORDER: the profile row deleted, then the login (deleteUser)",
      refusedWith(k, 502, T.TEAM_COPY.mailFailed) && eq(writes(w.m).map((x) => [x.table, x.op, x.where]), [["profiles", "update", [["eq", "id", NEW]]], ["profiles", "delete", [["eq", "id", NEW]]]]) &&
        fDel.length === 1 && fDel[0].args[0] === NEW && fDel[0].writesBefore === 2, { e: String(k.e), w: writes(w.m).map((x) => [x.table, x.op]), calls: w.calls.map((c) => c.fn) });
    // SR2 REPIN (2026-12-15): the line names no address ("Never log … the email address")
    check("M EM3 makeLogin: … the failure's log: the status and Resend's words — never the key, never the password, never the body, never the address",
      k.logs.includes(`mail: Your ${BRAND.name} login not sent: 422 Invalid \`to\` field.`) && !!fPw &&
        !k.logs.some((l) => l.includes(KEY) || l.includes(fPw) || l.includes("<html") || l.includes("<!doctype") || l.includes("nina@example.com")) && !String((k.e as Error)?.message).includes(fPw), k.logs);
    w = world({ fail: (q) => (q.table === "profiles" && q.cols === "id, username" ? { message: "the database went away" } : null) });
    k = await mk({ email: "nina@example.com", displayName: "Nina" });
    check("M EM3 makeLogin: any other failure after the createUser (here the profile read) → undone the same way (the profile, the login) and rethrown as it is — not a 502, no email",
      k.e instanceof Error && !(k.e instanceof TS.TeamRefusal) && /profile read: the database went away/.test(k.e.message) && eq(writes(w.m).map((x) => [x.table, x.op]), [["profiles", "delete"]]) &&
        w.calls.filter((c) => c.fn === "deleteUser").length === 1 && w.sent.length === 0, { e: String(k.e), w: writes(w.m) });
    w = world({ mail: { key: null } });
    k = await mk({ email: "nina@example.com", displayName: "Nina" });
    check("M EM3 makeLogin: no sending key → 503 mailNotSetUp FIRST — nothing listed, created, written or sent; the log names the env",
      refusedWith(k, 503, T.TEAM_COPY.mailNotSetUp) && w.calls.length === 0 && writes(w.m).length === 0 && k.logs.includes("mail: RESEND_API_KEY missing"), { e: String(k.e), calls: w.calls });
    w = world();
    const badIn = [await mk({ email: "nina", displayName: "Nina" }), await mk({ email: "nina@example.com", displayName: "  " })];
    check("M EM3 makeLogin: a bad email / a blank name → 400 in words (readInviteInput's rules), nothing listed, created or sent",
      refusedWith(badIn[0], 400, T.TEAM_COPY.badEmail) && refusedWith(badIn[1], 400, T.TEAM_COPY.badName) && w.calls.length === 0 && writes(w.m).length === 0, badIn.map((x) => String(x.e)));
    // EM4 (2026-11-09): makeLogin moved onto the login helper it shares with the box (createFirstLogin) — its answers unchanged:
    // an address with a login → 409 and NO seat; a new one → no seat either (a personal account); its own error words
    const seatsOf = (mm: { log: Q[] }) => writes(mm).filter((x) => x.table === "account_members");
    w = world();
    const ex = await mk({ email: "else@gmail.com", displayName: "Else" });
    const exQuiet = writes(w.m).length === 0 && w.sent.length === 0 && !w.calls.some((c) => c.fn === "createUser");
    w = world();
    const fresh = await mk({ email: "zoe@example.com", displayName: "Zoe" });
    const freshSeats = seatsOf(w.m).length;
    w = world({ create: { error: { status: 500, code: "unexpected_failure", message: "the auth service fell over" } } });
    const boom = await mk({ email: "zoe@example.com", displayName: "Zoe" });
    // SR2 REPIN (2026-12-15): the box's "team add: …" half is gone with the add by email
    check("M EM4 makeLogin: still 409 \"A login with that email exists.\" for an existing address (nothing created, written or sent) and NO seat for a new one; its other refusals keep their words (\"login make: …\")",
      refusedWith(ex, 409, T.TEAM_COPY.loginExists) && exQuiet && !!fresh.ok && freshSeats === 0 && writes(w.m).length === 0 &&
        boom.e instanceof Error && !(boom.e instanceof TS.TeamRefusal) && boom.e.message === "login make: the login was not made: the auth service fell over" &&
        w.sent.length === 0, { ex: String(ex.e), freshSeats, boom: String(boom.e) });
  }

  // ── EM3: scripts/make-login.mts — imported (main never runs on import), main() driven with a fake io: nothing real ──
  {
    const { pathToFileURL } = await import("node:url");
    const MK = (await import(pathToFileURL(join(ROOT, "scripts/make-login.mts")).href)) as Any;
    check("M EM3 script: the arguments — --email + --name (both needed), --help / -h; anything else refused in words",
      eq(MK.readArgs(["--email", "a@b.co", "--name", "Nina N."]), { help: false, email: "a@b.co", name: "Nina N." }) && eq(MK.readArgs(["--help"]), { help: true }) && eq(MK.readArgs(["-h", "--x"]), { help: true }) &&
        eq(MK.readArgs([]), { error: "--email is missing" }) && eq(MK.readArgs(["--email", "a@b.co"]), { error: "--name is missing" }) && eq(MK.readArgs(["--email", "--name", "x"]), { error: "--email needs a value" }) &&
        eq(MK.readArgs(["--emial", "a@b.co"]), { error: "unknown argument: --emial" }));
    const envText = [
      "# the app", "", "NEXT_PUBLIC_SUPABASE_URL=https://golden.supabase.co   # the project", "SUPABASE_SERVICE_ROLE_KEY=golden-service-role # server only",
      'MAIL_FROM="Lab <lab@example.com>" # quoted', "export NEXT_PUBLIC_APP_URL=https://www.ascensuslab.com", "NEXT_PUBLIC_BRAND_NAME=Ascensus Lab", "EMPTY=", "HASH=# only a comment", "  # INDENTED=no", "not a line",
    ].join("\n");
    check("M EM3 script: .env.local's lines → each value up to an inline ` #` comment (dotenv's rule — a space inside a value kept: the brand name), a quoted value whole, `export` taken; # comments, blank lines and other lines skipped",
      eq(MK.envFrom(envText), { NEXT_PUBLIC_SUPABASE_URL: "https://golden.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "golden-service-role", MAIL_FROM: "Lab <lab@example.com>", NEXT_PUBLIC_APP_URL: "https://www.ascensuslab.com", NEXT_PUBLIC_BRAND_NAME: "Ascensus Lab", EMPTY: "", HASH: "" }), MK.envFrom(envText));
    const into: Record<string, string | undefined> = { NEXT_PUBLIC_APP_URL: "http://localhost:3005" };
    const names = MK.loadEnv(envText, into);
    check("M EM3 script: loadEnv — a name already in the environment WINS (NEXT_PUBLIC_APP_URL → a dev server), empty values skipped; it answers the names it set, never a value",
      into.NEXT_PUBLIC_APP_URL === "http://localhost:3005" && into.SUPABASE_SERVICE_ROLE_KEY === "golden-service-role" && !("EMPTY" in into) && !("HASH" in into) && eq(names, ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "MAIL_FROM", "NEXT_PUBLIC_BRAND_NAME"]), { names });
    const io = (o: { text?: string | null; db?: SupabaseClient } = {}) => {
      const out: string[] = [];
      const err: string[] = [];
      const got: string[][] = [];
      const env: Record<string, string | undefined> = {};
      const fake = {
        out: (l: string) => void out.push(l),
        err: (l: string) => void err.push(l),
        envText: () => (o.text === undefined ? envText : o.text),
        env,
        client: (url: string, key: string) => (got.push([url, key]), o.db ?? ({} as SupabaseClient)),
      };
      return { out, err, got, env, io: fake };
    };
    let x = io();
    const help = await MK.main(["--help"], x.io);
    check("M EM3 script: --help → the usage on stdout, exit 0, nothing read", help === 0 && eq(x.out, [MK.USAGE]) && x.err.length === 0 && x.got.length === 0 && /^usage: npm run login:make -- --email <email> --name "<name>"\n/.test(MK.USAGE));
    x = io();
    const usage = await MK.main(["--email", "a@b.co"], x.io);
    check("M EM3 script: bad arguments → the reason + the usage on stderr, exit 2; nothing on stdout, nothing read", usage === 2 && x.out.length === 0 && eq(x.err, ["make-login: --name is missing", MK.USAGE]) && x.got.length === 0);
    x = io({ text: "# nothing here\n" });
    const noEnv = await MK.main(["--email", "a@b.co", "--name", "A"], x.io);
    check("M EM3 script: settings missing → their NAMES on stderr (never a value), exit 1, no client made",
      noEnv === 1 && eq(x.err, ["make-login: needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_APP_URL (.env.local or the environment)"]) && x.got.length === 0 && x.out.length === 0, x.err);
    w = world();
    x = io({ db: w.m.db });
    const consoleWas = [console.log, console.info, console.warn, console.error];
    const made = await MK.main(["--email", " Nina.Novak@Example.com", "--name", "Nina Novak"], x.io);
    const sPw = pwOf(w.calls.find((c) => c.fn === "createUser"), 0);
    const UUID_G = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
    check("M EM3 script: a new login → exit 0 and ONE line on stdout: \"login made: <email> → <username> (<id>) — the email is on its way\"; the client made from .env.local's first tokens; the email's button at NEXT_PUBLIC_APP_URL",
      made === 0 && eq(x.out, [`login made: nina.novak@example.com → nina.novak2 (${NEW}) — the email is on its way`]) && eq(x.got, [["https://golden.supabase.co", "golden-service-role"]]) &&
        x.env.NEXT_PUBLIC_APP_URL === "https://www.ascensuslab.com" && w.sent.length === 1 && String(w.sent[0].body.html).includes('href="https://www.ascensuslab.com/login"'), { made, out: x.out, err: x.err });
    check("M EM3 script: … the libraries' log lines go to stderr (mail's \"<subject> (<id>)\" — SR2 REPIN: no address), the console put back after; the first password in neither stream",
      eq(x.err, [`mail: Your ${BRAND.name} login (em_1)`]) && eq([console.log, console.info, console.warn, console.error], consoleWas) && !!sPw &&
        ![...x.out, ...x.err].some((l) => l.includes(sPw) || PW_LIKE.test(l.replace(UUID_G, ""))), x.err);
    w = world();
    x = io({ db: w.m.db });
    const refused = await MK.main(["--email", "else@gmail.com", "--name", "Else"], x.io);
    check("M EM3 script: a refusal → its words on stderr (\"A login with that email exists.\"), exit 1; nothing on stdout, nothing made or sent",
      refused === 1 && x.out.length === 0 && eq(x.err, [T.TEAM_COPY.loginExists]) && writes(w.m).length === 0 && w.sent.length === 0 && !w.calls.some((c) => c.fn === "createUser"), x.err);
    const ms = src("scripts/make-login.mts");
    check("M EM3 script: the service-role client keeps no session (persistSession false, autoRefreshToken false); lib/teamStore imported only AFTER the env is loaded (a dynamic import — no static @/lib import); main runs only when the file is run; package.json `npm run login:make`",
      /createClient\(url, key, \{ auth: \{ persistSession: false, autoRefreshToken: false \} \}\)/.test(ms) && /const \{ makeLogin, TeamRefusal \} = await import\("@\/lib\/teamStore"\);/.test(ms) &&
        !/^import [^\n]*"@\/lib\//m.test(ms) && ms.indexOf("loadEnv(text, io.env)") > 0 && ms.indexOf("loadEnv(text, io.env)") < ms.indexOf('await import("@/lib/teamStore")') && /\nif \(isMain\) \{\n/.test(ms) &&
        /"login:make": "tsx scripts\/make-login\.mts"/.test(src("package.json")));
  }

  ML.setMailDeps(null);
  AR.setSessionDeps(null);
  if (appUrlWas === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = appUrlWas;

  // ── the pure parts ──
  check("M readInviteInput: trimmed + lower-cased address, folded name, role (none → member), the cap to the cent (none → $25); an owner's cap = the default",
    eq(T.readInviteInput({ email: " A@B.co ", display_name: " Mia  K. ", role: "manager", daily_cap_usd: "$12.345" }), { ok: { email: "a@b.co", displayName: "Mia K.", role: "manager", dailyCapUsd: 12.35 } }) &&
      eq(T.readInviteInput({ email: "a@b.co", display_name: "Mia" }), { ok: { email: "a@b.co", displayName: "Mia", role: "manager", dailyCapUsd: 25 } }) &&
      eq(T.readInviteInput({ email: "a@b.co", display_name: "Mia", role: "owner", daily_cap_usd: -5 }), { ok: { email: "a@b.co", displayName: "Mia", role: "owner", dailyCapUsd: 25 } }) &&
      eq(T.readInviteInput({ email: `${"a".repeat(250)}@b.co`, display_name: "Mia" }), { error: T.TEAM_COPY.badEmail }) && eq(T.readInviteInput(null), { error: T.TEAM_COPY.badEmail }));
  check("M usernameCandidates: a client-domain address → its local part; else the name's slug, else the address's; then 2 … 9 within 32 characters; nothing usable → []",
    eq(T.usernameCandidates("Zoe Z.", "zoe@ascensuslab.com", "ascensuslab.com").slice(0, 2), ["zoe", "zoe2"]) &&
      eq(T.usernameCandidates("Zoe Z.", "zoe@gmail.com", "ascensuslab.com").slice(0, 2), ["zoe.z", "zoe.z2"]) &&
      eq(T.usernameCandidates("李", "li.wei@gmail.com", "ascensuslab.com")[0], "li.wei") && T.usernameCandidates("x".repeat(40), "a@b.co", "ascensuslab.com")[8] === `${"x".repeat(31)}9` &&
      T.usernameCandidates("x".repeat(40), "a@b.co", "ascensuslab.com").length === 9 && eq(T.usernameCandidates("李", "李@b.co", "ascensuslab.com"), []) &&
      T.usernameCandidates("Ab", "a@b.co", "x.com").every((u) => T.MEMBER_USERNAME_RE.test(u)));
  // EM2 REPIN (2026-11-05): the words of the add (the brief's), tooManyInvites gone (nothing reads it). EM3 / EM4 REPINs: the
  // box's words. SR2 REPIN (2026-12-15 — the approved mock-up): the box's add words go with it (invite / inviteTitle /
  // inviteSend / inviteHint / invited1 / invitedNew1); the Team section's words; loginExists stays (makeLogin)
  check("M the words (SR2's mock-up)", !("invite" in T.TEAM_COPY) && !("inviteTitle" in T.TEAM_COPY) && !("inviteSend" in T.TEAM_COPY) && !("inviteHint" in T.TEAM_COPY) && !("invited1" in T.TEAM_COPY) && !("invitedNew1" in T.TEAM_COPY) &&
    T.TEAM_COPY.email === "Email" && T.TEAM_COPY.role === "Role" && T.TEAM_COPY.members === "Members" && T.TEAM_COPY.removedGroup === "Removed" && T.TEAM_COPY.find === "Find someone" &&
    T.TEAM_COPY.peopleMeta(6, 2) === "6 people · 2 waiting to join" && T.TEAM_COPY.peopleMeta(6, 0) === "6 people" && T.TEAM_COPY.foot === "Daily caps reset at midnight UTC. Owners are never capped." &&
    T.TEAM_COPY.notYourRole === "You cannot change your own role." && T.TEAM_COPY.lastOwner === "The team needs at least one owner." && T.TEAM_COPY.teamRowFixed === "The team's own row cannot be changed." &&
    T.TEAM_COPY.wasLine("manager", "$100", "12 Nov", "Daniel") === "Was a manager · $100 a day · removed 12 Nov by Daniel" &&
    !("noLogin" in T.TEAM_COPY) && T.TEAM_COPY.loginExists === "A login with that email exists." &&
    T.TEAM_COPY.inviteFromTeam === "Add members from inside a team." && T.TEAM_COPY.mailNotSetUp === "Email is not set up on this server." && T.TEAM_COPY.mailFailed === "The email was not sent — nothing was changed. Try again." &&
    T.TEAM_COPY.notYourself === "You cannot remove yourself." && T.TEAM_COPY.alreadyOnTeam === "That person is already on the team." && !("tooManyInvites" in T.TEAM_COPY) && !("addInternal" in T.TEAM_COPY));
  const ts = src("src/lib/teamStore.ts");
  check("M the store: addMember kept as is (the internal path); EM1's invite plumbing gone — no inviteUserByEmail, no signInWithOtp, no anon client (createAnonClient deleted from supabase/server.ts: nothing imports it)",
    /export async function addMember\(admin: SupabaseClient, ownerId: string, input: MemberInput, emailDomain: string\): Promise<string> \{\n  const \{ data, error \} = await admin\.rpc\("create_member", \{/.test(ts) &&
      // SR2 REPIN (2026-12-15): EM4's addByEmail signature dropped — the function is gone (the invites replace it)
      !/inviteMember|setInviteAnon|inviteAnon|OtpClient|signInWithOtp|inviteUserByEmail|createAnonClient/.test(ts) && !/createAnonClient/.test(src("src/lib/supabase/server.ts")));
  // EM3: makeLogin makes no seat. EM4: on createFirstLogin (once shared with the box). SR2 REPIN (2026-12-15): the box's half
  // (addByEmail → writeSeat → finishProfile → inviteEmail, undoNewLogin) is gone; makeLogin's checks stay as they were
  const mkl = ts.slice(ts.indexOf("export async function makeLogin("), ts.indexOf("/** a live seat of the account"));
  const cfl = ts.slice(ts.indexOf("async function createFirstLogin("), ts.indexOf("/** a seat as it is written"));
  check("M the store: makeLogin = createFirstLogin (a first password → createUser, confirmed) → finishProfile(its OWN id) → accessEmail, its undo undoLogin; no seat; no updateUserById anywhere; EM4's add by email gone",
    mkl.length > 200 && cfl.length > 100 && !/addByEmail|writeSeat|undoNewLogin|inviteEmail|teamEmail/.test(ts) && !/updateUserById/.test(ts) &&
      /const secret = firstPassword\(\);\n  const \{ data, error \} = await admin\.auth\.admin\.createUser\(\{ email, password: secret, email_confirm: true, user_metadata: \{ display_name: displayName, first_password: true \} \}\);/.test(cfl) &&
      /^export async function makeLogin\(admin: SupabaseClient, input: \{ email: string; displayName: string \}, appUrl: string\): Promise<\{ id: string; username: string \| null \}> \{\n  if \(!mailReady\(\)\) throw new TeamRefusal\(TEAM_COPY\.mailNotSetUp, 503\);/.test(mkl) &&
      /const made = await createFirstLogin\(admin, "login make", email, displayName\);/.test(mkl) && /await undoLogin\(admin, id\);/.test(mkl) &&
      !/upsertSeat|account_members/.test(mkl) && /await finishProfile\(admin, id, id, \{ email, displayName \}\);/.test(mkl), { mkl: mkl.slice(0, 300) });

  // firstPassword()
  const draws = Array.from({ length: 200 }, () => FP.firstPassword());
  check("M firstPassword(): 200 draws — each \"xxxx-xxxx-xxxx\" (14 characters, FIRST_PASSWORD_RE), all distinct, never i l o 0 1, every character of the alphabet seen; crypto.randomInt",
    draws.every((d) => d.length === 14 && FP.FIRST_PASSWORD_RE.test(d)) && new Set(draws).size === 200 && !draws.some((d) => /[ilo01]/.test(d)) &&
      new Set(draws.join("").replace(/-/g, "")).size === 31 && FP.FIRST_PASSWORD_ALPHABET === "abcdefghjkmnpqrstuvwxyz23456789" &&
      !FP.FIRST_PASSWORD_RE.test("abcd-efgh-ijkl") && !FP.FIRST_PASSWORD_RE.test("abcdefghjkmn") && !FP.FIRST_PASSWORD_RE.test("ABCD-EFGH-JKMN") &&
      /import \{ randomInt \} from "node:crypto";/.test(src("src/lib/firstPassword.ts")) && !/Math\.random/.test(src("src/lib/firstPassword.ts")), draws.slice(0, 3));

  // the templates (pure)
  const brand = { name: "Ascensus Lab", appUrl: "https://www.ascensuslab.com" };
  const a = MT.accessEmail({ brand, name: "<b>x & y", email: "nina@example.com", password: "abcd-efgh-jkmn", loginUrl: "https://www.ascensuslab.com/login" });
  check("M accessEmail: subject \"Your Ascensus Lab login\"; title \"You have access\"; \"Hi <name>, Ascensus Lab is ready for you. Sign in with:\"; Login + First password (monospace 15 px, letter-spaced, selectable); Sign in → the login page; the small line",
    a.subject === "Your Ascensus Lab login" && a.html.includes(">You have access</h1>") && a.html.includes("Hi &lt;b&gt;x &amp; y, Ascensus Lab is ready for you. Sign in with:") &&
      /<b[^>]*>Login<\/b><\/td><td style="[^"]*font-family:ui-monospace[^"]*font-size:15px[^"]*letter-spacing:0\.06em[^"]*user-select:all[^"]*">nina@example\.com<\/td>/.test(a.html) &&
      /<b[^>]*>First password<\/b><\/td><td style="[^"]*font-size:15px[^"]*">abcd-efgh-jkmn<\/td>/.test(a.html) &&
      /<a href="https:\/\/www\.ascensuslab\.com\/login" style="[^"]*background:#1b1917[^"]*">Sign in<\/a>/.test(a.html) && a.html.includes("After your first sign-in we email you a link to choose your own password."), a.html.slice(0, 600));
  check("M accessEmail: every value escaped — a name \"<b>x\" comes out as text, never a tag", !a.html.includes("<b>x") && a.html.includes("&lt;b&gt;x &amp; y"));
  check("M the look (the Supabase templates'): the warm ground, the 480 px card, the icon from the app's host, the letterspaced wordmark, the footer link",
    a.html.includes("background:#f3efeb") && a.html.includes("max-width:480px") && a.html.includes('<img src="https://www.ascensuslab.com/brand/app-icon.png" width="40" height="40"') &&
      /letter-spacing:0\.22em;text-transform:uppercase;color:#7a746e;margin-bottom:22px">Ascensus Lab</.test(a.html) && /Ascensus Lab &middot; <a href="https:\/\/www\.ascensuslab\.com" [^>]*>www\.ascensuslab\.com<\/a>/.test(a.html) &&
      a.html.includes("color:#4a4540") && a.html.includes("color:#1b1917"));
  check("M accessEmail text: the same in plain text — the login and the password on their own lines",
    eq(a.text.split("\n").slice(0, 9), ["You have access", "", "Hi <b>x & y, Ascensus Lab is ready for you. Sign in with:", "", "Login: nina@example.com", "First password: abcd-efgh-jkmn", "", "Sign in: https://www.ascensuslab.com/login", ""]) &&
      a.text.includes("After your first sign-in we email you a link to choose your own password."), a.text);
  // SR2 REPIN (2026-12-15): EM4's teamEmail ("You're on <team>") and inviteEmail (a login + a first password) are gone with the
  // add by email; the invitation is joinEmail — a JOIN LINK that works once, never a password (invites-golden sends it)
  const j1 = MT.joinEmail({ brand, name: "<b>Nina & co", teamName: "<i>Crew", by: "daniel", role: "manager", joinUrl: "https://www.ascensuslab.com/join/TOKEN", until: "22 Dec" });
  const j2 = MT.joinEmail({ brand, name: "Nina", teamName: "A\nBcc: x@y.z", by: null, role: "owner", joinUrl: "https://www.ascensuslab.com/join/T2", until: "22 Dec" });
  check("M SR2 joinEmail: subject \"<By> invited you to <team>\" (one line; no inviter → \"You're invited to <team>\"); the title; the sentence (the inviter capitalised, the role with its article); Join the team → the link; the small line; escaped",
    j1.subject === "Daniel invited you to <i>Crew" && j2.subject === "You're invited to A Bcc: x@y.z" && j1.html.includes(">You&#39;re invited to &lt;i&gt;Crew</h1>") &&
      j1.html.includes("Hi &lt;b&gt;Nina &amp; co, Daniel added you to the team as a manager.") && !j1.html.includes("<b>Nina") && j2.text.includes("Hi Nina, you were added to the team as an owner.") &&
      /<a href="https:\/\/www\.ascensuslab\.com\/join\/TOKEN" style="[^"]*background:#1b1917[^"]*">Join the team<\/a>/.test(j1.html) &&
      j1.html.includes("The link works once, until 22 Dec. Not expecting this? Ignore the email.") && j1.html.includes("background:#f3efeb") && j1.html.includes("max-width:480px"), j1.html.slice(0, 600));
  check("M SR2 joinEmail: no password, no login block, no first-password words — html or text",
    ![j1, j2].some((x) => /password|Login:|First password/i.test(x.html + x.text)));
  check("M SR2 joinEmail text: the title, the sentence, the link on its own line, the small line, the footer",
    eq(j1.text.split("\n").slice(0, 7), ["You're invited to <i>Crew", "", "Hi <b>Nina & co, Daniel added you to the team as a manager.", "", "Join the team: https://www.ascensuslab.com/join/TOKEN", "", "The link works once, until 22 Dec. Not expecting this? Ignore the email."]) &&
      j1.text.endsWith("—\nAscensus Lab · www.ascensuslab.com"), j1.text);

  // mail.ts itself (a fake transport; the key a stand-in)
  {
    const fake = (status: number, answer: Obj | null, throws?: Error): typeof fetch => (async () => {
      if (throws) throw throws;
      return new Response(answer ? JSON.stringify(answer) : "", { status, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    const apex = new URL(BRAND.appUrl).hostname.replace(/^www\./, "");
    const fromWas = process.env.MAIL_FROM;
    let fromDefault = "";
    let fromSet = "";
    const ready: boolean[] = [];
    let e422: unknown = null;
    let eNet: unknown = null;
    let eNoKey: unknown = null;
    let ok: { id: string } | null = null;
    const { logs } = await caught(async () => {
      try {
        delete process.env.MAIL_FROM;
        fromDefault = ML.mailFrom();
        process.env.MAIL_FROM = "Lab <lab@example.com>";
        fromSet = ML.mailFrom();
        delete process.env.MAIL_FROM;
        for (const key of [null, "  ", KEY]) {
          ML.setMailDeps({ key, fetch: fake(200, { id: "x" }) });
          ready.push(ML.mailReady());
        }
        ML.setMailDeps({ key: KEY, fetch: fake(200, { id: "em_ok" }) });
        ok = await ML.sendMail({ to: "a@b.co", subject: "S", html: "<p>SECRET-HTML</p>", text: "SECRET-TEXT" });
        ML.setMailDeps({ key: KEY, fetch: fake(422, { statusCode: 422, name: "validation_error", message: "Invalid `to` field." }) });
        await ML.sendMail({ to: "a@b.co", subject: "S", html: "<p>SECRET-HTML</p>", text: "SECRET-TEXT" }).catch((e: unknown) => (e422 = e));
        ML.setMailDeps({ key: KEY, fetch: fake(200, null, new TypeError("fetch failed")) });
        await ML.sendMail({ to: "a@b.co", subject: "S", html: "h", text: "t" }).catch((e: unknown) => (eNet = e));
        ML.setMailDeps({ key: null, fetch: fake(200, null, new Error("fetched")) });
        await ML.sendMail({ to: "a@b.co", subject: "S", html: "h", text: "t" }).catch((e: unknown) => (eNoKey = e));
      } finally {
        if (fromWas === undefined) delete process.env.MAIL_FROM;
        else process.env.MAIL_FROM = fromWas;
        ML.setMailDeps(null);
      }
    });
    check("M mail: the sender — MAIL_FROM when set, else <brand name> <noreply@<the app's apex>> (the name bare, www. dropped)",
      fromDefault === `${BRAND.name} <noreply@${apex}>` && !fromDefault.includes("@www.") && fromSet === "Lab <lab@example.com>", { fromDefault, fromSet });
    check("M mail: mailReady — no key / a blank key → false (the log names the env: \"mail: RESEND_API_KEY missing\"), a key → true",
      eq(ready, [false, false, true]) && logs.filter((l) => l === "mail: RESEND_API_KEY missing").length === 2, { ready, logs });
    // SR2 REPIN (2026-12-15 — "Never log the token, the password or the email address"): the line names the subject alone
    check("M mail: a 2xx → Resend's id, logged \"mail: <subject> (<id>)\" — never the address", eq(ok, { id: "em_ok" }) && logs.includes("mail: S (em_ok)") && !logs.some((l) => l.includes("a@b.co")), { ok, logs });
    check("M mail: a 422 → MailError(422, Resend's own message); neither the error nor any log line carries the key or what we sent",
      e422 instanceof ML.MailError && (e422 as Any).status === 422 && (e422 as Error).message === "Invalid `to` field." && logs.includes("mail: S not sent: 422 Invalid `to` field.") &&
        !logs.some((l) => l.includes(KEY) || l.includes("SECRET")) && !String((e422 as Error)?.message).includes(KEY), { e422: String(e422), logs });
    check("M mail: a network error → MailError status 0; no key → MailError, nothing fetched", eNet instanceof ML.MailError && (eNet as Any).status === 0 && (eNet as Error).message === "fetch failed" &&
      eNoKey instanceof ML.MailError && (eNoKey as Any).status === 0 && (eNoKey as Error).message !== "fetched", { eNet: String(eNet), eNoKey: String(eNoKey) });
  }

  // the mail service is named in ONE file: src/lib/mail.ts (its key, its API); no mail package
  const all: string[] = [];
  const walkM = (dir: string) => {
    for (const n of readdirSync(dir)) {
      const pth = join(dir, n);
      if (statSync(pth).isDirectory()) walkM(pth);
      else if (/\.(ts|tsx|mts)$/.test(n)) all.push(pth);
    }
  };
  walkM(join(ROOT, "src"));
  // EM2 REPIN (2026-11-05): EM1's "no mail key anywhere in src" → the app sends two emails itself, from src/lib/mail.ts ONLY
  // SR2 REPIN (2026-12-15): the bare word "Resend" dropped from the markers — the Team section's button says Resend (an invite
  // sent again); the service's key, its API hosts and a package still are named in mail.ts alone
  // SR4 REPIN (2026-12-15 — Settings › Costs): the costs inventory (lib/costs/appKeys.ts, lib/costs/services.ts) NAMES the
  // service and its key as data (Set / Missing, the billing page) — it sends nothing: no fetch, no mail API there
  const INVENTORY = ["src/lib/costs/appKeys.ts", "src/lib/costs/services.ts"];
  const named = all.filter((pth) => /RESEND_API_KEY|api\.resend\.com|smtp\.resend\.com|from "resend"|nodemailer/.test(readFileSync(pth, "utf8"))).map((pth) => pth.slice(ROOT.length))
    .filter((pth) => !(INVENTORY.includes(pth) && !/fetch\(|api\.resend\.com|from "@\/lib\/mail"/.test(src(pth))));
  const ml = src("src/lib/mail.ts");
  check("M the mail service is named in src/lib/mail.ts ONLY (Resend, RESEND_API_KEY, its API); never a NEXT_PUBLIC_ key; no mail package in package.json; one fetch, no SDK",
    eq(named, ["src/lib/mail.ts"]) && !all.some((pth) => /NEXT_PUBLIC_RESEND|NEXT_PUBLIC_MAIL/.test(readFileSync(pth, "utf8"))) && !/"resend"|"nodemailer"/.test(src("package.json")) &&
      /process\.env\.RESEND_API_KEY/.test(ml) && /"https:\/\/api\.resend\.com\/emails"/.test(ml) && /AbortSignal\.timeout\(TIMEOUT_MS\)/.test(ml) && /const TIMEOUT_MS = 10_000;/.test(ml), named);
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

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("N Settings — the keys, the connectors, the team (ST1, 2026-11-05)");
{
  // Daniel: "i should not be able as a member add keys to team" + "there should be like costs and setting please and settings is
  // where everything else thats not costs its, like keys, conenctors, team"
  type Comp = (p: Any) => ReactElement | null;
  const UT = await import("@/lib/useTeam");
  const TeamProvider = pick<Comp>(UT, "TeamProvider");
  const KM = await import("@/components/shell/KeyMeta");
  const KeyMetaProvider = pick<Comp>(KM, "KeyMetaProvider");
  // SR1 REPIN (2026-12-15): the Keys box became Settings › API keys (KeysSection.tsx) — per provider a table; the active key
  // wears "In use" (both roles); an owner gets Add key / Use this key / rename / remove, a manager none of them + one line
  const KSm = (await import("@/components/settings/KeysSection")) as Any;
  const KeysSection = pick<Comp>(KSm, "KeysSection");
  const PKm = (await import("@/components/ui/ProviderKeyPanel")) as Any;
  const Panel = (PKm.default?.default ?? PKm.default) as Comp;
  const TEAM = "55555555-5555-4555-8555-555555555555";
  const seedOf = (role: "owner" | "manager"): Any => ({
    mode: true, role, account: { id: TEAM, name: "Ascensus Lab" }, actor: { id: MEMBER, name: "Mia K." },
    people: [{ id: MEMBER, name: "Mia K." }], workspaces: { personal: { id: MEMBER, name: "Mia K." }, teams: [{ id: TEAM, name: "Ascensus Lab", role }], current: TEAM },
  });
  const key = (id: string, name: string, last4: string, active: boolean, extra?: Any): Any => ({ id, name, last4, active, createdAt: "2026-11-01T00:00:00Z", ...(extra ? { extra } : {}) });
  const stateOf = (keys: Any[]): Any => {
    const a = keys.find((k) => k.active) ?? null;
    return { active: a ? { id: a.id, name: a.name, last4: a.last4 } : null, keys, deleted: [], set: !!a, last4: a?.last4 ?? null };
  };
  const states: Any = {
    atlas: stateOf([key("a1", "Main", "f3a1", true), key("a2", "Spare", "9b2c", false)]),
    openrouter: stateOf([key("o1", "LLM", "7d4e", true)]),
    runpod: stateOf([]),
  };
  const box = (role: "owner" | "manager") => renderToStaticMarkup(h(TeamProvider, { team: seedOf(role) }, h(KeyMetaProvider, { initial: states }, h(KeysSection, {}))));
  const mem = box("manager");
  const own = box("owner");
  const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;
  check("N API keys for a MANAGER seat: the keys listed as the owner sees them (name, ····last4, \"In use\" on the active one) — NO Add key, NO Use this key, NO rename, NO remove; the one line \"Only owners change keys.\" under the head",
    count(mem, /data-key-row="/g) === 3 && /data-key-name="true" title="Main">Main</.test(mem) && /data-key-last4="true">····f3a1</.test(mem) && /data-key-active="true"/.test(mem) &&
      count(mem, /data-key-in-use="true">In use</g) === 2 && !/data-key-add/.test(mem) && !/data-key-activate/.test(mem) && !/data-key-rename/.test(mem) && !/data-key-delete/.test(mem) &&
      /<h1 class="sx-title">API keys<\/h1>[\s\S]*?<div class="sx-body"><p class="sx-note" data-keys-owner-only="true">Only owners change keys\.<\/p>/.test(mem) && /data-keys-read-only="true"/.test(mem), mem.slice(0, 900));
  check("N the manager keeps \"check again\" on every Atlas / OpenRouter key (reading is everyone's; RunPod has no balance read); an empty provider says \"No key yet.\" (not told to add one)",
    count(mem, /data-key-balance-refresh="true"/g) === 3 && /aria-label="Check Main again"/.test(mem) && /<div class="se-tr se-empty" role="row" data-key-empty="true">No key yet\.<\/div>/.test(mem) &&
      /data-key-empty="true">No key yet — the face swap needs one\.<\/div>/.test(own));
  check("N API keys for an OWNER seat in the team: Add key per provider, Use this key on the one not in use, rename + remove (full-word labels) on every key; no owner-only line",
    count(own, /data-key-add="true"/g) === 3 && count(own, /data-key-activate="true"/g) === 1 && /aria-label="Use this key \(Spare\)"[^>]*data-key-activate="true">Use this key</.test(own) &&
      count(own, /data-key-rename="true"/g) === 3 && count(own, /data-key-delete="true"/g) === 3 && /aria-label="Rename Main"/.test(own) && /aria-label="Remove Main"/.test(own) &&
      !/data-keys-owner-only/.test(own) && !/data-keys-read-only/.test(own));
  check("N the tables: a group per provider (its name + the count), the columns Name · Key · Balance (RunPod: Endpoint); a figure not read yet reads \"—\"",
    /<h2 class="sx-gtitle">Atlas Cloud<\/h2><span class="sx-count">2<\/span>/.test(own) && /<h2 class="sx-gtitle">OpenRouter<\/h2><span class="sx-count">1<\/span>/.test(own) &&
      /<h2 class="sx-gtitle">RunPod<\/h2><span class="sx-count">0<\/span>/.test(own) && count(own, /role="columnheader">Balance</g) === 2 && count(own, /role="columnheader">Endpoint</g) === 1 &&
      count(own, /data-key-balance="loading"/g) === 3 && !/type="password"/.test(own));
  const ks = src("src/components/settings/KeysSection.tsx");
  check("N the inline add row: Name (\"API key N\") · the key as a PASSWORD field · RunPod's endpoint id per worker · Save key / Cancel; POST /api/account/keys, made active only when the provider has none; the field emptied after",
    /type="password"/.test(ks) && /const \[name, setName\] = useState\(\(\) => defaultName\(meta\)\);/.test(ks) && /RUNPOD_WORKERS\.map\(\(wk\) =>/.test(ks) &&
      /body: JSON\.stringify\(\{ provider, key: val\.trim\(\), name: name\.trim\(\), activate: !meta\.active, \.\.\.\(p\.needsEndpoint \? \{ extra: \{ endpoints: eps \} \} : \{\}\) \}\)/.test(ks) &&
      /setVal\(""\);\n      onDone\(\);/.test(ks) && /\{adding && !readOnly && <AddKeyRow /.test(ks) && !/openProviderKeyDialog/.test(ks));
  check("N remove is confirmed in red (danger) and keeps today's words; rename / switch / remove go through PATCH / DELETE /api/account/keys and take every provider's answer",
    /confirmLabel: "Remove key",\n      danger: true,/.test(ks) && /keep saying '\$\{k\.name\} ····\$\{k\.last4\} \(deleted\)'/.test(ks) && /send\("PATCH", \{ id: k\.id, active: true \}, "switch keys"\)/.test(ks) &&
      /send\("DELETE", \{ id: k\.id \}, "remove the key"\)/.test(ks) && /const next = readProviderKeyStates\(answer\);\n      if \(next\) setStates\(next\);/.test(ks));
  // the key dialog's panel (KeyMeta opens it from a 428, "+ Add key", the run sheet, the Studio, the Playground, the menu's key row)
  const panel = (role: "owner" | "manager", provider: string, adding = false) =>
    renderToStaticMarkup(h(TeamProvider, { team: seedOf(role) }, h(Panel, { provider, meta: states[provider], onChange: () => {}, adding })));
  const pmA = panel("manager", "atlas", true);
  const pmR = panel("manager", "runpod");
  check("N the key dialog for a MEMBER: the active key's line + the one line in place of the add form (even opened on it); no Add a key, no field, no Save; the way to Settings › Keys",
    /data-atlas-key-active="a1"/.test(pmA) && /Main ····f3a1/.test(pmA) && /data-keys-owner-only="true"[^>]*>Only the owner manages the account&#x27;s keys\.</.test(pmA) &&
      !/data-atlas-key-value|data-atlas-key-save|data-atlas-key-add|data-atlas-key-name|type="password"/.test(pmA) && /href="\/settings#keys"[^>]*>See the keys in Settings</.test(pmA) &&
      /No key on this account yet\./.test(pmR) && !/data-key-endpoint|type="password"/.test(pmR) && /data-keys-owner-only/.test(pmR), { pmA: pmA.slice(0, 600), pmR: pmR.slice(0, 400) });
  const poA = panel("owner", "atlas");
  const poR = panel("owner", "runpod");
  check("N the key dialog for an OWNER: the active key + Add a key + \"Switch or manage (2 keys) in Settings\" → /settings#keys; no key → the add form (RunPod's endpoint field); no owner-only line",
    /data-atlas-key-add="true"/.test(poA) && /href="\/settings#keys"[^>]*>Switch or manage \(2 keys\) in Settings</.test(poA) && !/data-keys-owner-only/.test(poA) &&
      /data-atlas-key-value="true"/.test(poR) && /data-key-endpoint="qwen21-bfs"/.test(poR) && !/data-keys-owner-only/.test(poR) && !/\/credits/.test(poA + poR), { poA: poA.slice(0, 700) });
  // SR1 REPIN (2026-12-15 — the Settings frame): the page's boxes in one column became a sidebar + the section the hash names
  const SPm = await import("@/components/settings/SettingsPage");
  const sectionsFor = pick<(seat: Any) => string[]>(SPm, "sectionsFor");
  const sectionOf = pick<(hash: string, seat: Any) => string | null>(SPm, "sectionOf");
  const ownerTeam = { role: "owner", mode: true };
  const ownerSolo = { role: "owner", mode: false };
  const manager = { role: "manager", mode: true };
  // SR4 REPIN (2026-12-15 — Settings › Costs): + Costs, an owner's section, last (a manager keeps the row → /credits)
  check("N the frame's rows per seat: an owner in a team Account · API keys · Connections · Team · Activity · Costs; a personal account's owner no Team; a manager Account · API keys · Connections",
    eq(sectionsFor(ownerTeam), ["account", "keys", "connect", "members", "activity", "costs"]) && eq(sectionsFor(ownerSolo), ["account", "keys", "connect", "activity", "costs"]) &&
      eq(sectionsFor(manager), ["account", "keys", "connect"]) && eq(sectionsFor({ role: "manager", mode: false }), ["account", "keys", "connect"]));
  const hashes = ["", "#", "#account", "#keys", "#connect", "#hub", "#members", "#team", "#activity", "#Connect", "#day"];
  check("N the hash opens the section: none → none (the desktop shows Account, the phone the list); #keys; #connect and #hub → Connections; #members and #team → Team; unknown → Account",
    eq(hashes.map((x) => sectionOf(x, ownerTeam)), [null, null, "account", "keys", "connect", "connect", "members", "members", "activity", "connect", "account"]), hashes.map((x) => sectionOf(x, ownerTeam)));
  check("N a hash the seat may not open lands on Account: a manager's #members / #team / #activity; a personal account's #members",
    eq(["#members", "#team", "#activity", "#keys"].map((x) => sectionOf(x, manager)), ["account", "account", "account", "keys"]) && sectionOf("#members", ownerSolo) === "account" && sectionOf("#activity", ownerSolo) === "activity");
  const sp = src("src/components/settings/SettingsPage.tsx");
  check("N SettingsPage mounts the sections (Account the default), the sidebar's rows link /settings#<hash> (Costs → /credits), the root carries data-settings; a hash change switches in place (hashchange · popstate · a router navigation)",
    /if \(id === "keys"\) return <KeysSection \/>;/.test(sp) && /if \(id === "connect"\) return <ConnectionsSection \/>;/.test(sp) && /if \(id === "members"\) return <TeamSection meId=\{meId\} \/>;/.test(sp) &&
      /if \(id === "activity"\) return <ActivitySection \/>;/.test(sp) && /return <AccountSection \/>;\n\}/.test(sp) && /<Section id=\{current\} meId=\{team\.actor\.id\} \/>/.test(sp) &&
      /const current: SectionId \| null = hash === null \? null : \(named \?\? \(phone \? null : "account"\)\);/.test(sp) && /<Link href="\/credits" className="se-row" data-settings-row="costs">/.test(sp) &&
      /<div className=\{`se-page\$\{phone \? " phone" : ""\}`\} data-settings data-phone=\{phone \? "" : undefined\}>/.test(sp) &&
      /window\.addEventListener\("hashchange", cb\);\n  window\.addEventListener\("popstate", cb\);/.test(sp) && /const search = useSearchParams\(\);\n  useEffect\(\(\) => \{\n    hashSubs\.forEach\(\(f\) => f\(\)\);\n  \}, \[search\]\);/.test(sp) &&
      pick<Any>(SPm, "SETTINGS_COPY").title === "Settings");
  const Frame = pick<Comp>(SPm, "default");
  const frame = (seed: Any) => renderToStaticMarkup(h(TeamProvider, { team: seed }, h(Frame, {})));
  const rowsOf = (html: string) => [...html.matchAll(/data-settings-row="(\w+)"/g)].map((m) => m[1]);
  const fo = frame({ ...seedOf("owner"), people: [{ id: OWNER, name: "Daniel" }, { id: MEMBER, name: "Mia K." }, { id: ELSE, name: "Ella" }] });
  const fm = frame(seedOf("manager"));
  check("N the sidebar (before the hash is known no section is mounted): \"Settings\" + the seat's rows + Costs; Team carries the account's people count",
    eq(rowsOf(fo), ["account", "keys", "connect", "members", "activity", "costs"]) && eq(rowsOf(fm), ["account", "keys", "connect", "costs"]) &&
      /<div class="se-sidetitle">Settings<\/div>/.test(fo) && /data-settings-row="members" href="\/settings#members"><svg[^]*?<span class="se-label">Team<\/span><span class="se-count">3<\/span>/.test(fo) &&
      /href="\/settings#keys"/.test(fo) && /href="\/settings#connect"/.test(fo) && /href="\/settings#members"/.test(fo) && !/data-settings-section/.test(fo), rowsOf(fm));
  const page = src("src/app/(app)/settings/page.tsx");
  const costsSrc = src("src/components/costs/CostsNext.tsx").replace(/^\s*\/\/.*$/gm, "");
  check("N the route /settings mounts SettingsPage with costs.css + settings.css; Costs keeps the spend — none of the four boxes, data-costs on both roots",
    /import SettingsPage from "@\/components\/settings\/SettingsPage";/.test(page) && /import "@\/components\/costs\/costs\.css";/.test(page) && /import "@\/components\/settings\/settings\.css";/.test(page) &&
      !/KeysBox|ConnectBox|HubConnectBox|useHubBox|MembersBox/.test(costsSrc) && /<div className="co-page" data-costs>/.test(costsSrc) && /<div className="cp-page" data-costs data-phone>/.test(costsSrc));
  const CM = await import("@/components/costs/costsModel");
  const redirect = pick<(search: string, hash: string) => string | null>(CM, "settingsRedirectOf");
  check("N an old Costs anchor lands on Settings (the query and the anchor kept — a Trend Hub sign-in sealed before the deploy too); Costs itself stays",
    eq([redirect("", "#keys"), redirect("", "#connect"), redirect("?hub=connected", "#hub"), redirect("", "#members"), redirect("", ""), redirect("?status=success", ""), redirect("", "#day")],
      ["/settings#keys", "/settings#connect", "/settings?hub=connected#hub", "/settings#members", null, null, null]) &&
      /const to = settingsRedirectOf\(window\.location\.search, window\.location\.hash\);\n    if \(to\) router\.replace\(to\);/.test(src("src/components/costs/CostsNext.tsx")));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("O your account — the username (LG1 §6, 2026-11-05)");
{
  const PR = await import("@/app/api/account/profile/route");
  const AP = await import("@/lib/accountProfile");
  const { CLIENT_EMAIL_DOMAIN: D } = await import("@/lib/auth");
  const { NextRequest } = await import("next/server");
  const TEAM = "55555555-5555-4555-8555-555555555555";
  const SHADOW = "66666666-6666-4666-8666-666666666666";
  const C = AP.ACCOUNT_COPY;
  const baseProfiles = (): Obj[] => [
    { id: OWNER, is_active: true, username: "daniel", account_id: TEAM },
    { id: MEMBER, is_active: true, username: "mia", account_id: TEAM },
    { id: TEAM, is_active: true, username: null, account_id: TEAM },
    { id: OTHER, is_active: true, username: "zoe", account_id: OTHER },
    { id: ELSE, is_active: true, username: "ella.x", account_id: ELSE },
  ];
  const USERS = [
    { id: MEMBER, email: "mia@gmail.example" }, { id: OWNER, email: "daniel@gmail.example" }, { id: OTHER, email: "zoe@gmail.example" },
    { id: ELSE, email: `ella@${D}` }, { id: SHADOW, email: `admin@${D}` },
  ];
  /** the fake world: memDb + the auth admin's listing (+ an update failure) */
  const world = (sub: string | null, opts: { updateError?: { code?: string; message: string } } = {}) => {
    const m = memDb({
      profiles: baseProfiles(),
      account_members: [
        { account_id: TEAM, member_user_id: OWNER, role: "owner", display_name: "Daniel", removed_at: null },
        { account_id: TEAM, member_user_id: MEMBER, role: "manager", display_name: "Mia K.", removed_at: null },
      ],
    });
    let listed = 0;
    const db = m.db as Any;
    const admin = {
      from: (t: string) => {
        const api = db.from(t);
        if (opts.updateError) {
          const realUpdate = api.update;
          api.update = (p: unknown) => (realUpdate(p), { eq: async () => ({ data: null, error: opts.updateError }) });
        }
        return api;
      },
      rpc: db.rpc,
      auth: { admin: { listUsers: async () => (listed++, { data: { users: USERS }, error: null }) } },
    } as unknown as SupabaseClient;
    AR.setSessionDeps({ claims: async () => (sub ? { sub, email: USERS.find((u) => u.id === sub)?.email ?? null } : null), admin: () => admin });
    return { log: m.log, listed: () => listed };
  };
  const writes = (log: Q[]) => log.filter((q) => q.op !== "select");
  let bodyRead = false;
  const patch = (body: unknown) => {
    const rq = new NextRequest("http://localhost/api/account/profile", { method: "PATCH", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "content-type": "application/json" } });
    const real = rq.json.bind(rq);
    rq.json = async () => ((bodyRead = true), real());
    return PR.PATCH(rq);
  };
  const res = async (r: Response) => ({ status: r.status, body: await r.json() });

  world(null);
  const g0 = (await PR.GET()).status;
  const p0 = (await patch({ username: "zed" })).status;
  check("O GET / PATCH /api/account/profile without a session → 401 each; PATCH never reads the body", g0 === 401 && p0 === 401 && !bodyRead, { g0, p0, bodyRead });

  let w = world(MEMBER);
  const gm = await res(await PR.GET());
  // SR1 REPIN: the answer carries `cap` (null — this seat has no cap)
  check("O GET as a MEMBER seat (acting for the team) → the PERSON's own login email + username, never the team's",
    gm.status === 200 && eq(gm.body, { email: "mia@gmail.example", username: "mia", cap: null }) &&
      w.log.some((q) => q.table === "profiles" && q.cols === "username" && eq(q.filters, [["eq", "id", MEMBER]])), gm);
  {
    // SR1: a manager seat WITH a cap → { usd, spentUsd } (memberCap.capToday: the seat's daily_cap_usd + memberSpendToday);
    // an owner seat → null, the cap never read
    const MC = await import("@/lib/memberCap");
    const fake = (cap: number | null, spent: number) => ({ capOf: async () => cap, spentToday: async () => spent });
    const capped = await MC.capToday({} as SupabaseClient, { id: TEAM, actorId: MEMBER, role: "manager" }, fake(25, 8.2));
    const none = await MC.capToday({} as SupabaseClient, { id: TEAM, actorId: MEMBER, role: "manager" }, fake(null, 3));
    let asked = 0;
    const owner = await MC.capToday({} as SupabaseClient, { id: TEAM, actorId: OWNER, role: "owner" }, { capOf: async () => (asked++, 5), spentToday: async () => (asked++, 1) });
    const self = await MC.capToday({} as SupabaseClient, { id: TEAM, actorId: TEAM, role: "manager" }, { capOf: async () => (asked++, 5), spentToday: async () => (asked++, 1) });
    check("O capToday: a manager seat's { usd, spentUsd }; a seat with no cap → null; an owner seat / the account itself → null, nothing read",
      eq(capped, { usd: 25, spentUsd: 8.2 }) && none === null && owner === null && self === null && asked === 0, { capped, none, owner, self, asked });
    w = world(OWNER);
    const go = await res(await PR.GET());
    check("O GET as an OWNER seat → cap null, no account_members cap read for it",
      go.status === 200 && go.body.cap === null && !w.log.some((q) => q.table === "account_members" && /daily_cap_usd/.test(String(q.cols))), { go, log: w.log.map((q) => `${q.table}:${q.cols}`) });
  }

  w = world(MEMBER);
  const bads = [await res(await patch({})), await res(await patch({ username: "" })), await res(await patch({ username: 5 })), await res(await patch("not json")),
    await res(await patch({ username: "A b" })), await res(await patch({ username: "x" })), await res(await patch({ username: "z".repeat(33) })), await res(await patch({ username: "zoë" })), await res(await patch({ username: "a@b" }))];
  check("O PATCH bad input → 400 in words (empty / not a string / no body → \"Enter a username.\"; not the rule's shape → the rule's words), nothing written",
    eq(bads.map((b) => [b.status, b.body.error]), [
      [400, C.needUsername], [400, C.needUsername], [400, C.needUsername], [400, C.needUsername],
      [400, C.badUsername], [400, C.badUsername], [400, C.badUsername], [400, C.badUsername], [400, C.badUsername],
    ]) && writes(w.log).length === 0 && C.badUsername === "A username is 2–32 lower-case letters, digits, dots, dashes or underscores.", bads);

  w = world(MEMBER);
  const okM = await res(await patch({ username: "  Mia.K " }));
  const upd = writes(w.log);
  check("O PATCH as a MEMBER seat: trimmed + lower-cased → 200 { username: \"mia.k\" }; ONE update of the PERSON's row (profiles.id = the actor — never the team's id)",
    okM.status === 200 && eq(okM.body, { username: "mia.k" }) && upd.length === 1 && upd[0].table === "profiles" && upd[0].op === "update" &&
      eq(upd[0].payload, { username: "mia.k" }) && eq(upd[0].filters, [["eq", "id", MEMBER]]), { okM, upd });
  check("O the identity is forgotten after the change (forgetSession — the menu's name is the username): the next request reads the profile again",
    await (async () => {
      const n = w.log.length;
      await AR.requireActiveUser();
      return w.log.length > n && w.log[n].table === "profiles";
    })());

  w = world(MEMBER);
  const taken = await res(await patch({ username: "Zoe" }));
  check("O another profile holds it → 409 \"That username is taken — pick another.\", nothing written", taken.status === 409 && taken.body.error === "That username is taken — pick another." && writes(w.log).length === 0, taken);

  w = world(MEMBER);
  const shadow = await res(await patch({ username: "admin" }));
  check(`O another LOGIN is <name>@<client domain> (admin@${D} — a synthetic login, no profile holds "admin") → 409 the same words, nothing written; the logins were read`,
    shadow.status === 409 && shadow.body.error === C.taken && writes(w.log).length === 0 && w.listed() === 1, shadow);

  w = world(ELSE);
  const own = await res(await patch({ username: "ella" }));
  check(`O one's OWN login's local part (ella@${D} is the person's own address) is theirs to take → 200`, own.status === 200 && eq(own.body, { username: "ella" }) && writes(w.log).length === 1, own);

  w = world(MEMBER);
  const same = await res(await patch({ username: "MIA" }));
  check("O the same as now → 200 { username }, nothing written, the logins not read", same.status === 200 && eq(same.body, { username: "mia" }) && writes(w.log).length === 0 && w.listed() === 0, same);

  w = world(MEMBER, { updateError: { code: "23505", message: "duplicate key value violates unique constraint" } });
  const race = await res(await patch({ username: "mia2" }));
  w = world(MEMBER, { updateError: { code: "XX000", message: "boom" } });
  const boom = await res(await patch({ username: "mia3" }));
  check("O a race on the unique index (23505) → 409 the same words; any other write failure → 500 in its words", race.status === 409 && race.body.error === C.taken && boom.status === 500 && /boom/.test(boom.body.error), { race, boom });
  AR.setSessionDeps(null);

  const ps = src("src/app/api/account/profile/route.ts");
  const methods = Object.entries(PR).filter(([, v]) => typeof v === "function").map(([k]) => k).sort();
  check("O the route: GET + PATCH, each opened with requireActiveUser (PATCH before the body is read); the PERSON (user.actorId) everywhere, never user.id; forgetSession after the write",
    eq(methods, ["GET", "PATCH"]) && /export async function GET\(\) \{\n  const \{ user, refusal \} = await requireActiveUser\(\);\n  if \(!user\) return refusal;/.test(ps) &&
      /export async function PATCH\(req: NextRequest\) \{\n  const \{ user, refusal \} = await requireActiveUser\(\);\n  if \(!user\) return refusal;/.test(ps) && ps.indexOf("requireActiveUser()", ps.indexOf("PATCH")) < ps.indexOf("req.json()") &&
      /ownUsername\(sessionAdmin\(\), user\.actorId\)/.test(ps) && /changeUsername\(sessionAdmin\(\), user\.actorId, read\.ok\)/.test(ps) && /forgetSession\(user\.actorId\);/.test(ps) && !/\buser\.id\b/.test(ps.replace(/^\s*\/\/.*$/gm, "")), methods);
  const ll = src("src/lib/loginLookup.ts");
  check("O the store: unique across profiles, then the shadow check through the auth admin (teamStore.authUserByEmail on <name>@<client domain>), then ONE update by the person's id; 23505 → the 409",
    /authUserByEmail\(admin, `\$\{username\}@\$\{clientDomain\.toLowerCase\(\)\}`\)/.test(ll) && /if \(shadow && shadow !== me\) throw new UsernameRefusal\(ACCOUNT_COPY\.taken\);/.test(ll) &&
      /\.update\(\{ username \}\)\.eq\("id", personId\)/.test(ll) && /error\.code === "23505"\) throw new UsernameRefusal/.test(ll) && /^export async function authUserByEmail\(/m.test(src("src/lib/teamStore.ts")));

  // the words + the rule
  const wordsGot = [
    AP.usernameOf(" Andrei "), AP.usernameOf("rhein.k-2_x"), AP.usernameOf(""), AP.usernameOf(null), AP.usernameOf("a"), AP.usernameOf("a".repeat(32)), AP.usernameOf("a".repeat(33)), AP.readUsernameInput([]),
    C.title, C.email, C.username, C.save, C.saved, C.taken, C.password, C.changePassword, C.resetSent, C.team, C.cap, C.capOf("$25.00"), C.capNote, C.signOut,
  ].map((x) => JSON.stringify(x));
  const wordsWant = [
    { ok: "andrei" }, { ok: "rhein.k-2_x" }, { error: C.needUsername }, { error: C.needUsername }, { error: C.badUsername }, { ok: "a".repeat(32) }, { error: C.badUsername }, { error: C.needUsername },
    // SR1 REPIN: the title is the section's ("Account"); the rule's line under the field went (say less — a refusal carries the
    // rule's words); the Password / Team / Daily cap rows and Sign out came; the anchor is the frame's (SETTINGS_SECTIONS)
    "Account", "Email", "Username", "Save", "Username saved", "That username is taken — pick another.", "Password", "Change password", "Check your email", "Team", "Daily cap",
    "of $25.00 used today", "Set by the owners. Resets at midnight UTC.", "Sign out",
  ].map((x) => JSON.stringify(x));
  check("O usernameOf: trimmed + lower-cased to the rule (team.ts MEMBER_USERNAME_RE); the words", eq(wordsGot, wordsWant), wordsGot);

  // the section, pure on its state (SR1 REPIN: AccountBoxView → AccountView — the label / value rows)
  type Comp = (p: Any) => ReactElement | null;
  const ASm = (await import("@/components/settings/AccountSection")) as Any;
  const View = pick<Comp>(ASm, "AccountView");
  const capBarOf = pick<(c: Any) => Any>(ASm, "capBarOf");
  const st = (over: Obj = {}): Any => ({ data: { email: "mia@gmail.example", username: "mia", cap: null }, error: null, value: "mia", busy: false, formError: null, resetting: false,
    setValue: () => {}, save: () => {}, resetPassword: () => {}, signOut: () => {}, ...over });
  const html = (over: Obj = {}, team: string | null = null) => renderToStaticMarkup(h(View, { s: st(over), team }));
  const idle = html();
  const txt = (x: string) => x.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replace(/&#x27;/g, "'");
  const input = idle.match(/<input [^>]*>/)?.[0] ?? "";
  check("O Account: Email (read only — text, no input) · Username (the field, prefilled) + Save (quiet, off while unchanged) · Password (Change password) — then Sign out; no Team row in a personal account, no Display name, no password field",
    txt(idle) === "|Email|mia@gmail.example|Username|Save|Password|Change password|Sign out|" && (idle.match(/<input/g) ?? []).length === 1 &&
      [/class="se-input"/, /type="text"/, /name="username"/, /value="mia"/, /maxLength="32"/, /autoComplete="off"/, /spellCheck="false"/, /aria-label="Username"/, /data-account-username="true"/].every((re) => re.test(input)) &&
      /<span class="se-mute" data-account-email="true">mia@gmail\.example<\/span>/.test(idle) && /<button type="submit" class="se-btn" disabled="" data-account-save="true">Save<\/button>/.test(idle) &&
      /<button type="button" class="se-btn" data-account-password="true">Change password<\/button>/.test(idle) && /data-account-sign-out="true">Sign out<\/button>/.test(idle) &&
      !/display|type="password"/i.test(idle) && !/data-account-team|data-account-cap/.test(idle), idle);
  const changed = html({ value: "Mia.K" });
  const refused = html({ value: "zoe", formError: C.taken });
  const busy = html({ value: "mia.k", busy: true });
  const empty = html({ data: { email: "nina@gmail.example", username: null, cap: null }, value: "" });
  check("O Account: Save on once the field differs (case folded); a refusal in --m-red under the field (role alert, aria-invalid); busy → the field readOnly, Save off; no username yet → an empty field",
    /<button type="submit" class="se-btn" data-account-save="true">Save<\/button>/.test(changed) &&
      /<span class="se-bad se-under" role="alert" data-account-form-error="true">That username is taken — pick another\.<\/span>/.test(refused) && /aria-invalid="true"/.test(refused) &&
      /readOnly=""/.test(busy) && /disabled="" data-account-save/.test(busy) && /name="username"/.test(empty) && /value=""/.test(empty) && /disabled="" data-account-save/.test(empty) &&
      /<button type="submit" class="se-btn" disabled="" data-account-save="true">/.test(html({ value: " MIA " })), { changed: changed.slice(0, 300) });
  const reading = [/data-account-loading="true">Loading…</.test(html({ data: null })), /<form/.test(html({ data: null })), /data-account-error="true">not signed in</.test(html({ data: null, error: "not signed in" }))];
  check("O Account while reading / on a failed read: \"Loading…\" / the words, no rows", eq(reading, [true, false, true]), reading);
  const teamRow = html({}, "Ascensus Lab · Manager");
  const capped = html({ data: { email: "mia@gmail.example", username: "mia", cap: { usd: 25, spentUsd: 8.2 } } }, "Ascensus Lab · Manager");
  check("O Account in a team: the Team row \"Ascensus Lab · Manager\"; a manager with a cap: \"$8.20 of $25.00 used today\", the 2 px bar (33 %, green), \"Set by the owners. Resets at midnight UTC.\"; reset busy → the button off",
    /data-account-team="true">Ascensus Lab · Manager</.test(teamRow) && !/data-account-cap/.test(teamRow) && txt(capped).includes("|Daily cap|$8.20| |of $25.00 used today|Set by the owners. Resets at midnight UTC.|") &&
      /<i class="green" style="width:33%"><\/i>/.test(capped) && /disabled="" data-account-password="true"/.test(html({ resetting: true })) &&
      /disabled="" data-account-password="true"/.test(html({ data: { email: null, username: "mia", cap: null } })), txt(capped));
  check("O the cap's bar: green under 70 %, amber from 70 %, red at the cap (and past it — the bar full); a $0 cap is used up",
    eq([capBarOf({ usd: 25, spentUsd: 8.2 }), capBarOf({ usd: 25, spentUsd: 17.5 }), capBarOf({ usd: 25, spentUsd: 25 }), capBarOf({ usd: 25, spentUsd: 40 }), capBarOf({ usd: 0, spentUsd: 0 })],
      [{ pct: 33, tone: "green" }, { pct: 70, tone: "amber" }, { pct: 100, tone: "red" }, { pct: 100, tone: "red" }, { pct: 100, tone: "red" }]));
  const ab = src("src/components/settings/AccountSection.tsx");
  check("O Account's save: PATCH /api/account/profile { username } → the toast \"Username saved\" + router.refresh() (the account menu's name); the section carries data-settings-account",
    /apiCall<UsernameAnswer>\("PATCH", "\/api\/account\/profile", \{ username: read\.ok \}, "account"\)/.test(ab) && /toast\(\{ kind: "ok", title: ACCOUNT_COPY\.saved \}\);\n          \/\/[^\n]*\n          router\.refresh\(\);/.test(ab) &&
      /apiCall<ProfileAnswer>\("GET", "\/api\/account\/profile", undefined, "account"\)/.test(ab) && /<section className="se-sec" aria-label=\{ACCOUNT_COPY\.title\} data-settings-account>/.test(ab));
  check("O Change password: POST /api/auth/forgot { login: <the person's own email> } (the sign-in page's machinery) → the toast \"Check your email\"; Sign out = the account menu's (useSignOut); the Team row from the seed in team mode only",
    /apiCall<\{ ok: true \}>\("POST", "\/api\/auth\/forgot", \{ login: email \}, "password reset"\);\n          toast\(\{ kind: "ok", title: ACCOUNT_COPY\.resetSent \}\);/.test(ab) &&
      /const signOut = useSignOut\(\);/.test(ab) && /import \{ useSignOut \} from "@\/components\/shell\/AccountMenu";/.test(ab) &&
      /const team = seed\.mode \? `\$\{seed\.account\.name\} · \$\{roleWord\(seed\.role\)\}` : null;/.test(ab));
  const sp = src("src/components/settings/SettingsPage.tsx");
  const SP = await import("@/components/settings/SettingsPage");
  const S = pick<Any[]>(SP, "SETTINGS_SECTIONS");
  const sectionsFor = pick<(seat: Any) => string[]>(SP, "sectionsFor");
  check("O SettingsPage: Account FIRST (#account) and the default with no hash on the desktop, for every seat — no team / role gate on it",
    S[0].id === "account" && eq(S[0].hashes, ["account"]) && !S[0].owner && !S[0].team && [{ role: "owner", mode: true }, { role: "owner", mode: false }, { role: "manager", mode: true }].every((x) => sectionsFor(x)[0] === "account") &&
      /named \?\? \(phone \? null : "account"\)/.test(sp) && /return <AccountSection \/>;\n\}/.test(sp));
  const rt = src("src/app/api/account/profile/route.ts");
  check("O the route's cap: capToday on the session's user (the account + the person + the role — no user.id in the route), a failed read → cap null (the rest still answers)",
    /capToday\(sessionAdmin\(\), user\)\.catch\(/.test(rt) && /return null;\n      \}\),\n    \]\);\n    const out: ProfileAnswer = \{ email: user\.email, username, cap \};/.test(rt));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("P the own-file rule's owner-id set (OF1, 2026-11-05 — src/lib/storageOwners.ts)");
{
  const SO = await import("@/lib/storageOwners");
  const TEAM = "55555555-5555-4555-8555-555555555555";
  const ADMIN = "66666666-6666-4666-8666-666666666666";
  const DAN = "77777777-7777-4777-8777-777777777777";
  check("P ownerIdsFromRows: the account first, then the rows' owner ids lower-cased, each once (the account's own row not doubled); non-UUID junk dropped",
    eq(SO.ownerIdsFromRows(TEAM, [{ owner_id: ADMIN.toUpperCase() }, { owner_id: DAN }, { owner_id: ADMIN }, { owner_id: TEAM }, { owner_id: "x" }, { owner_id: 5 }, {}]), [TEAM, ADMIN, DAN]));
  check("P ownerIdsFromRows: never empty — no rows / null → [the account]; an upper-case account lower-cased",
    eq(SO.ownerIdsFromRows(TEAM, []), [TEAM]) && eq(SO.ownerIdsFromRows(TEAM, null), [TEAM]) && eq(SO.ownerIdsFromRows(TEAM.toUpperCase(), undefined), [TEAM]));
  const allow = (): Tables => ({
    account_file_owners: [
      { account_id: TEAM, owner_id: ADMIN, note: "08/09" },
      { account_id: TEAM, owner_id: DAN, note: "04 → 08/09" },
      { account_id: OTHER, owner_id: ELSE, note: "another account's move" },
    ],
  });
  let m = memDb(allow());
  const ids = await SO.ownerIdsOf(m.db, TEAM);
  check("P ownerIdsOf: ONE read of account_file_owners (select owner_id, eq account_id = the account, no .limit) → [the account, its rows' owner ids]; another account's rows not in it",
    eq(ids, [TEAM, ADMIN, DAN]) && m.log.length === 1 && m.log[0].table === "account_file_owners" && m.log[0].cols === "owner_id" &&
      eq(m.log[0].filters, [["eq", "account_id", TEAM]]) && m.log[0].limit === undefined, { ids, log: m.log });
  for (const code of ["42P01", "PGRST205"]) {
    m = memDb(allow(), { fail: (q) => (q.table === "account_file_owners" ? { code, message: "relation \"public.account_file_owners\" does not exist" } : null) });
    const got = await SO.ownerIdsOf(m.db, TEAM);
    check(`P ownerIdsOf: the table missing (${code} — phase-cb not applied) → [the account] (today's rule: nothing widens), no throw`, eq(got, [TEAM]), got);
  }
  const thrown = async (p: Promise<unknown>) => {
    try {
      await p;
      return null;
    } catch (e) {
      return e;
    }
  };
  const errs = console.error;
  const logged: string[] = [];
  console.error = (...a: unknown[]) => void logged.push(a.map(String).join(" "));
  const e1 = await thrown(SO.ownerIdsOf(memDb(allow(), { fail: (q) => (q.table === "account_file_owners" ? { code: "57014", message: "timeout" } : null) }).db, TEAM));
  const e2 = await thrown(SO.ownerIdsOf({ from: () => { throw new TypeError("no from"); } } as unknown as SupabaseClient, TEAM));
  console.error = errs;
  check("P ownerIdsOf: any other error (a timeout) or a sync throw → throws OwnerIdsUnread in the gates' words (fails CLOSED — never a silent narrowing); one greppable 'storageOwners:' line each",
    e1 instanceof SO.OwnerIdsUnread && e2 instanceof SO.OwnerIdsUnread && (e1 as Error).message === SO.OWNER_IDS_UNREAD &&
      SO.OWNER_IDS_UNREAD === "Could not read the account's files rule — try again." && logged.length === 2 && logged.every((l) => l.startsWith("storageOwners:")), { e1: String(e1), e2: String(e2), logged });
  m = memDb(allow());
  const odd = await SO.ownerIdsOf(m.db, "not-a-uuid");
  check("P ownerIdsOf: an account id that is not a UUID has no rows — nothing read", eq(odd, ["not-a-uuid"]) && m.log.length === 0, { odd, log: m.log });
  check("P ownerSetOf: the ctx's set when the field is there; ABSENT → [userId] (a golden's bare ctx); an EMPTY set stays empty (refuses — a wiring bug shows)",
    eq(SO.ownerSetOf({ userId: TEAM, ownerIds: [TEAM, ADMIN] }), [TEAM, ADMIN]) && eq(SO.ownerSetOf({ userId: TEAM }), [TEAM]) && eq(SO.ownerSetOf({ userId: TEAM, ownerIds: [] }), []));

  // the session gate: the ACCOUNT's set, read once with the identity
  const profiles = (): Obj[] => [
    { id: TEAM, is_active: true, username: "team", account_id: TEAM },
    { id: DAN, is_active: true, username: "daniel", account_id: TEAM },
    { id: ADMIN, is_active: true, username: "admin", account_id: TEAM },
    { id: ELSE, is_active: true, username: "solo", account_id: ELSE },
  ];
  const seats = (): Obj[] => [
    { account_id: TEAM, member_user_id: DAN, role: "owner", display_name: "Daniel", removed_at: null },
    { account_id: TEAM, member_user_id: ADMIN, role: "owner", display_name: "Admin", removed_at: null },
    // a seat that is NOT an allowlisted former owner: its id never joins the team's set
    { account_id: TEAM, member_user_id: ELSE, role: "manager", display_name: "Solo", removed_at: null },
  ];
  const as = (sub: string, tables: Tables, opts: Parameters<typeof memDb>[1] = {}) => {
    const mm = memDb(tables, opts);
    AR.setSessionDeps({ claims: async () => ({ sub, email: `${sub.slice(0, 4)}@clients.example.com` }), admin: () => mm.db });
    return mm;
  };
  as(TEAM, { profiles: profiles(), account_members: seats(), ...allow() });
  const owner = await AR.requireActiveUser();
  as(DAN, { profiles: profiles(), account_members: seats(), ...allow() });
  const seat = await AR.requireActiveUser();
  check("P requireActiveUser: user.ownerIds = the ACCOUNT's set — the team login itself and a seat acting in the team alike: [team, admin, daniel]",
    eq(owner.user?.ownerIds, [TEAM, ADMIN, DAN]) && seat.user?.id === TEAM && seat.user?.actorId === DAN && eq(seat.user?.ownerIds, [TEAM, ADMIN, DAN]), { owner: owner.user, seat: seat.user });
  m = as(ELSE, { profiles: profiles(), account_members: seats(), ...allow() });
  const solo = await AR.requireActiveUser();
  check("P a personal account's set is its own id alone — a seat on the team is never in the team's set and the team's former owners never reach a person's own (seats are not read for it)",
    eq(solo.user?.ownerIds, [ELSE]) && !owner.user?.ownerIds.includes(ELSE) && !m.log.some((q) => q.table === "account_members"), { solo: solo.user, log: m.log.map((q) => q.table) });
  const errs2 = console.error;
  console.error = () => {};
  as(TEAM, { profiles: profiles(), account_members: seats(), ...allow() }, { fail: (q) => (q.table === "account_file_owners" ? { code: "57014", message: "timeout" } : null) });
  const down = await AR.requireActiveUser();
  console.error = errs2;
  const body = down.refusal ? await down.refusal.json() : null;
  check("P the owner ids unread → 503 \"Could not read the account's files rule — try again.\" (fails closed; nothing remembered)", !down.user && down.refusal?.status === 503 && eq(body, { error: SO.OWNER_IDS_UNREAD }), { status: down.refusal?.status, body });
  as(TEAM, { profiles: profiles(), account_members: seats(), ...allow() }, { fail: (q) => (q.table === "account_file_owners" ? { code: "42P01", message: "relation does not exist" } : null) });
  const before = await AR.requireActiveUser();
  check("P the table missing (phase-cb not applied) → 200 with [the account] — the rule as it was", eq(before.user?.ownerIds, [TEAM]), before.user);
  const t = { profiles: profiles(), account_members: seats(), account_file_owners: [{ account_id: TEAM, owner_id: ADMIN }] as Obj[] };
  m = as(TEAM, t);
  const first = await AR.requireActiveUser();
  t.account_file_owners.push({ account_id: TEAM, owner_id: DAN });
  const cached = await AR.requireActiveUser();
  AR.forgetSession(TEAM);
  const fresh = await AR.requireActiveUser();
  check("P the set is remembered with the identity (ACTIVE_TTL_MS) and forgotten with it (forgetSession): a row added shows on the next read",
    eq(first.user?.ownerIds, [TEAM, ADMIN]) && eq(cached.user?.ownerIds, [TEAM, ADMIN]) && eq(fresh.user?.ownerIds, [TEAM, ADMIN, DAN]) &&
      m.log.filter((q) => q.table === "account_file_owners").length === 2, { first: first.user?.ownerIds, cached: cached.user?.ownerIds, fresh: fresh.user?.ownerIds });
  const ca = await AR.currentActor();
  check("P currentActor carries the set too (the workflow handlers' fallback)", eq(ca?.ownerIds, [TEAM, ADMIN, DAN]), ca);
  AR.setSessionDeps(null);
  const ar = src("src/lib/apiRoute.ts");
  const so = src("src/lib/storageOwners.ts");
  check("P the wiring: apiRoute reads the set through storageOwners.ownerIdsOf and answers 503 OWNER_IDS_UNREAD; storageOwners imports only a type (the worker bundles it — never teamStore)",
    // SP-W5 11 REPIN (2026-12-12): the owner's read is started by accountReadsOf (beside the profile read on an expired entry)
    /owner: settled\(startRead\(\(\) => ownerIdsOf\(adminOf\(\), account\)\)\)/.test(ar) && /ownerIds: valueOf\(await reads\.owner\)/.test(ar) && /throw new SessionRefusal\(503, OWNER_IDS_UNREAD\)/.test(ar) &&
      (so.match(/^import /gm) ?? []).length === 1 && /^import type \{ SupabaseClient \} from "@supabase\/supabase-js";$/m.test(so) && !/teamStore/.test(so.replace(/^\/\/.*$/gm, "")));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("W who did it (WD1, 2026-11-06)");
{
  const T = await import("@/lib/team");
  const DAN = "9834611f-1c9d-4374-b6cb-e2c761cec2c4";
  const GONE = "dddd0000-0000-4000-8000-000000000009"; // a removed seat: the seed names only the live people
  const PEOPLE = T.peopleNames([{ id: OWNER, name: "Adam" }, { id: DAN, name: "daniel" }]);
  check("W the words: By (an output's run) · Added by (her reference)", T.TEAM_COPY.by === "By" && T.TEAM_COPY.addedBy === "Added by");
  check("W peopleNames: the seed's people → id → name", eq(PEOPLE, { [OWNER]: "Adam", [DAN]: "daniel" }), PEOPLE);
  check("W whoRowOf: team mode → \"daniel · 5 Nov\" (the day it was done; no date → the name alone); an individual account, a person the seed does not name, nothing recorded → null",
    T.whoRowOf(true, DAN, PEOPLE, "2026-11-05T10:00:00Z") === "daniel · 5 Nov" && T.whoRowOf(true, DAN, PEOPLE, null) === "daniel" && T.whoRowOf(false, DAN, PEOPLE, "2026-11-05T10:00:00Z") === null &&
      T.whoRowOf(true, GONE, PEOPLE, "2026-11-05T10:00:00Z") === null && T.whoRowOf(true, null, PEOPLE, "2026-11-05T10:00:00Z") === null && T.whoRowOf(true, undefined, PEOPLE, null) === null);
  check("W missingColumn: 42703 / PGRST204 naming the column → true; another column, another code, no error → false",
    T.missingColumn({ code: "42703", message: "column workflow_runs.started_by does not exist" }, "started_by") &&
      T.missingColumn({ code: "PGRST204", message: "Could not find the 'started_by' column of 'generations' in the schema cache" }, "started_by") &&
      !T.missingColumn({ code: "42703", message: "column workflow_runs.item_count does not exist" }, "started_by") && !T.missingColumn({ code: "23505", message: "started_by" }, "started_by") &&
      !T.missingColumn(null, "started_by") && !T.missingColumn(undefined, "started_by"));

  // her references' lightbox — a seeded team seed
  // UI2 REPIN (2026-11-11 — opus5-changes/2026-11-11-reference-slots/BRIEF-UI2-references.md §8): the set is all of hers — her filled
  // slots in number order, then her extras — so refLightboxItems(c, names) takes no group any more (was refLightboxItems(c, "face",
  // {})); the fixture's three pictures sit in slots 01 (her face ★, added by daniel), 02 and 03 (extras under the slots' names, one
  // with added_by null, one not read). What is pinned is unchanged: the Added by row only where it is recorded, in team mode, last.
  // INT1 REPIN (2026-11-11 — opus5-changes/2026-11-11-reference-slots/BRIEF-INT1-integration.md §1): References builds its set with
  // UI3's slotLightboxItems (characters/slotLightbox.ts); refLightboxItems / withAddedBy are gone. The team rides in as its last
  // argument and the who row is the person's NAME alone — the Added row before it says when (was "Added by | daniel · 5 Nov" from
  // withAddedBy over whoRowOf with the date). What is pinned is the same: the row only where added_by is recorded (and the seed
  // names the person), in team mode only, last; an individual account has none.
  const RefsMod = await import("@/components/characters/References");
  const SlotLb = await import("@/components/characters/slotLightbox");
  const slotLightboxItems = pick<(c: Any, names: Any, handlers?: Any, team?: Any, now?: number) => Any[]>(SlotLb, "slotLightboxItems");
  const References = pick<(p: Any) => ReactElement>(RefsMod, "default");
  const asset = (id: string, over: Obj = {}) => ({ id, character_id: "c1", role: "face", url: `https://storage.realstagram.ai/characters/u/c1/refs/${id}.jpg`, name: `${id}.jpg`, width: 900, height: 1200, is_default: false, sort: 0, created_at: "2026-11-05T09:00:00Z", for_use: "any", label: null, ...over });
  const c = { id: "c1", user_id: "u", name: "Anna", gender: "woman", template_id: null, notes: "", extra: "", settings: {}, default_outfit_id: null, avatar_url: null, created_at: "2026-09-25T10:00:00Z", updated_at: "2026-11-05T10:00:00Z",
    assets: { face: [asset("f1", { is_default: true, added_by: DAN, slot: 1 })], body: [], expressions: [],
      extra: [asset("f2", { role: "extra", sort: 1, added_by: null, slot: 2, label: "Left profile" }), asset("f3", { role: "extra", sort: 2, slot: 3, label: "Right profile" })] }, default_outfit: null };
  const LB_NOW = Date.parse("2026-11-11T12:00:00Z");
  const team = slotLightboxItems(c, {}, {}, { mode: true, people: PEOPLE }, LB_NOW);
  const solo = slotLightboxItems(c, {}, {}, { mode: false, people: PEOPLE }, LB_NOW);
  const noWho = (xs: Any[]) => JSON.stringify(xs.map((x: Any) => ({ ...x, info: x.info.filter((r: Any) => !r.who) })));
  check("W her references' lightbox in team mode (INT1 REPIN — slotLightboxItems; was withAddedBy's \"daniel · 5 Nov\"): the picture that carries added_by → its LAST Info row \"Added by | daniel\" (who), right after \"Added | 5 November\"; none recorded (null / not read) → none; the rows before it are the individual account's",
    eq(team[0].info.at(-1), { label: "Added by", value: "daniel", who: true }) && eq(team[0].info.at(-2), { label: "Added", value: "5 November" }) &&
      !team[1].info.some((r: Any) => r.who) && !team[2].info.some((r: Any) => r.who) && eq(team[0].info.slice(0, -1), solo[0].info), team.map((x: Any) => x.info.at(-1)));
  check("W … an individual account (INT1 REPIN: the same builder with team mode off; was withAddedBy leaving the items as they were) → no Added by row anywhere; everything else the team's items",
    !solo.some((x: Any) => x.info.some((r: Any) => r.who || r.label === "Added by")) && noWho(solo) === noWho(team));
  const PL = await import("@/components/lightbox/PhoneLightbox");
  const Phone = pick<(p: Any) => ReactElement>(PL, "default");
  const sheet = renderToStaticMarkup(h(Phone, { items: team, index: 0, onOpen: () => {}, infoOpen: true }));
  const sheetSolo = renderToStaticMarkup(h(Phone, { items: solo, index: 0, onOpen: () => {}, infoOpen: true }));
  // INT1 REPIN: a reference's (i) sheet carries the Info rows (UI3), so the who row is the sheet's last row "Added by | daniel" (was
  // the outputs' sheet line "Added by daniel · 5 Nov" under the name)
  check("W the phone (INT1 REPIN — the reference sheet's rows): the last row \"Added by | daniel\" (data-who); none alone",
    sheet.includes('<div class="kv" data-who=""><span class="l">Added by</span><span class="v">daniel</span></div>') && !sheetSolo.includes("data-who"));
  const UT = await import("@/lib/useTeam");
  const Provider = pick<(p: Any) => ReactElement>(UT, "TeamProvider");
  const seed = { ...T.soloSeed(OWNER, "Adam"), mode: true, people: [{ id: OWNER, name: "Adam" }, { id: DAN, name: "daniel" }] };
  // UI2 REPIN: References' props of the sheet (onAddFiles(files, tile?), onAddExtras, onMoveToExtras, onPutInSlot; no onMakeMain)
  const props = { c, names: {}, uses: [], pending: [], working: new Set<string>(), onAddFiles: () => {}, onAddExtras: () => {}, onMoveToExtras: () => {}, onPutInSlot: () => {}, onSetUse: () => {}, onSetLabel: () => {}, onRemove: () => {} };
  const inTeam = renderToStaticMarkup(h(Provider, { team: seed }, h(References, props)));
  const alone = renderToStaticMarkup(h(References, props));
  const inTeamPhone = renderToStaticMarkup(h(Provider, { team: seed }, h(References, { ...props, phone: true })));
  check("W References' markup in a team = alone (desktop + phone): nothing on a tile, its tag or the group's header — no name, no Added by",
    inTeam === alone && !/daniel|Added by/.test(inTeam) && !/daniel|Added by/.test(inTeamPhone), inTeam.length - alone.length);
  const refSrc = src("src/components/characters/References.tsx");
  // UI2 REPIN: the literal call is refLightboxItems(c, names) — one set for all of hers (was refLightboxItems(c, lb.role, names))
  // INT1 REPIN: slotLightboxItems(c, names, {…the page's handlers…}, { mode: team.mode, people }) (was withAddedBy(refLightboxItems(c,
  // names), c, (a) => whoRowOf(team.mode, a.added_by, people, a.created_at)))
  check("W References' wiring (INT1 REPIN): slotLightboxItems with the team last — { mode: team.mode, people } (people = peopleNames(team.people)); useTeam() decides; no refLightboxItems / withAddedBy left",
    /const lbItems = lb\s*\?\s*slotLightboxItems\(\s*c,\s*names,[\s\S]*?\{ mode: team\.mode, people \},\s*\)\s*:\s*\[\];/.test(refSrc) &&
      /const people = useMemo\(\(\) => peopleNames\(team\.people\), \[team\.people\]\);/.test(refSrc) && /const team = useTeam\(\);/.test(refSrc) && !/refLightboxItems|withAddedBy/.test(refSrc));
  const cs = src("src/lib/charactersServer.ts");
  // SL1 REPIN (2026-11-11): the add's answer also asks the slot columns once phase-cf is there (`${slotCols}` — "" before it), so
  // the select is a template now; the stamp's rule (ASSET_COLS_BY with the stamp, ASSET_COLS without) is the same
  check("W the server: the two character reads ask ASSET_COLS_BY (42703 for it → ASSET_COLS, phase-af's idiom); the add stamps added_by and answers with it; refused for the column → the same insert without, once, one warning",
    /export const ASSET_COLS_BY = `\$\{ASSET_COLS\}, added_by`;/.test(cs) && (cs.match(/withAddedBy\(\(cols\) =>/g) ?? []).length === 2 &&
      /\.\.\.\(stamp \? \{ added_by: stamp \} : \{\}\),/.test(cs) && /\.select\(`\$\{stamp \? ASSET_COLS_BY : ASSET_COLS\}\$\{slotCols\}`\)/.test(cs) && /stamp = null;\s*return insertOnce\(isDefault\);/.test(cs) &&
      /if \(ADDED_BY_PART\.test\(said\)\) return new CharactersDbError\(ADDED_BY_MIGRATION\);/.test(cs));
  check("W the stamps go through actorOf: the assets route (the signed-in person)",
    /addedBy: actorOf\(user\),/.test(src("src/app/api/characters/assets/route.ts")));
  const sql = src("supabase/phase-cd-character-assets-added-by.sql");
  const back = src("supabase/phase-cd-character-assets-added-by-rollback.sql");
  const body = sql.replace(/^--.*$/gm, "");
  check("W phase-cd: \"FOR DANIEL TO REVIEW AND RUN\" first, NOT APPLIED, one transaction, add column if not exists added_by uuid (nullable, NO foreign key, no index), the schema cache reloaded",
    sql.startsWith("-- FOR DANIEL TO REVIEW AND RUN") && /NOT APPLIED YET/.test(sql) && (body.match(/\bbegin;/g) ?? []).length === 1 && (body.match(/\bcommit;/g) ?? []).length === 1 &&
      /alter table public\.character_assets add column if not exists added_by uuid;/.test(body) && !/references|not null|create index/i.test(body) && /notify pgrst, 'reload schema';/.test(body));
  check("W phase-cd's rollback: drop column if exists added_by, one transaction, says what is lost", /alter table public\.character_assets drop column if exists added_by;/.test(back) && /ONLY to undo phase-cd/.test(back) && /begin;[\s\S]*commit;/.test(back));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("X the event log + Settings › Activity (WD1 parts 6 + 7, 2026-11-06)");
{
  const EV = await import("@/lib/accountEvents");
  const AW = await import("@/lib/activityWords");
  const CID = "c0000000-0000-4000-8000-0000000000c1";
  const U2 = "AAAA0000-0000-4000-8000-0000000000A2";
  check("X routeActionOf: \"<METHOD> <path>\" with every id as :id — a uuid, a workflow's slug or builtin ref, a Trending handle (:handle); a route's own words kept",
    eq([
      EV.routeActionOf("post", "/api/wardrobe/links"), EV.routeActionOf("DELETE", `/api/workflows/runs/${CID}`), EV.routeActionOf("POST", "/api/workflows/builtin:video/run"),
      EV.routeActionOf("POST", "/api/workflows/wan-one-call/run"), EV.routeActionOf("POST", "/api/workflows/presets"), EV.routeActionOf("POST", "/api/workflows/run-definition"),
      EV.routeActionOf("POST", `/api/workflows/runs/${CID}/continue`), EV.routeActionOf("GET", "/api/trending/profiles/anna.lush/posts"), EV.routeActionOf("POST", "/api/export/zip"),
      EV.routeActionOf("POST", `/api/reviews/${CID}/send`), EV.routeActionOf("PATCH", "/api/characters?x=1"),
    ], [
      "POST /api/wardrobe/links", "DELETE /api/workflows/runs/:id", "POST /api/workflows/:id/run", "POST /api/workflows/:id/run", "POST /api/workflows/presets", "POST /api/workflows/run-definition",
      "POST /api/workflows/runs/:id/continue", "GET /api/trending/profiles/:handle/posts", "POST /api/export/zip", "POST /api/reviews/:id/send", "PATCH /api/characters",
    ]));
  const many = Array.from({ length: 20 }, (_, i) => `c0000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
  check("X targetIdsOf: the uuid-shaped values only (in strings, arrays, objects two levels deep), lower-cased, each once, at most 16 — never a name",
    eq(EV.targetIdsOf(`/api/x/${U2}`, [CID, CID, "Anna"], { a: { b: U2 }, deep: { a: { b: { c: "c0000000-0000-4000-8000-0000000000ff" } } } }), [U2.toLowerCase(), CID]) && EV.targetIdsOf(many).length === 16 && eq(EV.targetIdsOf("Anna Lush", 7, null), []));
  const row = EV.appEventOf(`POST /api/characters/assets?characterId=${CID}&name=Anna`, OWNER, MEMBER);
  check("X appEventOf: a write → { the account, the person, source app, the action, the path's + the query's ids, status null } — no query text; a GET / HEAD / a poll / a non-/api path / no op → none",
    eq(row, { account_id: OWNER, actor_id: MEMBER, source: "app", action: "POST /api/characters/assets", target_ids: [CID], status: null }) && !JSON.stringify(row).includes("Anna") &&
      EV.appEventOf("GET /api/wardrobe", OWNER, MEMBER) === null && EV.appEventOf("HEAD /api/wardrobe", OWNER, MEMBER) === null && EV.appEventOf("OPTIONS /api/wardrobe", OWNER, MEMBER) === null &&
      ["/api/reconcile", "/api/workflows/advance", "/api/models/estimate", "/api/upload/presign"].every((p) => EV.appEventOf(`POST ${p}`, OWNER, MEMBER) === null) &&
      EV.appEventOf("POST /feed", OWNER, MEMBER) === null && EV.appEventOf(null, OWNER, MEMBER) === null && EV.appEventOf("not an op", OWNER, MEMBER) === null, row);
  check("X mcpEventOf: the tool's name, the args' ids, the status; reconcile / presign_upload → none",
    eq(EV.mcpEventOf("generate_video", OWNER, MEMBER, { character_id: CID, prompt: "Anna walks" }, 200), { account_id: OWNER, actor_id: MEMBER, source: "mcp", action: "generate_video", target_ids: [CID], status: 200 }) &&
      EV.mcpEventOf("reconcile", OWNER, MEMBER, {}, 200) === null && EV.mcpEventOf("presign_upload", OWNER, MEMBER, {}, 200) === null);

  // the APP choke point: requireActiveUser through the fake session, an op, a sink
  const sink: Obj[] = [];
  const runs: Promise<void>[] = [];
  EV.setEventDeps({ write: (r) => void sink.push(r as unknown as Obj), schedule: (w) => void runs.push(w()) });
  const tables = () => ({
    profiles: [{ id: OWNER, is_active: true, username: "daniel", account_id: OWNER }, { id: MEMBER, is_active: true, username: "mia", account_id: OWNER }],
    account_members: [{ account_id: OWNER, member_user_id: OWNER, role: "owner", display_name: "Daniel", removed_at: null, added_at: "2026-11-04T00:00:00Z" }, { account_id: OWNER, member_user_id: MEMBER, role: "manager", display_name: "Mia K.", removed_at: null, added_at: "2026-11-04T01:00:00Z" }],
  });
  const session = (sub: string, op: string | null, t: Tables = tables(), opts: Parameters<typeof memDb>[1] = {}) => {
    const m = memDb(t, opts);
    AR.setSessionDeps({ claims: async () => ({ sub, email: `${sub.slice(0, 4)}@clients.example.com` }), admin: () => m.db, op: () => op });
    return m;
  };
  session(MEMBER, `POST /api/characters/assets?characterId=${CID}&name=Anna`);
  const u1 = await AR.requireActiveUser();
  await Promise.all(runs);
  check("X the gate: a member's POST → ONE row — the ACCOUNT (the owner's id), the PERSON, \"POST /api/characters/assets\", the query's id, status null (the attempt); the user answered as before",
    !!u1.user && u1.user.id === OWNER && sink.length === 1 && eq(sink[0], { account_id: OWNER, actor_id: MEMBER, source: "app", action: "POST /api/characters/assets", target_ids: [CID], status: null }) && !JSON.stringify(sink).includes("Anna"), sink);
  sink.length = 0;
  for (const op of ["GET /api/wardrobe", null, "POST /api/reconcile", "OPTIONS /api/wardrobe"]) {
    session(OWNER, op);
    await AR.requireActiveUser();
  }
  await Promise.all(runs);
  check("X the gate: a GET, no op (a page), a poll (POST /api/reconcile), OPTIONS → no row", sink.length === 0, sink);
  session(OWNER, "DELETE /api/wardrobe");
  await AR.requireActor();
  session(OWNER, "POST /api/workflows/wan-one-call/run");
  await AR.requireUser();
  await Promise.all(runs);
  check("X requireActor and requireUser go through the same gate (the workflow / review handlers): one row each", sink.length === 2 && sink[0].action === "DELETE /api/wardrobe" && sink[1].action === "POST /api/workflows/:id/run" && sink.every((r) => r.actor_id === OWNER && r.account_id === OWNER), sink);
  sink.length = 0;
  session(OWNER, "POST /api/wardrobe");
  await AR.currentActor();
  await Promise.all(runs);
  check("X currentActor (an in-process caller's fallback) never notes", sink.length === 0, sink);
  const ar = src("src/lib/apiRoute.ts");
  check("X the gate's wiring: requireUser notes the request once the person is known (recordEvent(adminOf, appEventOf(await requestOp(), who.accountId, person.sub))) — one per request (a WeakSet over the request's headers); the op from the middleware's header",
    /recordEvent\(adminOf, appEventOf\(await requestOp\(\), who\.accountId, person\.sub\)\);/.test(ar) && /if \(notedRequests\.has\(h\)\) return null;/.test(ar) && /return h\.get\(OP_HEADER\);/.test(ar) &&
      (ar.match(/recordEvent\(/g) ?? []).length === 1);
  // the writer: the table missing → one warning; a throwing client → never throws
  EV.setEventDeps(null);
  const warns: string[] = [];
  const ow = console.warn;
  console.warn = (...a: unknown[]) => void warns.push(a.map(String).join(" "));
  const missingDb = { from: () => ({ insert: async () => ({ error: { code: "42P01", message: 'relation "public.account_events" does not exist' } }) }) } as unknown as SupabaseClient;
  const throwingDb = { from: () => { throw new Error("boom"); } } as unknown as SupabaseClient;
  await EV.writeEvent(missingDb, EV.mcpEventOf("generate_video", OWNER, OWNER, {}, 200)!);
  await EV.writeEvent(missingDb, EV.mcpEventOf("generate_video", OWNER, OWNER, {}, 200)!);
  let threw = false;
  try {
    await EV.writeEvent(throwingDb, EV.mcpEventOf("generate_video", OWNER, OWNER, {}, 200)!);
  } catch {
    threw = true;
  }
  EV.recordEvent(() => missingDb, EV.mcpEventOf("generate_video", OWNER, OWNER, {}, 200)); // outside a request scope: nothing runs, nothing throws
  console.warn = ow;
  check("X the writer: the table missing → ONE warning per process naming phase-ce; a throwing client never throws (one warning); outside a request nothing is scheduled",
    warns.filter((w) => w.includes("supabase/phase-ce-account-events.sql")).length === 1 && warns.length === 2 && !threw, warns);
  // the middleware hands the gate the op; a forged one never passes
  const { NextRequest } = await import("next/server");
  process.env.NEXT_PUBLIC_SUPABASE_URL ??= "https://golden-project.supabase.co"; // the middleware's client (no cookie = no session; fetch blocked)
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= "golden-anon-key";
  const { middleware } = await import("@/middleware");
  const viaMw = async (url: string, method: string, headers: Record<string, string>) => {
    const res = await middleware(new NextRequest(url, { method, headers }));
    return { status: res.status, op: res.headers.get(`x-middleware-request-${EV.OP_HEADER}`), list: res.headers.get("x-middleware-override-headers") ?? "" };
  };
  const signIn = await viaMw("http://localhost:3005/api/auth/sign-in?next=%2Ffeed", "POST", { origin: "http://localhost:3005", [EV.OP_HEADER]: "DELETE /api/forged" });
  const page = await viaMw("http://localhost:3005/login", "GET", { [EV.OP_HEADER]: "DELETE /api/forged" });
  check("X the middleware: an /api request carries \"<METHOD> <path>?<query>\" in OP_HEADER (a client's own value replaced); any other path carries none",
    signIn.op === "POST /api/auth/sign-in?next=%2Ffeed" && page.op === null && !page.list.split(",").includes(EV.OP_HEADER), { signIn, page });

  // the MCP choke point: logToolCalls on a real server
  const { McpServer } = await import("@modelcontextprotocol/sdk/server/mcp.js");
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
  const { z } = await import("zod");
  const SV = await import("@/lib/mcp/server");
  EV.setEventDeps({ write: (r) => void sink.push(r as unknown as Obj), schedule: (w) => void runs.push(w()) });
  sink.length = 0;
  const serve = async (wrap: boolean) => {
    const server = new McpServer({ name: "golden", version: "0" });
    if (wrap) SV.logToolCalls(server, { userId: OWNER, actorId: MEMBER, admin: {} as SupabaseClient });
    server.registerTool("list_things", { description: "a read", inputSchema: { id: z.string() }, annotations: { readOnlyHint: true } }, async ({ id }) => ({ content: [{ type: "text", text: `read ${id}` }] }));
    server.registerTool("make_thing", { description: "a write", inputSchema: { character_id: z.string(), name: z.string() }, annotations: { destructiveHint: false } }, async ({ character_id }) => ({ content: [{ type: "text", text: `made for ${character_id}` }], structuredContent: { ok: true } }));
    server.registerTool("refuse_thing", { description: "a refusal", inputSchema: { id: z.string() } }, async () => ({ content: [{ type: "text", text: "Not done: no." }], isError: true }));
    server.registerTool("boom_thing", { description: "a throw" }, async () => {
      throw new Error("boom");
    });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const client = new Client({ name: "golden-client", version: "0" });
    await client.connect(b);
    const out = [
      await client.callTool({ name: "list_things", arguments: { id: CID } }),
      await client.callTool({ name: "make_thing", arguments: { character_id: CID, name: "Anna" } }),
      await client.callTool({ name: "refuse_thing", arguments: { id: CID } }),
      await client.callTool({ name: "boom_thing", arguments: {} }),
    ];
    await client.close();
    await server.close();
    return out;
  };
  const wrapped = await serve(true);
  await Promise.all(runs);
  const plain = await serve(false);
  check("X the MCP dispatcher: a write tool → ONE row (mcp, the tool's name, the token's account + person, the args' ids — no name, 200); a refusal → 400; a throw → 500; a read-only tool → none",
    eq(sink, [
      { account_id: OWNER, actor_id: MEMBER, source: "mcp", action: "make_thing", target_ids: [CID], status: 200 },
      { account_id: OWNER, actor_id: MEMBER, source: "mcp", action: "refuse_thing", target_ids: [CID], status: 400 },
      { account_id: OWNER, actor_id: MEMBER, source: "mcp", action: "boom_thing", target_ids: [], status: 500 },
    ]), sink);
  check("X … the answers byte-identical to an unwrapped server (the read, the write, the refusal, the throw)", JSON.stringify(wrapped) === JSON.stringify(plain), { wrapped, plain });
  const svSrc = src("src/lib/mcp/server.ts");
  check("X buildServer wraps registerTool once, BEFORE the tools register (the annotation decides)",
    /logToolCalls\(server, ctx\);\n  registerStudio\(server, ctx\);/.test(svSrc) && (svSrc.match(/logToolCalls\(server, ctx\)/g) ?? []).length === 1 && /config\?\.annotations\?\.readOnlyHint === true/.test(svSrc));
  EV.setEventDeps(null);

  // SR3 REPIN (2026-12-15 — Settings › Activity → export; was GET /api/account/events + the list): the log is read by the
  // EXPORT (GET /api/account/export/events — the owners' file); the full rules are scripts/activity-export-golden.mts
  const RX = await import("@/app/api/account/export/events/route");
  const evRows = (): Obj[] => [
    { id: 7, account_id: OWNER, actor_id: MEMBER, at: "2026-11-05T14:07:00Z", source: "mcp", action: "character_delete", target_ids: [CID], status: 400 },
    { id: 6, account_id: OWNER, actor_id: "dddd0000-0000-4000-8000-000000000009", at: "2026-11-05T14:05:00Z", source: "mcp", action: "generate_video", target_ids: [], status: 200 },
    { id: 5, account_id: ELSE, actor_id: ELSE, at: "2026-11-05T14:04:00Z", source: "app", action: "POST /api/wardrobe", target_ids: [], status: null },
    { id: 4, account_id: OWNER, actor_id: OWNER, at: "2026-11-05T14:02:00Z", source: "app", action: "POST /api/wardrobe", target_ids: [], status: null },
    { id: 3, account_id: OWNER, actor_id: null, at: "2026-11-05T14:01:00Z", source: "app", action: "POST /api/brand-new", target_ids: [], status: null },
  ];
  const RANGE = "?from=2026-11-05T00:00:00Z&to=2026-11-06T00:00:00Z";
  const getCsv = async () => {
    const res = await RX.GET(new NextRequest(`http://localhost:3005/api/account/export/events${RANGE}`));
    return { status: res.status, text: await res.text() };
  };
  AR.setSessionDeps({ claims: async () => null, admin: () => memDb({}).db });
  const anonX = await getCsv();
  session(MEMBER, null, { ...tables(), account_events: evRows() });
  const managerX = await getCsv();
  const ownerTables = () => ({ ...tables(), account_members: tables().account_members.map((r) => (r.member_user_id === MEMBER ? { ...r, role: "owner" } : r)) });
  const mx = session(MEMBER, null, { ...ownerTables(), account_events: evRows() });
  const ownerX = await getCsv();
  const lines = ownerX.text.replace(/^\uFEFF/, "").trim().split("\r\n");
  check("X the log is read by Settings › Activity's export: no session → 401; a MANAGER → 403 in words; an owner seat reads the ACCOUNT's rows (not another account's), newest first, in words, the names from the account's people (an unknown id → someone)",
    anonX.status === 401 && managerX.status === 403 && JSON.parse(managerX.text).error === "Only owners export the activity." && ownerX.status === 200 &&
      eq(lines, [
        "Time (UTC),Person,Action,Via,Status,Target ids",
        `2026-11-05T14:07:00.000Z,Mia K.,Deleted a character,connector,failed,${CID}`,
        "2026-11-05T14:05:00.000Z,someone,Generated a video,connector,ok,",
        "2026-11-05T14:02:00.000Z,Daniel,Added a picture to the Library,app,—,",
        "2026-11-05T14:01:00.000Z,,POST /api/brand-new,app,—,",
      ]) && mx.log.some((q) => q.table === "account_events" && q.filters.some(([op, k, v]) => op === "eq" && k === "account_id" && v === OWNER)), { status: [anonX.status, managerX.status, ownerX.status], lines });
  session(MEMBER, null, ownerTables(), { fail: (q) => (q.table === "account_events" ? { code: "42P01", message: 'relation "public.account_events" does not exist' } : null) });
  const noneX = await getCsv();
  check("X … the table missing → the header line alone", noneX.status === 200 && noneX.text.replace(/^\uFEFF/, "") === "Time (UTC),Person,Action,Via,Status,Target ids\r\n", noneX.text);
  const rs = src("src/app/api/account/export/events/route.ts");
  check("X the export route is behind requireActiveUser and the owners' gate, exports GET only, reads with the session's service role; GET /api/account/events is gone",
    /const \{ user, refusal \} = await requireActiveUser\(\);\n  if \(!user\) return refusal;/.test(rs) && !/export async function (POST|PATCH|PUT|DELETE)/.test(rs) && /const admin = sessionAdmin\(\);/.test(rs) &&
      /exportGateOf\(admin, user, req\.nextUrl\.searchParams\)/.test(rs) && !existsSync(join(ROOT, "src/app/api/account/events/route.ts")));
  AR.setSessionDeps(null);

  // the words (SR3 REPIN: the export's cells — the Action column in words, Via, Status; was the list's line)
  const AX = await import("@/lib/activityExport");
  const cell = (over: Partial<Any>) => {
    const c = AX.eventCells({ at: "2026-11-05T14:02:00Z", actor_id: OWNER, source: "app", action: "POST /api/wardrobe", target_ids: [CID], status: null, ...over }, { [OWNER]: "daniel" });
    return [c[1], c[2], c[3], c[4]].join(" · ");
  };
  check("X activityWords: the brief's phrases — the Library, a character's folder, Prepare, a run, a model, Saved / Unsaved, Marked done, a character, a key, a member; a tool's Via \"connector\"; \"failed\" (≥ 400); an unknown action as stored; no id in the words",
    eq([
      cell({}), cell({ action: "DELETE /api/wardrobe" }), cell({ action: "POST /api/wardrobe/links" }), cell({ action: "POST /api/studio/prepare" }), cell({ action: "POST /api/workflows/:id/run" }),
      cell({ action: "POST /api/models/run" }), cell({ action: "POST /api/saved/items" }), cell({ action: "DELETE /api/saved/items" }), cell({ action: "POST /api/trending/mark" }),
      cell({ action: "POST /api/characters" }), cell({ action: "PATCH /api/characters" }), cell({ action: "POST /api/account/keys" }), cell({ action: "POST /api/account/members" }),
      cell({ source: "mcp", action: "generate_video", status: 200 }), cell({ source: "mcp", action: "save_to_wardrobe", status: 200 }), cell({ source: "mcp", action: "character_delete", status: 400 }),
      cell({ action: "POST /api/brand-new" }), cell({ actor_id: ELSE }),
    ], [
      "daniel · Added a picture to the Library · app · —", "daniel · Removed from the Library · app · —", "daniel · Changed a character's folder · app · —", "daniel · Prepared a run · app · —",
      "daniel · Started a run · app · —", "daniel · Ran a model · app · —", "daniel · Saved · app · —", "daniel · Unsaved · app · —", "daniel · Marked done · app · —",
      "daniel · Made a character · app · —", "daniel · Changed a character · app · —", "daniel · Added a key · app · —", "daniel · Added a member · app · —",
      "daniel · Generated a video · connector · ok", "daniel · Added a picture to the Library · connector · ok", "daniel · Deleted a character · connector · failed",
      "daniel · POST /api/brand-new · app · —", "someone · Added a picture to the Library · app · —",
    ]) && !cell({}).includes(CID) && AW.activityWordsOf("app", "POST /api/brand-new") === null);
  // every gated write route the app has gets words (the route files read: their mutating exports, [id] / [handle] as ids)
  const routeFiles: string[] = [];
  const walkR = (dir: string) => {
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) walkR(p);
      else if (n === "route.ts") routeFiles.push(p);
    }
  };
  walkR(join(ROOT, "src/app/api"));
  const machine = (p: string) => /^\/api\/(webhooks|cron|mcp|auth)(\/|$)/.test(p) || p === "/api/trending/webhook" || p === "/api/workflows/tick";
  // CV1: an optional catch-all ([[...path]]) serves the named sub-paths of its allow-list (the CRM voice proxy's POST_ROUTES)
  const CATCH_ALLS: Record<string, string[]> = { "/api/crm-voices": Object.keys(CRM_VOICE_POSTS) };
  const writes = routeFiles.flatMap((f) => {
    const raw = f.slice(join(ROOT, "src/app").length).replace(/\/route\.ts$/, "");
    const methods = [...readFileSync(f, "utf8").matchAll(/export (?:async function|const) (POST|PATCH|PUT|DELETE)\b/g)].map((m) => m[1]);
    const ca = raw.match(/^(.*)\/\[\[\.\.\.[^\]]+\]\]$/);
    if (ca) return (CATCH_ALLS[ca[1]] ?? [CID]).flatMap((sub) => methods.map((m) => EV.routeActionOf(m, `${ca[1]}/${sub}`)));
    const path = raw.replace(/\[[^\]]+\]/g, CID);
    return machine(path) || EV.NOT_LOGGED.includes(path) ? [] : methods.map((m) => EV.routeActionOf(m, path));
  });
  const wordless = writes.filter((a) => !AW.APP_WORDS[a]);
  check(`X every gated write route has words (${writes.length} route actions; none shown as a raw action)`, writes.length >= 50 && wordless.length === 0, wordless);

  // SR3 REPIN (2026-12-15 — the list is gone; Settings › Activity is the export): the section draws the export panel —
  // the range chips, the two days, the people, the two ticks, the black button — and no event; the frame mounts it LAST,
  // after Team, for the OWNERS only (the account's own owner, an owner seat) — a manager's #activity opens Account
  const AS = await import("@/components/settings/activity/ActivitySection");
  const XView = pick<(p: Any) => ReactElement>(AS, "ActivityExportView");
  const xs = { preset: "week", range: { from: "2026-12-09", to: "2026-12-15" }, rangeError: null, people: [{ id: MEMBER, name: "Mia K." }], person: null, ticks: { events: true, runs: true }, job: null, files: [], now: Date.parse("2026-12-15T12:00:00Z"),
    pick: () => {}, setDay: () => {}, setPerson: () => {}, tick: () => {}, go: () => {}, save: () => {} };
  const xhtml = renderToStaticMarkup(h(XView, { s: xs }));
  check("X Settings › Activity is the export: the head Activity, \"Export activity\" — Range (4 chips, Last 7 days on), From / To, People (Everyone + the people), Events / Runs ticked, \"Export 2 files\"; no event line, no Load more",
    /<h1 class="sx-title">Activity<\/h1>/.test(xhtml) && /<h2 class="sx-gtitle">Export activity<\/h2>/.test(xhtml) && (xhtml.match(/data-export-range="/g) ?? []).length === 4 &&
      /aria-pressed="true" data-export-range="week">Last 7 days</.test(xhtml) && /<option value="" selected="">Everyone<\/option><option value="22222222-2222-4222-8222-222222222222">Mia K\.<\/option>/.test(xhtml) &&
      /<span>Export 2 files<\/span>/.test(xhtml) && !/data-event=|Load more|data-activity-more/.test(xhtml), xhtml.slice(0, 400));
  const sp = src("src/components/settings/SettingsPage.tsx");
  const SPx = await import("@/components/settings/SettingsPage");
  const seatRows = pick<(seat: Any) => string[]>(SPx, "sectionsFor");
  // SR4 REPIN (2026-12-15 — Settings › Costs): Activity is the last but one — Costs (#costs, owners) comes after it
  check("X SettingsPage: Activity after Team and before Costs, for an owner — in a team and in a personal account; not a manager; the section's box data-settings-activity; ActivityBox.tsx and its CSS gone",
    seatRows({ role: "owner", mode: true }).at(-2) === "activity" && seatRows({ role: "owner", mode: false }).at(-2) === "activity" && seatRows({ role: "owner", mode: true }).at(-1) === "costs" && !seatRows({ role: "manager", mode: true }).includes("activity") &&
      (sp.match(/<ActivitySection \/>/g) ?? []).length === 1 && !/ActivityBox/.test(sp) && /data-settings-activity/.test(xhtml) &&
      !existsSync(join(ROOT, "src/components/settings/ActivityBox.tsx")) && !/\.co-activity|\.av-(body|list|row)/.test(src("src/components/settings/settings.css")));
  const sql = src("supabase/phase-ce-account-events.sql");
  const body = sql.replace(/^--.*$/gm, "");
  check("X phase-ce: \"FOR DANIEL TO REVIEW AND RUN\" first, NOT APPLIED, one transaction, the table as the brief (identity id, account_id not null, actor_id, at default now(), the source check, action, target_ids uuid[] default '{}', status) + the (account_id, at desc) index, RLS on, NO policy; the rollback drops it",
    sql.startsWith("-- FOR DANIEL TO REVIEW AND RUN") && /NOT APPLIED YET/.test(sql) && (body.match(/\bbegin;/g) ?? []).length === 1 && (body.match(/\bcommit;/g) ?? []).length === 1 &&
      /create table if not exists public\.account_events \(/.test(body) && /id\s+bigint generated always as identity primary key/.test(body) && /account_id\s+uuid not null,/.test(body) &&
      /source\s+text not null check \(source in \('app', 'mcp', 'worker'\)\)/.test(body) && /target_ids\s+uuid\[\] not null default '\{\}'/.test(body) &&
      /create index if not exists account_events_account_at_idx on public\.account_events \(account_id, at desc, id desc\);/.test(body) &&
      /enable row level security/.test(body) && !/create policy/i.test(body) && /drop table if exists public\.account_events;/.test(src("supabase/phase-ce-account-events-rollback.sql")));
}

// ── VA (VA1, 2026-12-12): "View as a manager" ─────────────────────────────────────────────────────────────────────────
{
  section("VA view as a manager");
  const VA = await import("@/lib/viewAs");
  const team = { accountId: OWNER, personId: MEMBER }; // an owner SEAT acting for the team account
  const own = { accountId: OWNER, personId: OWNER }; // a personal account
  check("VA seenRole: an owner seat in a team reads as a manager while on; off = as stored; a personal account stays its owner; a manager never becomes an owner",
    VA.seenRole("owner", true, team) === "manager" && VA.seenRole("owner", false, team) === "owner" && VA.seenRole("owner", true, own) === "owner" &&
      VA.seenRole("manager", true, team) === "manager" && VA.seenRole("manager", false, own) === "manager");
  check("VA the cookie: rs_view_as=manager is on (nothing else is); the line sets it for a year on Path=/, Secure only on https; off clears it",
    VA.VIEW_AS_COOKIE === "rs_view_as" && VA.viewAsOn("manager") && !VA.viewAsOn("owner") && !VA.viewAsOn("") && !VA.viewAsOn(undefined) &&
      VA.viewAsCookieLine(true, true) === "rs_view_as=manager; Max-Age=31536000; Path=/; SameSite=Lax; Secure" &&
      VA.viewAsCookieLine(true, false) === "rs_view_as=manager; Max-Age=31536000; Path=/; SameSite=Lax" &&
      VA.viewAsCookieLine(false, true) === "rs_view_as=; Max-Age=0; Path=/; SameSite=Lax; Secure", VA.viewAsCookieLine(true, true));

  const AM = await import("@/components/shell/AccountMenu");
  const Menu = pick<(p: Any) => ReactElement>(AM, "MenuView");
  const base = { name: "daniel", email: null, spend: "$—", keyLast4: "f3a1", themePref: "light", team: { line: "Daniel · Ascensus Lab", role: "Owner", tag: "TEAM" } };
  const off = renderToStaticMarkup(h(Menu, { ...base, switches: [{ to: "personal", label: "Daniel · personal" }], viewAs: { on: false } }));
  const on = renderToStaticMarkup(h(Menu, { ...base, team: { ...base.team, role: "Manager" }, switches: [{ to: "personal", label: "Daniel · personal" }], viewAs: { on: true } }));
  const alone = renderToStaticMarkup(h(Menu, { ...base, team: null, switches: [], viewAs: { on: false } }));
  const none = renderToStaticMarkup(h(Menu, { ...base, switches: [{ to: "personal", label: "Daniel · personal" }] }));
  const rowOf = (html: string) => html.match(/<button type="button" data-view-as-toggle="(on|off)"[^>]*>([^<]*)<\/button>/);
  check("VA the account menu: the row last in the switch group — \"View as a manager\" while off, \"Back to owner view\" while on (the identity then reads Manager); the group drawn for it alone; no row when not offered",
    rowOf(off)?.[1] === "off" && rowOf(off)?.[2] === "View as a manager" && /data-switch-to="personal"[^>]*>Daniel · personal<\/button><button type="button" data-view-as-toggle="off"/.test(off) &&
      rowOf(on)?.[1] === "on" && rowOf(on)?.[2] === "Back to owner view" && /data-team-role="true">Manager</.test(on) &&
      /<div class="ws" role="group"[^>]*><button type="button" data-view-as-toggle="off"/.test(alone) && !/data-view-as-toggle/.test(none), [rowOf(off), rowOf(on), alone.slice(0, 600)]);

  const VN = await import("@/components/shell/ViewAsNotice");
  const Notice = pick<(p: Any) => ReactElement>(VN, "ViewAsNoticeView");
  const n = renderToStaticMarkup(h(Notice, {}));
  const spotOf = pick<(s: Any, w: number) => Any>(VN, "spotOf");
  check("VA the notice's spot: the centre of the strip's free space when it fits with 12 px either side; else under the strip (none, too narrow, a hidden strip)",
    eq(spotOf({ left: 572, width: 426 }, 314), { left: 785 }) && eq(spotOf({ left: 467, width: 338 }, 314), { left: 636 }) && spotOf({ left: 467, width: 337 }, 314) === null &&
      spotOf(null, 314) === null && spotOf({ left: 0, width: 0 }, 314) === null);
  const placed = renderToStaticMarkup(h(Notice, { spot: { left: 785 } }));
  const hidden = renderToStaticMarkup(h(Notice, { placed: false }));
  check("VA the notice in the strip: data-spot strip at its measured left; before it is placed: hidden (no jump on a page load)",
    /^<div class="va-float" role="status" data-view-as="" data-spot="strip" style="left:785px">/.test(placed) && /data-spot="under" style="visibility:hidden"/.test(hidden), [placed.slice(0, 140), hidden.slice(0, 140)]);
  check("VA the notice: the floating glass object (.vt + .vt-glass), a status, the amber dot, \"Viewing as a manager\", a divider, one button \"Back to owner view\"",
    /^<div class="va-float" role="status" data-view-as="" data-spot="under"><div class="vt"><span class="vt-glass" aria-hidden="true"><\/span><span class="va-l" title="[^"]+"><i class="va-dot" aria-hidden="true"><\/i>Viewing as a manager<\/span><span class="vt-div" aria-hidden="true"><\/span><button type="button" class="vt-b va-b" data-view-as-back="">Back to owner view<\/button><\/div><\/div>$/.test(n), n);

  const api = src("src/lib/apiRoute.ts");
  const gate = src("src/lib/voice/ownerGate.ts");
  const layout = src("src/app/(app)/layout.tsx");
  const shell = src("src/components/shell/AppShell.tsx");
  const css = src("src/app/hairline.css");
  check("VA the wiring: requireUser and currentActor answer the role through roleOf (per request, after the cached identity); rvAllowedFor and agencyOwner answer off FIRST; the layout alone asks the real seat (agencyOwnerSeat) and narrows the seed; the notice is drawn outside .st-app above every layer",
    (api.match(/role: await roleOf\(who, person\.sub\)/g) ?? []).length === 2 && /seenRole\(who\.role, await viewingAsManager\(\)/.test(api) &&
      /export async function rvAllowedFor\([^)]*\): Promise<boolean> \{\n  if \(await viewingAsManager\(\)\) return false;/.test(gate) &&
      // repinned wave 4 A13 (PR 342): the kept seat + `fresh` (the models sync's POST) — viewingAsManager still FIRST
      /export async function agencyOwner\(personId: string, o: \{ fresh\?: boolean \} = \{\}\): Promise<boolean> \{\n  if \(await viewingAsManager\(\)\) return false;\n  return o\.fresh \? readSeat\(personId, true\) : agencyOwnerSeat\(personId\);\n\}/.test(gate) &&
      /export const agencyOwnerSeat = cache\(async \(personId: string\): Promise<boolean> => readSeat\(personId, false\)\);/.test(gate) &&
      readdirSync(join(ROOT, "src/app/api"), { recursive: true }).every((f) => !String(f).endsWith(".ts") || !src(join("src/app/api", String(f))).includes("agencyOwnerSeat")) &&
      // OP9 early flush: the layout's reads moved to lib/shell/shellSeed.ts (the seat is asked there, bounded)
      /agencyOwnerSeat\(userId\)/.test(layout + src("src/lib/shell/shellSeed.ts")) && /role: seenRole\(seeded\.role, true, \{ accountId, personId: userId \}\)/.test(layout) &&
      /<\/div>\n      \{\/\* VA1[^]*?\{account\.viewAs\?\.on \? <ViewAsNotice \/> : null\}\n    <\/>/.test(shell) && /\.va-float\{position:fixed;[^}]*z-index:200;/.test(css));
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  console.log(fails.map((f) => `  - ${f}`).join("\n"));
  process.exit(1);
}

// TT1 golden (2026-12-15, the owner: videos made with some templates no longer showed under them). The Templates page
// read only the newest 1,000 Studio runs; now GET /api/studio/template-tries reads every run the templates need
// (lib/studio/templateTriesServer.ts) and the page applies the same rules (templateTries). Offline: the server's read on
// a fake PostgREST (its filters, `or` grammar, LIKE and 1,000-row pages), packed / unpacked as the page gets it, against
// the rules applied to EVERY run of the account.
//   npm run studio:template-tries-golden

import { templateTries, type StudioTemplate } from "@/lib/studio/play";
import { readTemplateRuns } from "@/lib/studio/templateTriesServer";
import { SAME_FILTER_MAX, STAMPED_FILTER, packRuns, runOfRow, sameFilters, samePattern, unpackRuns, type TemplateRunRow } from "@/lib/studio/templateTriesRead";

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}

// ── a fake PostgREST: the filters the read uses, `or` parsed as PostgREST does (quoted values must need no escape) ──
type Row = { id: string; user_id: string; created_at: string; parent_run_id: string | null; params: Record<string, unknown> };
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
function at(row: Row, path: string): unknown {
  const parts = path.split(/(->>|->)/);
  let v: unknown = (row as unknown as Record<string, unknown>)[parts[0]];
  for (let i = 1; i < parts.length; i += 2) {
    const next = isObj(v) ? v[parts[i + 1]] : undefined;
    if (parts[i] === "->>") v = next === undefined || next === null ? null : typeof next === "string" ? next : JSON.stringify(next);
    else v = next === undefined ? null : next;
  }
  return v === undefined ? null : v;
}
const likeRe = (pattern: string) =>
  new RegExp(`^${[...pattern.replace(/\*/g, "%")].map((c) => (c === "%" ? ".*" : c === "_" ? "." : c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("")}$`, "su");
const PAGE_CAP = 1000;
let reads = 0;
let maxOr = 0;
let badQuote = 0;
function splitTerms(s: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (const c of s) {
    if (c === '"') q = !q;
    if (c === "," && !q) {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out;
}
function termTest(term: string): (r: Row) => boolean {
  const dot = term.indexOf(".");
  const path = term.slice(0, dot);
  const rest = term.slice(dot + 1);
  if (rest === "not.is.null") return (r) => at(r, path) !== null;
  if (rest.startsWith("like.")) {
    let v = rest.slice(5);
    if (v.startsWith('"')) {
      if (!v.endsWith('"') || /["\\]/.test(v.slice(1, -1))) badQuote++;
      v = v.slice(1, -1);
    }
    const re = likeRe(v);
    return (r) => {
      const x = at(r, path);
      return typeof x === "string" && re.test(x);
    };
  }
  throw new Error(`fake PostgREST: unknown term ${term}`);
}
function fakeDb(rows: Row[]) {
  return {
    from(table: string) {
      if (table !== "workflow_runs") throw new Error(`fake: table ${table}`);
      const tests: ((r: Row) => boolean)[] = [];
      let cols = "";
      let range: [number, number] = [0, 1e9];
      const q = {
        select(c: string) {
          cols = c;
          return q;
        },
        eq(c: string, v: string) {
          tests.push((r) => at(r, c) === v);
          return q;
        },
        not(c: string, op: string, v: null) {
          if (op !== "is" || v !== null) throw new Error("fake: not");
          tests.push((r) => at(r, c) !== null);
          return q;
        },
        is(c: string, v: null) {
          if (v !== null) throw new Error("fake: is");
          tests.push((r) => at(r, c) === null);
          return q;
        },
        or(s: string) {
          maxOr = Math.max(maxOr, encodeURIComponent(s).length);
          const ts = splitTerms(s).map(termTest);
          tests.push((r) => ts.some((t) => t(r)));
          return q;
        },
        order() {
          return q;
        },
        range(a: number, b: number) {
          range = [a, b];
          return q;
        },
        then<T>(ok: (v: { data: unknown; error: null }) => T) {
          reads++;
          const hit = rows.filter((r) => tests.every((t) => t(r))).sort((x, y) => (x.created_at < y.created_at ? 1 : x.created_at > y.created_at ? -1 : x.id < y.id ? 1 : -1));
          const page = hit.slice(range[0], Math.min(range[1] + 1, range[0] + PAGE_CAP));
          const pick = cols.split(",").map((c) => c.trim().split(":"));
          const data = page.map((r) => Object.fromEntries(pick.map(([alias, path]) => [alias, path === undefined ? (r as unknown as Record<string, unknown>)[alias] : at(r, path)])));
          return Promise.resolve({ data, error: null }).then(ok);
        },
      };
      return q;
    },
  };
}

// ── the account: 1,200 newer runs, then a template's 300 older tries, then another's 1,100 ──
const U = "aaaaaaaa-0000-4000-8000-000000000001";
const V = "bbbbbbbb-0000-4000-8000-000000000002";
const TA = { id: "0b1f6a64-1d2e-4c3b-9a8b-7c6d5e4f3a21", name: "Walk" };
const TB = { id: "1c2a7b75-2e3f-4d4c-8b9c-8d7e6f5a4b32", name: "Dance" };
const TC = { id: "2d3b8c86-3f40-4e5d-9cad-9e8f7a6b5c43", name: "Gone one" };
const PA = 'She walks toward the camera, "slowly", 100% smile_ * \\ 😀 then turns (left).\nSecond line, image 1.';
const PA0 = "She walks toward the camera slowly.";
const PB = "Dance @img1 in the rain";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const OUT = Array.from({ length: 10 }, (_, k) => id(1450 + k));
const tpl = (t: { id: string; name: string }, prompt: string, more: Partial<StudioTemplate> = {}): StudioTemplate => ({ ...t, prompt, characters: [], engines: [], kind: null, updatedAt: "2026-12-01T00:00:00Z", ...more });
const TEMPLATES: StudioTemplate[] = [tpl(TA, PA, { prompts: [{ prompt: PA0, until: "2026-11-01T00:00:00Z" }], out: OUT }), tpl(TB, PB)];

const T0 = Date.UTC(2026, 11, 15);
const rows: Row[] = [];
const studio = (n: number, s: Record<string, unknown>, more: Partial<Row> = {}): Row => ({
  id: id(n),
  user_id: U,
  created_at: new Date(T0 - n * 60_000).toISOString(),
  parent_run_id: null,
  params: { source: "studio", studio: { v: 1, model: n % 2 ? "wan-2.7" : "seedance-2", pictures: [{ url: `https://x/${n}.png`, kind: "image", label: "", from: "" }], ...s } },
  ...more,
});
for (let n = 0; n < 1200; n++) {
  if (n % 10 === 0) rows.push(studio(n, { prompt: PB, template: TB }));
  else if (n % 50 === 7) rows.push(studio(n, { prompt: `${PA} extra`, template: null })); // starts like A's text: a candidate, not a try
  else rows.push(studio(n, { prompt: `filler ${n}`, template: null }));
}
for (let n = 1200; n < 1400; n++) rows.push(studio(n, { prompt: PA, template: TA }));
for (let n = 1400; n < 1430; n++) rows.push(studio(n, { prompt: PA0, template: TA }));
for (let n = 1430; n < 1450; n++) rows.push(studio(n, { prompt: `${PA0} changed`, template: null, basedOn: TA, edited: true }));
for (let n = 1450; n < 1460; n++) rows.push(studio(n, { prompt: PA, template: TA }));
for (let n = 1460; n < 1485; n++) rows.push(studio(n, { prompt: PA, template: null }));
for (let n = 1485; n < 1490; n++) rows.push(studio(n, { prompt: PA0, template: null }));
for (let n = 1490; n < 1500; n++) rows.push(studio(n, { prompt: "old C text", template: TC }));
for (let n = 1500; n < 2600; n++) rows.push(studio(n, { prompt: PB, template: TB }));
// never read: a batch child, another account's, a run the Studio did not send
rows.push(studio(3000, { prompt: PA, template: TA }, { parent_run_id: id(1200) }));
rows.push(studio(3001, { prompt: PA, template: TA }, { user_id: V }));
rows.push({ ...studio(3002, { prompt: PA, template: TA }), params: { source: "workflow", studio: { v: 1, model: "x", prompt: PA, template: TA } } });

const key = (t: { id: string; template: { id: string }; same: boolean; hidden: boolean }) => `${t.id}|${t.template.id}|${t.same ? "s" : ""}${t.hidden ? "h" : ""}`;
const countFor = (list: ReturnType<typeof templateTries>, tid: string, hidden = false) => list.filter((t) => t.template.id === tid && t.hidden === hidden).length;
// the oracle: the rules over EVERY top-level Studio run of the account, newest first
const everyRun = rows
  .filter((r) => r.user_id === U && r.parent_run_id === null && r.params.source === "studio")
  .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
  .map((r) => runOfRow({ id: r.id, created_at: r.created_at, ...(r.params.studio as Record<string, unknown>) } as TemplateRunRow));
const oracle = templateTries(everyRun, TEMPLATES);

// ── before TT1: the newest 1,000 runs — the template's older tries fall out ──
const before = templateTries(everyRun.slice(0, 1000), TEMPLATES);
check("before: Walk's tries (all older than the newest 1,000)", countFor(before, TA.id), 0);
check("oracle: Walk's tries over every run (200 + 30 past text + 25 same prompt)", countFor(oracle, TA.id), 255);

// ── TT1: the server's read, packed and read back as the page gets it ──
const runs = await readTemplateRuns(fakeDb(rows) as never, U, TEMPLATES);
const answer = JSON.parse(JSON.stringify(packRuns(runs)));
const got = templateTries(unpackRuns(answer), TEMPLATES);
check("every try the rules give over every run, same template / same / hidden", got.map(key).sort(), oracle.map(key).sort());
check("Walk: its count", countFor(got, TA.id), 255);
check("Walk: its edited (Show edited)", countFor(got, TA.id, true), 20);
check("Dance: 120 newer + 1,100 older (stamped read past one 1,000-row page)", countFor(got, TB.id), 1220);
check("a deleted template's tries still listed under it", countFor(got, TC.id), 10);
check("newest first", got.filter((t) => t.template.id === TA.id).map((t) => t.id).slice(0, 2), [id(1200), id(1201)]);
check("same: no template + Walk's current text → its try, marked same", got.filter((t) => t.same).map((t) => t.id), Array.from({ length: 25 }, (_, k) => id(1460 + k)));
check("same: an earlier text alone is not `same` (unchanged rule)", got.some((t) => [1485, 1486, 1487, 1488, 1489].map(id).includes(t.id)), false);
check("same: a prompt that only starts like it is not", got.some((t) => t.id === id(7)), false);
check("edited (basedOn) tries are hidden, not counted", got.filter((t) => t.hidden).map((t) => t.id), Array.from({ length: 20 }, (_, k) => id(1430 + k)));
check("removed by hand (out): not listed", got.some((t) => OUT.includes(t.id)), false);
const putBack = templateTries(unpackRuns(answer), TEMPLATES.map((t) => ({ ...t, out: [] })));
check("put back (out emptied on the page): they show again without a new read", countFor(putBack, TA.id), 265);
check("never: a batch child, another account's run, a non-Studio run", got.some((t) => [3000, 3001, 3002].map(id).includes(t.id)), false);
check("the answer names each distinct prompt once", answer.prompts.length, new Set(runs.map((r) => r.prompt)).size);
check("the answer has no pictures (light columns)", JSON.stringify(answer).includes("https://x/"), false);
check("reads: stamped 2 pages (1,490 rows) + same 2 pages (Dance's 1,220 candidates)", reads, 4);
check("quoted LIKE values never need an escape", badQuote, 0);

// ── the LIKE patterns ──
const pat = samePattern(PA)!;
check("pattern: no quote / backslash inside", /["\\]/.test(pat.slice(0, -1)), false);
check("pattern: finds the text itself", likeRe(pat).test(PA), true);
check("pattern: empty prompt → none", samePattern("   "), null);
const emoji = "😀".repeat(80);
check("pattern: never splits an emoji", (() => { try { encodeURIComponent(samePattern(emoji)!); return true; } catch { return false; } })(), true);
check("the stamped filter", STAMPED_FILTER, "params->studio->template->>id.not.is.null,params->studio->basedOn->>id.not.is.null");
const many = Array.from({ length: 200 }, (_, k) => tpl({ id: id(9000 + k), name: `T${k}` }, `Number ${k}: ${"é, (x) \"q\" ".repeat(20)} ${"z".repeat(900)}`));
const fs = sameFilters([...many, ...many]);
check("200 long templates: every filter fits the address", fs.every((f) => encodeURIComponent(f).length <= SAME_FILTER_MAX), true);
check("200 long templates: each text once, in few filters", [fs.reduce((n, f) => n + splitTerms(f).length, 0), fs.length <= 20], [200, true]);
check("maxOr within the limit in the read", maxOr <= SAME_FILTER_MAX, true);

console.log(`template-tries golden: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);

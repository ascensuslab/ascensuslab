// US1 · Unified Studio golden (2026-12-05): offline checks covering the Image + Video Studio merge. H = SN1 (12-13).
//   A  Navigation: Studio is a single plain tab → /studio; /studio, /studio/images, /studio/videos all light Studio
//   B  Routes: /studio renders unified StudioPlay (with all CSS imports); /studio/images & /studio/videos redirect cleanly
//   C  Sessions: mergeUnifiedSessions folds duplicate untouched earlier "Session 1" rows without losing renamed sessions,
//      preserves clear/delete semantics, and inSession matches primary + mergedIds
//   D  EnginePicker & StudioPlay wiring: Image | Video tabs inside EnginePicker, unified tries strip, in-place Make video
//   E  SR2 (2026-12-06): Select › Unselect + Remove from session — a session's `out` (tile keys) leaves tries out of it
//   F  SR3 (2026-12-06): a right-click on a try in the strip = Select with that try picked (a toggle while picking)
//      SR3b: Escape leaves Select like Done, unless a field, a menu / popover, a modal or a lightbox owns that Escape
//   G  SM1 (2026-12-12): a session keeps its maker (values.by, the person); "Only my sessions" (shownSessions); a manager
//      deletes only the sessions they made, an owner any (mayDeleteSession — the page's Delete and the server's refusal)
//   I  BS1 (2026-12-13): a session with a try still queued or running in it cannot be deleted, by anyone (busyCount, the
//      server's 409, the menu's "N running"); a try whose session is gone joins the session you are in (adoptTry);
//      "Only my sessions" on = a tag beside ⋯

import { readFileSync } from "node:fs";
import { destOf, groupOf, groupTitleOf, STRIP_GROUPS, STRIP_TABS } from "@/components/shell/dest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SESSION_LIMITS, SESSION_WORDS, busyCount, cleanTryKeys, inSession, isOut, mayDeleteSession, nextSessionName, readOut, shownSessions, withOut, type StudioSession } from "@/lib/studio/session";
import { SessionRefusal, adoptTry, createSession, deleteSession, listSessions, mergeUnifiedSessions, readStudioScope, runningInSession } from "@/lib/studio/sessions";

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

/** a fake workflow_runs for the session reads (BS1): eq / in / is filters on columns and the JSON paths the server reads;
 *  `or` / `not` are the database's narrowing only (the server applies the strip's rule itself), so they pass through;
 *  update writes the matched rows' params */
type RunRow = { id: string; user_id: string; status: string; parent_run_id: string | null; created_at: string; params: Record<string, unknown> };
function runsFake(rows: RunRow[]) {
  const pathOf = (r: RunRow, col: string): unknown => {
    const st = (r.params.studio ?? null) as Record<string, unknown> | null;
    if (col === "params->>source") return r.params.source ?? null;
    if (col === "params->studio->>session") return st?.session ?? null;
    if (col === "params->studio->>page") return st?.page ?? null;
    return (r as unknown as Record<string, unknown>)[col];
  };
  const filters: [string, string, unknown][] = [];
  let patch: Record<string, unknown> | null = null;
  const hit = (r: RunRow) => filters.every(([op, col, v]) => (op === "in" ? (v as unknown[]).includes(pathOf(r, col)) : op === "is" ? pathOf(r, col) === v : pathOf(r, col) === v));
  const out = (r: RunRow) => ({ ...r, session: pathOf(r, "params->studio->>session"), page: pathOf(r, "params->studio->>page") });
  const run = () => {
    const got = rows.filter(hit);
    if (patch) for (const r of got) Object.assign(r, patch);
    return { data: got.map(out), error: null };
  };
  const b = {
    select: () => b,
    update: (p: Record<string, unknown>) => ((patch = p), b),
    eq: (c: string, v: unknown) => (filters.push(["eq", c, v]), b),
    in: (c: string, v: unknown[]) => (filters.push(["in", c, v]), b),
    is: (c: string, v: unknown) => (filters.push(["is", c, v]), b),
    or: () => b,
    not: () => b,
    order: () => b,
    limit: () => b,
    maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
    then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, no),
  };
  return b;
}

// ── A · Navigation ───────────────────────────────────────────────────────────────────────────────────────────────────
{
  const studioGroup = STRIP_GROUPS.find((g) => g.key === "studio");
  check("A Studio is a plain top tab → /studio (no dropdown items/sections)", [
    studioGroup?.label,
    studioGroup?.href,
    studioGroup?.items ?? null,
    studioGroup?.sections ?? null,
  ], ["Studio", "/studio", null, null]);
  check("A /studio, /studio/images, /studio/videos, /studio/carousel all light Studio", [
    destOf("/studio"),
    destOf("/studio/images"),
    destOf("/studio/videos"),
    destOf("/studio/carousel"),
  ], ["studio", "studio", "studio", "studio"]);
  check("A STRIP_TABS has one Studio entry at /studio (no studio-video)", [
    STRIP_TABS.filter((t) => t.href.startsWith("/studio")).map((t) => [t.dest, t.label, t.href]),
    groupOf("studio"),
    groupTitleOf("studio"),
  ], [[["studio", "Studio", "/studio"]], "studio", "Studio"]);
}

// ── B · Routes ───────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const root = readFileSync("src/app/(app)/studio/page.tsx", "utf8");
  const img = readFileSync("src/app/(app)/studio/images/page.tsx", "utf8");
  const vid = readFileSync("src/app/(app)/studio/videos/page.tsx", "utf8");
  check("B /studio renders unified StudioPlay with both image and video CSS", [
    /<StudioPlay videoModels=\{videoModels\} \/>/.test(root),
    root.includes("carousel/carousel.css"),
    root.includes("draw/draw.css"),
    root.includes("voice/voice.css"),
    root.includes("herVoice/herVoice.css"),
    root.includes("hoverTip.css"),
    root.includes("saved.css"),
    root.includes("copySheet.css"),
  ], [true, true, true, true, true, true, true, true]);
  check("B /studio/images and /studio/videos redirect cleanly to /studio with query params + kind hint", [
    img.includes('if (!qs.has("kind")) qs.set("kind", "image")') && img.includes("redirect(`/studio?${qs.toString()}`)"),
    vid.includes('if (!qs.has("kind")) qs.set("kind", "video")') && vid.includes("redirect(`/studio?${qs.toString()}`)"),
  ], [true, true]);
}

// ── C · Unified Sessions ─────────────────────────────────────────────────────────────────────────────────────────────
{
  check("C readStudioScope accepts all, image, video; rejects anything else", [
    readStudioScope("all"),
    readStudioScope("image"),
    readStudioScope("video"),
    readStudioScope("other"),
    readStudioScope(null),
  ], ["all", "image", "video", null, null]);

  const IMG1 = "11111111-1111-4111-8111-111111111111";
  const VID1 = "22222222-2222-4222-8222-222222222222";
  const IMG2 = "33333333-3333-4333-8333-333333333333";
  const VID2 = "44444444-4444-4444-8444-444444444444";

  const s = (id: string, name: string, studio: "image" | "video", earlier: boolean, at: number, cleared?: number): StudioSession => ({
    id, name, studio, earlier, at, ...(cleared !== undefined ? { cleared } : {}),
  });

  // Case 1: two untouched earlier "Session 1" rows fold into one with mergedIds
  const merged = mergeUnifiedSessions([
    s(IMG1, "Session 1", "image", true, 100),
    s(VID1, "Session 1", "video", true, 200),
    s(IMG2, "Portraits", "image", false, 300),
    s(VID2, "Reels", "video", false, 400),
  ]);
  check("C duplicate earlier Session 1 folds into one with mergedIds; other sessions stay", merged.map((x) => [x.id, x.name, x.mergedIds ?? null]), [
    [IMG1, "Session 1", [VID1]],
    [IMG2, "Portraits", null],
    [VID2, "Reels", null],
  ]);

  // Case 2: if user renamed primary earlier session, secondary untouched "Session 1" stays folded into it
  const renamedPrimary = mergeUnifiedSessions([
    s(IMG1, "Summer", "image", true, 100),
    s(VID1, "Session 1", "video", true, 200),
  ]);
  check("C renamed primary earlier session still absorbs untouched duplicate Session 1", renamedPrimary.map((x) => [x.id, x.name, x.mergedIds ?? null]), [
    [IMG1, "Summer", [VID1]],
  ]);

  // Case 3: if user renamed BOTH earlier sessions, both stay visible as distinct tabs
  const bothRenamed = mergeUnifiedSessions([
    s(IMG1, "Photos", "image", true, 100),
    s(VID1, "Clips", "video", true, 200),
  ]);
  check("C two renamed earlier sessions both stay visible", bothRenamed.map((x) => [x.id, x.name, x.mergedIds ?? null]), [
    [IMG1, "Photos", null],
    [VID1, "Clips", null],
  ]);

  // Case 4: cleared timestamp only applies when ALL folded rows were cleared (takes older clear time)
  const oneCleared = mergeUnifiedSessions([
    s(IMG1, "Session 1", "image", true, 100, 500),
    s(VID1, "Session 1", "video", true, 200),
  ]);
  const bothCleared = mergeUnifiedSessions([
    s(IMG1, "Session 1", "image", true, 100, 500),
    s(VID1, "Session 1", "video", true, 200, 700),
  ]);
  check("C merged cleared timestamp only set when both folded rows were cleared", [
    oneCleared[0].cleared ?? null,
    bothCleared[0].cleared ?? null,
  ], [null, 500]);

  // Case 5: inSession matches primary id, mergedIds, and unstamped (null) runs
  const f = { id: IMG1, earlier: true, mergedIds: [VID1] };
  check("C inSession matches primary id, merged id, and unstamped try; rejects other session", [
    inSession({ session: IMG1, at: 10 }, f),
    inSession({ session: VID1, at: 10 }, f),
    inSession({ session: null, at: 10 }, f),
    inSession({ session: IMG2, at: 10 }, f),
  ], [true, true, true, false]);
}

// ── D · EnginePicker & StudioPlay wiring ─────────────────────────────────────────────────────────────────────────────
{
  const picker = readFileSync("src/components/studio/play/EnginePicker.tsx", "utf8");
  const play = readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8");
  check("D EnginePicker supports allowSwitch with Image | Video tablist", [
    picker.includes("allowSwitch = false"),
    picker.includes('role="tablist" aria-label="Engine type"'),
    picker.includes('k === "image" ? "Image" : "Video"'),
  ], [true, true, true]);
  check("D StudioPlay uses unified sessions, unified tries strip, EnginePicker allowSwitch, and in-place makeVideo", [
    play.includes('useSessions("all", who)'),
    play.includes("<EnginePicker kind={engineKind} value={draft.model} onPick={pickModel} allowSwitch />"),
    !play.includes(".filter((t) => studioKindOf(t.model, vids) === studio)"),
    !play.includes("router.push(STUDIO_PATH.video)"),
    play.includes('<span className="t">Studio</span>'),
  ], [true, true, true, true, true]);
}

// ── E · SR2 Remove from session ──────────────────────────────────────────────────────────────────────────────────────
{
  const S1 = "11111111-1111-4111-8111-111111111111";
  const S2 = "22222222-2222-4222-8222-222222222222";
  const RUN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const SWAP = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const f = { id: S1, earlier: true, mergedIds: [S2], out: [RUN, `${SWAP}#2`, "frame:x1"] };
  check("E isOut: a whole try by its id, one take by its key (the other takes stay), a browser try; no out = nothing out", [
    isOut(f, RUN),
    isOut(f, SWAP, `${SWAP}#2`),
    isOut(f, SWAP, `${SWAP}#1`),
    isOut(f, "frame:x1"),
    isOut({ out: [] }, RUN),
    isOut(null, RUN),
  ], [true, true, false, true, false, false]);
  check("E inSession leaves out a removed try (with its id); old callers without an id and old sessions without out are as before", [
    inSession({ id: RUN, session: S1, at: 10 }, f),
    inSession({ id: "frame:x1", session: S2, at: 10 }, f),
    inSession({ id: "other", session: null, at: 10 }, f),
    inSession({ session: S1, at: 10 }, f),
    inSession({ id: RUN, session: S1, at: 10 }, { id: S1, earlier: false }),
    inSession({ id: RUN, session: S1, at: 10 }, { id: S1, earlier: false, cleared: 20, out: [] }),
  ], [false, false, true, true, true, false]);
  check("E cleanTryKeys: strings of the key shape, deduped; refuses non-arrays, empty, bad keys, too many", [
    cleanTryKeys([RUN, RUN, `${SWAP}#2`, "frame:x1"]),
    cleanTryKeys([]),
    cleanTryKeys("x"),
    cleanTryKeys([RUN, 3]),
    cleanTryKeys(["a b"]),
    cleanTryKeys(["x".repeat(101)]),
    cleanTryKeys(Array.from({ length: SESSION_LIMITS.removeAtOnce + 1 }, (_, i) => `k${i}`)),
    cleanTryKeys(Array.from({ length: SESSION_LIMITS.removeAtOnce }, (_, i) => `k${i}`))?.length,
  ], [[RUN, `${SWAP}#2`, "frame:x1"], null, null, null, null, null, null, SESSION_LIMITS.removeAtOnce]);
  const big = Array.from({ length: SESSION_LIMITS.out }, (_, i) => `o${i}`);
  check("E withOut: adds deduped, the newest last, capped (the oldest go); readOut keeps valid keys only", [
    withOut(undefined, ["a", "b"]),
    withOut(["a", "b"], ["b", "c"]),
    withOut(big, ["new"]).length,
    withOut(big, ["new"])[0],
    withOut(big, ["new"]).at(-1),
    readOut(["a", 5, "b c", "d"]),
    readOut("a") ?? null,
    readOut([]) ?? null,
  ], [["a", "b"], ["a", "b", "c"], SESSION_LIMITS.out, "o1", "new", ["a", "d"], null, null]);
  const ses = (id: string, name: string, earlier: boolean, at: number, out?: string[]): StudioSession => ({ id, name, studio: "image", earlier, at, ...(out ? { out } : {}) });
  const folded = mergeUnifiedSessions([ses(S1, "Session 1", true, 100, ["a"]), ses(S2, "Session 1", true, 200, ["b", "a"])]);
  const plain = mergeUnifiedSessions([ses(S1, "Session 1", true, 100), ses(S2, "Session 1", true, 200)]);
  check("E mergeUnifiedSessions: the folded session's out = every folded row's; none when none had any", [folded[0].out ?? null, plain[0].out ?? null], [["b", "a"], null]);
  check("E words: the ask and the toast", [SESSION_WORDS.removeAsk(1, "Session 2"), SESSION_WORDS.removeAsk(3, "Session 2"), SESSION_WORDS.removed, SESSION_WORDS.removedLine], [
    "Remove 1 try from “Session 2”?",
    "Remove 3 tries from “Session 2”?",
    "Removed from session",
    "They stay in History and All generations.",
  ]);
  const play = readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8");
  const bar = readFileSync("src/components/trending/TrendingSelect.tsx", "utf8");
  const rm = readFileSync("src/components/studio/play/session/RemoveTries.tsx", "utf8");
  const hook = readFileSync("src/components/studio/play/session/useSessions.ts", "utf8");
  const route = readFileSync("src/app/api/studio/sessions/route.ts", "utf8");
  const runsSrc = readFileSync("src/components/studio/play/useStudioRuns.ts", "utf8");
  check("E wiring: Unselect with its hover line, Remove asks inline (no native confirm), the hook, the route, the strip filters", [
    play.includes('clearAs={{ label: "Unselect", say: "Untick every picked try (nothing is deleted)" }}'),
    bar.includes("{clearAs?.label ?? TR_COPY.clear}"),
    play.includes("sessions.removeTries(open.id, [...picked])") && play.includes("setPicked(new Set())"),
    // OP9 A1 repin: the strip's SR2 filter is outOfStrip (isOut, except the try opened by its link)
    play.includes(".filter((t) => !outOfStrip(sf, t))"),
    rm.includes('className="st-sesssure" role="alertdialog"') && !/\b(confirm|alert|prompt)\(/.test(rm) && rm.includes("aria-disabled={off}"),
    hook.includes("removeTries") && hook.includes("remove: ks") && hook.includes('failed("Not removed")'),
    route.includes("removeFromSession(createAdminClient(), user.id, body.id, body.remove, body.mergedIds)"),
    runsSrc.includes("outOfStrip(filter, t)"),
  ], [true, true, true, true, true, true, true, true]);
}

// ── F · SR3 Right-click a try = Select ───────────────────────────────────────────────────────────────────────────────
{
  const play = readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8");
  const at = play.indexOf("onContextMenu={(e) => {", play.indexOf('className={`bp-strip'));
  const menu = at < 0 ? "" : play.slice(at, at + 700);
  check("F wiring: the strip's right-click on a try picks it (Select on, or a toggle while picking); not a try = the browser's menu; Select's hover tip says so", [
    at > 0,
    menu.includes("const key = tryKeyOf(e.target as HTMLElement);") && menu.includes("if (!key) return;"),
    menu.indexOf("if (!key) return;") < menu.indexOf("e.preventDefault();"),
    menu.includes("if (picked) pickTry(key);"),
    menu.includes("setPicked(new Set([key]));") && menu.includes("setPickedIn(sessions.open?.id ?? null);"),
    play.includes('{...tipAttrs({ name: "Select", say: "Pick tries to save or download them, or right-click a try." })}'),
  ], [true, true, true, true, true, true]);
  // SB-CSS (2026-12-13): the strip's set bar and tile marks are Trending's parts (trending.css .tr-setbar / .ln / .tr-chk /
  // .tr-sv): the Studio loads their sheet itself — the Trending tab stays lazy (OP3), so it can't bring it any more
  const marks = readFileSync("src/components/studio/play/session/TileMarks.tsx", "utf8");
  const pane = readFileSync("src/components/studio/play/source/SourcePane.tsx", "utf8");
  check("F the set bar and the tiles' marks have their sheet on /studio (StudioPlay + TileMarks import trending.css; the Trending tab stays lazy)", [
    play.includes('import "@/components/trending/trending.css";'),
    marks.includes('import "@/components/trending/trending.css";'),
    pane.includes('dynamic(() => import("./trending/TrendingSource")') && !/^import TrendingSource /m.test(pane),
  ], [true, true, true]);
  // SR3b: Escape leaves Select exactly like Done, unless a field, a menu / popover / confirm, a modal or a lightbox owns it
  const fx = play.indexOf("const picking = !!picked;");
  const esc = fx < 0 ? "" : play.slice(fx, fx + 800);
  const owners = /const ESC_OWNERS = '([^']*)'/.exec(play)?.[1] ?? "";
  check("F SR3b: Escape = Done (setPicked(null)) while picking; guarded by defaultPrevented, an editable target and an open owner (read in capture and again in bubble); tips do not block it", [
    fx > 0 && play.includes("onDone={() => setPicked(null)}"),
    esc.includes("if (!picking) return;") && esc.includes("}, [picking]);"),
    esc.includes('window.addEventListener("keydown", look, true);') && esc.includes('window.addEventListener("keydown", onKey);'),
    esc.includes('if (e.key === "Escape") taken = escTaken(e);'),
    esc.includes('if (e.key !== "Escape" || taken || escTaken(e)) return;') && esc.includes("setPicked(null);"),
    esc.includes('window.removeEventListener("keydown", look, true);') && esc.includes('window.removeEventListener("keydown", onKey);'),
    !/preventDefault|stopPropagation/.test(esc),
    play.includes("e.defaultPrevented || e.isComposing || (!!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) || !!document.querySelector(ESC_OWNERS)"),
    ['[role="dialog"]', '[role="alertdialog"]', '[role="menu"]', '[role="listbox"]', '[aria-modal="true"]', ".hl-pop:not(.ui-tip)", ".rs-modal-ov", "[data-lightbox]", "[data-save-picker]", "[data-library-host] > *"].every((s) => owners.includes(s)),
  ], [true, true, true, true, true, true, true, true, true]);
  // the owners it relies on still look like that (AnchoredPop = the session menu, template picker, filter, Remove confirm)
  const pop = readFileSync("src/components/ui/AnchoredPop.tsx", "utf8");
  const tips = readFileSync("src/components/ui/HoverTips.tsx", "utf8");
  const lb = readFileSync("src/components/lightbox/Lightbox.tsx", "utf8");
  const dlg = readFileSync("src/components/ui/Dialog.tsx", "utf8");
  check("F SR3b owners: AnchoredPop is .hl-pop with a role; the hover tip is .hl-pop.ui-tip; the lightbox has data-lightbox; the confirm dialog is .rs-modal-ov", [
    pop.includes('className={`hl-pop ${className}`}') && pop.includes('role = "menu"'),
    tips.includes('className="hl-pop ui-tip"'),
    lb.includes("data-lightbox onClick"),
    dlg.includes('<div className="rs-modal-ov"'),
  ], [true, true, true, true]);
}

// ── G · SM1 the maker, "Only my sessions", a manager's Delete ────────────────────────────────────────────────────────
{
  const ME = "aaaaaaaa-0000-4000-8000-000000000001";
  const ADAM = "aaaaaaaa-0000-4000-8000-000000000002";
  const ACC = "aaaaaaaa-0000-4000-8000-0000000000ac";
  const ses = (id: string, by?: string): StudioSession => ({ id, name: id, studio: "image", earlier: false, at: Number(id.slice(-2)), ...(by ? { by } : {}) });
  const ids = (l: readonly { id: string }[]) => l.map((x) => x.id);
  const list = [ses("s-01"), ses("s-02", ADAM), ses("s-03", ME), ses("s-04", ADAM), ses("s-05", ME)];
  check("G shownSessions: off → all; on → mine + the open one; on with none of mine → all", [
    ids(shownSessions(list, ME, false, "s-02")),
    ids(shownSessions(list, ME, true, "s-05")),
    ids(shownSessions(list, ME.toUpperCase(), true, "s-02")),
    ids(shownSessions(list, "aaaaaaaa-0000-4000-8000-000000000009", true, "s-02")),
  ], [["s-01", "s-02", "s-03", "s-04", "s-05"], ["s-03", "s-05"], ["s-02", "s-03", "s-05"], ["s-01", "s-02", "s-03", "s-04", "s-05"]]);
  check("G mayDeleteSession: an owner any (no maker too); a manager only their own, never one with no maker", [
    mayDeleteSession(ses("x", ADAM), { id: ME, role: "owner" }),
    mayDeleteSession(ses("x"), { id: ME, role: "owner" }),
    mayDeleteSession(ses("x", ME), { id: ME.toUpperCase(), role: "manager" }),
    mayDeleteSession(ses("x", ADAM), { id: ME, role: "manager" }),
    mayDeleteSession(ses("x"), { id: ME, role: "manager" }),
    mayDeleteSession(ses("x"), { id: "", role: "manager" }),
  ], [true, true, true, false, false, false]);

  // the server, over a fake workflow_presets: what is written and what a manager may delete
  type R = { id: string; user_id: string; workflow_slug: string; name: string; values: Record<string, unknown>; created_at: string };
  const rows: R[] = [];
  const at = (n: number) => new Date(Date.UTC(2026, 11, 12, 0, 0, n)).toISOString();
  const S_ME = "bbbbbbbb-0000-4000-8000-000000000001", S_ADAM = "bbbbbbbb-0000-4000-8000-000000000002", S_OLD = "bbbbbbbb-0000-4000-8000-000000000003";
  rows.push(
    { id: S_ADAM, user_id: ACC, workflow_slug: "studio:session", name: "Session 2", values: { studio: "image", by: ADAM }, created_at: at(2) },
    { id: S_OLD, user_id: ACC, workflow_slug: "studio:session", name: "Session 3", values: { studio: "image" }, created_at: at(3) },
  );
  const fake = () => {
    type F = [string, string, unknown];
    const q = { mode: "select" as "select" | "insert" | "delete", filters: [] as F[], ins: null as R | null };
    const val = (r: R, col: string) => (col.startsWith("values->>") ? r.values[col.slice(9)] : (r as unknown as Record<string, unknown>)[col]);
    const hit = (r: R) => q.filters.every(([op, col, v]) => (op === "in" ? (v as unknown[]).includes(val(r, col)) : val(r, col) === v));
    const run = () => {
      if (q.mode === "insert") {
        rows.push(q.ins!);
        return { data: [q.ins], error: null };
      }
      const got = rows.filter(hit);
      if (q.mode === "delete") for (const r of got) rows.splice(rows.indexOf(r), 1);
      return { data: got, error: null };
    };
    const b = {
      select: () => b,
      insert: (r: R) => ((q.mode = "insert"), (q.ins = r), b),
      delete: () => ((q.mode = "delete"), b),
      eq: (c: string, v: unknown) => (q.filters.push(["eq", c, v]), b),
      in: (c: string, v: unknown[]) => (q.filters.push(["in", c, v]), b),
      order: () => b,
      limit: () => b,
      single: async () => ({ data: run().data[0] ?? null, error: null }),
      then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, no),
    };
    return b;
  };
  const admin = { from: (t: string) => (t === "workflow_runs" ? runsFake([]) : fake()) } as unknown as SupabaseClient;
  const made = await createSession(admin, ACC, ME, "all", "Mine", S_ME);
  const listed = await listSessions(admin, ACC, "all");
  check("G createSession keeps the person as values.by; the list reads it back (none on a session made before)", [
    made.by,
    rows.find((r) => r.id === S_ME)?.values.by,
    listed.map((x) => [x.name, x.by ?? null]),
  ], [ME, ME, [["Session 2", ADAM], ["Session 3", null], ["Mine", ME]]]);
  const refusedOf = async (f: () => Promise<boolean>) => {
    try {
      return await f();
    } catch (e) {
      return e instanceof SessionRefusal ? e.status : String(e);
    }
  };
  const manager = { id: ME, role: "manager" as const };
  check("G deleteSession: a manager is refused Adam's and an unrecorded one (403, nothing goes), deletes their own; 404 = false", [
    await refusedOf(() => deleteSession(admin, ACC, manager, S_ADAM)),
    await refusedOf(() => deleteSession(admin, ACC, manager, S_OLD)),
    await refusedOf(() => deleteSession(admin, ACC, manager, S_ME, [S_OLD])),
    rows.length,
    await refusedOf(() => deleteSession(admin, ACC, manager, S_ME)),
    await refusedOf(() => deleteSession(admin, ACC, manager, "bbbbbbbb-0000-4000-8000-0000000000ff")),
    await refusedOf(() => deleteSession(admin, ACC, { id: ME, role: "owner" }, S_ADAM)),
    rows.map((r) => r.id),
  ], [403, 403, 403, 3, true, false, true, [S_OLD]]);
  check("G words: the refusal and the menu's", [SESSION_WORDS.mine, SESSION_WORDS.notYours, SESSION_WORDS.noneMine], ["Only my sessions", "Only an owner can delete a session someone else made", "You have not made a session yet"]);

  // the page: the menu offers the filter, Delete follows canDelete, the route hands in the person and the role
  const tabs = readFileSync("src/components/studio/play/session/SessionTabs.tsx", "utf8");
  const hook = readFileSync("src/components/studio/play/session/useSessions.ts", "utf8");
  const route = readFileSync("src/app/api/studio/sessions/route.ts", "utf8");
  check("G wiring: chips = s.shown; Delete = s.canDelete; the menu's checkbox row; the hook's rule; the route's actor + role", [
    tabs.includes("sessionOrder(s.shown)") && tabs.includes("s.canDelete(of?.id"),
    tabs.includes('role="menuitemcheckbox"') && tabs.includes("aria-checked={s.mine.on}") && tabs.includes("s.mine.set(!s.mine.on)"),
    hook.includes("mayDeleteSession(x, { id: me, role: team.role })") && hook.includes("shownSessions(list, me, mineOn"),
    route.includes("createSession(createAdminClient(), user.id, user.actorId,") && route.includes("{ id: user.actorId, role: user.role }"),
  ], [true, true, true, true]);

  // H · SN1 (12-13, Bartolic): a new session is named after the person who makes it — "Daniel session N", the lowest
  // number free among their own; no name → "Session N" as before
  check("H nextSessionName: after the maker (first letter capital, lowest free among their own; others' and old names don't count); no name → Session N", [
    nextSessionName([], "daniel"),
    nextSessionName([{ name: "Daniel session 1" }, { name: "daniel session 3" }, { name: "Adam session 2" }, { name: "Session 2" }], "daniel"),
    nextSessionName([{ name: "Daniel session 1" }], "Adam"),
    nextSessionName([{ name: "Session 1" }, { name: "Session 2" }], "  "),
    nextSessionName([{ name: "Session 1" }]),
    nextSessionName([{ name: "A.b session 1" }, { name: "Axb session 2" }], "a.b"),
  ], ["Daniel session 1", "Daniel session 2", "Adam session 1", "Session 3", "Session 2", "A.b session 2"]);
  const byName = await createSession(admin, ACC, ADAM, "all", undefined, "bbbbbbbb-0000-4000-8000-000000000011", "adam");
  const noName = await createSession(admin, ACC, ME, "all", undefined, "bbbbbbbb-0000-4000-8000-000000000012", null);
  check("H createSession with no name given: after the person's name; none → Session N", [byName.name, noName.name], ["Adam session 1", "Session 1"]);
  check("H wiring: the page names a new session after the person; the route hands the server their name", [
    hook.includes("nextSessionName(list, team.actor.name)"),
    route.includes("body?.id, user.actorName)"),
  ], [true, true]);
}

// ── I · BS1 a session with a try still running stays; a try whose session is gone joins the one you are in ──────────
{
  const ACC = "aaaaaaaa-0000-4000-8000-0000000000ac";
  const ME = "aaaaaaaa-0000-4000-8000-000000000001";
  const S1 = "cccccccc-0000-4000-8000-000000000001"; // Session 1 (earlier)
  const S2 = "cccccccc-0000-4000-8000-000000000002"; // mine, cleared at 100 s, one try taken out
  const S3 = "cccccccc-0000-4000-8000-000000000003"; // mine, empty
  const GONE = "cccccccc-0000-4000-8000-0000000000ff";
  const t = (n: number) => new Date(Date.UTC(2026, 11, 13, 0, 0, n)).toISOString();
  const ses = (id: string, more: Partial<StudioSession> = {}): StudioSession => ({ id, name: id.slice(-2), studio: "image", earlier: false, at: 1, ...more });
  // pure: the strip's rule
  const R = (id: string, session: string | null, at: number, page: string | null = null) => ({ id, session, at, page });
  const s2 = ses(S2, { cleared: Date.parse(t(100)), out: ["r-out"] });
  check("I busyCount: stamped there; after a Clear only what came after; taken out by hand not; no stamp = a first session's (a strip try only); a folded id", [
    busyCount([R("a", S2, Date.parse(t(200)))], [s2]),
    busyCount([R("a", S2, Date.parse(t(50)))], [s2]),
    busyCount([R("r-out", S2, Date.parse(t(200)))], [s2]),
    busyCount([R("a", null, 1), R("b", null, 1, "helper"), R("c", null, 1, "carousel-step")], [ses(S1, { earlier: true })]),
    busyCount([R("a", null, 1)], [s2]),
    busyCount([R("a", GONE, 1), R("b", S3, 1)], [ses(S1, { mergedIds: [GONE] })]),
  ], [1, 0, 0, 2, 0, 1]);
  check("I words: the tag and the why", [SESSION_WORDS.busyTag(2), SESSION_WORDS.busy(1), SESSION_WORDS.busy(3), SESSION_WORDS.mineOn], [
    "2 running",
    "A try in it is still running. Delete it once it finishes.",
    "3 tries in it are still running. Delete it once they finish.",
    "Only the sessions you made are shown. Turn it off in ⋯",
  ]);

  // the server, over fake sessions + runs
  type P = { id: string; user_id: string; workflow_slug: string; name: string; values: Record<string, unknown>; created_at: string };
  const presets: P[] = [
    { id: S1, user_id: ACC, workflow_slug: "studio:session", name: "Session 1", values: { studio: "image", earlier: true }, created_at: t(1) },
    { id: S2, user_id: ACC, workflow_slug: "studio:session", name: "Daniel session 1", values: { studio: "image", by: ME, cleared: Date.parse(t(100)), out: ["dddddddd-0000-4000-8000-0000000000a9"] }, created_at: t(2) },
    { id: S3, user_id: ACC, workflow_slug: "studio:session", name: "Daniel session 2", values: { studio: "image", by: ME }, created_at: t(3) },
  ];
  const presetsFake = () => {
    const f: [string, string, unknown][] = [];
    let del = false;
    const val = (r: P, c: string) => (c.startsWith("values->>") ? r.values[c.slice(9)] : (r as unknown as Record<string, unknown>)[c]);
    const run = () => {
      const got = presets.filter((r) => f.every(([op, c, v]) => (op === "in" ? (v as unknown[]).includes(val(r, c)) : val(r, c) === v)));
      if (del) for (const r of got) presets.splice(presets.indexOf(r), 1);
      return { data: got, error: null };
    };
    const b = {
      select: () => b,
      delete: () => ((del = true), b),
      eq: (c: string, v: unknown) => (f.push(["eq", c, v]), b),
      in: (c: string, v: unknown[]) => (f.push(["in", c, v]), b),
      order: () => b,
      limit: () => b,
      then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, no),
    };
    return b;
  };
  const run = (id: string, status: string, session: string | null, at: number, more: Record<string, unknown> = {}): RunRow => ({
    id,
    user_id: ACC,
    status,
    parent_run_id: null,
    created_at: t(at),
    params: { source: "studio", note: "Studio · x", studio: { model: "m", ...(session ? { session } : {}), ...more } },
  });
  const R1 = "dddddddd-0000-4000-8000-0000000000a1", R2 = "dddddddd-0000-4000-8000-0000000000a2", R3 = "dddddddd-0000-4000-8000-0000000000a3";
  const R4 = "dddddddd-0000-4000-8000-0000000000a4", R5 = "dddddddd-0000-4000-8000-0000000000a5", ROUT = "dddddddd-0000-4000-8000-0000000000a9";
  const runs: RunRow[] = [
    run(R1, "running", S3, 300), // S3 busy
    run(R2, "queued", S2, 50), // S2: made before its Clear → not in it
    run(ROUT, "running", S2, 300), // S2: taken out by hand → not in it
    run(R3, "done", GONE, 10), // its session was deleted
    run(R4, "running", GONE, 20), // its session was deleted, still running (from before BS1)
    run(R5, "done", S2, 200), // held by S2
  ];
  const admin = { from: (tb: string) => (tb === "workflow_runs" ? runsFake(runs) : presetsFake()) } as unknown as SupabaseClient;
  const owner = { id: ME, role: "owner" as const };
  const tryDel = async (id: string, who: { id: string; role: "owner" | "manager" } = owner) => {
    try {
      return await deleteSession(admin, ACC, who, id);
    } catch (e) {
      return e instanceof SessionRefusal ? [e.status, e.message] : String(e);
    }
  };
  check("I runningInSession: S3 1 · S2 0 (before its Clear, taken out) · Session 1 0 · a gone one null", [
    await runningInSession(admin, ACC, S3),
    await runningInSession(admin, ACC, S2),
    await runningInSession(admin, ACC, S1),
    await runningInSession(admin, ACC, GONE),
  ], [1, 0, 0, null]);
  check("I deleteSession: refused while a try in it runs — the owner too, a manager too (409, it stays); once it finished it goes", [
    await tryDel(S3),
    await tryDel(S3, { id: ME, role: "manager" }),
    presets.some((p) => p.id === S3),
    (runs.find((r) => r.id === R1)!.status = "done") && (await tryDel(S3)),
    presets.some((p) => p.id === S3),
  ], [[409, SESSION_WORDS.busy(1)], [409, SESSION_WORDS.busy(1)], true, true, false]);
  const adoptOf = async (id: string, runId: string) => {
    try {
      return (await adoptTry(admin, ACC, id, runId))?.id ?? null;
    } catch (e) {
      return e instanceof SessionRefusal ? e.status : String(e);
    }
  };
  const stampOf = (id: string) => (runs.find((r) => r.id === id)!.params.studio as Record<string, unknown>).session;
  check("I adoptTry: a try whose session is gone moves to this one (its stamp); one a session holds, or still running, stays (409); no such session → null", [
    await adoptOf(S2, R3),
    stampOf(R3),
    (runs.find((r) => r.id === R3)!.params.studio as Record<string, unknown>).model,
    await adoptOf(S1, R5),
    stampOf(R5),
    await adoptOf(S2, R4),
    stampOf(R4),
    await adoptOf(GONE, R3),
    await adoptOf(S2, "dddddddd-0000-4000-8000-0000000000ee"),
  ], [S2, S2, "m", 409, S2, 409, GONE, null, 404]);

  // the page: the menu asks before it offers Delete; the tag beside ⋯; the opened try's rule; the route
  const tabs = readFileSync("src/components/studio/play/session/SessionTabs.tsx", "utf8");
  const play = readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8");
  const route = readFileSync("src/app/api/studio/sessions/route.ts", "utf8");
  check("I wiring: Delete off while busy with its tag + why; the tag beside ⋯; a homeless opened try adopted; the route's busy + adopt", [
    tabs.includes("const deletable = s.canDelete(of?.id ?? \"\") && !busyN;") && tabs.includes("SESSION_WORDS.busyTag(busyN)") && tabs.includes("SESSION_WORDS.busy(busyN)"),
    tabs.includes('{s.mine.on ? (') && tabs.includes('className="st-sessmine"'),
    play.includes("if (to && !holderOf(opened.session, sessList)) adoptTry(to, opened.id);"),
    route.includes("runningInSession(createAdminClient(), user.id,") && route.includes("adoptTry(createAdminClient(), user.id, body.id, body.adopt)"),
  ], [true, true, true, true]);
}

console.log(`unified-studio golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);

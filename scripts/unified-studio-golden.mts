// US1 · Unified Studio golden (2026-12-05): offline checks covering the Image + Video Studio merge.
//   A  Navigation: Studio is a single plain tab → /studio; /studio, /studio/images, /studio/videos all light Studio
//   B  Routes: /studio renders unified StudioPlay (with all CSS imports); /studio/images & /studio/videos redirect cleanly
//   C  Sessions: mergeUnifiedSessions folds duplicate untouched earlier "Session 1" rows without losing renamed sessions,
//      preserves clear/delete semantics, and inSession matches primary + mergedIds
//   D  EnginePicker & StudioPlay wiring: Image | Video tabs inside EnginePicker, unified tries strip, in-place Make video
//   E  SR2 (2026-12-06): Select › Unselect + Remove from session — a session's `out` (tile keys) leaves tries out of it
//   F  SR3 (2026-12-06): a right-click on a try in the strip = Select with that try picked (a toggle while picking)
//      SR3b: Escape leaves Select like Done, unless a field, a menu / popover, a modal or a lightbox owns that Escape

import { readFileSync } from "node:fs";
import { destOf, groupOf, groupTitleOf, STRIP_GROUPS, STRIP_TABS } from "@/components/shell/dest";
import { SESSION_LIMITS, SESSION_WORDS, cleanTryKeys, inSession, isOut, readOut, withOut, type StudioSession } from "@/lib/studio/session";
import { mergeUnifiedSessions, readStudioScope } from "@/lib/studio/sessions";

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

console.log(`unified-studio golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);

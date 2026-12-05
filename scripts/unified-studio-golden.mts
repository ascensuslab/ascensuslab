// US1 · Unified Studio golden (2026-12-05): offline checks covering the Image + Video Studio merge.
//   A  Navigation: Studio is a single plain tab → /studio; /studio, /studio/images, /studio/videos all light Studio
//   B  Routes: /studio renders unified StudioPlay (with all CSS imports); /studio/images & /studio/videos redirect cleanly
//   C  Sessions: mergeUnifiedSessions folds duplicate untouched earlier "Session 1" rows without losing renamed sessions,
//      preserves clear/delete semantics, and inSession matches primary + mergedIds
//   D  EnginePicker & StudioPlay wiring: Image | Video tabs inside EnginePicker, unified tries strip, in-place Make video

import { readFileSync } from "node:fs";
import { destOf, groupOf, groupTitleOf, STRIP_GROUPS, STRIP_TABS } from "@/components/shell/dest";
import { inSession, type StudioSession } from "@/lib/studio/session";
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

console.log(`unified-studio golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);

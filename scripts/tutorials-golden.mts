// TU3 (2026-12-15): the Tutorials page's pure rules (src/lib/tutorials/videos.ts) — the slots in his order, the count,
// which links play and how. Run: npm run tutorials:golden
import { embedOf, playingSrc, recordableSlot, recordedOf, TUTORIAL_SECTIONS } from "@/lib/tutorials/videos";
import { pushedOf } from "@/components/shell/PhoneStrip";
import { destOf, TUTORIALS_HREF } from "@/components/shell/dest";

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

const S = "https://storage.example.com";
const LOOM = "3f3d2b56db7d4092b7ba466ebf9c232d";

check("A the sections and slots, in his order", TUTORIAL_SECTIONS.map((s) => [s.label, s.slots.map((x) => x.title)]), [
  ["The app", ["Trending Hub", "Studio", "Media", "Playground"]],
  ["Image Studio", ["Pose control", "Describe & generate", "Picture models"]],
  ["Video Studio", ["Motion control", "Video models"]],
  ["Later", ["Claude connector"]],
]);
check("A ids are unique", new Set(TUTORIAL_SECTIONS.flatMap((s) => s.slots.map((x) => x.id))).size, 10);
check("B nine to record; the Claude connector takes no link", [recordedOf({}), recordableSlot("claude-connector"), recordableSlot("nope"), recordableSlot("studio")?.title], [
  { done: 0, total: 9 }, null, null, "Studio",
]);
check("B the count reads the links", recordedOf({ studio: { url: "x", at: "", by: null }, trending: { url: "", at: "", by: null } }), { done: 1, total: 9 });

check("C Loom: share, share with a title and ?sid, embed → the embed player", [
  embedOf(`https://www.loom.com/share/${LOOM}`, S),
  embedOf(`https://www.loom.com/share/Studio-tour-${LOOM}?sid=abc`, S)?.kind === "frame" ? embedOf(`https://www.loom.com/share/Studio-tour-${LOOM}?sid=abc`, S)!.src : null,
  embedOf(`https://loom.com/embed/${LOOM.toUpperCase()}`, S)?.kind === "frame" ? embedOf(`https://loom.com/embed/${LOOM.toUpperCase()}`, S)!.src : null,
], [
  { kind: "frame", src: `https://www.loom.com/embed/${LOOM}`, from: "Loom" },
  `https://www.loom.com/embed/${LOOM}`,
  `https://www.loom.com/embed/${LOOM}`,
]);
const yt = (u: string) => {
  const e = embedOf(u, S);
  return e && e.kind === "frame" ? e.src : null;
};
check("C YouTube: watch, youtu.be, shorts, embed, m. → youtube-nocookie", [
  yt("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10"),
  yt("https://youtu.be/dQw4w9WgXcQ?si=x"),
  yt("https://www.youtube.com/shorts/dQw4w9WgXcQ"),
  yt("https://www.youtube.com/embed/dQw4w9WgXcQ"),
  yt("https://m.youtube.com/watch?v=dQw4w9WgXcQ"),
], Array(5).fill("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"));
check("C our own video files play in a <video>; other files and hosts don't", [
  embedOf(`${S}/uploads/a/b/tutorial.mp4`, S),
  embedOf(`${S}/uploads/a/b/tutorial.MOV?x=1`, S),
  embedOf(`${S}/uploads/a/b/pic.png`, S),
  embedOf("https://evil.example.com/a.mp4", S),
  embedOf(`${S}/uploads/%2e%2e/a.mp4`, S),
], [
  { kind: "file", src: `${S}/uploads/a/b/tutorial.mp4` },
  { kind: "file", src: `${S}/uploads/a/b/tutorial.MOV` },
  null, null, null,
]);
check("C refused: http, a userinfo, a bad id, a Loom page that isn't a video, not a string, too long", [
  embedOf(`http://www.loom.com/share/${LOOM}`, S),
  embedOf(`https://me:pw@www.loom.com/share/${LOOM}`, S),
  embedOf("https://www.loom.com/share/abc", S),
  embedOf(`https://www.loom.com/looms/${LOOM}`, S),
  embedOf("https://www.youtube.com/watch?v=short", S),
  embedOf("https://www.youtube.com/@channel", S),
  embedOf(42, S),
  embedOf(`https://youtu.be/dQw4w9WgXcQ?${"a".repeat(2100)}`, S),
  embedOf("not a link", S),
], Array(9).fill(null));
check("D the press plays: Loom without its top bar, YouTube from the same channel", [
  playingSrc({ kind: "frame", src: `https://www.loom.com/embed/${LOOM}`, from: "Loom" }),
  playingSrc({ kind: "frame", src: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ", from: "YouTube" }),
  playingSrc({ kind: "file", src: `${S}/a.mp4` }),
], [
  `https://www.loom.com/embed/${LOOM}?autoplay=1&hideEmbedTopBar=true`,
  "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0",
  `${S}/a.mp4`,
]);
check("E the address: no top tab lit, the phone's pushed screen named Tutorials", [TUTORIALS_HREF, destOf("/tutorials"), pushedOf("/tutorials")], [
  "/tutorials", null, { title: "Tutorials", back: "/trending" },
]);

console.log(`tutorials golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);

// TU3 (2026-12-15): the Tutorials page's pure rules (src/lib/tutorials/videos.ts) — the slots in his order, the count,
// which links play and how. Run: npm run tutorials:golden
import { checkTutorialInput, embedOf, nextOrderIn, playingSrc, recordedOf, sectionsOf, TUTORIAL_PLAN, type Tutorial } from "@/lib/tutorials/videos";
import { destOf, groupOf, STRIP_GROUPS } from "@/components/shell/dest";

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

check("A the plan: his videos in his order, by section", sectionsOf(TUTORIAL_PLAN).map((s) => [s.label, s.items.map((x) => x.title)]), [
  ["The app", ["Trending Hub", "Studio", "Media", "Playground"]],
  ["Image Studio", ["Pose control", "Describe & generate", "Picture models"]],
  ["Video Studio", ["Motion control", "Video models"]],
  ["Later", ["Claude connector"]],
]);
check("A plan ids are unique and none has a video", [new Set(TUTORIAL_PLAN.map((t) => t.id)).size, TUTORIAL_PLAN.every((t) => t.url === null)], [10, true]);
check("A an empty section stays (an owner can add to it); a section's order wins over the list's", sectionsOf([
  { id: "b", section: "video", title: "B", sub: "", url: null, order: 20 },
  { id: "a", section: "video", title: "A", sub: "", url: null, order: 10 },
]).map((s) => [s.key, s.items.map((x) => x.id)]), [["app", []], ["image", []], ["video", ["a", "b"]], ["later", []]]);
const T = (id: string, section: Tutorial["section"], url: string | null): Tutorial => ({ id, section, title: id, sub: "", url, order: 10 });
check("B the count: nine to record in the plan; Later is never counted; a video ticks", [
  recordedOf(TUTORIAL_PLAN),
  recordedOf([T("a", "app", "https://youtu.be/dQw4w9WgXcQ"), T("b", "image", null), T("c", "later", "https://youtu.be/dQw4w9WgXcQ")]),
  recordedOf([]),
], [{ done: 0, total: 9 }, { done: 1, total: 2 }, { done: 0, total: 0 }]);
check("B the next order is after the section's last", [nextOrderIn(TUTORIAL_PLAN, "app"), nextOrderIn(TUTORIAL_PLAN, "later"), nextOrderIn([], "video")], [50, 20, 10]);
check("B an owner's input, checked", [
  checkTutorialInput({ title: "  Qwen   2.1 ", sub: " the swap ", section: "image", url: `${S}/uploads/a/qwen.mp4` }, S),
  checkTutorialInput({ title: "Saving", section: "app", url: "" }, S),
  checkTutorialInput({ title: "", section: "app" }, S).ok,
  checkTutorialInput({ title: "x".repeat(81), section: "app" }, S).ok,
  checkTutorialInput({ title: "Krea 2", section: "nowhere" }, S).ok,
  checkTutorialInput({ title: "Krea 2", section: "image", url: "https://vimeo.com/1" }, S).ok,
], [
  { ok: true, title: "Qwen 2.1", sub: "the swap", section: "image", url: `${S}/uploads/a/qwen.mp4` },
  { ok: true, title: "Saving", sub: "", section: "app", url: null },
  false, false, false, false,
]);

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
check("E the tab: after the Playground, lit on /tutorials", [STRIP_GROUPS.map((g) => g.label).slice(-2), destOf("/tutorials"), groupOf(destOf("/tutorials"))], [
  ["Playground", "Tutorials"], "tutorials", "tutorials",
]);

console.log(`tutorials golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);

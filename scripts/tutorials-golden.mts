// TU3 (2026-12-15): the Tutorials page's rules (src/lib/tutorials/videos.ts, the store's row reader) — the sections in
// his order, which tutorial the player shows and what comes next, which files play, the player's clock and speeds, and
// TU3d's "nothing to add on the page"; TU3e's subtitles (which files, how they read, the line said) and no chapter rows
// under a tile. Run: npm run tutorials:golden
import { readFileSync, existsSync } from "node:fs";
import {
  chapterAt,
  chaptersOf,
  clockOf,
  cueAt,
  fileOf,
  inOrder,
  nextOf,
  nextSpeed,
  parseVtt,
  pickedOf,
  sectionsOf,
  subtitlesOf,
  TUTORIAL_PLAN,
  TUTORIALS_COPY,
  type Tutorial,
} from "@/lib/tutorials/videos";
import { tutorialOfRow } from "@/lib/tutorials/videosStore";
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
const T = (id: string, section: Tutorial["section"], order: number, url: string | null, seconds = 0): Tutorial => ({ id, section, title: id, url, order, seconds, chapters: [], subtitles: [] });

check("A the plan: his videos in his order, by section (TU3d: no Later, no Claude connector)", sectionsOf(TUTORIAL_PLAN).map((s) => [s.label, s.items.map((x) => x.title)]), [
  ["The app", ["Trending Hub", "Studio", "Media", "Playground"]],
  ["Image Studio", ["Pose control", "Describe & generate", "Picture models"]],
  ["Video Studio", ["Motion control", "Video models"]],
]);
check("A plan ids are unique; none has a video, a length or chapters", [new Set(TUTORIAL_PLAN.map((t) => t.id)).size, TUTORIAL_PLAN.every((t) => t.url === null && t.seconds === 0 && t.chapters.length === 0 && t.subtitles.length === 0)], [9, true]);
const L = [T("b", "video", 20, `${S}/b.mp4`), T("a", "video", 10, null), T("s", "app", 20, `${S}/s.mp4`), T("t", "app", 10, null), T("p", "image", 10, `${S}/p.mp4`)];
check("A a section with nothing is left out; each in its own order", sectionsOf([T("a", "video", 20, null), T("b", "video", 10, null)]).map((s) => [s.key, s.items.map((x) => x.id)]), [["video", ["b", "a"]]]);
check("A the page's order runs section by section", inOrder(L).map((t) => t.id), ["t", "s", "p", "a", "b"]);

check("B the player shows the one asked for (?v=) when it has a video, else the first with one", [
  pickedOf(L, "b")?.id, pickedOf(L, null)?.id, pickedOf(L, "a")?.id, pickedOf(L, "nope")?.id, pickedOf([T("x", "app", 10, null)], null),
], ["b", "s", "s", "s", null]);
check("B Up next skips the ones not recorded; nothing after the last", [nextOf(L, "s")?.id, nextOf(L, "p")?.id, nextOf(L, "b"), nextOf(L, "a")], ["p", "b", null, null]);

check("C our own video files play; other hosts, pages, climbs and junk don't", [
  fileOf(`${S}/uploads/a/1.mp4`, S), fileOf(`${S}/uploads/a/1.mp4?x=1#t`, S), fileOf(`${S}/a.webm`, S),
  fileOf(`${S}/a.png`, S), fileOf("https://evil.example.com/a.mp4", S), fileOf(`http://storage.example.com/a.mp4`, S),
  fileOf(`${S}/a/%2e%2e/b.mp4`, S), fileOf(`${S}/a/../b.mp4`, S), fileOf("https://www.loom.com/share/3f3d2b56db7d4092b7ba466ebf9c232d", S),
  fileOf(42, S), fileOf("", S),
], [`${S}/uploads/a/1.mp4`, `${S}/uploads/a/1.mp4`, `${S}/a.webm`, null, null, null, null, null, null, null, null]);
check("C a row: hidden or an old section (Later) left out; a bad link = not recorded; the length kept", [
  tutorialOfRow({ id: "1", name: "Studio", values: { section: "app", url: `${S}/s.mp4`, order: 20, seconds: 206.7 } }, S),
  tutorialOfRow({ id: "2", name: "Gone", values: { section: "video", url: `${S}/g.mp4`, order: 20, hidden: true } }, S),
  tutorialOfRow({ id: "3", name: "Claude connector", values: { section: "later", url: null, order: 10 } }, S),
  tutorialOfRow({ id: "4", name: "Media", values: { section: "app", url: "https://youtu.be/dQw4w9WgXcQ", order: "x" } }, S),
], [
  { id: "1", section: "app", title: "Studio", url: `${S}/s.mp4`, order: 20, seconds: 206.7, chapters: [], subtitles: [] },
  null, null,
  { id: "4", section: "app", title: "Media", url: null, order: 0, seconds: 0, chapters: [], subtitles: [] },
]);
const CH = [{ at: 0, title: "Media" }, { at: 183, title: "Playground" }];
check("C a joined video's chapters: kept in order; junk, repeats and a lone one dropped; none without a video", [
  chaptersOf([{ at: 183, title: " Playground " }, { at: 0, title: "Media" }, { at: 183, title: "Again" }, { at: -1, title: "x" }, { at: 9, title: "" }, "x", { at: "1", title: "y" }]),
  chaptersOf([{ at: 0, title: "Only" }]), chaptersOf("x"), chaptersOf(null),
  tutorialOfRow({ id: "5", name: "Media & Playground", values: { section: "app", url: `${S}/m.mp4`, order: 30, chapters: CH } }, S)?.chapters,
  tutorialOfRow({ id: "6", name: "Media & Playground", values: { section: "app", url: null, order: 30, chapters: CH } }, S)?.chapters,
], [CH, [], [], [], CH, []]);
check("C the chapter playing", [chapterAt(CH, 0)?.title, chapterAt(CH, 182.9)?.title, chapterAt(CH, 183)?.title, chapterAt(CH, 400)?.title, chapterAt([], 5)], ["Media", "Media", "Playground", "Playground", null]);

// TU3e: subtitles
const EN = `${S}/uploads/a/1.mp4.en.vtt`;
const FR = `${S}/uploads/a/1.mp4.fr.vtt`;
check("F subtitles: a known language and our own .vtt file, one per language, English first; junk dropped", [
  subtitlesOf([{ lang: "fr", url: FR }, { lang: "en", url: EN }, { lang: "en", url: FR }, { lang: "de", url: EN }, { lang: "fr", url: "https://evil.example.com/x.vtt" }, { lang: "en", url: `${S}/a.srt` }, "x"], S),
  subtitlesOf([{ lang: "en", url: `${S}/a/%2e%2e/x.vtt` }], S), subtitlesOf("x", S), subtitlesOf(null, S),
], [[{ lang: "en", url: EN }, { lang: "fr", url: FR }], [], [], []]);
check("F a row's subtitles: kept with its video, none without one", [
  tutorialOfRow({ id: "7", name: "Studio", values: { section: "app", url: `${S}/s.mp4`, order: 20, subtitles: [{ lang: "en", url: EN }] } }, S)?.subtitles,
  tutorialOfRow({ id: "8", name: "Studio", values: { section: "app", url: null, order: 20, subtitles: [{ lang: "en", url: EN }] } }, S)?.subtitles,
], [[{ lang: "en", url: EN }], []]);
const VTT = "\uFEFFWEBVTT\r\n\r\nNOTE made for the golden\r\n\r\n1\r\n00:00:00.300 --> 00:00:03.017\r\nThis is the tutorial for\r\nStudio in Ascensus Lab.\r\n\r\n2\r\n00:00:03.017 --> 00:00:06.470 align:center\r\n<i>Je vais</i> d&apos;abord &amp; puis\r\n\r\n01:02.5 --> 01:04.000\r\nShort time\r\n\r\n3\r\n00:00:09.000 --> 00:00:08.000\r\nbackwards\r\n\r\n4\r\nnot a time --> x\r\njunk\r\n";
const cues = parseVtt(VTT);
check("F a WebVTT file reads: timings, two lines kept, tags dropped, entities read, short times, bad cues skipped", cues, [
  { start: 0.3, end: 3.017, text: "This is the tutorial for\nStudio in Ascensus Lab." },
  { start: 3.017, end: 6.47, text: "Je vais d'abord & puis" },
  { start: 62.5, end: 64, text: "Short time" },
]);
check("F the line said at a time; nothing between lines", [cueAt(cues, 0), cueAt(cues, 0.3), cueAt(cues, 3.0169), cueAt(cues, 3.017), cueAt(cues, 10), cueAt(cues, 63), cueAt([], 1), parseVtt("").length], [
  "", "This is the tutorial for\nStudio in Ascensus Lab.", "This is the tutorial for\nStudio in Ascensus Lab.", "Je vais d'abord & puis", "", "Short time", "", 0,
]);

check("D the clock", [clockOf(0), clockOf(9.9), clockOf(61), clockOf(426.17), clockOf(3725), clockOf(NaN), clockOf(-3)], ["0:00", "0:09", "1:01", "7:06", "1:02:05", "0:00", "0:00"]);
check("D the speeds step 1 → 1.25 → 1.5 → 2 → 1; an odd one goes to 1×", [nextSpeed(1), nextSpeed(1.25), nextSpeed(1.5), nextSpeed(2), nextSpeed(0.7)], [1.25, 1.5, 2, 1, 1]);
check("D not recorded yet says so", TUTORIALS_COPY.notYet, "Still needs to be recorded");

// TU3d: nothing to add or change on the page (his "it should be added internally")
const page = readFileSync("src/components/tutorials/TutorialsPage.tsx", "utf8");
check("E the page: no ticks, no count, no descriptions, no add / edit / upload, no write route, no chapter rows (TU3e)", [
  /tu-tick|recordedOf|\.sub\b|Add video|Add tutorial|uploadFile|\/api\/tutorials|canEdit|tu-chs|data-chapter/.test(page),
  existsSync("src/app/api/tutorials/route.ts"),
], [false, false]);
check("E the tab: after the Playground, lit on /tutorials", [STRIP_GROUPS.map((g) => g.label).slice(-2), destOf("/tutorials"), groupOf(destOf("/tutorials"))], [
  ["Playground", "Tutorials"], "tutorials", "tutorials",
]);

console.log(`tutorials golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);

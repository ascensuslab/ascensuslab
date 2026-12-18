// VC1 — the bar's video cut (2026-12-18, Bartolic: "if I right-click it in inputs, I'm able to see the video editor and
// timeline and then just cut it for a shorter duration. Sometimes the models only accept 15-second videos"). The pure
// rules of src/lib/studio/cut.ts:
//   A  firstRange — the whole clip, or the first seconds the place takes (and never more than a cut can be)
//   B  movedRange / shiftedRange — the handles stay inside the clip, 1–30 s apart (or the place's limit), the range
//      dragged whole keeps its length
//   C  cutBlocked / trimBodyOf — Cut is off while nothing is cut; the route's body to a hundredth
//   D  cutPicOf / withCut — the cut takes the input's place, its words, tick and her kept; the same cut twice once
//                                                                       npm run video-cut:golden   (exit 0 = N/N OK)
import * as C from "@/lib/studio/cut";
import type { StudioPic } from "@/lib/studio/play";

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) {
    pass++;
    console.log(`PASS  ${name}`);
  } else {
    fail++;
    console.log(`FAIL  ${name}\n   got:  ${g}\n   want: ${w}`);
  }
}
const section = (s: string) => console.log(`\n── ${s}`);

section("A  firstRange");
check("A1 a 20 s clip where 15 s go: its first 15 s", C.firstRange(20.43, 15), { start: 0, end: 15 });
check("A2 a 9 s clip where 15 s go: the whole clip", C.firstRange(9.123, 15), { start: 0, end: 9.12 });
check("A3 no limit, 50 s: the first 30 s (the longest cut)", C.firstRange(50, null), { start: 0, end: 30 });
check("A4 a limit over 30 s is 30 s", C.firstRange(200, 120), { start: 0, end: 30 });
check("A5 not read yet", C.firstRange(0, 15), { start: 0, end: 0 });

section("B  the handles");
const r = { start: 2, end: 17 };
check("B1 the start moved left", C.movedRange(r, "start", 1.234, 20), { start: 1.23, end: 17 });
check("B2 the start never past the clip's start", C.movedRange(r, "start", -3, 20), { start: 0, end: 17 });
check("B3 the start stays a second before the end", C.movedRange(r, "start", 16.8, 20), { start: 16, end: 17 });
check("B4 the end never past the clip's end", C.movedRange(r, "end", 25, 20), { start: 2, end: 20 });
check("B5 the end stays a second after the start", C.movedRange(r, "end", 2.1, 20), { start: 2, end: 3 });
check("B6 at most the place's 15 s: the end stops at start + 15", C.movedRange({ start: 0, end: 10 }, "end", 19, 20, 15), { start: 0, end: 15 });
check("B7 at most 15 s: the start stops at end − 15", C.movedRange({ start: 10, end: 20 }, "start", 1, 20, 15), { start: 5, end: 20 });
check("B8 at most 30 s by default", C.movedRange({ start: 0, end: 10 }, "end", 45, 60), { start: 0, end: 30 });
check("B9 a clip under a second: the whole clip is the least", C.movedRange({ start: 0, end: 0.8 }, "end", 0.2, 0.8), { start: 0, end: 0.8 });
check("B10 dragged whole: its length kept", C.shiftedRange({ start: 2, end: 17 }, 1.5, 20), { start: 3.5, end: 18.5 });
check("B11 dragged whole past the end: it stops there", C.shiftedRange({ start: 2, end: 17 }, 9, 20), { start: 5, end: 20 });
check("B12 dragged whole past the start: it stops there", C.shiftedRange({ start: 2, end: 17 }, -9, 20), { start: 0, end: 15 });
check("B13 the longest cut here", [C.mostOf(15), C.mostOf(null), C.mostOf(120)], [15, 30, 30]);

section("C  Cut");
check("C1 the whole clip: nothing to cut", C.cutBlocked({ start: 0, end: 9.12 }, 9.12), C.CUT_WORDS.nothing);
check("C2 a cut: on", C.cutBlocked({ start: 0, end: 15 }, 20.43), null);
check("C3 only the start moved: on", C.cutBlocked({ start: 1, end: 9.12 }, 9.12), null);
check("C4 not read yet", C.cutBlocked({ start: 0, end: 0 }, 0), C.CUT_WORDS.reading);
check("C5 over 30 s (a hand-set range): off", C.cutBlocked({ start: 0, end: 31 }, 60), C.CUT_WORDS.tooLong);
check("C6 the route's body, to a hundredth", C.trimBodyOf("https://s/x.mp4", { start: 2.3456, end: 17.3456 }), { url: "https://s/x.mp4", start: 2.35, seconds: 15 });
check("C7 the length", C.lengthOf({ start: 2.35, end: 17.4 }), 15.05);

section("D  the cut in the bar");
const reel: StudioPic = { url: "https://s/uploads/a/reel.mp4", kind: "video", label: "Elena reel", from: "Saved", poster: "https://s/uploads/a/reel.poster.jpg", her: { id: "h1", ref: "url:x" } };
const pic: StudioPic = { url: "https://s/uploads/a/face.png", kind: "image", label: "Face", from: "Her photos" };
const off: StudioPic = { ...reel, url: "https://s/uploads/a/other.mp4", off: true };
const cut = C.cutPicOf(reel, "https://s/uploads/a/trim-abc.mp4");
check("D1 the cut keeps the words, where it came from and hers; its still is its own", cut, { url: "https://s/uploads/a/trim-abc.mp4", kind: "video", label: "Elena reel", from: "Saved", her: { id: "h1", ref: "url:x" } });
check("D2 a left-out one stays left out", C.cutPicOf(off, "https://s/t.mp4").off, true);
check("D3 in its place, nothing else moves", C.withCut([pic, reel, off], reel.url, cut).map((p) => p.url), [pic.url, cut.url, off.url]);
check("D4 the same cut twice is kept once", C.withCut([reel, { ...cut }], reel.url, cut).map((p) => p.url), [cut.url]);
check("D5 the video is gone: unchanged", C.withCut([pic, off], reel.url, cut).map((p) => p.url), [pic.url, off.url]);

console.log(`\n${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);

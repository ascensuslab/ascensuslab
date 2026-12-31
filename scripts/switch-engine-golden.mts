// BK1 (2026-12-31, Adam: "when I change the image engine it takes away the picture I selected"): the pictures on show go
// with an engine switch (lib/studio/switchEngine.ts). `npm run switch-engine:golden`. Pure.
//   (a) Carousel → another engine: its pictures join the page's, after them; the Carousel keeps its own
//   (b) one already there is not added twice, and one left out is used again
//   (c) another engine → the Carousel: only into an empty place, only a page's one picture in use
//   (d) a plain switch as before: the pictures stay, a picture engine drops the reels
//   (e) the page's picker uses it
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { draftOnEngine } from "@/lib/studio/switchEngine";
import { CAROUSEL_ENGINE, CHARACTER_SWAP } from "@/lib/studio/characterSwap";
import { DEFAULT_PLAN_STATE, carouselSettingsOf, carouselStateOf } from "@/lib/studio/carouselEngine";
import { newDraft, readDraft, type StudioDraft, type StudioPic } from "@/lib/studio/play";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL  ${name}\n  got  ${g?.slice(0, 500)}\n  want ${w?.slice(0, 500)}`);
  }
}

const GPT = "openai/gpt-image-2.6-sunburst/edit";
const WAN = "alibaba/wan-3.0-prime/reference-to-video";
const pic = (n: string, o: Partial<StudioPic> = {}): StudioPic => ({ url: `https://storage.example.com/${n}`, kind: "image", label: n, from: "test", ...o });
const her = pic("her.png", { label: "Her picture", from: "Handed over" });
const sheet = pic("sheet.png");
const reel = pic("reel.mp4", { kind: "video" });
const page = (o: Partial<StudioDraft>, held: StudioPic[] = []): StudioDraft => ({
  ...newDraft(),
  ...o,
  settings: { ...(o.settings ?? {}), ...(held.length ? { [CAROUSEL_ENGINE]: carouselSettingsOf({ pictures: held, plan: DEFAULT_PLAN_STATE, face: null } as Parameters<typeof carouselSettingsOf>[0]) } : {}) },
});
const names = (d: StudioDraft) => d.pictures.map((p) => `${p.label}${p.off ? " (out)" : ""}`);
const held = (d: StudioDraft) => carouselStateOf(d.settings[CAROUSEL_ENGINE]).pictures.map((p) => p.label);

// (a)
{
  const from = page({ model: CAROUSEL_ENGINE, pictures: [sheet], prompt: "@img1 at the beach" }, [her]);
  const d = draftOnEngine(from, GPT);
  check("(a) Adam's case: the picture opened in the Carousel is in GPT Image's bar, after the page's own", [d.model, names(d)], [GPT, ["sheet.png", "Her picture"]]);
  check("(a) the prompt is untouched; the Carousel keeps its picture", [d.prompt, held(d)], ["@img1 at the beach", ["Her picture"]]);
  check("(a) an empty page: the picture alone", names(draftOnEngine(page({ model: CAROUSEL_ENGINE }, [her]), GPT)), ["Her picture"]);
  check("(a) several pictures go, in order", names(draftOnEngine(page({ model: CAROUSEL_ENGINE }, [her, pic("b"), pic("c")]), CHARACTER_SWAP)), ["Her picture", "b", "c"]);
  check("(a) to a video model too", names(draftOnEngine(page({ model: CAROUSEL_ENGINE }, [her]), WAN)), ["Her picture"]);
  check("(a) an empty Carousel: the page's pictures as they were", names(draftOnEngine(page({ model: CAROUSEL_ENGINE, pictures: [sheet] }), GPT)), ["sheet.png"]);
  check("(a) it survives the visit (the kept page reads back)", names(readDraft(JSON.parse(JSON.stringify(d)))), ["sheet.png", "Her picture"]);
  check("(a) the draft given is not changed", names(from), ["sheet.png"]);
}
// (b)
{
  check("(b) already there: once", names(draftOnEngine(page({ model: CAROUSEL_ENGINE, pictures: [her, sheet] }, [her]), GPT)), ["Her picture", "sheet.png"]);
  check("(b) left out before: used again", names(draftOnEngine(page({ model: CAROUSEL_ENGINE, pictures: [sheet, { ...her, off: true }] }, [her]), GPT)), ["sheet.png", "Her picture"]);
  const there = draftOnEngine(page({ model: CAROUSEL_ENGINE }, [her]), GPT);
  check("(b) back and forth: never twice", names(draftOnEngine(draftOnEngine(there, CAROUSEL_ENGINE), GPT)), ["Her picture"]);
}
// (c)
{
  check("(c) one picture in use, an empty Carousel: it goes", held(draftOnEngine(page({ model: GPT, pictures: [her] }), CAROUSEL_ENGINE)), ["Her picture"]);
  check("(c) one in use beside one left out: the one in use", held(draftOnEngine(page({ model: GPT, pictures: [{ ...sheet, off: true }, her] }), CAROUSEL_ENGINE)), ["Her picture"]);
  check("(c) several in use: none (each would be a carousel to pay)", held(draftOnEngine(page({ model: GPT, pictures: [sheet, her] }), CAROUSEL_ENGINE)), []);
  check("(c) a Carousel that holds a picture keeps it", held(draftOnEngine(page({ model: GPT, pictures: [sheet] }, [her]), CAROUSEL_ENGINE)), ["Her picture"]);
  check("(c) a reel is no picture of hers", held(draftOnEngine(page({ model: WAN, pictures: [reel] }), CAROUSEL_ENGINE)), []);
  check("(c) the page keeps its pictures", names(draftOnEngine(page({ model: GPT, pictures: [her] }), CAROUSEL_ENGINE)), ["Her picture"]);
}
// (d)
{
  check("(d) picture model → picture model: as they were", names(draftOnEngine(page({ model: GPT, pictures: [sheet, { ...her, off: true }] }, [pic("other")]), CHARACTER_SWAP)), ["sheet.png", "Her picture (out)"]);
  check("(d) video → picture: the reels leave", names(draftOnEngine(page({ model: WAN, pictures: [reel, sheet] }), GPT)), ["sheet.png"]);
  check("(d) a reel left from a video engine leaves with the Carousel too", names(draftOnEngine(page({ model: CAROUSEL_ENGINE, pictures: [reel, sheet] }, [her]), GPT)), ["sheet.png", "Her picture"]);
  check("(d) picture → video: all stay", names(draftOnEngine(page({ model: GPT, pictures: [sheet] }), WAN)), ["sheet.png"]);
  check("(d) the same engine picked again: nothing moves", names(draftOnEngine(page({ model: CAROUSEL_ENGINE, pictures: [sheet] }, [her]), CAROUSEL_ENGINE)), ["sheet.png"]);
}
// (e)
{
  const play = readFileSync(join(ROOT, "src/components/studio/play/StudioPlay.tsx"), "utf8");
  check("(e) the engine picker switches through draftOnEngine", play.includes("const pickModel = (id: string) => setDraft((d) => draftOnEngine(d, id, vids));"), true);
}

console.log(`switch-engine golden: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);

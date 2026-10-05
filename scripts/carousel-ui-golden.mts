// Carousel UI golden (2026-10-04, Slice B): the pure helpers the Studio bar, the gallery group and the lightbox read
// (src/components/carousel/carouselJobs.ts, the pure parts of src/components/studio/useCarousel.ts). Offline, no
// React, no network.   npm run carousel:ui-golden
import {
  carouselKeyOf,
  carouselZipFiles,
  fmtSlidesNote,
  groupCarousels,
  planSummary,
  readingFailed,
  slideFailReason,
  slideStateOf,
  slideTooltip,
  slidesUsd,
} from "../src/components/carousel/carouselJobs";
import { buildCarouselBody, carouselCards, toPlan } from "../src/components/studio/useCarousel";
import { planSlides, slideCount, withCount, type CarouselParams, type CarouselPlan } from "../src/lib/carousel/types";
import type { Job } from "../src/lib/jobs";

let pass = 0;
let fail = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else {
    fail++;
    console.log(`✗ ${name}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`);
  }
};

// (1) the price: ceil(slides × $0.028) to the cent — no float drift at 20 (0.56, not 0.57)
eq("usd 8", slidesUsd(8), 0.23);
eq("usd 6", slidesUsd(6), 0.17);
eq("usd 1", slidesUsd(1), 0.03);
eq("usd 20", slidesUsd(20), 0.56);
eq("usd 25", slidesUsd(25), 0.7);
eq("note", fmtSlidesNote(8), "8 slides ≈ $0.23 · on your Atlas key");
eq("summary", planSummary({ styles: ["now", "big", "moment", "pro"], perStyle: 2 }), "now · big · moment · pro × 2");

// (2) the plan as stored: canonical order, unknown styles out, perStyle clamped, no style allowed
eq("toPlan order", toPlan({ styles: ["pro", "now", "x"], perStyle: 9 }), { styles: ["now", "pro"], perStyle: 6 });
eq("toPlan empty", toPlan({ styles: [], perStyle: 0 }), { styles: [], perStyle: 1 });
eq("toPlan default", toPlan(null), { styles: ["now", "big", "moment", "pro"], perStyle: 2 });

// (2b) one count per style (Slice D): the stepper on one tile moves only that style; the bar's count and the summary
const ALL4: CarouselPlan = { styles: ["now", "big", "moment", "pro"], perStyle: 2 };
const m3 = withCount(ALL4, "moment", 3);
eq("step: moment + → only moment", m3, { styles: ["now", "big", "moment", "pro"], perStyle: 2, counts: { moment: 3 } });
eq("step: … 9 slides", slideCount(m3), 9);
eq("step: back to the default drops the entry (the old shape)", withCount(m3, "moment", 2), ALL4);
eq("step: now stops at 2, others at 6, all at 1", [withCount(ALL4, "now", 3), withCount(ALL4, "big", 9).counts, withCount(ALL4, "pro", 0).counts],
  [ALL4, { big: 6 }, { pro: 1 }]);
const d7: CarouselPlan = withCount(withCount({ styles: ["now", "moment", "pro"], perStyle: 2 }, "moment", 4), "pro", 1);
eq("step: moment 4 · pro 1 → 7 slides", [d7, slideCount(d7)], [{ styles: ["now", "moment", "pro"], perStyle: 2, counts: { moment: 4, pro: 1 } }, 7]);
eq("summary: different counts", planSummary(d7), "now 2 · moment 4 · pro 1");
eq("summary: all moved together reads as one", planSummary(withCount(withCount(withCount(ALL4, "big", 3), "moment", 3), "pro", 3)), "now · big · moment · pro × 3");
eq("summary: now 1 under × 2 differs", planSummary(withCount(ALL4, "now", 1)), "now 1 · big 2 · moment 2 · pro 2");
eq("toPlan keeps counts (the draft)", toPlan({ styles: ["pro", "now"], perStyle: 2, counts: { pro: 5, x: 1 } }), { styles: ["now", "pro"], perStyle: 2, counts: { pro: 5 } });
eq("toPlan an old draft (no counts)", toPlan({ styles: ["big"], perStyle: 4 }), { styles: ["big"], perStyle: 4 });
const inputD = { ...{ photoUrl: "https://storage.realstagram.ai/uploads/u/p.jpg", characterId: "c", characterName: "Elena", faceAssetId: "f" }, plan: d7 };
const idsD = planSlides(d7).map((_, i) => `d${i}`);
const cardsD = carouselCards(idsD, "KD", inputD, 1000);
eq("cards with counts", cardsD.map((c) => `${(c.params!.carousel as CarouselParams).idx}/${(c.params!.carousel as CarouselParams).of}:${(c.params!.carousel as CarouselParams).style}_${(c.params!.carousel as CarouselParams).n}`),
  ["1/7:now_1", "2/7:now_2", "3/7:moment_1", "4/7:moment_2", "5/7:moment_3", "6/7:moment_4", "7/7:pro_1"]);
eq("cards keep the plan's counts", (cardsD[0].params!.carousel as CarouselParams).plan, d7);
eq("body with counts", buildCarouselBody(idsD, inputD), { ids: idsD, photoUrl: inputD.photoUrl, characterId: "c", faceAssetId: "f", styles: ["now", "moment", "pro"], perStyle: 2, counts: { moment: 4, pro: 1 } });

// (3) the cards: one per planned slide, the plan's order, idx 1-based, the group key, reading photo
const input = { photoUrl: "https://storage.realstagram.ai/uploads/u/p.jpg", characterId: "c", characterName: "Elena", faceAssetId: "f", plan: { styles: ["now", "big"] as CarouselParams["style"][], perStyle: 3 } };
const ids = planSlides(input.plan).map((_, i) => `id${i}`);
const cards = carouselCards(ids, "K", input, 1000);
eq("cards n", cards.length, 5);
eq("cards names", cards.map((c) => `${(c.params!.carousel as CarouselParams).idx}:${(c.params!.carousel as CarouselParams).style}_${(c.params!.carousel as CarouselParams).n}`), ["1:now_1", "2:now_2", "3:big_1", "4:big_2", "5:big_3"]);
eq("cards key", cards.every((c) => carouselKeyOf(c) === "K"), true);
eq("cards state", cards.map((c) => slideStateOf(c)), ["reading", "reading", "reading", "reading", "reading"]);
eq("body", buildCarouselBody(ids, input), { ids, photoUrl: input.photoUrl, characterId: "c", faceAssetId: "f", styles: ["now", "big"], perStyle: 3 });

// (4) grouping: N rows → one entry at the newest slide's place, slides by idx; others pass through
const row = (id: string, idx: number, cid = "C1", over: Partial<Job> = {}): Job => ({
  id, dbId: id, seed: 0, prompt: "", width: 0, height: 0, status: "generating", startedAt: 0, mode: "carousel",
  params: { carousel: { id: cid, idx, of: 3, style: "big", n: idx, plan: { styles: ["big"], perStyle: 3 }, photoUrl: "p", characterName: "E" } },
  ...over,
});
const other = { ...row("v", 1), mode: "video", params: {} } as Job;
const g = groupCarousels([row("b", 2), other, row("a", 3), row("c", 1), row("z", 1, "C2")]);
eq("group list", g.list.map((j) => j.id), ["b", "v", "z"]);
eq("group slides", g.groups.get("b")!.slides.map((j) => j.id), ["c", "b", "a"]);
eq("group 2", g.groups.get("z")!.slides.length, 1);

// (5) states and tooltips (CAROUSEL.md "Copy (exact)")
const now = 72_000;
eq("queued", slideTooltip(row("q", 1, "C1", { jobRef: undefined }), now), "queued");
eq("generating", slideTooltip(row("g", 1, "C1", { jobRef: "atlas:x" }), now), "generating · big 1 · 1:12");
eq("done", slideTooltip(row("d", 2, "C1", { status: "done" }), now), "done · big 2");
eq("declined", slideTooltip(row("x", 1, "C1", { status: "error", error: "Content violates platform security policy and has been blocked" }), now), "declined · big 1");
eq("failed", slideTooltip(row("f", 1, "C1", { status: "error", error: "upstream timeout after 180 s" }), now), "failed · big 1 · upstream timeout after 180 s");
eq("reading failed is not declined", slideStateOf(row("r", 1, "C1", { status: "error", error: "Couldn't read the photo: the model refused (content policy)" })), "failed");
eq("reading failed copy", slideFailReason("Couldn't read the photo: refused"), "Couldn't read the photo · nothing sent");
eq("readingFailed", readingFailed("Couldn’t read the photo: x"), true);

// (6) the zip: the original first, then the done slides by idx
eq(
  "zip",
  carouselZipFiles("https://s/uploads/a/IMG_1.JPEG", [
    { url: "https://s/c/big_1.jpg", c: row("1", 1).params!.carousel as CarouselParams },
    { url: undefined, c: row("2", 2).params!.carousel as CarouselParams },
    { url: "https://s/c/big_3.jpg", c: row("3", 3).params!.carousel as CarouselParams },
  ]).map((f) => f.name),
  ["00-original.jpeg", "01-big_1.jpg", "03-big_3.jpg"],
);

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);

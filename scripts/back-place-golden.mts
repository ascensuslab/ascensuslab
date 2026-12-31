// BK1 (2026-12-31, Adam: "I filtered by model, clicked a content, Open Playground, went back: All generations, but without
// the filters … send me back exactly to the page I was on"): Back finds the list as it was left. `npm run back-place:golden`.
//   (a) an address edited in place: the rest of the query and the hash stay, nothing changed = nothing written
//   (b) All generations' filters: read ← → written, what the page does not know is left out
//   (c) History's filters from its address; the address History was last on, for a run's Back arrow
//   (d) the viewer's item kept per address and viewer, forgotten when closed, the oldest dropped first
//   (e) Open in Playground / Studio: a picture made outside the app under a name of its own opens in the Image Studio's
//       bar (the Playground holds no such model), a catalog model's run as before
//   (f) the wiring: the pages that name their viewer, and the two filters in the address
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");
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

const { editedHref } = await import("@/lib/ui/useUrlQuery");
const { readFeedUrl, writeFeedUrl } = await import("@/components/feed/feedUrl");
const { filtersFromQuery } = await import("@/components/history/historyModel");
const V = await import("@/lib/viewerPlace");
const P = await import("@/lib/scrollPlace");

// ── (a) ──
{
  const at = (search: string, hash = "") => ({ pathname: "/feed", search, hash });
  check("(a) a filter joins the rest", editedHref(at("?by=me", "#x"), (p) => p.set("type", "video")), "/feed?by=me&type=video#x");
  check("(a) the last filter off: the bare address", editedHref(at("?type=video"), (p) => p.delete("type")), "/feed");
  check("(a) nothing changed: nothing written", editedHref(at("?type=video"), (p) => p.set("type", "video")), null);
}

// ── (b) ──
{
  const read = (q: string) => {
    const u = readFeedUrl(new URLSearchParams(q));
    return { ...u, kinds: [...u.kinds], statuses: [...u.statuses], picked: [...u.picked] };
  };
  const none = { order: "all", kinds: [], statuses: [], picked: [], maker: null, original: null };
  check("(b) bare: everything", read(""), none);
  check("(b) her page's link, in lower case", read("character=Anna+Lush").picked, ["anna lush"]);
  check("(b) unknown words are left out", read("show=zzz&type=audio&status=late&character=+"), none);
  check("(b) an original only in By original", [read("original=a%230").original, read("show=original&original=a%230").original], [null, "a#0"]);
  const p = new URLSearchParams("ref=1");
  writeFeedUrl(p, { order: "original", kinds: new Set(["image"]), statuses: new Set(["done", "running"]), picked: new Set(["anna lush", "isa"]), maker: "u1", original: "r#2" });
  check("(b) written, then read back", read(p.toString()), { order: "original", kinds: ["image"], statuses: ["done", "running"], picked: ["anna lush", "isa"], maker: "u1", original: "r#2" });
  check("(b) the rest of the query stays", p.get("ref"), "1");
  writeFeedUrl(p, { order: "day" });
  check("(b) another order closes the original, keeps the filters", [read(p.toString()).original, read(p.toString()).picked], [null, ["anna lush", "isa"]]);
  writeFeedUrl(p, { order: "all", kinds: new Set(), statuses: new Set(), picked: new Set(), maker: null });
  check("(b) all cleared: nothing of ours left", p.toString(), "ref=1");
}

// ── (c) ──
{
  check("(c) History's filters", filtersFromQuery(new URLSearchParams("workflow=carousel&character=name:anna&status=failed")), { workflow: "carousel", character: "name:anna", status: "failed" });
  check("(c) none, or not one", filtersFromQuery(new URLSearchParams("workflow=+&status=zzz")), { workflow: null, character: null, status: null });
  P.resetScrollPlaces();
  check("(c) never seen: the bare list", P.listLeftAt("/history"), "/history");
  P.noteListLeft({ pathname: "/history", search: "?status=failed" });
  check("(c) a run's Back goes to the list as it was left", P.listLeftAt("/history"), "/history?status=failed");
  P.resetScrollPlaces();
}

// ── (d) ──
{
  V.resetViewers();
  const a = V.viewerAt("feed", { pathname: "/feed", search: "?type=image" });
  const b = V.viewerAt("feed", { pathname: "/feed", search: "" });
  V.keepViewer(a, "r#1");
  check("(d) kept for that address only", [V.viewerLeftOn(a), V.viewerLeftOn(b)], ["r#1", null]);
  check("(d) and that viewer only", V.viewerLeftOn(V.viewerAt("saved", { pathname: "/feed", search: "?type=image" })), null);
  V.keepViewer(a, null);
  check("(d) closed by the person: forgotten", V.viewerLeftOn(a), null);
  for (let i = 0; i <= V.VIEWER_KEEP_MAX; i++) V.keepViewer(`k${i}`, "x");
  check("(d) the oldest goes first", [V.viewerLeftOn("k0"), V.viewerLeftOn("k1"), V.viewerLeftOn(`k${V.VIEWER_KEEP_MAX}`)], [null, "x", "x"]);
  V.resetViewers();
}

// ── (e) ──
{
  const { studioOf, PICTURE_OPEN, PLAYGROUND_OPEN } = await import("@/components/feed/feedItems");
  const { readLibraryHandoff } = await import("@/lib/studio/libraryHandoff");
  const ID = "7f4835d9-0000-4000-8000-000000000001";
  const HER = "7f4835d9-0000-4000-8000-000000000002";
  const { BRAND } = await import("@/lib/brand");
  const URL_ = `${BRAND.storageUrl}/uploads/x/1798551083500-d753e825.png`;
  type Item = Parameters<typeof studioOf>[0];
  const item = (o: { model: string; kind?: string; url?: string; video?: boolean; her?: string | null }): Item =>
    ({
      url: o.url ?? URL_, video: !!o.video, name: "Anna", k: 0, workflowRef: null,
      job: { id: ID, dbId: ID, status: "done", mode: "model", model: o.model, prompt: "", characterId: o.her === undefined ? HER : o.her, params: { run: { kind: o.kind ?? "image", task: "outside", model: o.model, inputs: { picked: "x" }, sent: {} } } },
    }) as unknown as Item;
  const OUT = "Anna Lush carousel · Krea 2 + Nano Banana 2.1 Developer";
  const t = studioOf(item({ model: OUT }));
  const h = t ? readLibraryHandoff(t.href.split("?")[1]) : null;
  check("(e) made outside: Open in Studio, that very picture in the bar, her picked", [t?.label, h?.pic.url, h?.characterId], [PICTURE_OPEN.label, URL_, HER]);
  check("(e) nobody's: no character", readLibraryHandoff(studioOf(item({ model: OUT, her: null }))!.href.split("?")[1])?.characterId ?? null, null);
  check("(e) a video made outside, or a file not ours: no button", [studioOf(item({ model: OUT, video: true, kind: "video" })), studioOf(item({ model: OUT, url: "https://example.com/a.png" }))], [null, null]);
  check("(e) a catalog model the Studio does not take: the Playground, as before", studioOf(item({ model: "elevenlabs/tts-v3", kind: "audio" }))?.label, PLAYGROUND_OPEN.label);
}

// ── (f) ──
{
  const names: [string, RegExp][] = [
    ["src/components/feed/FeedNext.tsx", /back="feed"/],
    ["src/components/originals/OriginalsView.tsx", /back="original"/],
    ["src/components/history/HistoryPage.tsx", /useViewerBack\(\s*"history"/],
    ["src/components/history/run/RunView.tsx", /back="run"/],
    ["src/components/saved/SavedPage.tsx", /back=\{/],
    ["src/components/trending/TrendingPage.tsx", /back=\{/],
    ["src/components/characters/MadeWith.tsx", /back="/],
    ["src/components/characters/TemplatesView.tsx", /back="/],
    ["src/components/characters/References.tsx", /back="/],
    ["src/components/characters/CandidPhotos.tsx", /back="/],
  ];
  for (const [f, re] of names) check(`(f) ${f} opens its viewer again on Back`, re.test(src(f)), true);
  check("(f) All generations' filters come from the address", src("src/components/feed/FeedNext.tsx").includes("readFeedUrl("), true);
  check("(f) History's too", src("src/components/history/HistoryPage.tsx").includes("filtersFromQuery("), true);
}

console.log(`back-place golden: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);

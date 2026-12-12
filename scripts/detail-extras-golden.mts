// CH1 (12-12, the audit's read of PR 358): the picture detail's shared hooks (src/components/library/useDetailExtras.tsx) by
// BEHAVIOUR — the three answers that come after the panel may have moved on. Both pages (LibraryPage.tsx, CharacterFolder.tsx)
// draw their detail through these hooks; the probe below calls them in the pages' order (useDetailActions → the real
// useLibraryDetail → useDetailPairs) under a real React 19 client render, and the last section pins that each page wires
// them that way.
//   (1) the panel's picture is kept for the later answers: shownRef follows the detail's openId (open → another → closed)
//   (2) « See extracted outfit »: a read that answers after the panel moved on (or closed) opens nothing; one that answers
//       while the panel still shows that photo opens the side by side Lightbox (RD1q)
//   (3) RD5a: pictures moved to the Trash close the panel only while it shows one of them — a delete that answers after the
//       panel moved on closes nothing (the Library page's usePictureOps calls actions.onGone)
// No DOM library here: React's client renderer needs only a container node and a document to listen on (the probe draws
// nothing). Reads go through a stubbed fetch whose answers the checks release one by one.
import "./fixtures/css-stub.mts";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, createElement as h, useMemo, useRef } from "react";
import { createRoot } from "react-dom/client";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { useDetailActions, useDetailPairs } from "@/components/library/useDetailExtras";
import { useLibraryDetail } from "@/components/library/LibraryDetail";
import type { LibraryData } from "@/components/library/LibraryBody";
import type { ExtractedOutfit, WardrobeItem } from "@/lib/wardrobe";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");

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
    console.log(`FAIL  ${name}\n  got  ${g?.slice(0, 900)}\n  want ${w?.slice(0, 900)}`);
  }
}

// ── the smallest host React's client renderer needs (the probe renders null: no element is ever made) ──
const g = globalThis as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
const noop = () => {};
const doc = { nodeType: 9, activeElement: null, body: null, addEventListener: noop, removeEventListener: noop };
g.window ??= globalThis;
g.document ??= doc;
g.HTMLIFrameElement ??= class {};
const container = { nodeType: 1, tagName: "DIV", nodeName: "DIV", namespaceURI: "http://www.w3.org/1999/xhtml", ownerDocument: doc, addEventListener: noop, removeEventListener: noop };

// ── the reads: every fetch waits until its check answers it ──
type Asked = { url: string; answer: (body: unknown) => void };
const asked: Asked[] = [];
g.fetch = (url: string) =>
  new Promise((resolve) => {
    asked.push({ url: String(url), answer: (body) => resolve({ ok: true, status: 200, json: async () => body }) });
  });
const takeAsk = (url: string): Asked => {
  const i = asked.findIndex((a) => a.url === url);
  if (i < 0) throw new Error(`no read of ${url} (asked: ${asked.map((a) => a.url).join(", ") || "none"})`);
  return asked.splice(i, 1)[0];
};
const outfitsOf = (id: string): ExtractedOutfit[] => [{ id: `${id}-clean`, url: `https://storage.example/${id}-clean.jpg`, character: "c1", path: "clean" }];

// ── the Library's data: four photos of hers ──
const item = (id: string): WardrobeItem => ({
  id,
  user_id: "u1",
  kind: "outfit",
  folder: "",
  url: `https://storage.example/${id}.jpg`,
  name: id,
  width: 1080,
  height: 1350,
  sort: 0,
  created_at: "2026-12-12T00:00:00Z",
  characters: ["c1"],
  paths: { c1: "raw/done" },
});
const ITEMS = ["a", "b", "c", "d"].map(item);
const [A, B, C, D] = ITEMS;
const lib = { data: { items: ITEMS, folders: [] }, roster: [], chars: [] } as unknown as LibraryData;
// « Used in » given (the detail reads nothing of its own)
const USES = Object.fromEntries(ITEMS.map((it) => [it.id, []]));

// ── the probe: the pages' order of calls ──
type Seen = {
  actions: ReturnType<typeof useDetailActions>;
  detail: ReturnType<typeof useLibraryDetail>;
  shown: { current: string | null };
};
let seen: Seen | null = null;
const now = (): Seen => {
  if (!seen) throw new Error("the probe has not rendered");
  return seen;
};
function Probe() {
  const shownId = useRef<string | null>(null);
  const actions = useDetailActions(lib, shownId);
  const detail = useLibraryDetail({ lib, phone: false, uses: USES, ...actions.options, pairs: { of: () => null, view: noop } });
  const byId = useMemo(() => new Map(ITEMS.map((it) => [it.id, it])), []);
  const openItem = detail.openId ? (byId.get(detail.openId) ?? null) : null;
  useDetailPairs({ lib, actions, openId: detail.openId, open: detail.open, close: detail.close, openItem, charFolder: null, her: null, byId, shown: ITEMS });
  seen = { actions, detail, shown: shownId };
  return null;
}
const STUB_ROUTER = { push: noop, replace: noop, refresh: noop, prefetch: noop, back: noop, forward: noop } as unknown as AppRouterInstance;
const root = createRoot(container as unknown as Element);
await act(async () => {
  root.render(h(AppRouterContext.Provider, { value: STUB_ROUTER }, h(Probe)));
});
const step = (fn: () => void) => act(async () => fn());
const boxOf = () => {
  const box = now().actions.box as { props: { raw: WardrobeItem } } | null;
  return box ? box.props.raw.id : null;
};

// (1) the panel's picture, for the answers that come later
{
  const trail: (string | null)[] = [now().shown.current];
  await step(() => now().detail.open(A));
  trail.push(now().shown.current);
  await step(() => now().detail.open(B));
  trail.push(now().shown.current);
  await step(() => now().detail.close());
  trail.push(now().shown.current);
  check("(1) shownRef follows the detail's open picture (closed, a, b, closed)", trail, [null, "a", "b", null]);
}

// (2) « See extracted outfit » — the answer opens the side by side Lightbox only while the panel still shows that photo
{
  // a read that answers after the panel moved on to another photo
  await step(() => now().detail.open(A));
  await step(() => void now().actions.seeExtracted(A));
  const readA = takeAsk("/api/wardrobe/extracted-from?id=a");
  await step(() => now().detail.open(B));
  await step(() => readA.answer({ outfits: outfitsOf("a") }));
  const moved = boxOf();
  // a read that answers after the panel closed
  await step(() => now().detail.open(C));
  await step(() => void now().actions.seeExtracted(C));
  const readC = takeAsk("/api/wardrobe/extracted-from?id=c");
  await step(() => now().detail.close());
  await step(() => readC.answer({ outfits: outfitsOf("c") }));
  const closed = boxOf();
  // a read that answers while the panel still shows that photo
  await step(() => now().detail.open(D));
  await step(() => void now().actions.seeExtracted(D));
  const readD = takeAsk("/api/wardrobe/extracted-from?id=d");
  const before = boxOf();
  await step(() => readD.answer({ outfits: outfitsOf("d") }));
  const stayed = boxOf();
  await step(() => now().actions.setExtracted(null));
  // the kept read of a (RD1g): back on a, a click opens at once — the read was right, only the panel had moved on
  await step(() => now().detail.open(A));
  await step(() => void now().actions.seeExtracted(A));
  const again = boxOf();
  await step(() => now().actions.setExtracted(null));
  check("(2) a read answering after the panel moved on / closed opens nothing; while still shown it opens (moved, closed, before, stayed, again on a)", [moved, closed, before, stayed, again, asked.length], [null, null, null, "d", "a", 0]);
}

// (3) RD5a — pictures moved to the Trash close the panel only while it shows one of them
{
  await step(() => now().detail.open(A));
  await step(() => now().actions.onGone(["x"]));
  const other = now().detail.openId;
  await step(() => now().actions.onGone(["x", "a"]));
  const gone = now().detail.openId;
  await step(() => now().detail.open(B));
  // the delete of a answered after the panel moved on to b
  await step(() => now().actions.onGone(["a"]));
  const movedOn = now().detail.openId;
  await step(() => now().detail.close());
  await step(() => now().actions.onGone(["b"]));
  const shut = now().detail.openId;
  check("(3) onGone closes the panel on a trashed picture it shows, nothing else (another id, its id, after it moved on, closed)", [other, gone, movedOn, shut], ["a", null, "b", null]);
}

await act(async () => root.unmount());

// ── each page calls the hooks the probe calls, in that order and with the detail's own open / close ──
{
  const pg = src("src/components/library/LibraryPage.tsx");
  const cf = src("src/components/library/CharacterFolder.tsx");
  const order = (s: string) => {
    const a = s.indexOf("useDetailActions(lib, shownId)");
    const d = s.indexOf("useLibraryDetail(");
    const p = s.indexOf("useDetailPairs(");
    return a > 0 && d > a && p > d;
  };
  const pairsCall = (s: string) => {
    const at = s.indexOf("useDetailPairs(");
    const call = at < 0 ? "" : s.slice(at, s.indexOf(");", at));
    return [/\bopenId: detail\.openId\b/.test(call), /\bopen: detail\.open\b/.test(call), /\bclose: detail\.close\b/.test(call), /\bactions\b/.test(call)];
  };
  const ops = pg.slice(pg.indexOf("usePictureOps({"), pg.indexOf("});", pg.indexOf("usePictureOps({")));
  check("(4) both pages: the page's own ref into useDetailActions, then the detail with its options, then useDetailPairs with the detail's openId / open / close", [
    /const shownId = useRef<string \| null>\(null\);/.test(pg), order(pg), /\.\.\.actions\.options/.test(pg), pairsCall(pg),
    /const shownId = useRef<string \| null>\(null\);/.test(cf), order(cf), /\.\.\.actions\.options/.test(cf), pairsCall(cf),
  ], [true, true, true, [true, true, true, true], true, true, true, [true, true, true, true]]);
  check("(4) the Library page: its deletes close the panel through the shared onGone (and keep no close of their own)", [
    /\bonGone: actions\.onGone\b/.test(ops), /closeRef/.test(pg),
  ], [true, false]);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);

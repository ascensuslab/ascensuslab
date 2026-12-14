// From Content Tracker golden (CA2, 2026-12-14 — docs/changes/2026-12-14-candid-from-ct-ca2.md) — offline: no CRM, no
// database, no storage; every door is a fake.
//   (a) the window's address and the message read   (b) the window: one per character, the sender's checks, the answer
//   (c) the refusals   (d) a link opened: the host, no redirect, the cap   (e) the add: byte for byte, the kinds refused,
//   one failure alone, the order   (f) the key: the same photo twice   (g) the CRM call: the bearer, the path, no redirect
//   (h) the body, the batches   (i) the choice   (j) the wiring
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  CT_PHOTOS_WORDS,
  CT_PHOTO_BAD_LINK,
  CT_PHOTO_GONE,
  CT_PHOTO_UNREAD,
  ctNamesOf,
  ctPhotosCodeOf,
  readCtPhotosAdd,
} from "@/lib/ctExport/photos";
import { CT_FILES_HOST, CT_PHOTO_MAX_BYTES, addCtPhotos, ctPhotosCall, isCtFileUrl, readCtFile, type CtPhotosDeps } from "@/lib/ctExport/photosServer";
import { addCtPhotos as sendCtPhotos } from "@/lib/ctExport/photosClient";
import { CT_ORIGIN, CT_PICK_MAX, ctPickUrl, onCtPick, openCtPick, readCtPick, type CtPick } from "@/lib/ctExport/photoPick";
import { candidCtKey } from "@/lib/charactersServer";
import CandidPhotosMod from "@/components/characters/CandidPhotos";
import { CANDID_COPY, CANDID_SOURCE_WORDS, candidSourcesOf, ctFailedDetail } from "@/components/characters/candidsModel";
import { APP_WORDS } from "@/lib/activityWords";

// tsx hands a default export over as { default }
const comp = <T,>(m: T): T => (typeof m === "function" ? m : (m as unknown as { default: T }).default);
const CandidPhotos = comp(CandidPhotosMod);

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`);
  }
}

const CID = "0b7f6a52-6f3c-4d0e-9d58-0f0a4f2b1c11";
const WHO = { accountId: "acc", ownerIds: ["acc"], personId: "person", addedBy: "person" };
const link = (id: string) => `https://${CT_FILES_HOST}/drive/${id}/x.jpg?exp=1&sig=s`;
// the smallest headers sniffPicture reads
const png = (w: number, hh: number, tail = "") => {
  const b = Buffer.alloc(33);
  b.writeUInt32BE(0x89504e47, 0);
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(hh, 20);
  return Buffer.concat([b, Buffer.from(tail)]);
};
const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic"), Buffer.alloc(40)]);
const THUMB = "data:image/jpeg;base64,AAAA";

// (a)
const pickMsg = (nonce: string, photos: unknown, more: Record<string, unknown> = {}) => ({ type: "ascensus-ct-pick", v: 1, nonce, photos, ...more });
{
  const u = new URL(ctPickUrl({ nonce: "n1", from: "http://localhost:3007", name: "Zoé & Co", names: ["Anna", 'A "b"'] }));
  check("(a) the address: the Content Tracker's own, the nonce, our origin, her name, the models she may be", [u.origin, u.pathname, [...u.searchParams.keys()], u.searchParams.get("labPick"), u.searchParams.get("from"), u.searchParams.get("for"), JSON.parse(u.searchParams.get("names")!)], [
    "https://app.ascensusagency.com", "/", ["labPick", "from", "for", "names"], "n1", "http://localhost:3007", "Zoé & Co", ["Anna", 'A "b"'],
  ]);
  check("(a) the models she may be: the picked one, else her agency names, else none", [ctNamesOf({ settings: { ct_model: "Anna" }, agency_names: ["Ira"] }), ctNamesOf({ agency_names: ["Ira", "ira", "Isa"] }), ctNamesOf({})], [["Anna"], ["Ira", "Isa"], []]);
  const p = (id: unknown, more: Record<string, unknown> = {}) => ({ id, name: "x.jpg", thumb: null, ...more });
  check("(a) the photos: a repeat once, a long name cut, no name → Photo, a thumb only data:image/ or https:", readCtPick(pickMsg("n", [
    p("a", { thumb: THUMB }), p("a", { name: "again" }), p("b", { name: "n".repeat(500), thumb: "https://x/y.jpg" }), p("c", { name: null, thumb: "javascript:alert(1)" }), p("d", { thumb: "data:text/html,x" }), p("e", { thumb: "http://x/y.jpg" }), p("f", { thumb: 3 }),
  ]), "n"), [
    { id: "a", name: "x.jpg", thumb: THUMB }, { id: "b", name: "n".repeat(200), thumb: "https://x/y.jpg" }, { id: "c", name: "Photo", thumb: null }, { id: "d", name: "x.jpg", thumb: null }, { id: "e", name: "x.jpg", thumb: null }, { id: "f", name: "x.jpg", thumb: null },
  ]);
  const many = (n: number) => Array.from({ length: n }, (_, i) => p(`p${i}`));
  check("(a) 1 to 100 photos", [readCtPick(pickMsg("n", []), "n"), readCtPick(pickMsg("n", many(CT_PICK_MAX)), "n")?.length, readCtPick(pickMsg("n", many(CT_PICK_MAX + 1)), "n")], [null, 100, null]);
  check("(a) anything else is refused whole", [
    null, "x", pickMsg("other", [p("a")]), pickMsg("n", [p("a")], { v: 2 }), pickMsg("n", [p("a")], { type: "ascensus-ct-pick-ok" }), pickMsg("n", "a"), pickMsg("n", [p("a"), null]), pickMsg("n", [p("")]), pickMsg("n", [p(" ")]), pickMsg("n", [p(1)]), pickMsg("n", [p("i".repeat(201))]),
  ].map((d) => readCtPick(d, "n")), Array(11).fill(null));
}

// (b)
{
  type FakeWin = { closed: boolean; focused: number; got: [unknown, string][]; focus: () => void; postMessage: (m: unknown, to: string) => void };
  const newWin = (): FakeWin => {
    const w: FakeWin = { closed: false, focused: 0, got: [], focus: () => void w.focused++, postMessage: (m, to) => void w.got.push([m, to]) };
    return w;
  };
  const opens: [string, string, string | undefined][] = [];
  let next: FakeWin | null = null;
  const bus = new EventTarget();
  const g = globalThis as unknown as { window?: unknown };
  const was = g.window;
  g.window = {
    open: (...a: [string, string, string | undefined]) => (opens.push(a), next),
    location: { origin: "http://localhost:3007" }, screen: { availWidth: 1440, availHeight: 800 }, screenX: 0, screenY: 25, outerWidth: 1440, outerHeight: 800,
    addEventListener: bus.addEventListener.bind(bus), removeEventListener: bus.removeEventListener.bind(bus),
  };
  const send = (source: unknown, data: unknown, origin = CT_ORIGIN) => void bus.dispatchEvent(Object.assign(new Event("message"), { origin, source, data }));
  const nonceOf = (i: number) => new URL(opens[i][0]).searchParams.get("labPick")!;
  const one = [{ id: "a", name: "a.jpg", thumb: null }];
  try {
    const her = { id: "ember", name: "Ember", names: ["Anna"] };
    const other = { id: "isa", name: "Isa", names: [] };
    check("(b) blocked by the browser → said so", [openCtPick(her, false), opens.length], [false, 1]);
    const w1 = (next = newWin());
    openCtPick(her, false);
    check("(b) a window of 1280 × 860 at most, centered, one name, its opener kept", opens[1].slice(1), ["ascensus-ct-pick", "popup,width=1280,height=800,left=80,top=25"]);
    check("(b) clicked again: the open one brought forward, no new one", [openCtPick(her, false), w1.focused, opens.length], [true, 1, 2]);

    const taken: [string, CtPick[]][] = [];
    let takes = true;
    const page = (id: string) => onCtPick(id, (p) => takes && (taken.push([id, p]), true));
    const leave = page("ember");
    const n1 = nonceOf(1);
    send(w1, pickMsg(n1, one), "https://app.ascensusagency.com.evil.com");
    send(w1, pickMsg(n1, one), "http://localhost:3007");
    send(newWin(), pickMsg(n1, one));
    send(null, pickMsg(n1, one));
    send(w1, pickMsg(nonceOf(0), one));
    send(w1, pickMsg(n1, []));
    check("(b) another origin, another window, another nonce, not well formed: not added, not answered", [taken, w1.got], [[], []]);
    takes = false;
    send(w1, pickMsg(n1, one));
    leave();
    takes = true;
    send(w1, pickMsg(n1, one));
    const leaveIsa = page("isa");
    send(w1, pickMsg(n1, one));
    leaveIsa();
    check("(b) not taken, her page left, another character's page: not answered (the Content Tracker keeps the selection)", [taken, w1.got], [[], []]);
    page("ember");
    check("(b) back on her page: the same window still counts", [openCtPick(her, false), w1.focused, opens.length], [true, 2, 2]);
    send(w1, pickMsg(n1, one));
    const ok = [{ type: "ascensus-ct-pick-ok", v: 1, nonce: n1 }, CT_ORIGIN];
    check("(b) the photos: hers, and answered to the Content Tracker alone", [taken, w1.got], [[["ember", one]], [ok]]);
    send(w1, pickMsg(n1, one));
    check("(b) the same nonce again: answered again, not added twice", [taken.length, w1.got], [1, [ok, ok]]);
    const two = [...one, { id: "b", name: "b.jpg", thumb: null }];
    takes = false;
    send(w1, pickMsg(n1, two));
    check("(b) the same nonce, the selection changed, not taken: not answered", [taken.length, w1.got.length], [1, 2]);
    takes = true;
    send(w1, pickMsg(n1, two));
    send(w1, pickMsg(n1, two));
    check("(b) the same nonce, the selection changed: only the new photo added, once, and answered", [taken.slice(1), w1.got.length], [[["ember", [two[1]]]], 4]);
    const w2 = (next = newWin());
    openCtPick(her, true);
    check("(b) after a batch: a new one, under a new nonce; on a phone a plain tab", [opens.length, nonceOf(2) !== n1, opens[2][2] ?? null], [3, true, null]);
    w2.closed = true;
    const w3 = (next = newWin());
    openCtPick(her, false);
    next = newWin();
    openCtPick(other, false);
    check("(b) closed, or open for another character → a new one", [opens.length, w2.focused, w3.focused, new URL(opens[4][0]).searchParams.get("for")], [5, 0, 0, "Isa"]);
    send(w3, pickMsg(nonceOf(3), one));
    check("(b) a replaced window's message is no longer taken", [taken.length, w3.got], [2, []]);
  } finally {
    g.window = was;
  }
}

// (c)
check("(c) the refusals: the CRM's own code, else the status", [
  ctPhotosCodeOf(403, { code: "no_ct_access" }), ctPhotosCodeOf(403, { code: "no_download" }), ctPhotosCodeOf(403, null), ctPhotosCodeOf(428, null), ctPhotosCodeOf(502, { code: "ct_unreachable" }), ctPhotosCodeOf(0, null), ctPhotosCodeOf(404, null), ctPhotosCodeOf(400, { code: "toString" }),
], ["no_ct_access", "no_download", "forbidden", "no_hub_connection", "ct_unreachable", "ct_unreachable", "ct_error", "ct_error"]);

// ── the fakes ──
type Ask = Record<string, unknown>;
const fake = (o: Partial<CtPhotosDeps> & { answer?: (a: Ask) => { status: number; data: unknown } }) => {
  const asks: Ask[] = [];
  const stored: [string, string, string, Buffer][] = [];
  const recorded: { url: string; name: string; width: number; height: number }[] = [];
  const d: CtPhotosDeps = {
    crm: async (person, a) => {
      if (person !== "person") throw new Error("the account's connection was used");
      asks.push(a);
      return (o.answer ?? (() => ({ status: 200, data: { files: [] } })))(a);
    },
    character: async (acc, id) => (acc === "acc" && id === CID ? { id, settings: {}, agency_names: [] } : null),
    file: async () => ({ bytes: png(800, 1000) }),
    store: async (acc, cid, id, bytes) => (stored.push([acc, cid, id, bytes]), { url: `https://s/${id}` }),
    record: async (_who, a) => (recorded.push({ url: a.url, name: a.name, width: a.width, height: a.height }), null),
    ...Object.fromEntries(Object.entries(o).filter(([k]) => ["crm", "character", "file", "store", "record"].includes(k))),
  };
  return { d, asks, stored, recorded };
};
{
  const no = async (status: number, data: unknown) => addCtPhotos(fake({ answer: () => ({ status, data }) }).d, WHO, { characterId: CID, ids: ["a"] });
  check("(c) the refusals keep 403 and 428; everything else is a 502 (a 401 of ours would read as signed out)", [await no(403, { code: "no_ct_access" }), await no(428, null), await no(400, { code: "bad_ids" }), await no(0, null), await no(200, "<html>")], [
    { ok: false, status: 403, code: "no_ct_access" }, { ok: false, status: 428, code: "no_hub_connection" }, { ok: false, status: 502, code: "ct_error" }, { ok: false, status: 502, code: "ct_unreachable" }, { ok: false, status: 502, code: "ct_unreachable" },
  ]);
  const other = fake({});
  check("(c) not the account's character → 404 before any call to the CRM", [await addCtPhotos(other.d, { ...WHO, accountId: "someone" }, { characterId: CID, ids: ["a"] }), other.asks.length], [{ ok: false, status: 404, code: "no_character" }, 0]);
}

// (d)
{
  check("(d) only https on the agency's storage host, exactly", [
    link("a"), `http://${CT_FILES_HOST}/a`, `https://${CT_FILES_HOST}.evil.com/a`, `https://x.${CT_FILES_HOST}/a`, `https://${CT_FILES_HOST}:8443/a`, `https://u:p@${CT_FILES_HOST}/a`, `https://evil.com/?${CT_FILES_HOST}`, "nope",
  ].map(isCtFileUrl), [true, false, false, false, false, false, false, false]);
  const seen: [string, RequestInit | undefined][] = [];
  const answers = (res: () => Response) => ((u: string, i?: RequestInit) => (seen.push([String(u), i]), Promise.resolve(res()))) as unknown as typeof fetch;
  const bytes = png(800, 1000, "tail of the original");
  const good = await readCtFile(link("a"), answers(() => new Response(new Uint8Array(bytes))));
  check("(d) the file whole, byte for byte; redirects not followed, no header of ours sent", ["bytes" in good && good.bytes.equals(bytes), seen[0][1]?.redirect, seen[0][1]?.headers ?? null], [true, "manual", null]);
  const before = seen.length;
  const bad = await readCtFile("https://evil.com/a.jpg", answers(() => new Response("x")));
  check("(d) another host is never asked", [bad, seen.length - before], [{ error: CT_PHOTO_BAD_LINK }, 0]);
  check("(d) a redirect, a 404, an empty file, a cut connection → refused", [
    await readCtFile(link("a"), answers(() => new Response(null, { status: 302, headers: { location: "https://evil.com" } }))),
    await readCtFile(link("a"), answers(() => new Response("gone", { status: 404 }))),
    await readCtFile(link("a"), answers(() => new Response(""))),
    await readCtFile(link("a"), (() => Promise.reject(new Error(`failed ${link("a")}`))) as unknown as typeof fetch),
  ], [1, 2, 3, 4].map(() => ({ error: CT_PHOTO_UNREAD })));
  check("(d) over the cap: by its length said, or counted as it comes; exactly the cap passes", [
    await readCtFile(link("a"), answers(() => new Response("x", { headers: { "content-length": String(CT_PHOTO_MAX_BYTES + 1) } }))),
    "error" in (await readCtFile(link("a"), answers(() => new Response("123456")), 5)), "bytes" in (await readCtFile(link("a"), answers(() => new Response("12345")), 5)),
  ], [{ error: "The photo is over 25 MB." }, true, true]);
}

// (e)
{
  const originals: Record<string, Buffer> = { a: png(800, 1000, "a"), b: heic, c: png(100, 1000), e: png(900, 900, "e"), f: png(700, 700, "f") };
  const filesOf = (a: Ask) => {
    const ids = a.ids as string[];
    return { status: 200, data: { files: ids.filter((i) => i !== "d").map((id) => ({ id, name: `${id}.jpg`, model: "Anna", mime: null, size: null, url: link(id), expiresAt: "" })), missing: ids.filter((i) => i === "d") } };
  };
  const t = fake({
    answer: filesOf,
    // the first one is the slowest: the order must not follow the downloads
    file: async (url) => {
      const id = /drive\/(\w+)\//.exec(url)![1];
      if (id === "a") await new Promise((r) => setTimeout(r, 20));
      return { bytes: originals[id] };
    },
    record: undefined,
  });
  const recorded: string[] = [];
  const d = { ...t.d, record: async (_w: unknown, a: { url: string; name: string; width: number; height: number }) => (recorded.push(`${a.url} ${a.name} ${a.width}×${a.height}`), a.url.endsWith("/f") ? "the database said no" : null) };
  const r = await addCtPhotos(d, WHO, { characterId: CID, ids: ["a", "b", "c", "d", "e", "f"] });
  check("(e) per photo: HEIC, too small, gone and not recorded refused in words — the others are added", r.ok && r.results, [
    { id: "a", ok: true },
    { id: "b", ok: false, error: "The picture is HEIC; the models take JPEG, PNG or WebP — save it as one of those first. Nothing was converted." },
    { id: "c", ok: false, error: "The picture is 100 × 1000 px; a picture must be at least 240 × 240 px. It is never upscaled for you — use a larger one." },
    { id: "d", ok: false, error: CT_PHOTO_GONE },
    { id: "e", ok: true },
    { id: "f", ok: false, error: "the database said no" },
  ]);
  check("(e) one call for the links, as the person", t.asks, [{ action: "files", ids: ["a", "b", "c", "d", "e", "f"] }]);
  check("(e) only the good ones stored, the original's own bytes, in her folder", [t.stored.map((s) => [s[0], s[1], s[2], s[3].equals(originals[s[2]])]).sort()], [[["acc", CID, "a", true], ["acc", CID, "e", true], ["acc", CID, "f", true]]]);
  check("(e) recorded in the order picked, with the file's own size and its Content Tracker name", recorded, ["https://s/a a.jpg 800×1000", "https://s/e e.jpg 900×900", "https://s/f f.jpg 700×700"]);
  const leak = fake({ answer: filesOf, store: async () => Promise.reject(new Error(`PUT failed for ${link("a")}`)) });
  const r2 = await addCtPhotos(leak.d, WHO, { characterId: CID, ids: ["a"] });
  check("(e) a signed link never reaches the answer, even in an error", [r2.ok && r2.results, JSON.stringify([r, r2]).includes("sig=")], [[{ id: "a", ok: false, error: CT_PHOTO_UNREAD }], false]);
  check("(e) no right to download → 403, nothing read", await addCtPhotos(fake({ answer: () => ({ status: 403, data: { code: "no_download" } }), file: async () => Promise.reject(new Error("read")) }).d, WHO, { characterId: CID, ids: ["a"] }), { ok: false, status: 403, code: "no_download" });
}

// (f)
{
  const k = (id: string, b: Buffer) => candidCtKey("acc", CID, id, b, "jpg");
  const one = k("ct1", png(1, 1));
  check("(f) the key: her candids/ folder, the same photo twice → the same key; its file changed, or another photo → another", [
    new RegExp(`^characters/acc/${CID}/candids/ct-[0-9a-f]{20}-[0-9a-f]{20}\\.jpg$`).test(one), one === k("ct1", png(1, 1)), one === k("ct1", png(2, 1)), one === k("ct2", png(1, 1)), one.includes(createHash("sha256").update(png(1, 1)).digest("hex").slice(0, 20)),
  ], [true, true, false, false, true]);
  const server = readFileSync("src/lib/charactersServer.ts", "utf8");
  const put = server.slice(server.indexOf("export async function putIntoHerFolder"), server.indexOf("/** What addCharacterAsset takes"));
  check("(f) stored with the type read from the bytes; there already → not written again", [put.includes("sniffPicture(bytes).format"), /if \(await headR2\(key\)\) return/.test(put), put.includes("putBytesToR2(key, bytes, type)")], [true, true, true]);
}

// (g)
{
  const seen: [string, RequestInit][] = [];
  const f = ((u: string, i: RequestInit) => (seen.push([u, i]), Promise.resolve(new Response("{}", { status: 200 })))) as unknown as typeof fetch;
  await ctPhotosCall("https://crm.test", "tok", { action: "files", ids: ["a"] }, f);
  check("(g) the CRM's one route, the person's bearer, never a redirect followed", seen.map(([u, i]) => [i.method, u, (i.headers as Record<string, string>).Authorization, i.redirect, i.body ?? null]), [
    ["POST", "https://crm.test/api/trends/ct-photos", "Bearer tok", "manual", '{"action":"files","ids":["a"]}'],
  ]);
  check("(g) no answer → status 0", await ctPhotosCall("https://crm.test", "tok", {}, (() => Promise.reject(new Error("down"))) as unknown as typeof fetch), { status: 0, data: null });
}

// (h)
{
  const b = (ids: unknown) => readCtPhotosAdd({ character_id: CID, ids });
  check("(h) the add's body: 1–30 ids, a repeat once", [b(["a", "a", "b"]), "ok" in b([]), "ok" in b(Array(31).fill("a")), "ok" in b([1]), "ok" in readCtPhotosAdd(null)], [{ ok: { characterId: CID, ids: ["a", "b"] } }, false, false, false, false]);
  const g = globalThis as { fetch: typeof fetch };
  const was = g.fetch;
  const sent: string[][] = [];
  let live = 0;
  let most = 0;
  g.fetch = (async (_u: string, i?: RequestInit) => {
    const { ids } = JSON.parse(String(i?.body)) as { ids: string[] };
    most = Math.max(most, ++live);
    sent.push(ids);
    await new Promise((r) => setTimeout(r, 1));
    live--;
    if (sent.length === 2) return new Response(JSON.stringify({ error: CT_PHOTOS_WORDS.ct_unreachable, code: "ct_unreachable" }), { status: 502 });
    return new Response(JSON.stringify({ results: ids.map((id) => (id === "p0" ? { id, ok: false, error: "no" } : { id, ok: true })) }), { status: 200 });
  }) as unknown as typeof fetch;
  try {
    const ids = Array.from({ length: 65 }, (_, i) => `p${i}`);
    const out = sendCtPhotos(CID, ids);
    const said = await Promise.all(ids.map((id) => out.get(id)));
    check("(h) 65 photos: three calls of at most 30, one after the other; a lost call fails its own photos only", [sent.map((s) => s.length), most, said[0], said[1], new Set(said.slice(30, 60)).size, said[30], said[64]], [[30, 30, 5], 1, "no", null, 1, CT_PHOTOS_WORDS.ct_unreachable, null]);
  } finally {
    g.fetch = was;
  }
  check("(h) what failed, said together: one reason once, else by name, three at most", [
    ctFailedDetail([{ name: "a", error: "x" }]), ctFailedDetail([{ name: "a", error: "x" }, { name: "b", error: "x" }]), ctFailedDetail([1, 2, 3, 4, 5].map((n) => ({ name: `p${n}`, error: `e${n}` }))), CANDID_COPY.ctFailed(1), CANDID_COPY.ctFailed(4),
  ], ["a: x", "x", "p1: e1 · p2: e2 · p3: e3 · and 2 more", "A photo could not be added", "4 photos could not be added"]);
}

// (i)
{
  const noop = () => {};
  const cp = (more: Record<string, unknown>) =>
    renderToStaticMarkup(h(CandidPhotos, { c: { id: CID, name: "Ember" }, photos: [], pending: [], working: new Set<string>(), generations: { picks: [], hasMore: false, loadingMore: false, loadMore: noop }, onAddFiles: noop, onAddFrom: noop, onRemove: noop, ...more }));
  const on = cp({ ctOn: true, onPickCt: noop });
  const src = readFileSync("src/components/characters/CandidPhotos.tsx", "utf8");
  check("(i) the choice: third in Add photos' menu, after From her generations, only for a connected person on a page that opens it; one tile either way", [
    candidSourcesOf({ opens: true, connected: true }), candidSourcesOf({ opens: true, connected: false }), candidSourcesOf({ opens: false, connected: true }), CANDID_SOURCE_WORDS.ct,
    src.includes("candidSourcesOf({ opens: !!onPickCt, connected: ctOn ?? gate.connected })"), src.includes("const gate = useCtGate();"),
    [on, cp({ ctOn: false, onPickCt: noop }), cp({ onPickCt: noop }), cp({ ctOn: true })].map((x) => [...x.matchAll(/data-add="([a-z-]+)"/g)].map((m) => m[1]).join()),
  ], [["device", "generations", "ct"], ["device", "generations"], ["device", "generations"], "From Content Tracker", true, true, ["candid", "candid", "candid", "candid"]]);
}

// (j)
{
  const route = readFileSync("src/app/api/characters/ct-photos/route.ts", "utf8");
  check("(j) behind the export's gate, the person's own connection, the account's data, the Activity words", [
    route.includes("await requireCtUser()"), route.includes("personId: user.actorId") && route.includes("accountId: user.id") && route.includes("addedBy: actorOf(user)"), !!APP_WORDS["POST /api/characters/ct-photos"],
  ], [true, true, true]);
  check("(j) no storage address in the browser's files", ["photos", "photosClient", "photoPick"].map((f) => /workers\.dev|photosServer"/.test(readFileSync(`src/lib/ctExport/${f}.ts`, "utf8"))), [false, false, false]);
  const page = readFileSync("src/components/characters/CharacterPage.tsx", "utf8");
  check("(j) the page listens whatever its tab, for the character it shows", [page.includes("onCtPick(cid, (picks) => takeCtPicks(picks))"), page.includes("addCtPhotos(cid,"), page.includes("onPickCt={pickFromCt}")], [true, true, true]);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);

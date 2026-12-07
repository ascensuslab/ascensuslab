// RI1 — the agency's raw-outfit intake (2026-12-07, Adam; docs/changes/2026-12-07-raw-outfits-intake.md): POST
// /api/agency/raw-outfits files a still frame as an Unassigned raw in Library › All outfits › Raw.
// Offline, free, NO network, NO database (the core runs on memory deps).
//   A  the body: base64 (standard, url-safe, a data: prefix, whitespace), bad base64 → 400, over 15 MB → 413 (from the
//      text's length), the optional fields (name ≤ 120, note ≤ 500, source_url http(s) only, character)
//   B  the pre-flight on the bytes: JPEG / PNG / WebP ≥ 240 × 240, the size from the header; GIF, small, junk → 400 bad_image
//   C  the content-hash key: wardrobe/<account>/outfit/raw-<16 hex of sha256>.<ext>, stable, = isRawIntakeUrl; labels.source
//   D  the model's name: one match (case, spaces aside), none, several, retired left out; the warnings
//   E  the core end to end: a new picture (put + row), the same bytes again (already, nothing written twice), a stored file
//      without its row (not put again), linked at "raw", one she already holds (no write), an unknown / ambiguous name and a
//      failing link (filed, warning), a bad picture (nothing written)
//   F  the wiring: the token check is the MCP's (checkToken, Bearer), no last_used_at stamp, the machine path in the
//      middleware and crossSite, the row's columns (outfit, "outfits", made_by agent), the npm script
//                                                                     npm run raw-intake:golden   (exit 0 = N/N OK)
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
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
const section = (s: string) => console.log(`· ${s}`);

const R = await import("@/lib/wardrobeRawIntake");
const A = await import("@/lib/wardrobeAllOutfits");

// ── test pictures (headers only — the pre-flight reads the header) ──
function png(w: number, h: number, salt = 0): Buffer {
  const b = Buffer.alloc(64);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write("IHDR", 12, "latin1");
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  b[40] = salt;
  return b;
}
function jpeg(w: number, h: number): Buffer {
  const b = Buffer.alloc(64);
  b[0] = 0xff; b[1] = 0xd8;
  b[2] = 0xff; b[3] = 0xc0; b.writeUInt16BE(17, 4); b[6] = 8;
  b.writeUInt16BE(h, 7); b.writeUInt16BE(w, 9);
  return b;
}
function gif(w: number, h: number): Buffer {
  const b = Buffer.alloc(32);
  b.write("GIF89a", 0, "latin1");
  b.writeUInt16LE(w, 6); b.writeUInt16LE(h, 8);
  return b;
}
const ACC = "11111111-2222-4333-8444-555555555555";
const BASE = "https://storage.example.com";

section("A the body");
{
  const p = png(720, 1280);
  const std = p.toString("base64");
  const d1 = R.decodeImage(std);
  const d2 = R.decodeImage(p.toString("base64url"));
  const d3 = R.decodeImage(`data:image/png;base64,${std}`);
  const d4 = R.decodeImage(std.replace(/(.{10})/g, "$1\n"));
  check("A 1 standard, url-safe, a data: prefix and line breaks decode to the same bytes", [d1, d2, d3, d4].map((d) => ("ok" in d ? d.ok.equals(p) : d)), [true, true, true, true]);
  const refusals = [R.decodeImage(undefined), R.decodeImage(""), R.decodeImage(42), R.decodeImage("not base64 !!"), R.decodeImage("a")];
  check("A 2 no image / not text / not base64 → 400 bad_body", refusals.map((r) => ("error" in r ? [r.status, r.code] : "ok")), [[400, "bad_body"], [400, "bad_body"], [400, "bad_body"], [400, "bad_body"], [400, "bad_body"]]);
  const big = "A".repeat(Math.ceil((R.RAW_INTAKE_MAX_BYTES + 3) / 3) * 4);
  const r = R.decodeImage(big);
  check("A 3 over 15 MB decoded → 413 too_big (judged before decoding); exactly 15 MB passes", ["error" in r ? [r.status, r.code] : "ok", "ok" in R.decodeImage(Buffer.alloc(R.RAW_INTAKE_MAX_BYTES).toString("base64"))], [[413, "too_big"], true]);
  check("A 4 the body limit holds a 15 MB picture's base64", R.RAW_INTAKE_MAX_BODY > Math.ceil(R.RAW_INTAKE_MAX_BYTES / 3) * 4, true);

  const ok = R.readRawIntakeBody({ image: std, name: "  Gym  set ", source_url: "https://www.instagram.com/reel/abc/", note: "frame 3\nbest", character: " Anna " });
  check("A 5 the fields read: one line, trimmed; the bytes kept", "ok" in ok ? { name: ok.ok.name, src: ok.ok.sourceUrl, note: ok.ok.note, ch: ok.ok.character, same: ok.ok.bytes.equals(p) } : ok,
    { name: "Gym set", src: "https://www.instagram.com/reel/abc/", note: "frame 3 best", ch: "Anna", same: true });
  const bare = R.readRawIntakeBody({ image: std });
  check("A 6 only the image: every other field null", "ok" in bare ? [bare.ok.name, bare.ok.sourceUrl, bare.ok.note, bare.ok.character] : bare, [null, null, null, null]);
  const codes = [
    R.readRawIntakeBody(null),
    R.readRawIntakeBody([std]),
    R.readRawIntakeBody({ image: std, name: "x".repeat(121) }),
    R.readRawIntakeBody({ image: std, name: 5 }),
    R.readRawIntakeBody({ image: std, note: "x".repeat(501) }),
    R.readRawIntakeBody({ image: std, source_url: "javascript:alert(1)" }),
    R.readRawIntakeBody({ image: std, source_url: "ftp://x.example/a" }),
    R.readRawIntakeBody({ image: std, source_url: "not a url" }),
    R.readRawIntakeBody({ image: std, character: ["Anna"] }),
  ].map((x) => ("error" in x ? x.error : "ok"));
  check("A 7 a bad body / name / note / source_url / character → its words (400)", codes, [
    R.RAW_INTAKE_ERR.badBody, R.RAW_INTAKE_ERR.badBody, R.RAW_INTAKE_ERR.badName, R.RAW_INTAKE_ERR.badName, R.RAW_INTAKE_ERR.badNote,
    R.RAW_INTAKE_ERR.badSource, R.RAW_INTAKE_ERR.badSource, R.RAW_INTAKE_ERR.badSource, R.RAW_INTAKE_ERR.badCharacter,
  ]);
  check("A 8 limits: name 120, note 500 pass", ["ok" in R.readRawIntakeBody({ image: std, name: "x".repeat(120), note: "y".repeat(500) })], [true]);
}

section("B the pre-flight on the bytes");
{
  const of = (b: Buffer) => {
    const r = R.intakePictureOf(b);
    return "ok" in r ? r.ok : [r.status, r.code];
  };
  check("B 1 JPEG / PNG → ext, type and the header's size", [of(jpeg(1080, 1920)), of(png(240, 240))], [
    { ext: "jpg", contentType: "image/jpeg", width: 1080, height: 1920 },
    { ext: "png", contentType: "image/png", width: 240, height: 240 },
  ]);
  check("B 2 under 240 on a side, a GIF, junk → 400 bad_image", [of(png(239, 1000)), of(jpeg(1000, 200)), of(gif(800, 800)), of(Buffer.from("hello world, not a picture"))],
    [[400, "bad_image"], [400, "bad_image"], [400, "bad_image"], [400, "bad_image"]]);
  const r = R.intakePictureOf(png(100, 100));
  check("B 3 the refusal is the pre-flight's sentence (never upscaled)", "error" in r && /at least 240 × 240/.test(r.error) && /never upscaled/.test(r.error), true);
}

section("C the content-hash key");
{
  const b = png(720, 1280);
  const hex = createHash("sha256").update(b).digest("hex").slice(0, 16);
  const k = R.rawIntakeKey(ACC.toUpperCase(), b, "png");
  check("C 1 wardrobe/<account>/outfit/raw-<16 hex of sha256>.<ext> (account lowercased; jpeg → jpg)", [k, R.rawIntakeKey(ACC, b, "JPEG")], [`wardrobe/${ACC}/outfit/raw-${hex}.png`, `wardrobe/${ACC}/outfit/raw-${hex}.jpg`]);
  check("C 2 the same bytes → the same key; one byte apart → another", [R.rawIntakeKey(ACC, png(720, 1280), "png") === k, R.rawIntakeKey(ACC, png(720, 1280, 1), "png") === k], [true, false]);
  check("C 3 its url is an intake raw (All outfits), never a Studio copy", [A.isRawIntakeUrl(`${BASE}/${k}`), A.isStudioCopyUrl(`${BASE}/${k}`)], [true, false]);
  check("C 4 labels.source: via, then url / note only when given", [R.intakeLabelsOf({ sourceUrl: null, note: null }), R.intakeLabelsOf({ sourceUrl: "https://t.co/x", note: "n" })], [
    { source: { via: "raw-intake" } },
    { source: { via: "raw-intake", url: "https://t.co/x", note: "n" } },
  ]);
}

section("D the model's name");
{
  const rows = [
    { id: "AAAAAAAA-0000-4000-8000-000000000001", name: "Anna Lush" },
    { id: "aaaaaaaa-0000-4000-8000-000000000002", name: "Isa" },
    { id: "aaaaaaaa-0000-4000-8000-000000000003", name: "isa" },
    { id: "aaaaaaaa-0000-4000-8000-000000000004", name: "Elena", retired: true },
    { id: "aaaaaaaa-0000-4000-8000-000000000005", name: "Valen" },
    { id: "aaaaaaaa-0000-4000-8000-000000000006", name: "Valen", retired: true },
  ];
  check("D 1 one match, case and spaces aside (the id lowercased)", R.matchCharacter("  anna   LUSH ", rows), { kind: "one", id: "aaaaaaaa-0000-4000-8000-000000000001", name: "Anna Lush" });
  check("D 2 two named alike → many; unknown, empty, retired → none; a retired namesake does not make it ambiguous", [
    R.matchCharacter("ISA", rows), R.matchCharacter("Nobody", rows), R.matchCharacter("  ", rows), R.matchCharacter("Elena", rows), R.matchCharacter("valen", rows).kind,
  ], [{ kind: "many", count: 2 }, { kind: "none" }, { kind: "none" }, { kind: "none" }, "one"]);
  check("D 3 the warnings", [R.characterWarning("Nobody", { kind: "none" }), R.characterWarning("Isa", { kind: "many", count: 2 }), R.characterWarning("Anna", { kind: "one", id: "x", name: "Anna" })], [
    'No model named "Nobody" on this account — filed as Unassigned.',
    '2 models are named "Isa" — filed as Unassigned; assign it in the Library.',
    null,
  ]);
}

section("E the core end to end (memory deps)");
type Row = { id: string; url: string; name: string | null; width: number; height: number; labels: Record<string, unknown> };
function world(opts: { files?: string[]; linkThrows?: boolean; characters?: { id: string; name: string; retired?: boolean }[] } = {}) {
  const files = new Map<string, Buffer>((opts.files ?? []).map((k) => [k, Buffer.alloc(0)]));
  const rows: Row[] = [];
  const links = new Map<string, Map<string, string>>(); // item → character → path
  const log = { puts: 0, inserts: 0, links: 0 };
  const deps = {
    base: `${BASE}/`,
    findByUrl: async (url: string) => (rows.find((r) => r.url === url) as never) ?? null,
    exists: async (key: string) => files.has(key),
    put: async (key: string, bytes: Buffer) => {
      log.puts++;
      files.set(key, bytes);
    },
    insert: async (row: Omit<Row, "id">) => {
      log.inserts++;
      const r = { id: `item-${rows.length + 1}`, ...row };
      rows.push(r);
      return r as never;
    },
    characters: async () => opts.characters ?? [{ id: "C-ANNA", name: "Anna" }, { id: "c-isa1", name: "Isa" }, { id: "c-isa2", name: "ISA" }],
    holders: async (id: string) => new Set([...(links.get(id)?.keys() ?? [])]),
    link: async (id: string, c: string, path: string) => {
      if (opts.linkThrows) throw new Error("run supabase/phase-x.sql first");
      log.links++;
      const m = links.get(id) ?? new Map<string, string>();
      m.set(c, path);
      links.set(id, m);
      return { items: [{ id, characters: [...m.keys()], paths: Object.fromEntries(m) }] };
    },
  };
  return { deps, files, rows, links, log };
}
const input = (b: Buffer, extra: Partial<{ name: string; sourceUrl: string; note: string; character: string }> = {}) => ({
  bytes: b, name: extra.name ?? null, sourceUrl: extra.sourceUrl ?? null, note: extra.note ?? null, character: extra.character ?? null,
});
{
  const w = world();
  const b = jpeg(1080, 1920);
  const key = R.rawIntakeKey(ACC, b, "jpg");
  const a1 = await R.intakeRawOutfit(w.deps, ACC, input(b, { name: "Look 1", sourceUrl: "https://www.tiktok.com/@x/video/1", note: "frame 2" }));
  check("E 1 a new picture: stored once at its hash key, one row (name, size, labels.source), already false, not linked", [a1, [...w.files.keys()], w.rows.map((r) => [r.name, r.width, r.height, r.labels])], [
    { ok: true, id: "item-1", url: `${BASE}/${key}`, width: 1080, height: 1920, already: false, linked: null },
    [key],
    [["Look 1", 1080, 1920, { source: { via: "raw-intake", url: "https://www.tiktok.com/@x/video/1", note: "frame 2" } }]],
  ]);
  const a2 = await R.intakeRawOutfit(w.deps, ACC, input(b, { name: "Another name" }));
  check("E 2 the same bytes again → that row, already true; nothing put or recorded twice", [a2 && "id" in a2 ? [a2.id, a2.already] : a2, w.log], [["item-1", true], { puts: 1, inserts: 1, links: 0 }]);
  const entry = A.allOutfitsOf([{ id: "item-1", url: `${BASE}/${key}`, kind: "outfit", tags: [], characters: [], paths: {} }] as never, A.pairIndexOf([]));
  check("E 3 it shows in All outfits › Raw as Unassigned", entry.map((e) => [e.status, e.unassigned]), [["raw", true]]);
}
{
  const b = png(800, 800);
  const key = R.rawIntakeKey(ACC, b, "png");
  const w = world({ files: [key] });
  const a = await R.intakeRawOutfit(w.deps, ACC, input(b));
  check("E 4 a stored file without its row (an earlier call failed): not put again, the row recorded", [a && "already" in a ? a.already : a, w.log.puts, w.log.inserts], [false, 0, 1]);
}
{
  const w = world();
  const b = png(900, 1600);
  const a = await R.intakeRawOutfit(w.deps, ACC, input(b, { character: "anna" }));
  check("E 5 a named model → linked at raw (her id as stored, lowercased in the answer)", [a && "linked" in a ? a.linked : a, [...(w.links.get("item-1") ?? new Map())]], [{ character_id: "c-anna", name: "Anna" }, [["c-anna", "raw"]]]);
  // she moves it to her Clean meanwhile; the same frame posted again with her name → left where it is
  w.links.get("item-1")!.set("c-anna", "clean");
  const again = await R.intakeRawOutfit(w.deps, ACC, input(b, { character: "Anna" }));
  check("E 6 the same frame again for a model who holds it → already, linked named, NO link write (stays in her Clean)", [again && "already" in again ? [again.already, again.linked] : again, w.log.links, w.links.get("item-1")!.get("c-anna")], [[true, { character_id: "c-anna", name: "Anna" }], 1, "clean"]);
}
{
  const w = world();
  const a1 = await R.intakeRawOutfit(w.deps, ACC, input(png(500, 500), { character: "Nobody" }));
  const a2 = await R.intakeRawOutfit(w.deps, ACC, input(png(501, 500), { character: "isa" }));
  check("E 7 unknown / ambiguous name → filed, not linked, the warning says why", [a1, a2].map((a) => ("linked" in a ? [a.linked, a.warning] : a)), [
    [null, 'No model named "Nobody" on this account — filed as Unassigned.'],
    [null, '2 models are named "isa" — filed as Unassigned; assign it in the Library.'],
  ]);
  check("E 8 …and both rows recorded", w.log.inserts, 2);
}
{
  const w = world({ linkThrows: true });
  const a = await R.intakeRawOutfit(w.deps, ACC, input(png(600, 600), { character: "Anna" }));
  check("E 9 a failing link never fails the intake (filed; warning)", a && "linked" in a ? [a.ok, a.linked, /^Not linked to Anna \(/.test(a.warning ?? "")] : a, [true, null, true]);
}
{
  const w = world();
  const a = await R.intakeRawOutfit(w.deps, ACC, input(png(100, 100), { character: "Anna" }));
  check("E 10 a bad picture → 400 bad_image, nothing stored or recorded", ["error" in a ? [a.status, a.code] : a, w.log], [[400, "bad_image"], { puts: 0, inserts: 0, links: 0 }]);
}

section("F the wiring");
{
  const rt = src("src/app/api/agency/raw-outfits/route.ts");
  check("F 1 the token: mcp/auth.checkToken on the Bearer header (401 bad_token one answer for malformed / unknown / revoked; 403; 503), checked BEFORE the body is read", [
    /import \{ API_TOKENS_MIGRATION, checkToken, type TokenCheck, type TokenRefusal \} from "@\/lib\/mcp\/auth";/.test(rt),
    /\^Bearer\\s\+\(\\S\+\)\\s\*\$/.test(rt),
    /malformed: \{ status: 401, code: "bad_token"/.test(rt) && /unknown: \{ status: 401, code: "bad_token"/.test(rt) && /revoked: \{ status: 401, code: "bad_token"/.test(rt),
    rt.indexOf("checkToken(bearerOf(req)") < rt.indexOf("req.text()"),
    !/\btouch\(/.test(rt) && !/last_used_at: new Date/.test(rt) && !/from\("api_tokens"\)/.test(rt),
  ], [true, true, true, true, true]);
  check("F 2 the data are the token's ACCOUNT's (t.userId); uploaded_by = the person; the row: outfit, \"outfits\", made_by agent, conflict-safe", [
    /const account = t\.userId;/.test(rt),
    /actorOf\(\{ actorId: t\.actorId, actorColumns: t\.actorColumns \}\)/.test(rt),
    /kind: "outfit", folder: RAW_INTAKE_FOLDER/.test(rt) && /made_by: "agent"/.test(rt) && /onConflict: "user_id,url", ignoreDuplicates: true/.test(rt),
    R.RAW_INTAKE_FOLDER,
    /writeCharacterLinks\(db, account, actor, \{ itemIds: \[itemId\], characterId, on: true, path \}\)/.test(rt),
  ], [true, true, true, "outfits", true]);
  check("F 3 the bytes go to R2 as they are (putBytesToR2, no sharp / re-encode)", [/putBytesToR2\(key, bytes, contentType\)/.test(rt), !/sharp/.test(rt)], [true, true]);
  const mw = src("src/middleware.ts");
  const cs = src("src/lib/crossSite.ts");
  const CS = await import("@/lib/crossSite");
  check("F 4 the machine path: the middleware's public list and crossSite (exact path only)", [
    mw.includes('pathname === "/api/agency/raw-outfits"'), cs.includes('pathname === "/api/agency/raw-outfits"'),
    CS.isMachineApiPath("/api/agency/raw-outfits"), CS.isMachineApiPath("/api/agency/raw-outfits/x"), CS.isMachineApiPath("/api/agency/connection"),
  ], [true, true, true, false, false]);
  check("F 5 the npm script", JSON.parse(src("package.json")).scripts["raw-intake:golden"], "tsx scripts/raw-intake-golden.mts");
}

// ── G: the machine key — the VPS's own token, apart from the Claude connector's
{
  const AU = await import("@/lib/mcp/auth");
  check("G 1 a machine key is named by its prefix", [
    AU.isMachineTokenName("Machine: Raw outfits intake (VPS)"), AU.isMachineTokenName("Agent"), AU.isMachineTokenName("machine: x"), AU.isMachineTokenName(null),
    "Machine: Raw outfits intake (VPS)".length <= AU.TOKEN_NAME_MAX,
  ], [true, false, false, false, true]);
  const mcp = src("src/app/api/mcp/[token]/route.ts");
  check("G 2 the MCP refuses a machine key (403) before any tool", [
    /if \(isMachineTokenName\(t\.tokenName\)\) return NextResponse\.json\(.*\{ status: 403 \}\);/.test(mcp),
    mcp.indexOf("isMachineTokenName(t.tokenName)") > 0 && mcp.indexOf("isMachineTokenName(t.tokenName)") < mcp.indexOf("createGuard("),
  ], [true, true]);
  const cp = src("src/components/costs/ConnectPanel.tsx");
  check("G 3 the connector box: machine keys out of the current / older URLs, on their own line", [
    cp.includes("const own = connectorTokens(st);"), cp.includes("const older = own.slice(0, -1);"), cp.includes("data-agent-machine"),
    cp.includes("st.tokens[st.tokens.length - 1]"),
    // a client component: only TYPES from the server-only mcp/auth (node:crypto, the admin client) — the build broke on it
    /^import (?!type )[^;]*from "@\/lib\/mcp\/auth";/m.test(cp), /^import \{[^}]*\} from "@\/lib\/mcp\/machineKey";/m.test(cp),
  ], [true, true, true, false, false, true]);
  check("G 4 machineKey.ts is pure (no import)", /^import /m.test(src("src/lib/mcp/machineKey.ts")), false);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
process.exit(0);

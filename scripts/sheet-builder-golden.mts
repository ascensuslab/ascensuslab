// SB1 golden (2026-12-13, Adam — OWNER ONLY): the Sheet builder's pure parts (src/lib/sheetBuilder/plan.ts + gate.ts) and
// the wiring that keeps it the owner's: the list gate, the method's order and chains, the pictures a step sends, the
// step views (blocked / ready / candidate), the prompt, the run body and the model inputs checked against the SAVED
// Seedream 5.5 Edit schema (scripts/fixtures/models/schemas) with her storage URLs, the stored state's reader, the card
// check; then static checks (every route method gated, the layout's flag, the panel's mount, updateCharacter keeps
// settings.sheet, no nav entry) and the route answering 401 with no session. No network, nothing paid.
//   npm run sheet:builder-golden
import { readFileSync } from "node:fs";
process.env.CLOUDFLARE_R2_PUBLIC_URL = "https://storage.ascensuslab.com";

const { normalizeSchema } = await import("@/lib/models/schema");
const { validateInputs, estimateUsd } = await import("@/lib/models/validate");
const P = await import("@/lib/sheetBuilder/plan");
const G = await import("@/lib/sheetBuilder/gate");
type CatalogModel = import("@/lib/models/types").CatalogModel;
type CatalogEntry = import("@/lib/models/types").CatalogEntry;
type CharacterAsset = import("@/lib/characters").CharacterAsset;

let fail = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) console.log(`ok   ${name}`);
  else {
    fail++;
    console.log(`FAIL ${name}\n     got  ${g}\n     want ${w}`);
  }
};
const src = (p: string) => readFileSync(p, "utf8");

// ── A · the gate's list ──────────────────────────────────────────────────────────────────────────────────────────────
{
  const env = (o: Record<string, string>) => o;
  eq("A nothing set → nobody", G.sheetListed("adam@example.com", env({})), false);
  eq("A RV_PREVIEW_EMAILS is the fallback list", G.sheetListed("Adam@Example.com ", env({ RV_PREVIEW_EMAILS: "adam@example.com, x@y.z" })), true);
  eq("A SHEET_BUILDER_EMAILS wins when it names anyone", [
    G.sheetListed("adam@example.com", env({ SHEET_BUILDER_EMAILS: "other@example.com", RV_PREVIEW_EMAILS: "adam@example.com" })),
    G.sheetListed("other@example.com", env({ SHEET_BUILDER_EMAILS: "other@example.com", RV_PREVIEW_EMAILS: "adam@example.com" })),
  ], [false, true]);
  eq("A an empty SHEET_BUILDER_EMAILS falls back", G.sheetListRaw(env({ SHEET_BUILDER_EMAILS: " , ", RV_PREVIEW_EMAILS: "a@b.c" })), "a@b.c");
  eq("A no email → refused", [G.sheetListed(null, env({ RV_PREVIEW_EMAILS: "a@b.c" })), G.sheetListed("", env({ RV_PREVIEW_EMAILS: "a@b.c" }))], [false, false]);
  const { BRAND } = await import("@/lib/brand");
  const client = `someone@${BRAND.clientEmailDomain}`;
  eq("A a client account never passes, listed or not", G.sheetListed(client, env({ SHEET_BUILDER_EMAILS: client })), false);
}

// ── B · the method: order, chains ────────────────────────────────────────────────────────────────────────────────────
{
  const keys = P.SHEET_STEPS.map((s) => s.key);
  eq("B the order (face front, body front, the face's turn, the face's slots, the body's turn, the body's slots)", keys,
    ["01", "08", "tq", "02", "03", "04", "05", "14", "15", "16", "17", "18", "btq", "09", "10", "11", "06", "07", "12", "13"]);
  eq("B only 01 and 08 start from scratch", P.SHEET_STEPS.filter((s) => s.start).map((s) => s.key), ["01", "08"]);
  eq("B mirror-only steps: 03 ← 02, 10 ← 09", P.SHEET_STEPS.filter((s) => !s.generate && !s.start).map((s) => [s.key, s.mirrorOf]), [["03", "02"], ["10", "09"]]);
  eq("B 16 is a Generate AND a mirror of 15", [P.stepOf("16")?.generate, P.stepOf("16")?.mirrorOf], [true, "15"]);
  const idx = new Map(keys.map((k, i) => [k, i]));
  const bad = P.SHEET_STEPS.filter((s) => [s.source, s.mirrorOf, ...(s.refs ?? [])].some((k) => k && (idx.get(k) ?? 99) >= (idx.get(s.key) ?? 0)));
  eq("B every source, ref and mirror comes earlier in the order (nearest validated slot first)", bad.map((s) => s.key), []);
  eq("B the small rotation steps: tq ← 01, 02 ← tq, btq ← 08, 09 ← btq, 11 ← 09, 13 ← 12",
    ["tq", "02", "btq", "09", "11", "13"].map((k) => P.stepOf(k)?.source), ["01", "tq", "08", "btq", "09", "12"]);
  eq("B every Generate step has its change words; the extras have no slot", [
    P.SHEET_STEPS.filter((s) => s.generate && s.source && s.change.length < 20).map((s) => s.key),
    P.SHEET_STEPS.filter((s) => s.slot === null).map((s) => s.key),
  ], [[], ["tq", "btq"]]);
  eq("B no outfit words in a change", P.SHEET_STEPS.filter((s) => /\b(dress|bikini|lingerie|outfit|jeans|skirt|shirt|bra)\b/i.test(s.change)).map((s) => s.key), []);
  eq("B stepOf: unknown → null", [P.stepOf("99"), P.stepOf(3), P.stepOf(undefined)], [null, null, null]);
}

// ── C · the pictures a step sends ────────────────────────────────────────────────────────────────────────────────────
eq("C imageKeysOf: tq → [01] (itself never sent)", P.imageKeysOf(P.stepOf("tq")!), ["01"]);
eq("C imageKeysOf: 02 → [tq, 01]", P.imageKeysOf(P.stepOf("02")!), ["tq", "01"]);
eq("C imageKeysOf: 09 → [btq, 08, tq, 01]", P.imageKeysOf(P.stepOf("09")!), ["btq", "08", "tq", "01"]);
eq("C imageKeysOf: 13 → [12, tq, 01]; 01 → [] (a start)", [P.imageKeysOf(P.stepOf("13")!), P.imageKeysOf(P.stepOf("01")!)], [["12", "tq", "01"], []]);

// ── D · the step views ───────────────────────────────────────────────────────────────────────────────────────────────
const ACC = "561c2781-1ac1-4914-8501-82ccb4669f37";
const CID = "0b6f1c7e-3a1d-4d7e-9f2a-6c1b5e4d3a21";
const S = "https://storage.ascensuslab.com";
let n = 0;
const pic = (role: CharacterAsset["role"], slot: number | null, label: string | null = null): CharacterAsset => {
  n++;
  return {
    id: `a${n}`, character_id: CID, role, url: `${S}/characters/${ACC}/${CID}/refs/p${n}.png`, name: null, width: 2448, height: 3264,
    is_default: false, sort: n, created_at: `2026-12-13T00:00:0${n % 10}Z`, label, slot,
  };
};
const CARD = { face: "Oval face, high cheekbones, light hazel almond eyes, a small straight nose, full soft lips, a small mole under her left eye.", look: "Long dark-brown wavy hair." };
{
  const face01 = pic("face", 1);
  const body08 = pic("body", 8);
  const v0 = P.stepViews({ face: [face01], body: [body08] }, { card: CARD, candidates: {} });
  const by = (vs: typeof v0, k: string) => vs.find((v) => v.step.key === k)!;
  eq("D 01/08 validated, tq ready (01 + card), 02 blocked on tq", [by(v0, "01").status, by(v0, "08").status, by(v0, "tq").blocked, by(v0, "tq").images.map((i) => i.key), by(v0, "02").blocked],
    ["validated", "validated", null, ["01"], "Validate ¾ · Three-quarter view first."]);
  eq("D 03 (mirror only): no Generate, mirror source empty until 02", [by(v0, "03").blocked, by(v0, "03").images, by(v0, "03").mirrorFrom], [null, [], null]);
  const short = P.stepViews({ face: [face01] }, { card: { face: "short", look: "" }, candidates: {} });
  eq("D a card under the minimum blocks a Generate", /identity card/.test(by(short, "tq").blocked ?? ""), true);
  const tq = pic("extra", null, "Three-quarter view");
  const btqDecoy = pic("extra", null, "Body three-quarter");
  const s02 = pic("extra", 2);
  const v1 = P.stepViews({ face: [face01], body: [body08], extra: [btqDecoy, tq, s02] }, { card: CARD, candidates: {} });
  eq("D the extras are told apart by label (face ¾ vs body ¾)", [by(v1, "tq").picture?.id, by(v1, "btq").picture?.id], [tq.id, btqDecoy.id]);
  eq("D 02 validated (slot 2) → 03's mirror source = 02's picture", [by(v1, "02").status, by(v1, "03").mirrorFrom?.id], ["validated", s02.id]);
  eq("D 09 ready: btq, 08, tq, 01", by(v1, "09").images.map((i) => i.picture.id), [btqDecoy.id, body08.id, tq.id, face01.id]);
  const cand = { kind: "run" as const, runId: "r1", url: null, state: "making" as const, from: "tq", at: "2026-12-13T00:00:00Z" };
  const v2 = P.stepViews({ face: [face01], body: [body08], extra: [tq] }, { card: CARD, candidates: { "02": cand } });
  eq("D a candidate wins the status", by(v2, "02").status, "candidate");
}

// ── E · the prompt ───────────────────────────────────────────────────────────────────────────────────────────────────
{
  const p3 = P.promptOf(P.stepOf("02")!, CARD, 2);
  eq("E 02's prompt opens on @Image1 = the three-quarter view, names @Image2, carries her card and the change", [
    p3.startsWith("Edit @Image1, a photograph of this young woman seen in three-quarter view"), p3.includes("@Image2 is another photograph of her"),
    p3.includes(`with exactly her face: ${CARD.face.replace(/\.$/, "")}.`), p3.includes(CARD.look), p3.includes(P.stepOf("02")!.change), /@Image3/.test(p3),
  ], [true, true, true, true, true, false]);
  const p4 = P.promptOf(P.stepOf("09")!, CARD, 4);
  eq("E 4 pictures → \"@Image2, @Image3 and @Image4 are other photographs\"", p4.includes("@Image2, @Image3 and @Image4 are other photographs of her"), true);
  eq("E 1 picture → no others line; no empty look", [/other photograph/.test(P.promptOf(P.stepOf("tq")!, { face: CARD.face, look: "" }, 1)), /  /.test(P.promptOf(P.stepOf("tq")!, { face: CARD.face, look: "" }, 1))], [false, false]);
  eq("E the prompt is deterministic", P.promptOf(P.stepOf("02")!, CARD, 2) === p3, true);
}

// ── F · the run body and the model inputs on the saved schema ────────────────────────────────────────────────────────
{
  const snap = JSON.parse(src("scripts/fixtures/models/page-golden.snapshot.json")) as { models: CatalogEntry[] };
  const entry = snap.models.find((m) => m.id === P.SHEET_MODEL)!;
  eq("F the model is in the catalog snapshot (image, image-to-image)", [!!entry, entry?.kind, entry?.task], [true, "image", "image-to-image"]);
  const n0 = normalizeSchema(entry, JSON.parse(src("scripts/fixtures/models/schemas/bytedance-seedream-v5.5-edit.json")));
  const model = { ...entry, ...n0, exampleInputs: null } as CatalogModel;
  const urls = [`${S}/characters/${ACC}/${CID}/refs/tq.png`, `${S}/characters/${ACC}/${CID}/images/x/01.png`];
  const prompt = P.promptOf(P.stepOf("02")!, CARD, urls.length);
  const inputs = P.editInputs(urls, prompt);
  const v = validateInputs(model, inputs, { userId: ACC, ownerIds: [ACC] });
  eq("F the inputs pass the saved Seedream 5.5 Edit schema (her storage URLs, 4K size, png)", v.ok ? [] : v.errors, []);
  const foreign = validateInputs(model, P.editInputs(["https://example.com/a.png"], prompt), { userId: ACC });
  eq("F a foreign URL is refused", foreign.ok, false);
  const other = validateInputs(model, inputs, { userId: "00000000-0000-4000-8000-000000000000" });
  eq("F another account's files are refused", other.ok, false);
  const e = estimateUsd(model, inputs);
  eq("F priced (a number, per picture)", typeof e.usd === "number" && e.usd > 0 && e.usd < 1, true);
  eq("F the size is the 4K 3:4 one", P.SHEET_SIZE, "2448*3264");

  const body = P.runBodyOf(P.stepOf("02")!, CID, "run-1", urls, prompt);
  const step = (body.definition.steps as Record<string, unknown>[])[0];
  eq("F the run body: one model step about her, the image output, no retry", [
    body.id, body.characterId, (body.definition.steps as unknown[]).length, step.kind, (step.with as Record<string, unknown>).model,
    (step.with as Record<string, unknown>).characterId, "retry" in step, body.definition.outputs, body.note,
  ], ["run-1", CID, 1, "model", P.SHEET_MODEL, CID, false, [{ key: "image", from: "$steps.edit.outputs.image" }], "Sheet builder · 02 · " + P.stepOf("02")!.label]);
  eq("F the step's model inputs = editInputs", Object.fromEntries(Object.entries(step.with as Record<string, unknown>).filter(([k]) => k !== "model" && k !== "characterId")), inputs);
}

// ── G · the stored state, the card ───────────────────────────────────────────────────────────────────────────────────
{
  eq("G nothing stored → empty", P.readSheetState(undefined), P.EMPTY_SHEET);
  const st = P.readSheetState({
    card: { face: "x".repeat(P.CARD_FACE_MAX + 10), look: 5 },
    candidates: {
      "02": { kind: "run", runId: "r", url: null, state: "making", from: "tq", at: "t" },
      "03": { kind: "mirror", url: `${S}/x.png`, state: "made", from: "02", at: "t" },
      "01": { kind: "run", runId: "r", url: null, state: "making", from: "01", at: "t" },
      "04": { kind: "run", url: null, state: "making", from: "01", at: "t" },
      "05": { kind: "mirror", url: null, state: "made", from: "01", at: "t" },
      "zz": { kind: "run", runId: "r", url: null, state: "making", from: "01", at: "t" },
      "14": { kind: "run", runId: "r", url: null, state: "failed", from: "01", at: "t", error: "boom" },
    },
  });
  eq("G the reader: face capped, look not text → empty; a start step, a run with no id, a made with no url, an unknown key dropped",
    [st.card.face.length, st.card.look, Object.keys(st.candidates).sort(), st.candidates["14"].error], [P.CARD_FACE_MAX, "", ["02", "03", "14"], "boom"]);
  eq("G checkCard: trims; refuses a non-object, a non-text face, an over-long look", [
    P.checkCard({ face: "  a  ", look: " b " }), P.checkCard(null).ok, P.checkCard({ face: 3 }).ok, P.checkCard({ face: "a", look: "y".repeat(P.CARD_LOOK_MAX + 1) }).ok,
  ], [{ ok: true, card: { face: "a", look: "b" } }, false, false, false]);
}

// ── H · the wiring that keeps it the owner's (static) ────────────────────────────────────────────────────────────────
{
  const rs = src("src/app/api/characters/sheet/route.ts");
  const methods = [...rs.matchAll(/export async function (\w+)\(/g)].map((m) => m[1]);
  eq("H the route's methods", methods, ["GET", "PATCH", "POST"]);
  const opens = methods.every((m) => new RegExp(`export async function ${m}\\(req: NextRequest\\) \\{\\n  const \\{ user, refusal \\} = await gate\\(\\);\\n  if \\(!user\\) return refusal;`).test(rs));
  eq("H every method opens with gate() before anything else", opens, true);
  eq("H gate() = requireActiveUser + sheetAllowedFor (else 404)", [/await requireActiveUser\(\)/.test(rs), /if \(!\(await sheetAllowedFor\(user\.email, user\.actorId\)\)\) return \{ user: null, refusal: notFound\(\) \};/.test(rs)], [true, true]);
  const sv = src("src/lib/sheetBuilder/server.ts");
  eq("H sheetAllowedFor = not viewing as a manager, listed, an owner seat", /if \(await viewingAsManager\(\)\) return false;/.test(sv) && /sheetListed\(/.test(sv) && /agencyOwner\(/.test(sv), true);
  const lay = src("src/app/(app)/layout.tsx");
  eq("H the layout's flag: seat && !viewing && sheetListed(email)", /sheet: seat && !viewing && sheetListed\(email\)/.test(lay), true);
  const cp = src("src/components/characters/CharacterPage.tsx");
  eq("H the panel loads only on the flag (dynamic import, mounted under sheetOn)", [/const SheetBuilder = dynamic\(\(\) => import\("\.\/SheetBuilder"\)/.test(cp), /\{tab === "refs" && sheetOn && <SheetBuilder /.test(cp), /const sheetOn = useAccount\(\)\.sheet === true;/.test(cp)], [true, true, true]);
  const cs = src("src/lib/charactersServer.ts");
  eq("H updateCharacter keeps settings.sheet as stored", /\.\.\.\(rawSheet !== undefined \? \{ sheet: rawSheet \} : \{\}\)/.test(cs), true);
  eq("H no nav entry, no changelog line", [/sheet builder/i.test(src("src/components/shell/dest.ts")), /sheet builder/i.test(src("docs/CHANGELOG.md"))], [false, false]);
  eq("H the activity words do not name it", /Sheet builder/i.test(src("src/lib/activityWords.ts")), false);
}

// ── I · the route with no session ────────────────────────────────────────────────────────────────────────────────────
{
  const AR = await import("@/lib/apiRoute");
  type SupabaseClient = import("@supabase/supabase-js").SupabaseClient;
  AR.setSessionDeps({ claims: async () => null, admin: () => ({}) as SupabaseClient });
  const { NextRequest } = await import("next/server");
  const R = await import("@/app/api/characters/sheet/route");
  const u = `http://localhost/api/characters/sheet?characterId=${CID}`;
  const rq = (method: string) => new NextRequest(u, { method, ...(method === "GET" ? {} : { body: JSON.stringify({ characterId: CID, op: "prepare", step: "02" }), headers: { "content-type": "application/json" } }) });
  const st = [(await R.GET(rq("GET"))).status, (await R.PATCH(rq("PATCH"))).status, (await R.POST(rq("POST"))).status];
  eq("I GET / PATCH / POST without a session → 401 each", st, [401, 401, 401]);
  AR.setSessionDeps(null);
}

console.log(fail ? `\n${fail} FAILED` : "\nall ok");
process.exit(fail ? 1 : 0);

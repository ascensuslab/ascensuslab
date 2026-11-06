// References per use golden (E2, 2026-10-12 — opus5-changes/2026-10-12-hairline/e2) — offline, free, NO network.
//   P  the picker rule (src/lib/characters.ts pickAsset) — 8 cases: no tags = the ★; the model's own tag; a family
//      prefix (and the longest one); the kind's tag; a ★ tagged for another use loses to an untagged picture; only
//      tagged pictures → the ★ anyway (a tag never takes a picture out); no consumer = the ★; deterministic ties
//   C  the consumer: consumerOf (catalog kind, GPU worker, unknown), consumerInDefinition on the four system workflows
//      (Video → Wan, Image → qwen21-bfs, Carousel → Nano Banana 2, Upscale has no character step) + a model given by
//      reference skipped, nothing downstream → none
//   W  wanJobBuild: the job's pictures and params.references say which picture won and why (for_use + rule), a
//      ref_assets pick says "picked"; the character node reads its run's definition and picks for the Image swap;
//      (ST4) a body / expressions given as null is left out (the refs renumber), a null face is ignored
//   npx tsx scripts/references-golden.mts        exit 0 = all passed; otherwise the failures, exit 1
import type { SupabaseClient } from "@supabase/supabase-js";
import { pickAsset, type CharacterAsset, type CharacterWithAssets } from "@/lib/characters";
import { buildWanJob } from "@/lib/mcp/wanJobBuild";
import { characterNode, consumerInDefinition, consumerOf } from "@/lib/workflows/nodes/character";
import { BUILTINS } from "@/lib/workflows/builtins";

type Obj = Record<string, unknown>;
globalThis.fetch = (async (input: unknown) => {
  throw new Error(`the golden tried the network: ${String(input).slice(0, 80)}`);
}) as typeof fetch;

let pass = 0;
let total = 0;
function check(name: string, got: unknown, want: unknown) {
  total++;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `\n      got  ${JSON.stringify(got)}\n      want ${JSON.stringify(want)}`}`);
}

// ── fixtures ───────────────────────────────────────────────────────────────────────────────────────────────────
const S = "https://storage.realstagram.ai";
const U = "11111111-1111-4111-8111-111111111111";
const ELENA = "aaaaaaaa-0000-4000-8000-000000000001";
const aid = (n: number) => `cccccccc-0000-4000-8000-${String(n).padStart(12, "0")}`;
const pic = (n: number) => `${S}/characters/${U}/${ELENA}/refs/${n}.jpg`;
const asset = (n: number, role: CharacterAsset["role"], isDefault: boolean, sort: number, forUse = "any"): CharacterAsset => ({
  id: aid(n), character_id: ELENA, role, url: pic(n), name: null, width: null, height: null, is_default: isDefault, sort,
  created_at: `2026-09-0${(n % 9) + 1}T00:00:00Z`, for_use: forUse, label: null,
});
const elena = (assets: CharacterAsset[]): CharacterWithAssets => ({
  id: ELENA, user_id: U, name: "Elena", gender: "woman", template_id: null, notes: "", extra: "", settings: {}, default_outfit_id: null,
  avatar_url: null, lora_name: null, lora_strength: null, lora_trigger: null, created_at: "2026-09-01T00:00:00Z", updated_at: "2026-09-01T00:00:00Z", default_outfit: null,
  assets: {
    face: assets.filter((a) => a.role === "face"),
    body: assets.filter((a) => a.role === "body"),
    expressions: assets.filter((a) => a.role === "expressions"),
    extra: assets.filter((a) => a.role === "extra"),
  },
});
const WAN = { model: "alibaba/wan-3.0-prime/reference-to-video", kind: "video" as const };
const QWEN = { model: "qwen21-bfs", kind: "image" as const };
const won = (c: CharacterWithAssets, use = {}) => {
  const p = pickAsset(c, "expressions", use);
  return p ? [p.asset.id, p.rule] : null;
};

// ── P. the picker rule ─────────────────────────────────────────────────────────────────────────────────────────
console.log("· P the picker rule");
{
  const star = asset(1, "expressions", true, 0);
  const second = asset(2, "expressions", false, 1);
  check("P1 every picture untagged → the ★ for Wan and for the swap (today's rule)", [won(elena([star, second]), WAN), won(elena([star, second]), QWEN)], [[aid(1), "default"], [aid(1), "default"]]);
  const wanSheet = asset(3, "expressions", false, 2, "alibaba/wan-3.0-prime/reference-to-video");
  check("P2 a picture tagged with the model's exact id wins for that model only", [won(elena([star, wanSheet]), WAN), won(elena([star, wanSheet]), QWEN)], [[aid(3), "model"], [aid(1), "default"]]);
  const family = asset(4, "expressions", false, 3, "alibaba/wan-3.0-prime");
  const broad = asset(5, "expressions", false, 4, "alibaba");
  const plain = asset(6, "expressions", false, 5, "alibaba/wan-3.0");
  check("P3 a family tag serves its models; the longest prefix wins; \"alibaba/wan-3.0\" does not serve \"…wan-3.0-prime/…\"",
    [won(elena([star, broad, family, plain]), WAN), won(elena([star, plain]), WAN), won(elena([star, broad]), WAN)],
    [[aid(4), "model"], [aid(1), "default"], [aid(5), "model"]]);
  const videoSheet = asset(7, "expressions", false, 6, "video");
  const imageSheet = asset(8, "expressions", false, 7, "image");
  check("P4 Elena's case: one sheet for videos, one for pictures — each kind gets its own", [won(elena([star, videoSheet, imageSheet]), WAN), won(elena([star, videoSheet, imageSheet]), QWEN)], [[aid(7), "kind"], [aid(8), "kind"]]);
  const starVideo = asset(9, "expressions", true, 0, "video");
  const other = asset(10, "expressions", false, 1);
  check("P5 a ★ tagged for videos loses to an untagged picture for an image model", won(elena([starVideo, other]), QWEN), [aid(10), "default"]);
  const onlyVideo = asset(11, "expressions", true, 0, "video");
  const onlyWan = asset(12, "expressions", false, 1, "alibaba/wan-3.0-prime");
  check("P6 only pictures tagged for videos → the image model still gets the ★ (a tag never takes a picture out of a job)", won(elena([onlyVideo, onlyWan]), QWEN), [aid(11), "default"]);
  check("P7 no consumer → the ★ default, whatever the tags; no picture → null", [won(elena([videoSheet, imageSheet, { ...star, for_use: "image" }]), {}), won(elena([]), WAN)], [[aid(1), "default"], null]);
  const tieA = asset(13, "expressions", false, 2, "video");
  const tieB = asset(14, "expressions", false, 1, "video");
  const tieStar = asset(15, "expressions", true, 3, "video");
  check("P8 ties are deterministic: the ★ first, then sort, then the older; tags compare case-insensitively",
    [won(elena([tieA, tieB, tieStar]), WAN), won(elena([tieA, tieB]), WAN), won(elena([asset(16, "expressions", true, 0), asset(17, "expressions", false, 1, "Alibaba/WAN-3.0-Prime")]), WAN)],
    [[aid(15), "kind"], [aid(14), "kind"], [aid(17), "model"]]);
}

// ── C. the consumer ────────────────────────────────────────────────────────────────────────────────────────────
console.log("· C the consumer of a character step");
{
  check("C1 consumerOf: a catalog video model, a catalog image model, the GPU worker, an unknown id",
    [consumerOf("alibaba/wan-3.0-prime/reference-to-video"), consumerOf("google/nano-banana-2/edit-developer").kind, consumerOf("qwen21-bfs"), consumerOf("acme/x")],
    [WAN, "image", QWEN, { model: "acme/x", kind: null }]);
  const of = (slug: string) => {
    const def = (BUILTINS as Record<string, unknown>)[slug] as Obj | undefined;
    const steps = (def?.steps as Obj[] | undefined) ?? [];
    const who = steps.find((s) => s.kind === "character")?.key as string | undefined;
    return who ? consumerInDefinition(def, who) : "no character step";
  };
  check("C2 the four system workflows: Video → Wan, Image → the Qwen swap, Carousel → Nano Banana 2, Upscale has no character step",
    [of("video"), of("image"), (of("carousel") as { model?: string }).model, of("upscale")],
    [WAN, QWEN, "google/nano-banana-2/edit-developer", "no character step"]);
  const def = {
    steps: [
      { key: "who", kind: "character", with: {} },
      { key: "free", kind: "model", with: { model: "alibaba/wan-3.0/text-to-video", prompt: "no reference to who" } },
      { key: "pick", kind: "script", with: { x: "$steps.who.outputs.face" } },
      { key: "dyn", kind: "model", with: { model: "$steps.pick.outputs.model", image: "$steps.pick.outputs.x" } },
      { key: "late", kind: "model", with: { model: { $literal: "google/nano-banana-2/edit-developer" }, image: "$steps.pick.outputs.x" } },
    ],
  };
  check("C3 only steps reached from the character count; a model given by reference is skipped; a $literal is read",
    consumerInDefinition(def, "who").model, "google/nano-banana-2/edit-developer");
  check("C4 nothing paid downstream → no consumer (the ★ defaults)", consumerInDefinition({ steps: [{ key: "who", kind: "character" }, { key: "x", kind: "llm", with: { a: "$steps.who.outputs.job" } }] }, "who"), {});
}

// ── W. the job and its references ──────────────────────────────────────────────────────────────────────────────
console.log("· W wanJobBuild + the character node");
type Row = Obj;
class FakeDb {
  tables: Record<string, Row[]> = {};
  from(t: string) {
    return new FakeQuery(this, t);
  }
}
class FakeQuery implements PromiseLike<{ data: unknown; error: unknown }> {
  private f: ((r: Row) => boolean)[] = [];
  private want: "many" | "maybe" | "single" = "many";
  private lim = Infinity;
  constructor(private db: FakeDb, private t: string) {}
  select() { return this; }
  eq(c: string, v: unknown) { this.f.push((r) => r[c] === v); return this; }
  in(c: string, vs: unknown[]) { this.f.push((r) => vs.includes(r[c])); return this; }
  order() { return this; }
  range() { return this; }
  limit(n: number) { this.lim = n; return this; }
  maybeSingle() { this.want = "maybe"; return this; }
  single() { this.want = "single"; return this; }
  then<A, B>(ok?: ((v: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null, no?: ((e: unknown) => B | PromiseLike<B>) | null) {
    const rows = (this.db.tables[this.t] ?? []).filter((r) => this.f.every((g) => g(r))).slice(0, this.lim).map((r) => structuredClone(r));
    const out = this.want === "many" ? { data: rows, error: null } : { data: rows[0] ?? null, error: null };
    return Promise.resolve(out).then(ok, no);
  }
}
{
  const db = new FakeDb();
  const charRow: Obj = { ...elena([]) };
  delete charRow.assets;
  delete charRow.default_outfit;
  db.tables.characters = [charRow];
  db.tables.character_assets = [
    asset(21, "face", true, 0),
    asset(22, "body", true, 0),
    asset(23, "expressions", true, 0, "image"),
    asset(24, "expressions", false, 1, "video"),
  ].map((a) => ({ ...a, user_id: U }));
  db.tables.wardrobe_items = [];
  const admin = db as unknown as SupabaseClient;
  const CLIP = `${S}/uploads/${U}/trending/x/0.mp4`;
  const b = await buildWanJob(admin, U, { clip_url: CLIP, character_id: ELENA });
  check("W1 the MCP's Wan job: the video sheet goes; references say which and why",
    [b.blockers, (b.job.characters[0].expressions as { url: string }).url, b.references.expressions, b.references.face],
    [[], pic(24), { assetId: aid(24), url: pic(24), for_use: "video", rule: "kind" }, { assetId: aid(21), url: pic(21), for_use: "any", rule: "default" }]);
  const p = await buildWanJob(admin, U, { clip_url: CLIP, character_id: ELENA, ref_assets: { expressions: aid(23) } });
  check("W2 a ref_assets pick always wins → rule picked (its tag kept)", p.references.expressions, { assetId: aid(23), url: pic(23), for_use: "image", rule: "picked" });

  // the character node inside the Image system workflow's run: it reads the run's definition → the swap (image)
  db.tables.workflow_runs = [{ id: "run-1", user_id: U, definition: BUILTINS.image }];
  const ctx = {
    admin, userId: U, runId: "run-1", stepId: "s", stepKey: "who", attempt: 1, generationId: () => "g", deadlineMs: Date.now() + 60_000,
    extraParams: { workflow: { id: null, slug: "image", version: 1, runId: "run-1", stepKey: "who" } }, now: Date.now,
  } as unknown as Parameters<typeof characterNode.start>[0];
  const r = await characterNode.start(ctx, { characters: [{ characterId: ELENA }], need: ["face", "body", "expressions"] });
  const out = (r.ok ? r.outputs : {}) as Obj;
  check("W3 the node in an Image run: the picture sheet (tagged image) feeds the swap; refAssets + references agree",
    [r.ok, out.expressions, (out.refAssets as Obj)?.expressions, (out.references as Obj)?.expressions],
    [true, pic(23), aid(23), { assetId: aid(23), url: pic(23), for_use: "image", rule: "kind" }]);
  db.tables.workflow_runs = [{ id: "run-1", user_id: U, definition: BUILTINS.video }];
  const rv = await characterNode.start(ctx, { characters: [{ characterId: ELENA }] });
  check("W4 the same node in a Video run: the video sheet", rv.ok ? (rv.outputs as Obj).expressions : rv, pic(24));
  db.tables.workflow_runs = [];
  const rn = await characterNode.start(ctx, { characters: [{ characterId: ELENA }] });
  // ST4 (2026-10-17, the Studio's "No picture"): a role given as null is left out; the face is required (null ignored)
  db.tables.workflow_runs = [{ id: "run-1", user_id: U, definition: BUILTINS.video }];
  const rnull = await characterNode.start(ctx, { characters: [{ characterId: ELENA, refAssets: { face: null, body: null } }] });
  const on = (rnull.ok ? rnull.outputs : {}) as Obj;
  check("W6 refAssets.body null → no body picture: the refs renumber (the sheet is @Image2), no body id, no body reference; a null face is ignored",
    [rnull.ok, (on.refs as { token: string; role: string }[] | undefined)?.map((x) => `${x.token}:${x.role}`), on.body, "body" in ((on.refAssets as Obj) ?? {}), "body" in ((on.references as Obj) ?? {}), on.face],
    [true, ["@Video1:video", "@Image1:face", "@Image2:expressions"], null, false, false, pic(21)]);
  const bnull = await buildWanJob(admin, U, { clip_url: CLIP, character_id: ELENA, ref_assets: { expressions: null } });
  check("W7 buildWanJob: ref_assets.expressions null → the job carries no sheet, its references none", [bnull.blockers, "expressions" in bnull.job.characters[0], "expressions" in bnull.references, !!bnull.job.characters[0].body], [[], false, false, true]);
  db.tables.workflow_runs = [];
  check("W5 no run row → no consumer → the ★ default (today's rule)", rn.ok ? [(rn.outputs as Obj).expressions, ((rn.outputs as Obj).references as Obj).expressions] : rn,
    [pic(23), { assetId: aid(23), url: pic(23), for_use: "image", rule: "default" }]);

  // EX1 (2026-10-25 — a slot is a POSITION; her extras): two extras of hers ("Full sheet", "Tattoo" — a label each, no ★)
  db.tables.character_assets.push(
    { ...asset(31, "extra", false, 0), label: "Full sheet", user_id: U },
    { ...asset(32, "extra", false, 1), label: "Tattoo", user_id: U },
  );
  db.tables.workflow_runs = [{ id: "run-1", user_id: U, definition: BUILTINS.image }];
  const rx = await characterNode.start(ctx, { characters: [{ characterId: ELENA, refAssets: { face: aid(31) }, extras: [aid(32)] }], need: ["face"] });
  const ox = (rx.ok ? rx.outputs : {}) as Obj;
  check("W8 EX1 her full-sheet extra in the Face slot: the job's face IS it, refAssets.face its id; kinds says what the slot holds (extra \"Full sheet\"), the other slots their own kinds",
    [rx.ok, ox.face, (ox.refAssets as Obj)?.face, ox.kinds],
    [true, pic(31), aid(31), { face: { kind: "extra", label: "Full sheet" }, body: { kind: "body" }, expressions: { kind: "expressions" } }]);
  check("W9 EX1 her extras by id → outputs.extras [{ url, label, assetId }] in order; references.extras + refAssets.extras record them",
    [ox.extras, (ox.references as Obj)?.extras, (ox.refAssets as Obj)?.extras],
    [[{ url: pic(32), label: "Tattoo", assetId: aid(32) }], [{ assetId: aid(32), url: pic(32), label: "Tattoo" }], [aid(32)]]);
  const rbad = await characterNode.start(ctx, { characters: [{ characterId: ELENA, extras: [aid(22)] }] });
  check("W10 EX1 extras naming a picture of hers that is no extra (her body) → refused in words (400)", rbad.ok ? rbad : [rbad.status, rbad.error], [400, "That extra isn't Elena's (an id from her Extras pictures)."]);
  const rold = await characterNode.start(ctx, { characters: [{ characterId: ELENA, refAssets: { solo: aid(31), full: null } as Obj }] });
  check("W11 EX1 an old run's refAssets.solo / .full → read as absent (the sheets are extras now): the run goes on, no extras, nothing of it sent",
    rold.ok ? [(rold.outputs as Obj).extras, "solo" in ((rold.outputs as Obj).refAssets as Obj), "solo" in (rold.outputs as Obj)] : rold, [[], false, false]);
  const bx = await buildWanJob(admin, U, { clip_url: CLIP, character_id: ELENA, ref_assets: { face: aid(31) } });
  check("W12 EX1 buildWanJob (the Video side): her full-sheet extra as the face → the job's face, picked", [bx.blockers, (bx.job.characters[0].face as { url: string }).url, bx.references.face?.rule], [[], pic(31), "picked"]);

  // EX2 (2026-10-25): the Wan built-in's who step — `extrasAsProps`: her extras are the job's FIRST props, before the
  // step's own, ≤ 6 together (to Wan an extra IS a prop: the PROP line carries its label)
  db.tables.workflow_runs = [{ id: "run-1", user_id: U, definition: BUILTINS.video }];
  const own = pic(22).replace(/refs\/[^/]+$/, "refs/cup.png");
  const rp = await characterNode.start(ctx, { characters: [{ characterId: ELENA, refAssets: { face: aid(31) }, extras: [aid(32)] }], clip: CLIP, props: [{ url: own, label: "the red cup" }], extrasAsProps: true });
  const op = (rp.ok ? rp.outputs : {}) as Obj;
  const jp = (op.job as { props?: { url: string; label: string }[] } | undefined)?.props ?? [];
  check("W13 EX2 extrasAsProps: the job's props = her Tattoo first, then the step's cup; the refs number them after her pictures (@Image4, @Image5 — after the face, body, sheet); references.props both; outputs.extras still hers",
    [rp.ok, jp.map((p) => [p.url, p.label]), (op.refs as { token: string; role: string; label?: string }[] | undefined)?.filter((x) => x.role === "prop").map((x) => `${x.token}:${x.label}`), ((op.references as Obj)?.props as Obj[] | undefined)?.length, (op.extras as Obj[] | undefined)?.length],
    [true, [[pic(32), "Tattoo"], [own, "the red cup"]], ["@Image4:Tattoo", "@Image5:the red cup"], 2, 1]);
  const roff = await characterNode.start(ctx, { characters: [{ characterId: ELENA, extras: [aid(32)] }], clip: CLIP, props: [{ url: own, label: "the red cup" }] });
  check("W14 EX2 without the switch (the Image / Seedance built-ins): the job's props are the step's own only; her extras ride in `extras`",
    roff.ok ? [((roff.outputs as Obj).job as { props?: unknown[] }).props?.length, ((roff.outputs as Obj).extras as unknown[]).length] : roff, [1, 1]);
  const six = Array.from({ length: 6 }, (_, i) => ({ url: own.replace("cup", `cup${i}`), label: `cup ${i}` }));
  const rover = await characterNode.start(ctx, { characters: [{ characterId: ELENA, extras: [aid(32)] }], clip: CLIP, props: six, extrasAsProps: true });
  check("W15 EX2 her extra + six props = seven references → refused in Wan's words before anything runs (400)", rover.ok ? rover : [rover.status, /A job takes at most 6 references/.test(rover.error)], [400, true]);
  const lab = db.tables.character_assets.find((a: Obj) => a.id === aid(32)) as Obj;
  lab.label = "the @tattoo";
  const rlab = await characterNode.start(ctx, { characters: [{ characterId: ELENA, extras: [aid(32)] }], clip: CLIP, extrasAsProps: true });
  lab.label = "Tattoo";
  check("W16 EX2 an extra whose label Wan cannot read (an @) → refused in words naming it (400)", rlab.ok ? rlab : [rlab.status, rlab.error], [400, `Her extra "the @tattoo" can't go to Wan as it is labelled: Give the reference a short label, e.g. 'the red Porsche'. Rename it on her page.`]);
  db.tables.workflow_runs = [];
}

console.log(`${pass}/${total} references checks${pass === total ? "" : " — FAILED"}`);
process.exit(pass === total ? 0 : 1);

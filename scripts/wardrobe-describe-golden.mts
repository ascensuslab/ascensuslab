// Wardrobe describe golden (slice H4 addendum, 2026-10-14 — src/lib/wardrobeDescribe.ts + wardrobeDescribeServer.ts):
// offline — no network (fetch throws), no database (an in-memory fake), no model (a stand-in client).
//   A  the line derived from labels (garments → vibe → settings, the 120 cap at a separator, the name fallback)
//   B  the one-line rule (no full stop, one line, ≤ 120), the sheet's name (≤ 60 …)
//   C  the describe request's shape (the picture + the instruction with the MCP label shape, the strict schema, no thinking)
//   D  the answer read (labels lowercased, empties dropped, the line falls back to the labels')
//   E  describeOutfit: skipped (has one) · derived (labels, free, no call) · described (one call: the labels + tags + the
//      line + the cost written) · failed (no picture: nothing written, no call) — and force
//                                                                    npm run wardrobe:describe-golden   (exit 0 = N/N OK)
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  throw new Error(`golden: no network (${url})`);
}) as typeof fetch;

const W = await import("@/lib/wardrobeDescribe");
const S = await import("@/lib/wardrobeDescribeServer");
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DescribeCreate } from "@/lib/wardrobeDescribeServer";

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

// ── A ──
const LAB = { name: "white-crop-sweat-biker", garments: ["white cropped crewneck sweatshirt with small logo", "black high-waisted seamless biker shorts"], vibe: "cozy loungewear", settings: ["home", "street day", "gym"] };
check("A garments, then the vibe, then the settings — a part that does not fit is left out whole", [
  W.descriptionOfLabels({ garments: ["white ribbed tee", "light denim shorts"], vibe: "casual", settings: ["street day", "park"] }),
  W.descriptionOfLabels(LAB),
], ["white ribbed tee, light denim shorts · casual · street day, park", "white cropped crewneck sweatshirt with small logo, black high-waisted seamless biker shorts · cozy loungewear"]);
const longG = Array.from({ length: 8 }, (_, i) => `piece number ${i} in a long colour name`);
const cut = W.descriptionOfLabels({ garments: longG, vibe: "x" })!;
check("A garments alone over 120 → cut at a comma, never mid-word", [cut.length <= 120, cut.endsWith("long colour name"), cut.includes("·")], [true, true, false]);
check("A no garments → labels.name humanized; nothing → null", [W.descriptionOfLabels({ name: "red-slip_dress", vibe: "going out" }), W.descriptionOfLabels({}), W.descriptionOfLabels(null), W.descriptionOfLabels({ vibe: "x" })], [
  "red slip dress · going out", null, null, null,
]);
check("A hasLabels: only labels that give a line", [W.hasLabels({ labels: LAB }), W.hasLabels({ labels: {} }), W.hasLabels({ labels: { quality: "good" } }), W.hasLabels({})], [true, false, false, false]);

// ── B ──
check("B the one-line rule: one line, no full stop, ≤ 120 at a separator", [
  W.oneLine("White ribbed tee,\n light denim shorts, white sneakers."), W.oneLine(`${"a ".repeat(70)}`).length <= 120, W.oneLine(""), W.oneLine(42),
], ["White ribbed tee, light denim shorts, white sneakers", true, "", ""]);
check("B the sheet's name: the description ≤ 60 (…), else labels.name humanized, else the file name", [
  W.displayNameOf({ description: "white ribbed tee", name: "a.jpg" }), W.displayNameOf({ description: "b".repeat(61) }).length, W.displayNameOf({ labels: { name: "grey-hoodie" }, name: "a.jpg" }), W.displayNameOf({ name: "a.jpg" }),
], ["white ribbed tee", 60, "grey hoodie", "a.jpg"]);

// ── C ──
const req = S.describeRequestOf("https://storage.realstagram.ai/wardrobe/u/outfit/x.jpg.agent.jpg");
const msg0 = req.messages[0]!.content as { type: string; text?: string; source?: { url: string } }[];
const schema = (req.output_config as unknown as { format: { schema: typeof W.DESCRIBE_SCHEMA } }).format.schema;
check("C the picture (the model's copy) then the instruction; thinking off; the agent's model", [msg0.map((b) => b.type), msg0[0]!.source!.url, req.thinking, req.max_tokens, req.model], [
  ["image", "text"], "https://storage.realstagram.ai/wardrobe/u/outfit/x.jpg.agent.jpg", { type: "disabled" }, 700, (await import("@/lib/agent/model")).AGENT_MODEL,
]);
check("C the instruction names the MCP label shape and the one-line rule (garment-first, no brand, no person, ≤ 120)", [
  msg0[1]!.text!.includes(W.LABEL_SHAPE_WORDS), /ONE line of at most 120 characters, garment-first/.test(msg0[1]!.text!), /no brand names, no person/.test(msg0[1]!.text!), msg0[1]!.text!.includes("white ribbed tee, light denim shorts, white sneakers"),
], [true, true, true, true]);
check("C the schema: { labels (every key of the shape, strict), description }, no enum", [schema.required, schema.properties.labels.required.length, schema.properties.labels.additionalProperties, JSON.stringify(schema).includes("enum")], [
  ["labels", "description"], 15, false, false,
]);
const { LABEL_SHAPE_WORDS: fromMcp } = await import("@/lib/mcp/tools/manage");
check("C the MCP's wardrobe_label words are the same words (re-exported)", fromMcp === W.LABEL_SHAPE_WORDS, true);

// ── D ──
check("D the answer: labels lowercased, empties dropped; the line kept", W.readDescribeAnswer(JSON.stringify({ labels: { name: "White-Tee", garments: ["White Ribbed Tee", ""], footwear: "", tags: ["Tee"] }, description: "white ribbed tee." })), {
  labels: { name: "white-tee", garments: ["white ribbed tee"], tags: ["tee"] }, description: "white ribbed tee",
});
check("D no line → the labels' line; nothing usable → null", [W.readDescribeAnswer(JSON.stringify({ labels: { garments: ["black slip dress"] }, description: "" })), W.readDescribeAnswer("nope"), W.readDescribeAnswer(JSON.stringify({ labels: {}, description: "" }))], [
  { labels: { garments: ["black slip dress"] }, description: "black slip dress" }, null, null,
]);

// ── E ──
type Up = { table: string; patch: Record<string, unknown> };
const ups: Up[] = [];
const admin = {
  from: (table: string) => {
    const b: Record<string, unknown> = {};
    let patch: Record<string, unknown> = {};
    b.update = (p: Record<string, unknown>) => ((patch = p), b);
    b.eq = () => b;
    b.then = (res: (v: unknown) => unknown) => {
      ups.push({ table, patch });
      return Promise.resolve({ data: null, error: null }).then(res);
    };
    return b;
  },
} as unknown as SupabaseClient;
let calls = 0;
const create: DescribeCreate = async () => {
  calls++;
  return { content: [{ type: "text", text: JSON.stringify({ labels: { name: "x", garments: ["white tee"], tags: ["tee", "white"] }, description: "white tee, blue jeans" }), citations: null }], usage: { input_tokens: 1500, output_tokens: 200 }, stop_reason: "end_turn" } as never;
};
const base = { id: "w1", user_id: "u", url: "https://storage.realstagram.ai/wardrobe/u/outfit/x.jpg", name: "x.jpg", labels: {}, tags: [] as string[] };
const r1 = await S.describeOutfit(admin, { ...base, description: "already" }, { create });
check("E skipped: an item with a description (no call, nothing written)", [r1.status, calls, ups.length], ["skipped", 0, 0]);
const r2 = await S.describeOutfit(admin, { ...base, labels: LAB }, { create });
check("E derived: labels → the line, free, no model call; description_model labels, cost 0", [r2.status, r2.cost_usd, calls, ups[0]?.patch.description, ups[0]?.patch.description_model, ups[0]?.patch.description_cost_usd, "labels" in (ups[0]?.patch ?? {})], [
  "derived", 0, 0, W.descriptionOfLabels(LAB), "labels", 0, false,
]);
ups.length = 0;
const quiet = console.error;
console.error = () => {};
const r3 = await S.describeOutfit(admin, base, { create });
console.error = quiet;
check("E no labels + the picture unreadable → failed, nothing written, no call", [r3.status, calls, ups.length], ["failed", 0, 0]);
const r4 = await S.describeOutfit(admin, { ...base, description: "old" }, { create, force: true });
check("E force on an item without labels still needs the picture (no network here → failed, nothing written)", [r4.status, ups.length], ["failed", 0]);
const pic = async (u: string) => `${u}.agent.jpg`;
const r5 = await S.describeOutfit(admin, base, { create, picture: pic });
const p5 = ups[0]?.patch ?? {};
check("E described: ONE call → the line + the labels (tags lifted into their column) + the model + the cost, in one write", [
  r5.status, calls, ups.length, p5.description, p5.description_model, p5.labels, p5.tags, typeof p5.labelled_at, Number(p5.description_cost_usd) > 0, r5.cost_usd === p5.description_cost_usd,
], ["described", 1, 1, "white tee, blue jeans", (await import("@/lib/agent/model")).AGENT_MODEL, { name: "x", garments: ["white tee"] }, ["tee", "white"], "string", true, true]);
ups.length = 0;
const r6 = await S.describeOutfit(admin, { ...base, description: "old line" }, { create, picture: pic, force: true });
check("E force: a described item is described again", [r6.status, calls, ups.length], ["described", 2, 1]);
ups.length = 0;
const boom: DescribeCreate = async () => {
  throw Object.assign(new Error("overloaded"), { status: 529 });
};
const r7 = await S.describeOutfit(admin, base, { create: boom, picture: pic });
check("E the call fails → failed with its status, nothing written", [r7.status, r7.status === "failed" ? r7.why : "", ups.length], ["failed", "the model call failed (529): overloaded", 0]);
check("E PICK_DESCRIBE_LATER: at most 8 model describes queued per pick", S.PICK_DESCRIBE_LATER, 8);
check("E describeLater outside a request queues nothing (no after())", S.describeLater(admin, [{ ...base, labels: LAB }]), 0);

console.log(`\n${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);

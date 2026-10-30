// Gate for the swap prompt writer (docs/SWAP_PROMPT.md): the TypeScript port in src/lib/swapPrompt.ts
// must reproduce the qwen21 ComfyUI node (HANDOFF/prompt-writer/ComfyUI-OpenRouter/nodes.py) BYTE FOR
// BYTE on the golden run. The fixtures in scripts/fixtures/swap-prompt/ are copies of the HANDOFF's
// golden files and outputs of the node's OWN Python functions (compose_system, build_messages with
// placeholder data URLs, PIL's thumbnail), made by scripts/fixtures/swap-prompt/make_fixtures.py.
// Offline, free: every fetch is stubbed, an unexpected one fails the run.
//   npm run swap:prompt-golden        exit 0 = the five checks (a)–(e) + the extras (f)–(g) pass
//
// Trailing newlines: the HANDOFF's .txt files were saved with one "\n" at the end. The node's output
// can never end in whitespace (prefix.strip() + " " + reply.strip()), so gemini_output.txt is compared
// after the node's own strip (pyStrip), and final_prompt_to_qwen.txt after dropping exactly its one
// saved "\n" (its start is the appends, which the node never strips) — 2 088 characters, what the
// Preview node showed. prompt_box.txt is the graph's node 609 `prompt` plus that saved "\n".
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { BFS_FULLBODY_TEMPLATE } from "@/lib/swap/bfsFullbodyTemplate";
import { SWAP_APPENDS, SWAP_DELIMITER } from "@/lib/swap/swapAppends";
import {
  assembleFinalPrompt,
  buildMessages,
  composeSystem,
  pyStrip,
  readTemplate,
  scaleTotalPixelsSize,
  sentSize,
  thumbnailSize,
  writeSwapPrompt,
  SWAP_IMAGE_MAX_SIDE,
  SWAP_PROMPT_MAX_TOKENS,
  SWAP_PROMPT_MODEL,
  SWAP_PROMPT_SEED,
  SWAP_PROMPT_TEMPERATURE,
} from "@/lib/swapPrompt";

const DIR = fileURLToPath(new URL("./fixtures/swap-prompt/", import.meta.url));
const raw = (f: string) => readFileSync(DIR + f);
const txt = (f: string) => readFileSync(DIR + f, "utf8");

// ── no network: every fetch fails unless a check installs its own stub ─────────────
type FetchFn = typeof fetch;
const offline: FetchFn = async (input) => {
  throw new Error(`offline golden: unexpected fetch ${String(input instanceof Request ? input.url : input)}`);
};
globalThis.fetch = offline;

/** where two strings first differ, with context */
function firstDiff(want: string, got: string): string {
  let at = 0;
  while (at < Math.min(want.length, got.length) && want[at] === got[at]) at++;
  const around = (s: string) => JSON.stringify(s.slice(Math.max(0, at - 40), at + 40));
  return `first difference at char ${at} (want ${want.length} chars, got ${got.length})\n        want: ${around(want)}\n        got:  ${around(got)}`;
}

let failures = 0;
async function check(label: string, fn: () => Promise<string> | string): Promise<boolean> {
  try {
    const detail = await fn();
    console.log(`  ok    ${label} · ${detail}`);
    return true;
  } catch (e) {
    failures++;
    console.log(`  FAIL  ${label}\n        ${e instanceof Error ? e.message : String(e)}`);
    return false;
  }
}
function must(cond: unknown, why: string): asserts cond {
  if (!cond) throw new Error(why);
}
function same(want: string, got: string, what: string): void {
  if (want !== got) throw new Error(`${what}: ${firstDiff(want, got)}`);
}

const graph = JSON.parse(txt("graph_api.json")) as Record<string, { inputs: Record<string, unknown> }>;
const node609 = graph["609"].inputs; // OpenRouterChat — the prompt writer
const node666 = graph["666"].inputs; // StringConcatenate — appends + writer output
const goldenTask = String(node609.prompt);
const goldenGemini = pyStrip(txt("gemini_output.txt"));
const finalFile = txt("final_prompt_to_qwen.txt");
const PLACEHOLDERS = [1, 2, 3, 4].map((n) => ({ dataUrl: `data:image/png;base64,PLACEHOLDER_IMAGE_${n}` }));

console.log("swap prompt golden · scripts/fixtures/swap-prompt (from the qwen21 HANDOFF + the node's own Python)");
let passed = 0;

// (a) the template constant is the HANDOFF file, byte for byte
passed += +(await check("(a) BFS_FULLBODY_TEMPLATE = templates/bfs_fullbody.txt", () => {
  const want = raw("bfs_fullbody.txt");
  const got = Buffer.from(BFS_FULLBODY_TEMPLATE, "utf8");
  if (!got.equals(want)) same(want.toString("utf8"), BFS_FULLBODY_TEMPLATE, "template");
  const words = BFS_FULLBODY_TEMPLATE.split(/[ \t\n\r\f\v]+/).filter(Boolean).length;
  return `${got.length} bytes, ${words} words, byte-identical`;
}));

// (b) readTemplate splits off the golden prefix: = the node's read_template, = gemini_output up to "4k."
passed += +(await check("(b) readTemplate prefix = node read_template = golden output up to \"4k.\"", () => {
  const { prefix } = readTemplate(BFS_FULLBODY_TEMPLATE);
  same(txt("prefix.txt"), prefix, "prefix vs nodes.read_template");
  const upTo4k = goldenGemini.slice(0, goldenGemini.indexOf("4k.") + 3);
  same(upTo4k, prefix, "prefix vs gemini_output.txt up to 4k.");
  must(goldenGemini.startsWith(prefix + " "), "gemini_output.txt does not start with prefix + one space");
  return `${prefix.length} chars, starts ${JSON.stringify(prefix.slice(0, 32))}`;
}));

// (c) composeSystem = nodes.compose_system("bfs_fullbody")
passed += +(await check("(c) composeSystem = nodes.compose_system(\"bfs_fullbody\")", () => {
  const { prefix, system } = composeSystem(BFS_FULLBODY_TEMPLATE);
  same(txt("prefix.txt"), prefix, "prefix");
  same(txt("system.txt"), system, "system");
  return `system ${Buffer.byteLength(system, "utf8")} bytes, identical`;
}));

// (d) buildMessages = nodes.build_messages (4 placeholder pictures + the golden prompt box)
passed += +(await check("(d) buildMessages = nodes.build_messages (golden task, 4 pictures)", () => {
  same(goldenTask + "\n", txt("prompt_box.txt"), "prompt_box.txt vs graph node 609 prompt + saved newline");
  const { system } = composeSystem(BFS_FULLBODY_TEMPLATE);
  const got = JSON.stringify(buildMessages(system, goldenTask, PLACEHOLDERS), null, 1);
  same(txt("messages.json"), got, "messages.json");
  return `${Buffer.byteLength(got, "utf8")} bytes of JSON, identical`;
}));

// (e) the appends + the golden writer output = what Qwen read
passed += +(await check("(e) assembleFinalPrompt(gemini_output) = final_prompt_to_qwen", () => {
  same(String(node666.string_a), SWAP_APPENDS, "SWAP_APPENDS vs node 666 string_a");
  same(String(node666.delimiter), SWAP_DELIMITER, "SWAP_DELIMITER vs node 666 delimiter");
  must(finalFile.endsWith("\n") && !finalFile.endsWith("\n\n"), "final_prompt_to_qwen.txt should end with exactly one saved newline");
  const want = finalFile.slice(0, -1);
  const got = assembleFinalPrompt(goldenGemini);
  same(want, got, "final prompt");
  return `${got.length} chars, identical`;
}));

// ── extras ──────────────────────────────────────────────────────────────────────
type SizeCase = { why: string; w: number; h: number; mp: number | null; scaled: [number, number]; sent: [number, number] };
const sizes = JSON.parse(txt("image_sizes.json")) as { pillow: string; max_side: number; cases: SizeCase[] };
const sizeKey = (w: number, h: number, mp: number | null) => `${w}x${h}@${mp}`;
const sentByCase = new Map(sizes.cases.map((c) => [sizeKey(c.w, c.h, c.mp), c.sent]));

let extras = 0;
// (f) the sizes pictures are sent at = ComfyUI's scale_total_pixels then PIL's thumbnail (real PIL)
extras += +(await check("(f) picture sizes = ComfyUI scale-total-pixels + PIL thumbnail", () => {
  must(sizes.max_side === SWAP_IMAGE_MAX_SIDE, `fixture max_side ${sizes.max_side} vs ${SWAP_IMAGE_MAX_SIDE}`);
  const bad: string[] = [];
  for (const c of sizes.cases) {
    const got = c.mp === null ? thumbnailSize(c.w, c.h, SWAP_IMAGE_MAX_SIDE) : sentSize(c.w, c.h, c.mp);
    if (got[0] !== c.sent[0] || got[1] !== c.sent[1]) bad.push(`${sizeKey(c.w, c.h, c.mp)}: want ${c.sent} got ${got}`);
    if (c.mp !== null) {
      const s = scaleTotalPixelsSize(c.w, c.h, c.mp);
      if (s[0] !== c.scaled[0] || s[1] !== c.scaled[1]) bad.push(`${sizeKey(c.w, c.h, c.mp)} scaled: want ${c.scaled} got ${s}`);
    }
  }
  must(!bad.length, bad.join("; "));
  return `${sizes.cases.length}/${sizes.cases.length} cases (Pillow ${sizes.pillow})`;
}));

// (g) writeSwapPrompt end to end with the network stubbed: R2 serves four synthetic pictures, OpenRouter
// answers like the golden run did (finish_reason "error", no usage block, the full text) — which must
// be a SUCCESS; plus a refusal (never retried), a 503 (retried once) and a foreign URL (never fetched)
extras += +(await check("(g) writeSwapPrompt offline end to end (stubbed R2 + OpenRouter)", async () => {
  const W = (w: number, h: number, ch: number) => {
    const b = Buffer.alloc(w * h * ch);
    for (let i = 0; i < b.length; i++) b[i] = (i * 7 + (i % 13) * 11) & 255;
    return b;
  };
  // <image1> 700x2100 RGBA PNG (alpha must be DROPPED) · <image2> JPEG stored 1920x1080 with EXIF
  // orientation 6 (sent as portrait) · <image3> 16-bit grey PNG 512x512 (UPscaled to 1 MP) ·
  // <image4> WebP 400x4000 (capped at 1536 after the 1 MP resize)
  const pics = [
    await sharp(W(700, 2100, 4), { raw: { width: 700, height: 2100, channels: 4 } }).png().toBuffer(),
    await sharp(W(1920, 1080, 3), { raw: { width: 1920, height: 1080, channels: 3 } }).jpeg().withMetadata({ orientation: 6 }).toBuffer(),
    await sharp(new Uint16Array(512 * 512).map((_, i) => (i * 97) & 65535), { raw: { width: 512, height: 512, channels: 1 } })
      .toColourspace("grey16").png().toBuffer(),
    await sharp(W(400, 4000, 3), { raw: { width: 400, height: 4000, channels: 3 } }).webp().toBuffer(),
  ];
  const m2 = await sharp(pics[1]).metadata();
  const m3 = await sharp(pics[2]).metadata();
  must(m2.orientation === 6, "setup: the JPEG lost its EXIF orientation");
  must(m3.depth === "ushort", `setup: the grey PNG is ${m3.depth}, not 16-bit`);
  const expected = [sizeKey(700, 2100, 1.4), sizeKey(1080, 1920, 1), sizeKey(512, 512, 1), sizeKey(400, 4000, 1)].map((k) => {
    const s = sentByCase.get(k);
    must(s, `no PIL size in image_sizes.json for ${k}`);
    return s;
  });

  const BASE = "https://storage.realstagram.ai/golden-offline/";
  const urls = pics.map((_, i) => `${BASE}pic-${i + 1}`);
  const continuation = goldenGemini.slice(readTemplate(BFS_FULLBODY_TEMPLATE).prefix.length + 1);
  const r2Seen: { ua: string; redirect: string | undefined }[] = [];
  const orBodies: Record<string, unknown>[] = [];
  let orAuthOk = true;
  let reply: () => Response = () => new Response("{}");
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith(BASE)) {
      const pic = pics[Number(url.slice(BASE.length + 4)) - 1];
      r2Seen.push({ ua: new Headers(init?.headers).get("user-agent") ?? "", redirect: init?.redirect });
      return new Response(new Uint8Array(pic), { status: 200, headers: { "content-length": String(pic.length) } });
    }
    if (url === "https://openrouter.ai/api/v1/chat/completions") {
      orBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      orAuthOk &&= new Headers(init?.headers).get("authorization") === "Bearer offline-stub";
      return reply();
    }
    throw new Error(`offline golden: unexpected fetch ${url}`);
  }) as FetchFn;
  // PK1 (2026-10-30): the key is the caller's (the user's own OpenRouter key), passed in — never read from the env
  const KEY = "offline-stub"; // never leaves this process: fetch is stubbed
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
  const goldenLike = () =>
    json({ id: "gen-offline", model: SWAP_PROMPT_MODEL, choices: [{ finish_reason: "error", native_finish_reason: "error", message: { role: "assistant", content: `\n ${continuation} \n` } }] });
  try {
    // 1) the golden-like reply
    reply = goldenLike;
    const r = await writeSwapPrompt({ key: KEY, imageUrls: urls, task: goldenTask });
    must(r.ok, `not ok: ${!r.ok ? `${r.status} ${r.error}` : ""}`);
    same(goldenGemini, r.geminiOutput, "geminiOutput");
    same(finalFile.slice(0, -1), r.prompt, "prompt");
    must(r.usd === 0 && r.model === SWAP_PROMPT_MODEL, `usd ${r.usd} model ${r.model}`);
    must(orBodies.length === 1 && orAuthOk, `OpenRouter calls ${orBodies.length}, auth header ${orAuthOk ? "ok" : "WRONG"}`);
    const body = orBodies[0];
    must(body.model === node609.model && SWAP_PROMPT_MODEL === node609.model, `model ${String(body.model)} vs node 609 ${String(node609.model)}`);
    must(body.temperature === node609.temperature && SWAP_PROMPT_TEMPERATURE === node609.temperature, `temperature ${String(body.temperature)}`);
    must(body.max_tokens === node609.max_tokens && SWAP_PROMPT_MAX_TOKENS === node609.max_tokens, `max_tokens ${String(body.max_tokens)}`);
    must(body.seed === node609.seed && SWAP_PROMPT_SEED === node609.seed, `seed ${String(body.seed)}`);
    must(node609.image_max_side === SWAP_IMAGE_MAX_SIDE && node609.template === "bfs_fullbody" && node609.system_prompt === "", "node 609 template / system_prompt / image_max_side");
    // the pictures: PNG data URLs at PIL's sizes, 3 x 8-bit bands, no alpha — then the message
    // with placeholders in their place must be the node's, byte for byte
    type Part = { type: string; text?: string; image_url?: { url: string } };
    const messages = body.messages as { role: string; content: string | Part[] }[];
    const parts = messages[1].content as Part[];
    let k = 0;
    const dims: string[] = [];
    for (const p of parts) {
      if (p.type !== "image_url" || !p.image_url) continue;
      const url = p.image_url.url;
      must(url.startsWith("data:image/png;base64,"), `picture ${k + 1} is not a PNG data URL`);
      const meta = await sharp(Buffer.from(url.slice("data:image/png;base64,".length), "base64")).metadata();
      const [ew, eh] = expected[k];
      must(meta.format === "png" && meta.width === ew && meta.height === eh && meta.channels === 3 && meta.depth === "uchar" && !meta.hasAlpha,
        `picture ${k + 1}: ${meta.format} ${meta.width}x${meta.height} ${meta.channels}ch ${meta.depth} alpha=${meta.hasAlpha}; want png ${ew}x${eh} 3ch uchar`);
      dims.push(`${meta.width}x${meta.height}`);
      p.image_url.url = PLACEHOLDERS[k++].dataUrl;
    }
    must(k === 4, `${k} pictures in the message`);
    same(txt("messages.json"), JSON.stringify(messages, null, 1), "sent messages vs messages.json");
    must(r2Seen.length === 4 && r2Seen.every((s) => s.ua.startsWith("Mozilla/5.0") && s.redirect === "error"), "R2 fetches: browser User-Agent + redirect error");

    // 2) a refusal: 422, refused, never retried
    orBodies.length = 0;
    reply = () => json({ model: SWAP_PROMPT_MODEL, choices: [{ finish_reason: "stop", message: { content: "I'm sorry, but I can't help with that." } }] });
    const refused = await writeSwapPrompt({ key: KEY, imageUrls: urls, task: goldenTask });
    must(!refused.ok && refused.status === 422 && refused.refused === true && orBodies.length === 1,
      `refusal: ${JSON.stringify(refused).slice(0, 200)} after ${orBodies.length} calls`);

    // 3) a transient 503: exactly one retry, then the golden-like reply
    orBodies.length = 0;
    let first = true;
    reply = () => {
      if (first) {
        first = false;
        return json({ error: { message: "upstream overloaded", code: 503 } }, 503);
      }
      return goldenLike();
    };
    const retried = await writeSwapPrompt({ key: KEY, imageUrls: urls, task: goldenTask });
    must(retried.ok && retried.prompt === finalFile.slice(0, -1) && orBodies.length === 2, `503 then ok: ${orBodies.length} calls`);

    // 4) a foreign URL: 400, nothing fetched
    const before = r2Seen.length + orBodies.length;
    const foreign = await writeSwapPrompt({ key: KEY, imageUrls: ["https://example.com/a.png", ...urls.slice(1)], task: "" });
    must(!foreign.ok && foreign.status === 400 && r2Seen.length + orBodies.length === before, `foreign URL: ${JSON.stringify(foreign)}`);

    // 5) PK1: no key given → 428 no_openrouter_key, nothing fetched
    const before2 = r2Seen.length + orBodies.length;
    const noKey = await writeSwapPrompt({ key: "", imageUrls: urls, task: goldenTask });
    must(!noKey.ok && noKey.status === 428 && noKey.error === "no_openrouter_key" && r2Seen.length + orBodies.length === before2, `no key: ${JSON.stringify(noKey)}`);

    return `golden-like reply (finish "error", no usage) = success, prompt ${r.prompt.length} chars; model/temperature/max_tokens/seed = node 609; pictures ${dims.join(", ")}; refusal 422 x1 call; 503 retried once; foreign URL 400 unfetched; no key 428 unfetched`;
  } finally {
    globalThis.fetch = offline;
  }
}));

const allExtras = extras === 2;
console.log(`extras ${extras}/2${allExtras ? " OK" : " FAILED"}`);
console.log(`${passed}/5 ${passed === 5 && allExtras && !failures ? "OK" : "FAILED"}`);
process.exit(passed === 5 && allExtras && !failures ? 0 : 1);

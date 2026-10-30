// Gate B of the Wan 3.0 port (docs/WAN30_PORT.md): the Gemini messages must be analyze.py's.
// Builds the who's-who and body-size messages for the inputs of a real run and diffs them against
// that run's records (who-message.txt, body-message.txt): every line — the system prompts
// included — byte for byte, except the file lines ("  [image sent as …]"), which name local files
// and sizes and are compared by kind only. Since 2026-09-25d the recorded who's-who system prompt
// gets the one reviewed "You get:" edit (labelled references) applied first — see YOU_GET_* below.
// The recorded job has no references, so its user message is still analyze.py's byte for byte.
//   npx tsx scripts/wan-analysis-dryrun.mts          the diff only; sends nothing, costs nothing
//   npx tsx scripts/wan-analysis-dryrun.mts --live   then ONE real runAnalysis (two Gemini calls,
//                                                    ≈ $0.01 on the app's OpenRouter key)
// The run: WAN30_RUN overrides; default ../WAN3.0/prompts/wan30-replace-template/runs/2026-09-24_17-53-35.
// Its files are the ones sent then (the clip under 8 MB as it was, the pictures already shrunk); the
// script feeds them straight in — the own-storage guard is the routes' business, not the library's.
import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  SCHEMA, bodyMessageParts, bodySchema, bodySystem, messageText, runAnalysis, whoMessageParts,
  type WanMediaLoader,
} from "@/lib/wan/analyze";
import { dropTempDir, makeTempDir, prepClipFileForLlm, prepImageForLlm, probeClipSeconds } from "@/lib/wan/media";
import { ANALYZE_PROMPT } from "@/lib/wan/templates";
import type { WanJob } from "@/lib/wan/types";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const RUN = process.env.WAN30_RUN
  ?? join(ROOT, "..", "WAN3.0", "prompts", "wan30-replace-template", "runs", "2026-09-24_17-53-35");
const LIVE = process.argv.includes("--live");

// The run's inputs, as the page sent them (serve.py saved neither the job nor the originals):
// one woman, no name; face, body, expression sheet (never sent to Gemini, but it takes @Image3, so
// the outfit is @Image4 — golden case 06 is this same job) and outfit; no background; the notes
// the user typed (the "The user's notes:" line of who-message.txt).
const job: WanJob = {
  clip: join(RUN, "who-03-video.mp4"),
  goal: "no tattoos, no makeup, also change the background in a way so its an unique video, keep the same "
    + "background but like maybe change the wall color of the stores or like pavement",
  characters: [{
    name: "",
    gender: "woman",
    face: join(RUN, "who-05-image.jpg"),
    body: join(RUN, "body-02-image.jpg"),
    expressions: true,
    outfit: join(RUN, "who-07-image.jpg"),
  }],
};

/** Line by line: file lines ("  [kind …]") by kind, every other line exactly. → mismatches. */
function compare(name: string, expected: string, got: string): string[] {
  const E = expected.split("\n");
  const G = got.split("\n");
  const bad: string[] = [];
  const kind = (line: string) => /^ {2}\[(\w+)/.exec(line)?.[1] ?? null;
  for (let i = 0; i < Math.max(E.length, G.length); i++) {
    const e = E[i];
    const g = G[i];
    const same = e !== undefined && g !== undefined && (kind(e) ? kind(e) === kind(g) : e === g);
    if (!same) bad.push(`${name}:${i + 1}\n  expected ${JSON.stringify(e)}\n  got      ${JSON.stringify(g)}`);
  }
  const files = E.filter((l) => kind(l)).length;
  console.log(`${name}: ${E.length} lines, ${E.length - files} text lines byte for byte + ${files} file lines by kind → `
    + (bad.length ? `${bad.length} MISMATCH(ES)` : "identical"));
  return bad;
}

/** The subset of JSON Schema the two strict schemas use: object / array / string / enum,
 *  required, additionalProperties: false. → the violations, with their paths. */
function violations(schema: Record<string, unknown>, value: unknown, path = "$"): string[] {
  const out: string[] = [];
  switch (schema.type) {
    case "object": {
      if (!value || typeof value !== "object" || Array.isArray(value)) return [`${path}: not an object`];
      const v = value as Record<string, unknown>;
      const props = (schema.properties ?? {}) as Record<string, Record<string, unknown>>;
      for (const k of (schema.required ?? []) as string[]) if (!(k in v)) out.push(`${path}.${k}: missing`);
      for (const k of Object.keys(v)) {
        if (!(k in props)) {
          if (schema.additionalProperties === false) out.push(`${path}.${k}: not allowed`);
        } else out.push(...violations(props[k], v[k], `${path}.${k}`));
      }
      return out;
    }
    case "array":
      if (!Array.isArray(value)) return [`${path}: not an array`];
      value.forEach((x, i) => out.push(...violations(schema.items as Record<string, unknown>, x, `${path}[${i}]`)));
      return out;
    case "string":
      if (typeof value !== "string") return [`${path}: not a string`];
      if (Array.isArray(schema.enum) && !schema.enum.includes(value)) return [`${path}: ${JSON.stringify(value)} is not one of ${schema.enum.join(", ")}`];
      return out;
    default:
      return [`${path}: unknown schema type ${String(schema.type)}`];
  }
}

// ── 1. parity ───────────────────────────────────────────────────────────────
console.log(`run: ${RUN}`);
const seconds = await probeClipSeconds(job.clip as string);
console.log(`clip: ${seconds} s (ffmpeg's Duration line)`);
// The expectation, re-recorded ONCE for 2026-09-25d (props): the run predates the reference
// sentence of ANALYZE_PROMPT's "You get:", so the recorded system prompt gets exactly that one
// reviewed edit before the comparison — every other line of the record is compared as it was.
const YOU_GET_BEFORE = "plus an outfit picture when they have one; and\nthe new background picture when there is one.\n";
const YOU_GET_AFTER = "plus an outfit picture when they have one; the\nnew background picture when there is one; and any labelled reference pictures the user added (a\n"
  + "car, an object, a place), each with its label and its @Image token — cite that token in notes or\n"
  + "changes wherever the user's notes involve it.\n";
const once = (text: string, part: string) => text.split(part).length === 2;
const recordedWho = readFileSync(join(RUN, "who-message.txt"), "utf8");
if (!once(recordedWho, YOU_GET_BEFORE) || !once(ANALYZE_PROMPT, YOU_GET_AFTER)) {
  console.log("the 2026-09-25d re-recording no longer applies: the record or ANALYZE_PROMPT changed around \"You get:\"");
  process.exit(1);
}
const expectedWho = recordedWho.replace(YOU_GET_BEFORE, YOU_GET_AFTER);
console.log("who-message.txt: the recorded system prompt with the 2026-09-25d \"You get:\" sentence applied (one edit)");
const bad = [
  ...compare("who-message.txt", expectedWho, messageText(ANALYZE_PROMPT, whoMessageParts(job, seconds))),
  ...compare("body-message.txt", readFileSync(join(RUN, "body-message.txt"), "utf8"), messageText(bodySystem(), bodyMessageParts(job))),
];
if (bad.length) {
  console.log(`\n${bad.join("\n")}`);
  process.exit(1);
}
console.log("parity: OK");

// ── 2. one real analysis ────────────────────────────────────────────────────
if (LIVE) {
  const env = join(ROOT, ".env.local");
  if (!process.env.OPENROUTER_API_KEY && existsSync(env)) process.loadEnvFile(env); // values are never printed
  const tmp = await makeTempDir();
  try {
    const replies: Record<string, unknown> = {};
    const media: WanMediaLoader = async (it) =>
      it.kind === "video" ? prepClipFileForLlm(it.src, tmp) : prepImageForLlm(await readFile(it.src), it.what);
    const t0 = Date.now();
    const result = await runAnalysis(job, seconds, {
      // PK1: the app reads no OpenRouter key from the env any more — this local tool passes the one in .env.local
      key: process.env.OPENROUTER_API_KEY ?? "",
      media,
      record: (name, value) => {
        if (name.endsWith("-reply")) replies[name] = value;
      },
    });
    console.log(`\nlive: ${((Date.now() - t0) / 1000).toFixed(1)} s, ${result.model}, $${result.usd}`);
    console.log(JSON.stringify(result, null, 2));
    const who = violations(SCHEMA, replies["who-reply"]);
    const body = violations(bodySchema(), replies["body-reply"]);
    console.log(`\nschema, who's-who reply: ${who.length ? who.join("; ") : "valid"}`);
    console.log(`schema, body-size reply: ${body.length ? body.join("; ") : "valid"}`);
    console.log(`checks: ${JSON.stringify(result.checks)}`);
  } finally {
    await dropTempDir(tmp);
  }
}

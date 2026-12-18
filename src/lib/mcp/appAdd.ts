// AO1 (2026-12-17 — the owner: "when we use the mcp we need to be able to have it be registered as the user generated it
// and it should display in all generartions … it should show up in history and in all generations … even when we use
// some custom stuff on our own if we are connected it should show up in the ascensuslab … ig we can just show the last
// prompt that was given to the generational model"): the connector's ADD tools — work made OUTSIDE the app (a model
// called straight on the provider, a script, a custom pipeline) brought into it as the person's own generation.
//   upload_file     a signed PUT for one file from the agent's own machine (the same rules and key as the app's upload,
//                   /api/upload/presign: the types it takes, the size caps, uploads/<account>/…) → the URL to name next.
//   add_generation  ONE completed generations row of the account, started_by = the token's person — so it is theirs in
//                   History (a row of its own: no run, no batch) and in All generations, as a model run's row
//                   (mode "model", params.run: the model, its kind, the request as it was sent — inputs = sent, so
//                   the Info panel shows the model and every setting, the Lightbox the prompt, the references the
//                   pictures). The files: the account's own files on our storage stay where they are (an MP4 with
//                   its index at the end gets a copy with it moved to the front, in the row's folder); any other
//                   https file is COPIED to our storage first (the row's folder, output_<i>.<ext>), byte for byte (a
//                   video's index moved to the front when it fits: lossless, faststart.ts). Every other-host URL in the
//                   request (the provider's copies of the inputs) is copied the same way (input_<i>.<ext>) and
//                   replaced, so the row only shows our files; params.outside keeps the request exactly as given.
//                   No params.via: the money was spent outside, so no token's daily cap counts it; cost_usd (what the
//                   provider billed) is the row's params.atlasUsd, shown as "your key" as a run's is.
// Every outside fetch goes through the Trending copier's guarded GET (trending/copy.ts safeGet: public http(s) only, every
// address the host resolves to checked, redirects by hand). Nothing is generated, nothing is spent. SERVER ONLY.

import { randomUUID } from "node:crypto";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { z } from "zod";
import { BRAND } from "@/lib/brand";
import { getCatalogEntry } from "@/lib/models/catalog";
import { RUN_MODE, type ModelKind, type RunParams } from "@/lib/models/types";
import { runLabel, runPrefix } from "@/lib/models/run";
import { readUuid } from "@/lib/charactersServer";
import { UPLOAD_MAX_BYTES, bareType, mediaExt, mediaFamilyOf, mediaType, mediaTypeRefusal, typeOfExt, type MediaFamily } from "@/lib/mediaTypes";
import { headR2, presignSigning, putBytesToR2, R2_BUCKET, R2_PUBLIC, r2Client } from "@/lib/r2";
import { ensureFaststartBuffer, hasFaststartMoov, readBounded, videoMirrorLimits, warmSettledThumbs } from "@/lib/faststart";
import { ensurePoster } from "@/lib/posterServer";
import { safeGet, streamToR2 } from "@/lib/trending/copy";
import { ownerSetOf } from "@/lib/storageOwners";
import { readable } from "@/lib/mcp/studioMedia";
import { CHARACTER_ARG, characterRef, jsonText, readTrendingRef, resolveFiles } from "@/lib/mcp/appMedia";
import { actorOf } from "@/lib/team";
import { UPLOAD_TYPES } from "@/lib/saved/upload";
import { McpRefusal, type McpCtx } from "@/lib/mcp/types";

/** the most output files one add_generation takes */
export const ADD_FILES_MAX = 8;
/** the most other-host files of a request that are copied in */
export const ADD_INPUTS_MAX = 16;
/** the request kept: at most this much JSON */
export const ADD_REQUEST_MAX = 64 * 1024;
const NOTE_MAX = 300;
const PUT_SECONDS = 600;
/** what a provider is called in generations.endpoint (providers.ts providerOfEndpoint reads "atlas"; the others are
 *  kept as said) — anything else is "outside" */
export const OUTSIDE_PROVIDERS = ["atlas", "wavespeed", "runpod", "openrouter", "other"] as const;
export type OutsideProvider = (typeof OUTSIDE_PROVIDERS)[number];
export const OUTSIDE_ENDPOINT = "outside";
/** the request's keys never kept: the model (the row says it) and a callback of the outside call */
const DROPPED_KEYS = new Set(["model", "webhook_url", "webhook", "callback_url"]);
const ENDPOINT_OF: Record<ModelKind, RunParams["endpoint"]> = { video: "generateVideo", image: "generateImage", audio: "generateAudio" };

/** an output's types: what every tile, lightbox and player shows (Saved's upload list: no HEIC / HEIF, no MOV / M4V) and
 *  any sound */
export const isShownType = (type: string): boolean =>
  (UPLOAD_TYPES.image as readonly string[]).includes(type) || (UPLOAD_TYPES.video as readonly string[]).includes(type) || mediaFamilyOf(type) === "audio";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

export const ADD_WORDS = {
  file: (n: number, why: string) => `File ${n}: ${why} Nothing was added.`,
  input: (url: string, why: string) => `The request's file ${url.slice(0, 120)}: ${why} Nothing was added.`,
  notMedia: "it is not a picture, video or sound the app takes.",
  notShown: (type: string) => `${type} files can't be shown in the browser: make it a JPEG / PNG / WebP picture or an MP4 / WebM video first.`,
  mixed: "the files are of different kinds (pictures and videos): add them as separate generations.",
  tooManyInputs: `the request names more than ${ADD_INPUTS_MAX} files on other hosts.`,
  request: `request must be the JSON object sent to the model (at most ${ADD_REQUEST_MAX / 1024} KB).`,
  character: "That character is not the account's (characters lists them). Nothing was added.",
  noStorage: "The app's storage is not set up here. Nothing was added.",
  /** an outside host's refusal, in our words (safeGet speaks of "the feed's link") */
  fetched: (msg: string) => msg.replace(/^The feed's link to file \d+/, "the link").replace(/^File \d+'s host/, "its host"),
} as const;

/** the kind a file's type or extension says; null = not a picture, video or sound */
export function familyOfUrl(url: string, contentType?: string | null): MediaFamily | null {
  const t = mediaType(contentType ?? "");
  if (t) return mediaFamilyOf(t);
  const ext = /\.([a-z0-9]{2,5})$/i.exec(url.split(/[?#]/)[0])?.[1];
  return mediaFamilyOf(typeOfExt(ext));
}

/** the request as given → what the row keeps: an object, `model` and a callback left out; null = not one / too big */
export function cleanRequest(v: unknown): Obj | null {
  if (!isObj(v)) return null;
  const out = Object.fromEntries(Object.entries(v).filter(([k]) => !DROPPED_KEYS.has(k)));
  return JSON.stringify(out).length <= ADD_REQUEST_MAX ? out : null;
}

/** every https / http string in the request (deep: objects, arrays) that `ours` does not take, in order, each once */
export function outsideUrlsOf(v: unknown, ours: (url: string) => boolean): string[] {
  const seen = new Set<string>();
  const walk = (x: unknown): void => {
    if (typeof x === "string") {
      if (/^https?:\/\//i.test(x) && !ours(x)) seen.add(x);
    } else if (Array.isArray(x)) x.forEach(walk);
    else if (isObj(x)) Object.values(x).forEach(walk);
  };
  walk(v);
  return [...seen];
}

/** the request with every URL `map` names replaced (deep; nothing else changes) */
export function replaceUrls(v: unknown, map: ReadonlyMap<string, string>): unknown {
  if (typeof v === "string") return map.get(v) ?? v;
  if (Array.isArray(v)) return v.map((x) => replaceUrls(x, map));
  if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, replaceUrls(x, map)]));
  return v;
}

export type OutsideOutput = { url: string; contentType: string; bytes: number; nsfw: boolean };
export type OutsideRowInput = {
  id: string;
  userId: string;
  startedBy: string | null;
  now: string;
  /** the row's folder (runPrefix of the kind the files were copied under) */
  prefix: string;
  model: string;
  /** the catalog's name, else the model id as given */
  name: string;
  kind: ModelKind;
  task: string;
  provider: OutsideProvider | null;
  prompt: string | null;
  /** the request with our URLs (what the app shows); null = none was given */
  request: Obj | null;
  /** the request exactly as given (params.outside) */
  original: Obj | null;
  copied: { from: string; to: string }[];
  outputs: OutsideOutput[];
  character: { id: string; name: string } | null;
  /** the app's engine / method it was made the way of ("Motion control") — its name in the Feed and History */
  engine: string | null;
  /** the original it was made from (the reel or picture it reproduces), on our storage: Side by side's Original */
  source: string | null;
  note: string | null;
  costUsd: number | null;
  token: { id: string; name: string };
};

/** the generations row add_generation writes — a completed model run's shape, model "…" as given. Pure. */
export function outsideRowOf(o: OutsideRowInput): Obj {
  const inputs: Obj = o.request ? { ...o.request } : {};
  if (o.prompt && typeof inputs.prompt !== "string" && typeof inputs.text !== "string") inputs.prompt = o.prompt;
  const run: RunParams = {
    model: o.model,
    name: o.name,
    kind: o.kind,
    task: o.task,
    endpoint: ENDPOINT_OF[o.kind],
    resultPath: "prediction",
    inputs,
    sent: inputs,
    // what it cost, as said (no price list was read: the provider billed it outside)
    estimate: { usd: o.costUsd ?? 0, row: "Outside", unit: "", units: 1, estimated: false, text: o.costUsd !== null ? `Made outside the app · $${o.costUsd} billed` : "Made outside the app" },
    note: o.note ?? (o.engine ? `${o.engine}, made outside the app` : "Made outside the app"),
    characterId: o.character?.id ?? null,
    ...(o.character?.name ? { characterName: o.character.name } : {}),
    vertical: [],
    outputs: o.outputs,
  };
  const params: Obj = {
    run,
    creditCost: 0,
    ...(o.costUsd !== null ? { atlasUsd: o.costUsd } : {}),
    outside: {
      model: o.model,
      ...(o.engine ? { engine: o.engine } : {}),
      ...(o.source ? { source: o.source } : {}),
      ...(o.provider ? { provider: o.provider } : {}),
      ...(o.original ? { request: o.original } : {}),
      ...(o.copied.length ? { copied: o.copied } : {}),
      ...(o.costUsd !== null ? { costUsd: o.costUsd } : {}),
      added: { token: o.token.id, tokenName: o.token.name, at: o.now },
    },
  };
  return {
    id: o.id,
    user_id: o.userId,
    ...(o.startedBy ? { started_by: o.startedBy } : {}),
    status: "completed",
    endpoint: o.provider === "atlas" || o.provider === "wavespeed" ? o.provider : OUTSIDE_ENDPOINT,
    model: o.model,
    mode: RUN_MODE,
    prompt: runLabel({ kind: o.kind, name: o.engine ?? o.name }, inputs, o.character?.name ?? null),
    params,
    r2_prefix: o.prefix,
    image_urls: o.outputs.map((f) => f.url),
    completed_at: o.now,
    ...(o.character ? { character_id: o.character.id } : {}),
  };
}

/** an outside file → our storage under `keyBase`.<ext>: the guarded GET, its type checked, stored as it came (a video
 *  that fits in memory with its index moved to the front — lossless; a bigger one streamed as is) */
async function copyIn(url: string, keyBase: string, n: number, accept: (type: string) => boolean = () => true): Promise<OutsideOutput> {
  let res: Response;
  try {
    res = await safeGet(url, n);
  } catch (e) {
    throw new Error(ADD_WORDS.fetched(e instanceof Error ? e.message : String(e)));
  }
  if (!res.ok || !res.body) {
    await res.body?.cancel().catch(() => {});
    throw new Error(`it answered HTTP ${res.status}.`);
  }
  const declared = bareType(res.headers.get("content-type"));
  const type = mediaType(declared) ?? typeOfExt(/\.([a-z0-9]{2,5})$/i.exec(new URL(url).pathname)?.[1]);
  const family = type ? mediaFamilyOf(type) : null;
  if (!type || !family) {
    await res.body.cancel().catch(() => {});
    throw new Error(ADD_WORDS.notMedia);
  }
  if (!accept(type)) {
    await res.body.cancel().catch(() => {});
    throw new Error(ADD_WORDS.notShown(type));
  }
  const key = `${keyBase}.${mediaExt(type)}`;
  const cap = UPLOAD_MAX_BYTES[family];
  const len = Number(res.headers.get("content-length") ?? "");
  if (Number.isFinite(len) && len > cap) {
    await res.body.cancel().catch(() => {});
    throw new Error(`it is ${Math.round(len / 1048576)} MB, over the ${Math.round(cap / 1048576)} MB a ${family === "image" ? "picture" : family} may be.`);
  }
  if (Number.isFinite(len) && len > 0 && len <= Math.min(cap, videoMirrorLimits.maxBufferedBytes)) {
    const raw = await readBounded(res.body, Math.min(cap, videoMirrorLimits.maxBufferedBytes));
    const buf = family === "video" && type === "video/mp4" ? (await ensureFaststartBuffer(raw)).buffer : raw;
    const put = await putBytesToR2(key, buf, type);
    return { url: put.url, contentType: type, bytes: put.bytes, nsfw: false };
  }
  const bytes = await streamToR2(res, key, type, n);
  if (bytes > cap) throw new Error(`it is over the ${Math.round(cap / 1048576)} MB a ${family === "image" ? "picture" : family} may be.`);
  return { url: `${R2_PUBLIC()}/${key}`, contentType: type, bytes, nsfw: false };
}

/** one of our MP4s whose index is at the end (a file sent from a machine) → the same bytes with the index moved to the
 *  front, stored in the row's folder (lossless: faststart.ts moveMoovFirst — what a run's own video gets); every other
 *  file (or one too big to hold in memory) is kept where it is */
async function withFastStart(o: OutsideOutput, keyBase: string): Promise<OutsideOutput> {
  if (o.contentType !== "video/mp4" || !(o.bytes > 0) || o.bytes > videoMirrorLimits.maxBufferedBytes) return o;
  return moveIndex(o, keyBase).catch(() => o); // a read that failed keeps the file as it is
}
async function moveIndex(o: OutsideOutput, keyBase: string): Promise<OutsideOutput> {
  const head = await fetch(o.url, { headers: { Range: "bytes=0-65535" }, signal: AbortSignal.timeout(20_000) });
  const first = Buffer.from(await head.arrayBuffer());
  if (!head.ok || hasFaststartMoov(first)) return o;
  const res = await fetch(o.url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok || !res.body) return o;
  const moved = await ensureFaststartBuffer(await readBounded(res.body, videoMirrorLimits.maxBufferedBytes));
  if (!moved.remuxed) return o;
  const put = await putBytesToR2(`${keyBase}.mp4`, moved.buffer, "video/mp4");
  return { ...o, url: put.url, bytes: put.bytes };
}

/** a character of the account by id → its id and name; null = not the account's */
async function characterOf(ctx: McpCtx, id: string): Promise<{ id: string; name: string } | null> {
  const cid = readUuid(id);
  if (!cid) return null;
  const { data, error } = await ctx.admin.from("characters").select("id, name").eq("id", cid).eq("user_id", ctx.userId).maybeSingle();
  if (error) throw new Error(`characters read: ${error.message}`);
  const row = data as { name?: unknown } | null;
  return row ? { id: cid, name: typeof row.name === "string" ? row.name.trim() : "" } : null;
}

type AddArgs = {
  files: string[];
  model: string;
  prompt?: string;
  request?: Record<string, unknown>;
  provider?: OutsideProvider;
  character?: string;
  engine?: string;
  source?: string;
  note?: string;
  cost_usd?: number;
};
const ENGINE_MAX = 60;

async function addGeneration(ctx: McpCtx, a: AddArgs) {
  if (!process.env.R2_ENDPOINT) throw new McpRefusal(ADD_WORDS.noStorage);
  const owners = ownerSetOf(ctx);
  const isOurs = (u: string) => u.startsWith(`${R2_PUBLIC()}/`);
  const files = a.files.map((raw, i) => {
    const url = String(raw ?? "").trim();
    if (!/^https?:\/\//i.test(url)) throw new McpRefusal(ADD_WORDS.file(i + 1, "give the file's https URL (upload_file gives one for a file of your own)."));
    if (isOurs(url) && !readable(url, owners)) throw new McpRefusal(ADD_WORDS.file(i + 1, "that file on our storage is not the account's."));
    return { url, own: isOurs(url), family: familyOfUrl(url) };
  });
  const request = a.request === undefined ? null : cleanRequest(a.request);
  if (a.request !== undefined && !request) throw new McpRefusal(ADD_WORDS.request);
  const extIn = request ? outsideUrlsOf(request, isOurs) : [];
  if (extIn.length > ADD_INPUTS_MAX) throw new McpRefusal(ADD_WORDS.input(extIn[ADD_INPUTS_MAX], ADD_WORDS.tooManyInputs));
  const character = a.character ? await characterOf(ctx, (await characterRef(ctx, a.character)).id) : null;
  if (a.character && !character) throw new McpRefusal(ADD_WORDS.character);

  const entry = getCatalogEntry(a.model.trim());
  // the folder's kind: the model's (the catalog), else what the first file's name says (the row's kind is the files')
  const named = files.find((f) => f.family)?.family ?? null;
  const id = randomUUID();
  const prefix = runPrefix(ctx.userId, id, entry?.kind ?? (named === "video" || named === "audio" ? named : "image"), character?.id ?? null);

  // the outputs: ours kept, the others copied in (one at a time: a failure stops before the row)
  const outputs: OutsideOutput[] = [];
  for (const [i, f] of files.entries()) {
    if (f.own) {
      // ours: it must be there (a PUT that never happened) and a picture, video or sound
      const head = await headR2(f.url.slice(R2_PUBLIC().length + 1));
      if (!head) throw new McpRefusal(ADD_WORDS.file(i + 1, "it is not on our storage (was the upload's PUT sent?)."));
      const type = mediaType(head.contentType ?? "") ?? typeOfExt(/\.([a-z0-9]{2,5})$/i.exec(f.url)?.[1]);
      if (!type || !mediaFamilyOf(type)) throw new McpRefusal(ADD_WORDS.file(i + 1, ADD_WORDS.notMedia));
      if (!isShownType(type)) throw new McpRefusal(ADD_WORDS.file(i + 1, ADD_WORDS.notShown(type)));
      outputs.push(await withFastStart({ url: f.url, contentType: type, bytes: head.size ?? 0, nsfw: false }, `${prefix}/output_${i}`));
      continue;
    }
    try {
      outputs.push(await copyIn(f.url, `${prefix}/output_${i}`, i, isShownType));
    } catch (e) {
      throw new McpRefusal(ADD_WORDS.file(i + 1, e instanceof Error ? e.message : String(e)));
    }
  }
  const fams = new Set(outputs.map((o) => familyOfUrl(o.url, o.contentType)));
  if (fams.size > 1) throw new McpRefusal(ADD_WORDS.file(1, ADD_WORDS.mixed));
  const outKind = [...fams][0];
  const rowKind: ModelKind = entry?.kind ?? (outKind === "video" || outKind === "audio" ? outKind : "image");

  // the request's other-host files, copied in and replaced
  const copied: { from: string; to: string }[] = [];
  for (const [n, url] of extIn.entries()) {
    try {
      const got = await copyIn(url, `${prefix}/input_${n}`, n);
      copied.push({ from: url, to: got.url });
    } catch (e) {
      throw new McpRefusal(ADD_WORDS.input(url, e instanceof Error ? e.message : String(e)));
    }
  }
  // the original it was made from: ours (or a Trending file, copied as the Studio's drop does) kept; another host's copied
  let source: string | null = null;
  const src = a.source?.trim();
  if (src) {
    if (readTrendingRef(src) || isOurs(src)) {
      if (isOurs(src) && !readable(src, owners)) throw new McpRefusal("source: that file on our storage is not the account's. Nothing was added.");
      source = (await resolveFiles(ctx, [src]))[0].url;
      // ours: it must be there (a mistyped folder would show a black Original)
      if (source.startsWith(`${R2_PUBLIC()}/`) && !(await headR2(source.slice(R2_PUBLIC().length + 1)))) {
        throw new McpRefusal("source: that file is not on our storage. Nothing was added.");
      }
    } else {
      try {
        source = (await copyIn(src, `${prefix}/source`, 0)).url;
      } catch (e) {
        throw new McpRefusal(`source: ${e instanceof Error ? e.message : String(e)} Nothing was added.`);
      }
    }
  }
  const map = new Map(copied.map((c) => [c.from, c.to]));
  const ourRequest = request ? (replaceUrls(request, map) as Obj) : null;
  const now = new Date().toISOString();
  const row = outsideRowOf({
    id,
    userId: ctx.userId,
    startedBy: actorOf(ctx),
    now,
    prefix,
    model: a.model.trim(),
    name: entry?.name ?? a.model.trim(),
    kind: rowKind,
    task: entry?.task ?? "outside",
    provider: a.provider ?? (entry ? "atlas" : null),
    prompt: a.prompt?.trim() || null,
    request: ourRequest,
    original: request,
    copied,
    outputs,
    character,
    engine: a.engine?.replace(/\s+/g, " ").trim().slice(0, ENGINE_MAX) || null,
    source,
    note: a.note?.trim().slice(0, NOTE_MAX) || null,
    costUsd: typeof a.cost_usd === "number" && a.cost_usd > 0 ? Math.round(a.cost_usd * 1e6) / 1e6 : null,
    token: { id: ctx.tokenId, name: ctx.tokenName },
  });
  // the stills a video shows before it plays, then the row (a still that could not be made never stops it)
  for (const o of outputs) if (/\.(mp4|webm)$/i.test(o.url)) await ensurePoster(o.url).catch(() => null);
  const { error } = await ctx.admin.from("generations").insert(row);
  if (error) throw new Error(`generations insert: ${error.message}`);
  warmSettledThumbs(outputs.map((o) => o.url));
  return {
    generation_id: id,
    model: row.model,
    kind: rowKind,
    files: outputs.map((o) => o.url),
    ...(copied.length ? { inputs_copied: copied.length } : {}),
    ...(character ? { character: character.name } : {}),
    ...(source ? { source } : {}),
    shows_in: `History and All generations (${BRAND.appUrl}/feed), as made by the token's person`,
  };
}

export function registerAppAdd(server: McpServer, ctx: McpCtx): void {
  server.registerTool(
    "upload_file",
    {
      title: "Upload a file of yours",
      description:
        "A signed upload for ONE file from your own machine (a picture, video or sound) onto the app's storage: PUT the file's bytes to put_url " +
        `with the Content-Type header given (within ${PUT_SECONDS / 60} min), then use url (e.g. in add_generation's files, or run's pictures). ` +
        "Only for an agent that can send HTTP requests itself (Claude Code, a script); a picture dropped into a chat cannot be sent this way. Free.",
      inputSchema: {
        type: z.string().min(3).max(100).describe('the file\'s type, e.g. "video/mp4", "image/png"'),
        bytes: z.number().int().positive().describe("the file's size in bytes"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ type, bytes }) => {
      if (!process.env.R2_ENDPOINT) throw new McpRefusal(ADD_WORDS.noStorage);
      const refused = mediaTypeRefusal(type, ["image", "video", "audio"]);
      if (refused) throw new McpRefusal(refused);
      const contentType = bareType(type);
      const family = mediaFamilyOf(contentType) ?? "image";
      const cap = UPLOAD_MAX_BYTES[family];
      if (bytes > cap) throw new McpRefusal(`A ${family === "image" ? "picture" : family} may be at most ${Math.round(cap / 1048576)} MB; this one is ${Math.round(bytes / 1048576)} MB.`);
      const key = `uploads/${ctx.userId}/${Date.now()}-${randomUUID().slice(0, 8)}.${mediaExt(contentType)}`;
      const put = await getSignedUrl(
        r2Client(),
        new PutObjectCommand({ Bucket: R2_BUCKET(), Key: key, ContentType: contentType, ContentLength: bytes }),
        { expiresIn: PUT_SECONDS, ...presignSigning() },
      );
      return {
        content: [
          jsonText({ put_url: put, method: "PUT", headers: { "Content-Type": contentType }, url: `${R2_PUBLIC()}/${key}`, expires_in_seconds: PUT_SECONDS, next: "PUT the bytes, then use url." }),
        ],
      };
    },
  );

  server.registerTool(
    "add_generation",
    {
      title: "Add work made outside the app",
      description:
        "Brings a picture, video or sound made OUTSIDE the app (a model called straight on the provider, a script, a custom pipeline) into it as " +
        "the account's own generation, made by the person this token is for: it shows in History and All generations with the model, the prompt and " +
        "the request it was made with. files = the result files (https URLs: other hosts are copied to our storage untouched; a file of your own: " +
        "upload_file first). model = the model id as called (a catalog id from find_engines gets its name and kind; anything else is shown as given). " +
        "request = the exact JSON body sent to the model (its prompt and settings are what the app shows; the provider's copies of the input files " +
        "are copied to our storage too). character = her id when it is of one of the characters. engine = the app's engine it was made the way of " +
        "(e.g. Motion control). source = the reel or picture it was made from (Side by side's Original; not a control video such as a depth map). " +
        "cost_usd = what the provider billed, if known. It is marked MCP in the app. " +
        "Nothing is generated and nothing is spent.",
      inputSchema: {
        files: z.array(z.string().min(8).max(2000)).min(1).max(ADD_FILES_MAX).describe("the result files' URLs, in order (all pictures, or all videos)"),
        model: z.string().min(1).max(200).describe('the model as called, e.g. "alibaba/happywan/reference-to-video", or a name for a custom pipeline'),
        prompt: z.string().max(20_000).optional().describe("the last prompt the model was given (left out = request.prompt)"),
        request: z.record(z.string(), z.unknown()).optional().describe("the exact JSON body sent to the model (prompt, settings, input files)"),
        provider: z.enum(OUTSIDE_PROVIDERS).optional().describe("where it was made (default: atlas for a catalog model)"),
        character: z.string().min(1).max(80).optional().describe(`the character it is of (${CHARACTER_ARG})`),
        engine: z.string().max(ENGINE_MAX).optional().describe('the app\'s engine it was made the way of, e.g. "Motion control", "Character swap" (find_engines names them): its name in the Feed and History'),
        source: z.string().max(2000).optional().describe("the original it was made from (the reel or picture it reproduces): a URL from find_media, trending:<post id>#<n>, or another https file. Side by side shows it as the Original"),
        note: z.string().max(NOTE_MAX).optional().describe('a short line on how it was made (default "Made outside the app")'),
        cost_usd: z.number().min(0).max(1000).optional().describe("what the provider billed for it, in USD"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async (a) => ({ content: [jsonText(await addGeneration(ctx, a))] }),
  );
}

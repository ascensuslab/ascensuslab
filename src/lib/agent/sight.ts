// The in-app agent's sight — SERVER ONLY (Hairline A3 follow-up, Daniel 2026-10-13: "Haiku accepts attachments, and for
// videos he should know to take frames and analyze if I ask him to"; docs/AGENT.md "Attachments and sight"):
//   - attachmentBlocks: what the model receives for a message's files — a picture as an `image` block with a URL source
//     on our storage (tested 2026-10-13: the API fetches storage.realstagram.ai), the picture ≤ 1024 px on its long edge
//     (a bigger one gets a resized sibling `<key>.agent.jpg` via sharp; the original is never touched) + a line naming it;
//     a video as its poster (`<key>.poster.jpg`, ≤ 720 px — ensurePoster makes a missing one) + the video line
//     ("[video: clip.mp4 · 0:14 · id 075b — call view_frames to look at it] url: …").
//   - view_frames: the agent's own eye (NOT an MCP tool): `frames` stills of a video on our storage at even intervals (or
//     at the given seconds) — ffmpeg reads the video BY URL with range requests (a 500 MB clip is never downloaded), the
//     demuxer forced from the extension, only http(s) allowed (posterServer's rule), each still scaled to ≤ 768 px — or
//     a picture itself (≤ 768 px via sharp). Own storage AND the user's own folders only; a foreign URL gets a sentence.
//     8 frames a call, 24 a turn. The answer: a text line + the stills as image blocks (base64 — they exist nowhere else).
import { spawn } from "node:child_process";
import ffmpegPath from "ffmpeg-static";
import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ToolError } from "@anthropic-ai/sdk/lib/tools/ToolError";
import type { BetaRunnableTool } from "@anthropic-ai/sdk/lib/tools/BetaRunnableTool";
import type { BetaContentBlockParam, BetaToolResultContentBlockParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { ensurePoster } from "@/lib/posterServer";
import { putBytesToR2 } from "@/lib/r2";
import { idRange } from "@/lib/search/model";
import {
  FRAME_EDGE,
  FRAMES_DEFAULT,
  FRAMES_PER_CALL,
  FRAMES_PER_TURN,
  IMAGE_EDGE,
  IMAGE_EXT_RE,
  VIDEO_EXT_RE,
  frameTimes,
  framesLine,
  isUsersOwnFile,
  mediaShortId,
  ownKey,
  pictureLine,
  videoLine,
  type Attachment,
} from "@/lib/agent/attachments";
import { toolSummary } from "@/lib/agent/summary";
import { TOOL_LIMIT_WORDS, type ToolEvent, type TurnTools } from "@/lib/agent/tools";
import { AGENT_MAX_TOOL_CALLS } from "@/lib/agent/provider";

const FFMPEG_TIMEOUT_MS = 25_000;
const MAX_FRAME_BYTES = 3 * 1024 * 1024;
const MAX_PICTURE_BYTES = 25 * 1024 * 1024;
const DEMUXER: Record<string, string> = { mp4: "mov,mp4,m4a,3gp,3g2,mj2", mov: "mov,mp4,m4a,3gp,3g2,mj2", webm: "matroska,webm" };
const extOf = (url: string) => (url.split(/[?#]/)[0]!.match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toLowerCase();

export const SIGHT_WORDS = {
  foreign: "Not looked at: view_frames only opens your own files on our storage (an attachment, an output, a copied clip). Copy a feed item first with copy_trending_media.",
  noTarget: "Give view_frames a url (an attachment's or an output's) or an id.",
  unknownId: (id: string) => `No file goes by "${id}" — give the url from get_job's output_urls or an attachment line.`,
  ambiguous: (id: string) => `"${id}" matches more than one job — give more of the id or the url.`,
  notMedia: "Not looked at: that file is not a picture (jpg, png, webp) or a video (mp4, mov, webm).",
  turnCap: `This turn has looked at ${FRAMES_PER_TURN} frames already — answer from what you have seen.`,
  unreadable: "The video could not be read (its length is unknown) — is it a playable clip?",
  noFrames: "No frame could be taken from that video.",
  noPicture: "The picture could not be read.",
} as const;

/** One ffmpeg run, stderr kept, SIGKILL on timeout; stdout collected (capped). */
function ffmpeg(args: string[], collect: boolean): Promise<{ code: number | null; out: Buffer; err: string; timedOut: boolean }> {
  if (!ffmpegPath) return Promise.resolve({ code: -1, out: Buffer.alloc(0), err: "ffmpeg binary unavailable", timedOut: false });
  return new Promise((resolve) => {
    const p = spawn(ffmpegPath as string, args, { stdio: ["ignore", collect ? "pipe" : "ignore", "pipe"] });
    const chunks: Buffer[] = [];
    let size = 0;
    let err = "";
    let timedOut = false;
    p.stdout?.on("data", (d: Buffer) => {
      size += d.length;
      if (size > MAX_FRAME_BYTES) p.kill("SIGKILL");
      else chunks.push(d);
    });
    p.stderr?.on("data", (d: Buffer) => {
      if (err.length < 65536) err += d.toString();
    });
    const killer = setTimeout(() => {
      timedOut = true;
      p.kill("SIGKILL");
    }, FFMPEG_TIMEOUT_MS);
    p.on("error", (e) => {
      clearTimeout(killer);
      resolve({ code: -1, out: Buffer.alloc(0), err: e.message, timedOut });
    });
    p.on("close", (code) => {
      clearTimeout(killer);
      resolve({ code, out: Buffer.concat(chunks), err, timedOut });
    });
  });
}

const inputArgs = (url: string) => ["-hide_banner", "-nostdin", "-protocol_whitelist", "http,https,tcp,tls", "-f", DEMUXER[extOf(url)]!];

/** A video's length in seconds (ffmpeg's Duration line, read by URL), or 0. */
export async function videoSeconds(url: string): Promise<number> {
  const r = await ffmpeg([...inputArgs(url), "-i", url], false);
  const d = /Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(r.err);
  return d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0;
}

/** The still at `at` seconds, ≤ FRAME_EDGE on the long edge, JPEG — or null. Exported for the outfit pick (H2,
 *  src/lib/trending/outfitPick.ts: 6 frames of a reel — the one ffmpeg path for stills). */
export async function frameAt(url: string, at: number): Promise<Buffer | null> {
  const scale = `scale='if(gt(iw,ih),min(${FRAME_EDGE},iw),-2)':'if(gt(iw,ih),-2,min(${FRAME_EDGE},ih))'`;
  const r = await ffmpeg(
    ["-loglevel", "error", "-y", ...inputArgs(url), "-ss", String(at), "-i", url, "-frames:v", "1", "-vf", scale, "-q:v", "4", "-f", "image2", "pipe:1"],
    true,
  );
  if (r.code !== 0 || r.timedOut || r.out.length < 3 || r.out[0] !== 0xff || r.out[1] !== 0xd8) return null;
  return r.out;
}

async function fetchOwn(url: string, max: number): Promise<Buffer | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return null;
    const len = Number(res.headers.get("content-length"));
    if (Number.isFinite(len) && len > max) return null;
    const b = Buffer.from(await res.arrayBuffer());
    return b.length > max ? null : b;
  } catch {
    return null;
  }
}

const jpegBlock = (b: Buffer): BetaToolResultContentBlockParam => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: b.toString("base64") } });

/** A picture for the model as a URL on our storage, ≤ IMAGE_EDGE: the original when it is small enough, else a resized
 *  sibling `<key>.agent.jpg` (made once; the original untouched). Null when it cannot be read. */
export async function modelPictureUrl(url: string): Promise<string | null> {
  const bytes = await fetchOwn(url, MAX_PICTURE_BYTES);
  if (!bytes) return null;
  try {
    const meta = await sharp(bytes).metadata();
    const edge = Math.max(meta.width ?? 0, meta.height ?? 0);
    if (edge > 0 && edge <= IMAGE_EDGE && ["jpeg", "png", "webp"].includes(meta.format ?? "")) return url;
    const key = ownKey(url);
    if (!key) return null;
    const small = await sharp(bytes).rotate().resize({ width: IMAGE_EDGE, height: IMAGE_EDGE, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
    return (await putBytesToR2(`${key}.agent.jpg`, small, "image/jpeg")).url;
  } catch (e) {
    console.error(`agent sight: a picture could not be prepared: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}

/** The blocks a message's attachments become (in the order attached; images before the owner's text). */
export async function attachmentBlocks(atts: readonly Attachment[]): Promise<BetaContentBlockParam[]> {
  const out: BetaContentBlockParam[] = [];
  for (const a of atts) {
    if (a.kind === "image") {
      const src = await modelPictureUrl(a.url);
      if (src) out.push({ type: "image", source: { type: "url", url: src } });
      out.push({ type: "text", text: pictureLine(a) + (src ? "" : " (the picture could not be read)") });
    } else {
      const poster = await ensurePoster(a.url);
      let seconds = a.seconds;
      if (!seconds) seconds = (await videoSeconds(a.url)) || undefined;
      if (poster) out.push({ type: "image", source: { type: "url", url: poster.url } });
      out.push({ type: "text", text: videoLine({ ...a, seconds }) });
    }
  }
  return out;
}

/** view_frames({id}) → a url: an attachment's short id (this thread's lines), a job's uuid, or a unique prefix of one
 *  (get_job's ids: generations rows of this user; the first output, or output `index`). */
export async function resolveFileId(
  admin: SupabaseClient,
  userId: string,
  id: string,
  attachmentIds: ReadonlyMap<string, string>,
  index = 0,
): Promise<string> {
  const raw = id.trim().toLowerCase();
  const att = attachmentIds.get(raw);
  if (att) return att;
  const hex = raw.replace(/-/g, "");
  if (!/^[0-9a-f]{4,32}$/.test(hex)) throw new ToolError(SIGHT_WORDS.unknownId(id));
  let q = admin.from("generations").select("id, image_urls").eq("user_id", userId);
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(raw)) q = q.eq("id", raw);
  else {
    const r = idRange(hex.slice(0, Math.min(hex.length, 12)));
    q = q.gte("id", r.gte).lte("id", r.lte);
  }
  const { data, error } = await q.limit(2);
  if (error) throw new ToolError(`The job could not be read (${error.message}).`);
  const rows = (data ?? []) as { id: string; image_urls: string[] | null }[];
  if (rows.length === 0) throw new ToolError(SIGHT_WORDS.unknownId(id));
  if (rows.length > 1) throw new ToolError(SIGHT_WORDS.ambiguous(id));
  const urls = (rows[0]!.image_urls ?? []).filter((u) => typeof u === "string" && u);
  const url = urls[Math.max(0, Math.min(urls.length - 1, index))];
  if (!url) throw new ToolError(SIGHT_WORDS.unknownId(id));
  return url;
}

type Input = { url?: unknown; id?: unknown; index?: unknown; frames?: unknown; at?: unknown };

/** The view_frames tool (the runner's, beside the memory tool). */
export function viewFramesTool(o: {
  admin: SupabaseClient;
  userId: string;
  attachmentIds: ReadonlyMap<string, string>;
  onEvent: (e: ToolEvent) => void;
  turn: TurnTools;
}): BetaRunnableTool<Input> {
  return {
    name: "view_frames",
    description:
      "Look at a video or a picture on the owner's storage — your eyes. A video: `frames` stills (1–8, default 4) at even " +
      "intervals over the whole clip, or at the seconds in `at`; a picture: the picture itself. Give `url` (an attachment " +
      "line's url, get_job's output_urls, a copied clip's url) or `id` (an attachment's id, a job id). Use it when asked " +
      "about a video's content, motion, outfit, framing, or to compare an output with its original. No sound. Free.",
    input_schema: {
      type: "object",
      properties: {
        url: { type: "string", description: "a file on our storage (https://storage.realstagram.ai/…)" },
        id: { type: "string", description: "an attachment's id (e.g. 075b) or a job id / its first characters" },
        index: { type: "integer", minimum: 0, description: "which output of the job (default 0)" },
        frames: { type: "integer", minimum: 1, maximum: FRAMES_PER_CALL, description: `how many stills (default ${FRAMES_DEFAULT})` },
        at: { type: "array", items: { type: "number", minimum: 0 }, maxItems: FRAMES_PER_CALL, description: "exact seconds to look at instead" },
      },
      additionalProperties: false,
    },
    parse: (v) => (v ?? {}) as Input,
    async run(args) {
      const started = Date.now();
      const { turn, onEvent } = o;
      const a = args as Record<string, unknown>;
      const refuse = (words: string): never => {
        onEvent({ name: "view_frames", status: "refused", summary: toolSummary("view_frames", a, words, true), ms: Date.now() - started });
        throw new ToolError(words);
      };
      turn.calls += 1;
      if (turn.calls > AGENT_MAX_TOOL_CALLS) return refuse(TOOL_LIMIT_WORDS);
      onEvent({ name: "view_frames", status: "start" });
      let url: string;
      try {
        if (typeof args.url === "string" && args.url.trim()) url = args.url.trim();
        else if (typeof args.id === "string" && args.id.trim()) url = await resolveFileId(o.admin, o.userId, args.id, o.attachmentIds, Number(args.index) || 0);
        else return refuse(SIGHT_WORDS.noTarget);
      } catch (e) {
        return refuse(e instanceof Error ? e.message : String(e));
      }
      if (!isUsersOwnFile(url, o.userId)) return refuse(SIGHT_WORDS.foreign);
      const short = typeof args.id === "string" && args.id.trim() ? args.id.trim().slice(0, 12) : mediaShortId(url);
      const path = url.split(/[?#]/)[0]!;
      const content: BetaToolResultContentBlockParam[] = [];
      if (IMAGE_EXT_RE.test(path)) {
        if ((turn.frames ?? 0) + 1 > FRAMES_PER_TURN) return refuse(SIGHT_WORDS.turnCap);
        const bytes = await fetchOwn(url, MAX_PICTURE_BYTES);
        if (!bytes) return refuse(SIGHT_WORDS.noPicture);
        const small = await sharp(bytes).rotate().resize({ width: FRAME_EDGE, height: FRAME_EDGE, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer().catch(() => null);
        if (!small) return refuse(SIGHT_WORDS.noPicture);
        turn.frames = (turn.frames ?? 0) + 1;
        content.push({ type: "text", text: `the picture ${short}` }, jpegBlock(small));
      } else if (VIDEO_EXT_RE.test(path)) {
        const left = FRAMES_PER_TURN - (turn.frames ?? 0);
        if (left <= 0) return refuse(SIGHT_WORDS.turnCap);
        const duration = await videoSeconds(url);
        if (!(duration > 0)) return refuse(SIGHT_WORDS.unreadable);
        const at = Array.isArray(args.at) ? (args.at as unknown[]).map(Number) : null;
        const times = frameTimes(duration, Math.min(Number(args.frames) || FRAMES_DEFAULT, left), at).slice(0, left);
        const stills: { t: number; b: Buffer }[] = [];
        for (let i = 0; i < times.length; i += 4) {
          const got = await Promise.all(times.slice(i, i + 4).map(async (t) => ({ t, b: await frameAt(url, t) })));
          for (const g of got) if (g.b) stills.push({ t: g.t, b: g.b });
        }
        if (!stills.length) return refuse(SIGHT_WORDS.noFrames);
        turn.frames = (turn.frames ?? 0) + stills.length;
        content.push({ type: "text", text: framesLine(stills.map((s) => s.t), duration) });
        for (const s of stills) content.push(jpegBlock(s.b));
      } else return refuse(SIGHT_WORDS.notMedia);
      onEvent({ name: "view_frames", status: "done", summary: toolSummary("view_frames", { ...a, id: short }, content, false), ms: Date.now() - started });
      return content;
    },
  };
}

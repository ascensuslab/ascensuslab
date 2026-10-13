// The tool line's one-line summary (Hairline A3, brief §3 `tool` event + §5 the working line, round 7 CHANGES §4
// "Tool-call line": the tool name, then "the result summary" — "fde5 · 28 items · settled"): ids and counts from the
// MCP answer, NEVER the full result. A refusal reads as its first sentence. PURE (agent-core-golden pins it).
import type { BetaToolResultContentBlockParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { KIND_LABEL } from "@/lib/reviews/logic";
import { reviewShortId } from "@/lib/reviews/types";
import { lookedLine, mediaShortId } from "@/lib/agent/attachments";

const MAX = 90;
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** a uuid → its 4-hex display id (the app's "fde5"); anything else as is, capped */
export const shortId = (v: string): string => (UUID_RE.test(v) ? v.replace(/-/g, "").slice(0, 4).toLowerCase() : v.slice(0, 24));

const textOf = (content: string | readonly BetaToolResultContentBlockParam[]): string =>
  typeof content === "string" ? content : content.map((b) => (b.type === "text" ? b.text : "")).join(" ");

const cap = (s: string): string => (s.length > MAX ? s.slice(0, MAX - 1).trimEnd() + "…" : s);

/** the first sentence of a refusal */
export function firstSentence(words: string): string {
  const t = words.replace(/\s+/g, " ").trim();
  const m = t.match(/^(.+?[.!?])(\s|$)/);
  return cap(m ? m[1]! : t);
}

const plural = (n: number, word: string) => `${n} ${n === 1 ? word.replace(/s$/, "") : word}`;

/** A generic object's line: an id first, then the arrays' counts, then a status — at most three parts. */
function objectLine(o: Obj): string {
  const parts: string[] = [];
  for (const k of ["review_id", "run_id", "job_id", "id", "carousel_id", "batch_id"]) {
    const v = o[k];
    if (typeof v === "string" && v) {
      parts.push(k === "review_id" ? reviewShortId(v) : shortId(v));
      break;
    }
  }
  for (const [k, v] of Object.entries(o)) {
    if (parts.length >= 3) break;
    if (Array.isArray(v) && !["next", "notes", "problems", "how_to_send_files", "tag_counts"].includes(k)) parts.push(plural(v.length, k.replace(/_/g, " ")));
  }
  if (parts.length < 3 && typeof o.status === "string") parts.push(o.status);
  if (parts.length < 3 && typeof o.estimate_usd === "number" && o.estimate_usd > 0) parts.push(`≈ $${o.estimate_usd.toFixed(2)}`);
  if (parts.length < 3 && isObj(o.estimate) && typeof o.estimate.usd === "number" && o.estimate.usd > 0) parts.push(`≈ $${o.estimate.usd.toFixed(2)}`);
  return parts.join(" · ");
}

export function toolSummary(
  tool: string,
  args: Obj,
  content: string | readonly BetaToolResultContentBlockParam[],
  isError: boolean,
): string {
  const text = textOf(content).trim();
  if (isError) return firstSentence(text || "Refused.");
  if (tool === "view_frames") {
    // the follow-up brief §5: "Looked at 4 frames of 075b" — never the stills themselves
    const short = typeof args.id === "string" && args.id ? args.id.slice(0, 12) : typeof args.url === "string" ? mediaShortId(args.url) : "the file";
    return lookedLine(text, short);
  }
  if (tool === "memory") {
    const path = typeof args.path === "string" ? args.path : typeof args.old_path === "string" ? `${args.old_path} → ${String(args.new_path ?? "")}` : "";
    return cap(`${String(args.command ?? "")} ${path}`.trim());
  }
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    return cap(text.split("\n")[0] ?? "");
  }
  if (!isObj(parsed)) return Array.isArray(parsed) ? plural(parsed.length, "items") : cap(String(parsed));
  if (tool === "present_review" && typeof parsed.review_id === "string") {
    const kind = typeof args.kind === "string" && args.kind in KIND_LABEL ? KIND_LABEL[args.kind as keyof typeof KIND_LABEL] : "Review";
    const n = typeof parsed.number === "number" ? ` ${parsed.number}` : "";
    return `${kind}${n} · ${reviewShortId(parsed.review_id)}`;
  }
  return cap(objectLine(parsed));
}

/** The review a present_review call made, for the `review` event: { id, kind, number } or null. */
export function reviewOf(tool: string, args: Obj, content: string | readonly BetaToolResultContentBlockParam[], isError: boolean) {
  if (tool !== "present_review" || isError) return null;
  try {
    const o = JSON.parse(textOf(content)) as Obj;
    if (typeof o.review_id !== "string") return null;
    return { id: o.review_id, kind: typeof args.kind === "string" ? args.kind : null, number: typeof o.number === "number" ? o.number : null };
  } catch {
    return null;
  }
}

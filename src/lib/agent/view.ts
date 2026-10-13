// What the thread draws from the stored messages (Hairline A3, brief §5): the stored rows are the API's full content
// blocks (src/lib/agent/store.ts); the Agent tab gets them as TURNS — the owner's text (never the app's <turn-context>),
// then the agent's parts in order (its text, one tool line per call with the one-line summary, a refusal flagged), and
// the turn's cost (shown only when > $0). The live stream builds the same shape from its events (src/lib/agent/client.ts),
// so a reload draws exactly what streamed. PURE + client-safe (no SDK runtime import): the golden pins it.
import { CONTEXT_OPEN } from "@/lib/agent/context";
import { toolSummary } from "@/lib/agent/summary";
import { isAttachmentLine, type Attachment } from "@/lib/agent/attachments";

/** The words for a stream that closed before `done` (brief §5). */
export const STOPPED_WORDS = "The agent stopped — send again.";
/** The line a compaction leaves in the thread (Daniel 2026-10-13: "a way to compact"; D16 style — mute, no spinner). */
export const compactedLine = (n: number): string => `Compacted · ${n} message${n === 1 ? "" : "s"} folded`;

/** How many messages a compaction folds: those (with content) since the last compaction block. Pure. */
export function foldedCount(messages: readonly { content: unknown }[]): number {
  let n = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const c = messages[i]!.content;
    if (Array.isArray(c) && c.some((b) => b && typeof b === "object" && (b as { type?: unknown }).type === "compaction")) break;
    if (typeof c === "string" ? c.length > 0 : Array.isArray(c) && c.length > 0) n++;
  }
  return n;
}

export type ToolPart = { type: "tool"; name: string; status: "start" | "done" | "refused"; summary: string; ms?: number };
export type AgentPart = { type: "text"; text: string } | ToolPart | { type: "note"; text: string; tone: "mute" | "red" };
export type TurnView = {
  turnId: string;
  at: string;
  /** the owner's message (null for a turn whose user row is missing) */
  user: { text: string; at: string; attachments?: Attachment[] } | null;
  parts: AgentPart[];
  costUsd: number;
  /** the agent's last answer time */
  doneAt: string | null;
  /** a "Compact now" turn (no owner's message is shown) */
  compact?: boolean;
};

/** A stored row as the messages route reads it. */
export type MessageRow = {
  id: string;
  seq: number;
  turn_id: string | null;
  role: "user" | "assistant";
  content: unknown[];
  cost_usd: number | string | null;
  created_at: string;
  /** usage.stopped — the marker row a stopped turn leaves (no blocks) */
  stopped?: boolean | null;
  /** usage.attachments — the files of the owner's message (the thread's thumbs) */
  attachments?: Attachment[] | null;
  /** usage.compact — a "Compact now" turn's own line (never shown); usage.folded — what a compaction folded */
  compact?: boolean | null;
  folded?: number | null;
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** Rows (in seq order) → turns. A tool line's status comes from its tool_result (is_error → refused), its summary from
 *  the same summariser the live stream uses. */
export function threadView(rows: readonly MessageRow[]): TurnView[] {
  const out: TurnView[] = [];
  const byTurn = new Map<string, TurnView>();
  const toolUses = new Map<string, { name: string; input: Obj; part: ToolPart }>();
  for (const r of rows) {
    const key = r.turn_id ?? r.id;
    let t = byTurn.get(key);
    if (!t) {
      t = { turnId: key, at: r.created_at, user: null, parts: [], costUsd: 0, doneAt: null };
      byTurn.set(key, t);
      out.push(t);
    }
    t.costUsd += Number(r.cost_usd) || 0;
    if (r.stopped === true) t.parts.push({ type: "note", text: STOPPED_WORDS, tone: "mute" });
    if (r.compact === true) t.compact = true;
    for (const b of r.content) {
      if (!isObj(b)) continue;
      if (r.role === "assistant" && b.type === "compaction") {
        t.parts.push({ type: "note", text: compactedLine(Number(r.folded) || 0), tone: "mute" });
        continue;
      }
      if (r.role === "user" && r.compact === true) continue;
      if (r.role === "user") {
        if (b.type === "text" && typeof b.text === "string" && !b.text.startsWith(CONTEXT_OPEN) && !isAttachmentLine(b.text)) {
          if (!t.user) t.user = { text: b.text, at: r.created_at, ...(Array.isArray(r.attachments) && r.attachments.length ? { attachments: r.attachments } : {}) };
        } else if (b.type === "tool_result" && typeof b.tool_use_id === "string") {
          const u = toolUses.get(b.tool_use_id);
          if (!u) continue;
          const err = b.is_error === true;
          const content = typeof b.content === "string" ? b.content : Array.isArray(b.content) ? (b.content as never[]) : "";
          u.part.status = err ? "refused" : "done";
          u.part.summary = toolSummary(u.name, u.input, content, err);
        }
      } else {
        t.doneAt = r.created_at;
        if (b.type === "text" && typeof b.text === "string" && b.text.trim()) t.parts.push({ type: "text", text: b.text });
        else if (b.type === "tool_use" && typeof b.id === "string" && typeof b.name === "string") {
          const part: ToolPart = { type: "tool", name: b.name, status: "start", summary: "" };
          toolUses.set(b.id, { name: b.name, input: isObj(b.input) ? b.input : {}, part });
          t.parts.push(part);
        }
      }
    }
  }
  for (const t of out) t.costUsd = Math.round(t.costUsd * 1e8) / 1e8;
  return out;
}


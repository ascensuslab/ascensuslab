// A user turn's content (Hairline A3, brief §3 + §4): the owner's text, then ONE <turn-context> block the app adds — the
// time (so "yesterday" means something), the memory's index (brief §4: "the memory's index injected … each turn"), and
// the search hand-off when the message came from ⌘K's "Ask the agent about this". It rides IN the user message (not in
// `system`) so the request stays append-only: the tools + system prefix is cached for good and every earlier turn
// replays byte for byte (src/lib/agent/system.ts header). The UI shows only the owner's text (isContextBlock). PURE.
import type { BetaContentBlockParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";

export const CONTEXT_OPEN = "<turn-context>";
export const MESSAGE_MAX = 8_000;

const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "2026-10-13 14:02 UTC (Tuesday)" */
export function nowLine(now: Date): string {
  const iso = now.toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC (${WEEKDAY[now.getUTCDay()]})`;
}

export function turnContext(o: { now: Date; memoryIndex: string; ask?: string | null }): string {
  const lines = [CONTEXT_OPEN, `Now: ${nowLine(o.now)}`];
  if (o.ask) lines.push(`The owner opened this from search about: ${o.ask.slice(0, 300)}`);
  lines.push(o.memoryIndex, "</turn-context>");
  return lines.join("\n");
}

/** The user message's blocks: the attachments' blocks first (pictures before text — the vision guidance), then the
 *  owner's text, then the context. */
export function userContent(
  text: string,
  ctx: { now: Date; memoryIndex: string; ask?: string | null },
  attachments: readonly BetaContentBlockParam[] = [],
): BetaContentBlockParam[] {
  return [...attachments, { type: "text", text }, { type: "text", text: turnContext(ctx) }];
}

/** Whether a stored text block is the app's context (never shown in the thread). */
export const isContextBlock = (text: string): boolean => text.startsWith(CONTEXT_OPEN);

/** The owner's text checked: trimmed, 1–8000 characters. */
export function readMessage(v: unknown): string {
  if (typeof v !== "string") throw new AgentInputError("The message must be text.");
  const t = v.replace(/\r\n/g, "\n").trim();
  if (!t) throw new AgentInputError("The message is empty.");
  if (t.length > MESSAGE_MAX) throw new AgentInputError(`The message is over ${MESSAGE_MAX} characters.`);
  return t;
}

export class AgentInputError extends Error {
  constructor(message: string, readonly status: 400 | 404 | 409 | 429 = 400) {
    super(message);
    this.name = "AgentInputError";
  }
}

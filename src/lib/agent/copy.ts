// Every string the live composer and the agent's turns show (Hairline A3, brief §5; round 7 CHANGES §4 "Composer" copy
// where it is drawn; the brief's words where it is not). Client-safe.
import { AGENT_MODEL_NAME } from "@/lib/agent/model";

export const AGENT_COPY = {
  /** CHANGES §4 "Composer field" placeholder (verbatim) */
  placeholder: "Message the agent… paste an id to talk about it",
  stop: "Stop",
  stopTitle: "Stop the agent",
  /** D16: one line while the agent works, naming the tool it is calling; no spinner */
  working: "Working",
  you: "You",
  /** the model's name under its turns' working line (model disclosure) */
  model: AGENT_MODEL_NAME,
  newThread: "New thread",
  older: "Earlier messages",
  // the conversation menu (Daniel 2026-10-13: "there should be a way to compact or start a new conversation too")
  newConversation: "New conversation",
  conversations: "Conversations",
  compactNow: "Compact now",
  current: "current",
  untitled: "Untitled",
  menu: "Conversation menu",
  closeMenu: "Close the menu",
  /** the empty tab now that the chat is live (A1's copy said "ask in your chat") */
  emptySub: "Ask below, or connect Claude and ask in your chat. What the agent wants you to look at lands here as a review.",
} as const;

/** "0.3 s" — a tool line's duration (CHANGES §4: the duration, faint, tabular) */
export const fmtMs = (ms: number | undefined): string => (ms && ms > 0 ? `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s` : "");

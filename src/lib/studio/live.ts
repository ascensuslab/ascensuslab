// The Studio as Claude sees it (MC1, 2026-12-02 — the owner: "claude must be able to see the inputs on the left … and
// make the prompt for us", "an indicator next to the Image Studio name"). Pure: the shapes and the rules both sides share.
//   The page (StudioPlay, play/live/useLive.ts) PUTs what it has open — LiveState — to /api/studio/live a moment after
//   it changes and when the tab comes to the front; the MCP's get_studio (src/lib/mcp/studio.ts) reads the newest one.
//   Claude's write_prompt leaves a LiveWrite; the open Studio polls for it, puts it in the prompt box, and takes it away.
//   The badge: Claude is "connected" while one of the person's connector tokens was used in the last CONNECTED_MS.
// Only a plain model is Claude's to write for: Character swap (picture or reel), the Carousel and the tools have their
// own steps — the page sends `custom` with their name instead of a model.

import type { StudioKind } from "@/lib/studio/play";

/** the page's state row and Claude's write row (workflow_presets, no migration — as the Studio's sessions) */
export const LIVE_SLUG = "studio:live";
export const WRITE_SLUG = "studio:live-write";
/** the page sends its state this long after the last change */
export const LIVE_PUSH_MS = 800;
/** the open Studio looks for Claude's prompt this often (while the tab is in front) */
export const LIVE_POLL_MS = 3_000;
/** …and reads the badge this often */
export const BADGE_POLL_MS = 30_000;
/** Claude counts as connected while a token was used this recently (the route stamps last_used_at at most once a minute) */
export const CONNECTED_MS = 15 * 60_000;
/** a prompt Claude wrote is put in the box only this long after; older ones are dropped */
export const WRITE_TTL_MS = 30 * 60_000;
export const LIVE_LIMITS = { pics: 20, prompt: 20_000, label: 200, url: 1_000, settings: 40 } as const;

export type LivePic = {
  /** the tag the prompt uses: "img1", "img2", "vid1" (lib/studio/tags.ts tagsOf) */
  tag: string;
  url: string;
  kind: "image" | "video";
  /** what the tile says: her slot's name, a Trending post, a file name */
  label: string;
  /** where it came from: "Her photos", "Trending", "Saved"… */
  from: string;
};
export type LiveValue = string | number | boolean;

export type LiveState = {
  studio: StudioKind;
  /** a plain model's catalog id and name — null when a custom engine is open */
  model: { id: string; name: string } | null;
  /** the custom engine's name (Character swap, Carousel, a tool) — Claude does not write for it */
  custom: string | null;
  /** the model's settings as Generate sends them (shape, resolution, length…) */
  settings: Record<string, LiveValue>;
  characterId: string | null;
  /** the ticked inputs, in order, with their tags */
  pics: LivePic[];
  /** inputs in the bar but left out (unticked) */
  leftOut: number;
  prompt: string;
  template: string | null;
  tries: number;
  /** AG1 (2026-12-16): the Studio session open on the page (lib/studio/session.ts) — the connector's run lands its tries
   *  there, as a Generate pressed on the page would; absent / null = none known (the try joins the first session) */
  session?: string | null;
  /** when the page sent it (ms) */
  at: number;
};

export type LiveWrite = { id: string; studio: StudioKind; prompt: string; at: number };
export type ClaudeLink = { connected: boolean; hasToken: boolean; lastUsedAt: string | null };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "");
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** the page's body → a LiveState (the server stamps `at`), or the words why not. Pure. */
export function readLiveState(v: unknown, now: number): { ok: true; state: LiveState } | { ok: false; error: string } {
  if (!isObj(v)) return { ok: false, error: "Send the Studio's state as an object." };
  const studio = v.studio === "video" ? "video" : v.studio === "image" ? "image" : null;
  if (!studio) return { ok: false, error: 'studio: "image" or "video".' };
  const m = isObj(v.model) && typeof v.model.id === "string" && v.model.id ? { id: str(v.model.id, 200), name: str(v.model.name, 200) || str(v.model.id, 200) } : null;
  const custom = m ? null : str(v.custom, 100) || null;
  if (!m && !custom) return { ok: false, error: "model or custom: the engine that is open." };
  const settings: Record<string, LiveValue> = {};
  if (isObj(v.settings)) {
    for (const [k, x] of Object.entries(v.settings).slice(0, LIVE_LIMITS.settings)) {
      if (typeof x === "string") settings[k.slice(0, 60)] = x.slice(0, 200);
      else if (typeof x === "number" && Number.isFinite(x)) settings[k.slice(0, 60)] = x;
      else if (typeof x === "boolean") settings[k.slice(0, 60)] = x;
    }
  }
  const pics: LivePic[] = [];
  for (const p of Array.isArray(v.pics) ? v.pics.slice(0, LIVE_LIMITS.pics) : []) {
    if (!isObj(p) || typeof p.url !== "string" || !/^https:\/\//.test(p.url) || typeof p.tag !== "string" || !/^(img|vid)\d{1,2}$/.test(p.tag)) continue;
    pics.push({ tag: p.tag, url: p.url.slice(0, LIVE_LIMITS.url), kind: p.kind === "video" ? "video" : "image", label: str(p.label, LIVE_LIMITS.label), from: str(p.from, LIVE_LIMITS.label) });
  }
  const tries = typeof v.tries === "number" && Number.isInteger(v.tries) && v.tries > 0 && v.tries < 100 ? v.tries : 1;
  const leftOut = typeof v.leftOut === "number" && Number.isInteger(v.leftOut) && v.leftOut >= 0 ? Math.min(v.leftOut, 100) : 0;
  const characterId = typeof v.characterId === "string" && /^[0-9a-f-]{36}$/i.test(v.characterId) ? v.characterId.toLowerCase() : null;
  const session = typeof v.session === "string" && UUID_RE.test(v.session) ? v.session.toLowerCase() : null;
  return {
    ok: true,
    state: { studio, model: m, custom, settings, characterId, pics, leftOut, prompt: str(v.prompt, LIVE_LIMITS.prompt), template: str(v.template, 200) || null, tries, ...(session ? { session } : {}), at: now },
  };
}

/** Claude's write → a LiveWrite, or null when it is not one. Pure. */
export function readLiveWrite(v: unknown): LiveWrite | null {
  if (!isObj(v) || typeof v.id !== "string" || typeof v.prompt !== "string" || typeof v.at !== "number") return null;
  const studio = v.studio === "video" ? "video" : v.studio === "image" ? "image" : null;
  return studio ? { id: v.id, studio, prompt: v.prompt, at: v.at } : null;
}

/** whether the open page should put Claude's prompt in its box now. Pure. */
export const writeIsFresh = (w: LiveWrite, now: number): boolean => now - w.at < WRITE_TTL_MS;

/** whether the person's tokens say Claude is connected: one was used in the last CONNECTED_MS. Pure. */
export function claudeLinkOf(lastUsed: readonly (string | null)[], now: number): ClaudeLink {
  const times = lastUsed.map((t) => (t ? Date.parse(t) : NaN)).filter((t) => Number.isFinite(t));
  const last = times.length ? Math.max(...times) : null;
  return { connected: last !== null && now - last < CONNECTED_MS, hasToken: lastUsed.length > 0, lastUsedAt: last === null ? null : new Date(last).toISOString() };
}

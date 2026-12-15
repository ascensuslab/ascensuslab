// Settings › Activity's words (docs/SETTINGS.md "Activity"; the log: src/lib/accountEvents.ts). PURE, client-safe: the
// answer's shape (GET /api/account/events) and the one map from a STORED action — the app's "<METHOD> <path>" (ids as
// :id) or the MCP's tool name — to a short phrase. One quiet line per event:
//   "daniel · 5 Nov 14:02 · Added a picture to the Library"            (the person · the viewer's day and time · the words)
//   "adam · 5 Nov 14:05 · Generated a video · connector"               (a connector's tool call)
//   "daniel · 5 Nov 14:07 · Deleted a character · failed"              (status ≥ 400 — the MCP's; the app's are attempts)
// An action without words is shown as stored, in mono — never hidden. No target ids drawn, no counts, no explainers.

export type ActivityEvent = {
  id: number;
  at: string;
  /** the person (null = none recorded); name null = an id the account's people do not name → "someone" */
  actor: { id: string; name: string | null } | null;
  source: "app" | "mcp" | "worker";
  action: string;
  targetIds: string[];
  /** the outcome: the MCP's 200 / 400 / 500; null for the app (the gate notes the attempt, before the handler) */
  status: number | null;
};
export type ActivityAnswer = { events: ActivityEvent[] };

export const ACTIVITY_ANCHOR = "activity";
export const ACTIVITY_PAGE = 50;

export const ACTIVITY_COPY = {
  title: "Activity",
  empty: "Nothing yet.",
  more: "Load more",
  loading: "Loading…",
  someone: "someone",
  connector: "connector",
  failed: "failed",
} as const;

/** the app's routes (routeActionOf's form) → the words */
export const APP_WORDS: Readonly<Record<string, string>> = {
  "POST /api/wardrobe": "Added a picture to the Library",
  "PATCH /api/wardrobe": "Changed a picture in the Library",
  "DELETE /api/wardrobe": "Removed from the Library",
  "POST /api/wardrobe/links": "Changed a character's folder",
  "POST /api/wardrobe/from-outputs": "Saved a Studio outfit to the Library", // SV5 (2026-12-06)
  "POST /api/wardrobe/clean-batch": "Cleaned outfits from the Library", // RD2a (2026-12-07)
  "POST /api/characters": "Made a character",
  "PATCH /api/characters": "Changed a character",
  "DELETE /api/characters": "Deleted a character",
  "POST /api/characters/assets": "Added a picture to a character",
  "POST /api/characters/ct-photos": "Added photos from the Content Tracker to a character", // CA2 (2026-12-14)
  "PATCH /api/characters/assets": "Changed a character's picture",
  "DELETE /api/characters/assets": "Removed a character's picture",
  "POST /api/studio/prepare": "Prepared a run",
  "POST /api/studio/clip": "Copied a reel into the Studio",
  "POST /api/studio/voice-sample": "Copied her voice into the Studio",
  "POST /api/studio/swap": "Started a Character swap", // CSW1 (2026-12-01)
  "POST /api/studio/swap/video": "Started a Character swap of a reel", // CSW4 (2026-12-01)
  "POST /api/workflows/:id/run": "Started a run",
  "POST /api/workflows/run-definition": "Started a run",
  "POST /api/workflows/runs/:id/continue": "Continued a run",
  "DELETE /api/workflows/runs/:id": "Stopped a run",
  "POST /api/workflows/presets": "Saved a preset",
  "DELETE /api/workflows/presets/:id": "Deleted a preset",
  "POST /api/models/run": "Ran a model",
  "PUT /api/models/favourites": "Starred a model",
  "DELETE /api/models/favourites": "Unstarred a model",
  "POST /api/saved/items": "Saved",
  "PATCH /api/saved/items": "Moved a save",
  "DELETE /api/saved/items": "Unsaved",
  "POST /api/edits": "Saved an edit as a new output",
  "POST /api/saved/folders": "Made a Saved folder",
  "PATCH /api/saved/folders": "Renamed a Saved folder",
  "DELETE /api/saved/folders": "Deleted a Saved folder",
  "POST /api/saved/trash": "Moved to Trash",
  "POST /api/saved/trash/restore": "Restored from Trash",
  "POST /api/trash/restore": "Restored from Trash",
  "POST /api/trash/purge": "Deleted from Trash for good",
  "POST /api/studio/templates": "Saved a template",
  "DELETE /api/studio/templates": "Deleted a template",
  "POST /api/blueprints/frame": "Took a frame",
  "POST /api/ct-export": "Sent to the Content Tracker", // CT1 (2026-12-05)
  "POST /api/ct-export/status": "Checked the Content Tracker", // CT7: no longer logged (NOT_LOGGED); kept for the rows written before
  "POST /api/ct-export/model": "Picked a Content Tracker model",
  "POST /api/trending/mark": "Marked done",
  "POST /api/trending/copy": "Copied a reel",
  "POST /api/trending/copy-run": "Started a copy", // CR2 (2026-12-13): the route is gone; kept for the rows written before
  "POST /api/trending/hub": "Changed Trend Hub",
  "POST /api/video/trim": "Trimmed a clip",
  "POST /api/video/clear-failed": "Cleared failed runs",
  "POST /api/history/note": "Wrote a note",
  "POST /api/history/sent": "Marked sent",
  "POST /api/export/zip": "Downloaded a zip",
  "POST /api/account/keys": "Added a key",
  "PATCH /api/account/keys": "Changed a key",
  "DELETE /api/account/keys": "Removed a key",
  "POST /api/account/members": "Added a member", // EM4's add-by-email — gone with SR2 (2026-12-15); kept for the rows written before
  "PATCH /api/account/members": "Changed a member's cap",
  "DELETE /api/account/members": "Removed a member",
  // SR2 (2026-12-15): Settings › Team — the role, Add back, the reset, the invites; the join itself (the public accept
  // route writes its own row: the gate never sees it)
  "PATCH /api/account/members/role": "Changed a member's role",
  "POST /api/account/members/restore": "Added a member back",
  "POST /api/account/members/reset": "Sent a member a password reset",
  "POST /api/account/invites": "Invited someone to the team",
  "PATCH /api/account/invites": "Changed an invite",
  "DELETE /api/account/invites": "Cancelled an invite",
  "POST /api/account/invites/resend": "Resent an invite",
  "POST /api/account/invites/link": "Made a new invite link",
  "POST /api/invites/accept": "Joined the team",
  "POST /api/account/api-tokens": "Made a Claude connector",
  "PATCH /api/account/api-tokens": "Changed a Claude connector",
  "DELETE /api/account/api-tokens": "Removed a Claude connector",
  "PATCH /api/account/profile": "Changed their username",
  "POST /api/account/switch": "Switched account",
  "POST /api/agency/oauth/disconnect": "Disconnected Trend Hub",
  "POST /api/credits/checkout": "Started a top-up",
  // SR2 (2026-12-15): the write routes that had no words yet (the team golden's X check: every gated write route has words)
  "POST /api/agency/raw-outfits": "Added a raw outfit from the agency",
  "POST /api/characters/sheet-builds": "Hid or showed a generation on a character's page",
  "POST /api/models/updates": "Started the new-models sync",
  "POST /api/saved/outputs": "Opened Save in the Studio",
  "POST /api/studio/carousel-templates": "Saved a carousel template",
  "PATCH /api/studio/carousel-templates": "Changed a carousel template",
  "DELETE /api/studio/carousel-templates": "Deleted a carousel template",
  "POST /api/studio/cutout": "Started a Cut-out",
  "POST /api/studio/describe": "Started a Describe & generate",
  "POST /api/studio/describe/meta-hidden": "Changed the Describe & generate menu",
  "POST /api/studio/happywan": "Started a HappyWan swap",
  "POST /api/studio/helper-templates": "Saved a helper template",
  "DELETE /api/studio/helper-templates": "Deleted a helper template",
  "POST /api/studio/krea2": "Started a Krea 2 run",
  "POST /api/studio/qwen21": "Started a Qwen 2.1 swap",
  "POST /api/studio/seedance-creative": "Wrote a Seedance prompt",
  "POST /api/studio/seedance-creative/video": "Started a Seedance creative video",
  "POST /api/studio/sessions": "Made a Studio session",
  "PATCH /api/studio/sessions": "Changed a Studio session",
  "DELETE /api/studio/sessions": "Deleted a Studio session",
  "PATCH /api/studio/templates": "Changed a template",
  "POST /api/studio/voice": "Started a Voice run",
  "POST /api/voice/say": "Made a voice line",
  "POST /api/wardrobe/assign": "Assigned outfits in the Library",
  "POST /api/wardrobe/assign/undo": "Undid an assign in the Library",
  "POST /api/wardrobe/raw-sort": "Started a Raw sort in the Library",
  "POST /api/wardrobe/tag": "Wrote search tags in the Library",
};

/** the MCP's tools (the ones it logs — every tool not read-only) → the words; the line adds " · connector" */
export const MCP_WORDS: Readonly<Record<string, string>> = {
  generate_video: "Generated a video",
  generate_image: "Generated a picture",
  upscale_video: "Upscaled a video",
  write_video_prompt: "Wrote a video prompt",
  trim_clip: "Trimmed a clip",
  copy_trending_media: "Copied a reel",
  mark_trending: "Marked a reel",
  mark_done: "Marked done",
  unmark_done: "Unmarked done",
  save_to_wardrobe: "Added a picture to the Library",
  wardrobe_update: "Changed a picture in the Library",
  wardrobe_rename_folder: "Renamed a Library folder",
  wardrobe_move: "Moved pictures in the Library",
  wardrobe_delete: "Removed from the Library",
  wardrobe_label: "Labelled a picture",
  wardrobe_label_many: "Labelled pictures",
  character_create: "Made a character",
  character_update: "Changed a character",
  character_delete: "Deleted a character",
  character_asset_add: "Added a picture to a character",
  character_asset_update: "Changed a character's picture",
  character_asset_delete: "Removed a character's picture",
  add_key: "Added a key",
  rename_key: "Renamed a key",
  activate_key: "Switched the key",
  remove_key: "Removed a key",
  generate_carousel: "Made a carousel",
  carousel_again: "Made a carousel again",
  retry_carousel_slide: "Retried a slide",
  create_carousel_batch: "Made a carousel batch",
  run_carousel_batch: "Ran a carousel batch",
  cancel_carousel_batch: "Stopped a carousel batch",
  run_model: "Ran a model",
  mark_sent: "Marked sent",
  set_job_note: "Wrote a note",
  run_workflow: "Started a run",
  run_preset: "Started a run",
  run_recipe: "Started a run",
  cancel_run: "Stopped a run",
  continue_run: "Continued a run",
  save_preset: "Saved a preset",
  export_zip: "Made a zip",
  save_items: "Saved",
  unsave_items: "Unsaved",
  move_saved: "Moved a save",
  create_saved_folder: "Made a Saved folder",
  rename_saved_folder: "Renamed a Saved folder",
  delete_saved_folder: "Deleted a Saved folder",
  feed_trash: "Moved to Trash",
  feed_restore: "Restored from Trash",
};

/** the stored action in words; null = none (the line shows the action as stored, in mono) */
export function activityWordsOf(source: ActivityEvent["source"], action: string): string | null {
  return (source === "mcp" ? MCP_WORDS[action] : APP_WORDS[action]) ?? null;
}

/** "5 Nov 14:02" — the viewer's own calendar and clock (24 h); "" when the time is not one */
export function activityWhen(iso: string, locale = "en-GB"): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const d = new Date(t);
  return `${d.toLocaleDateString(locale, { day: "numeric", month: "short" })} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** One event's line, in parts (the box draws them): the person ("someone" when unnamed), the time, the words (null → the
 *  stored action in mono), " · connector" for a tool call, " · failed" (mute) when the outcome is a failure (status ≥ 400). */
export type ActivityLine = { key: number; who: string; when: string; words: string | null; action: string; connector: boolean; failed: boolean };
export function activityLineOf(e: ActivityEvent): ActivityLine {
  return {
    key: e.id,
    who: e.actor?.name || ACTIVITY_COPY.someone,
    when: activityWhen(e.at),
    words: activityWordsOf(e.source, e.action),
    action: e.action,
    connector: e.source === "mcp",
    failed: typeof e.status === "number" && e.status >= 400,
  };
}

/** the line as one string (the golden's and a title's): "daniel · 5 Nov 14:02 · Added a picture to the Library · failed" */
export function activityText(l: ActivityLine): string {
  return [l.who, l.when, l.words ?? l.action, l.connector ? ACTIVITY_COPY.connector : "", l.failed ? ACTIVITY_COPY.failed : ""].filter(Boolean).join(" · ");
}

/** the next page's `before` (the last id shown), or null when the last page was not full (no Load more) */
export function nextBefore(events: readonly ActivityEvent[], lastPageSize: number, limit = ACTIVITY_PAGE): number | null {
  return lastPageSize >= limit && events.length ? events[events.length - 1].id : null;
}

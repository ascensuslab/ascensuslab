// Trend Hub both ways (docs/TRENDING.md). PURE and client-safe: the allow-list of the calls this app makes to Trend Hub
// AS THE PERSON (POST /api/trending/hub checks every body with it), and the words both sides share.
// A call = { path, method, body }. Taken only when:
//   - path is one of the four contract routes (HUB_ACTIONS' keys);
//   - method is POST — or PUT, on /api/trends only, which is "add by link(s)": { links, team?, note? } (no `action`);
//   - a POST's body.action is one of the actions FOR THAT PATH (the wrong path for an action = refused);
//   - body.list is never "track" (Others To Track is never written from this app — the contract);
//   - the body (as JSON) is ≤ HUB_BODY_MAX bytes; `ids` an array of ≤ HUB_IDS_MAX strings; `id`, `typeId`, `model`,
//     `market` strings of 1–200 characters.
// An unknown FIELD is not refused (the CRM validates its own bodies). The body goes to the CRM as sent. A refusal = 400
// with HUB_CALL_REFUSED's words — `why` is for the log, never shown as the error.

/** The contract's actions, path by path (POST bodies' `action`). 2026-12-20 (the CRM's update, contract §8): no "done" /
 *  "undone" / "doneModel" (Done is gone from Trend Hub and from here) and no "detectModels" (Trend Hub no longer re-reads
 *  captions). "setOrder" is the ONE account-type order every market shares (`team` names the market the person is in). */
export const HUB_ACTIONS = {
  "/api/trends": [
    "tag", "assign", "delete", "createTag", "renameTag", "recolorTag", "deleteTag",
  ],
  "/api/trends/profiles": ["add", "delete", "note", "assignModels", "watch", "retry", "scrapeHighlight"],
  "/api/trends/account-types": [
    "createType", "renameType", "addAccount", "removeMember", "assign", "setModels", "setOrder",
    "createPersonal", "deletePersonal", "follow", "setNote",
  ],
  "/api/trends/model-briefs": ["brief", "star", "typeNote", "example", "type", "addOther", "editOther"],
} as const satisfies Record<string, readonly string[]>;

export type HubPath = keyof typeof HUB_ACTIONS;
export const HUB_PATHS = Object.keys(HUB_ACTIONS) as HubPath[];
export type HubMethod = "POST" | "PUT";
export type HubCall = { path: HubPath; method: HubMethod; body: Record<string, unknown> };

/** the largest body sent (bytes of its JSON) */
export const HUB_BODY_MAX = 16 * 1024;
/** the most `ids` one call may carry */
export const HUB_IDS_MAX = 200;
const ID_MAX = 200;
const ID_FIELDS = ["id", "typeId", "model", "market"] as const;

/** the route's 400 */
export const HUB_CALL_REFUSED = "Not a Trend Hub call this app makes.";

/** The person has no live connection (none yet, or revoked / expired): 428 { error, code } — the UI turns "Settings"
*  into the link to /settings#hub. */
export const HUB_NO_CONNECTION = {
  code: "no_hub_connection",
  error: "Connect your CRM account on Settings to edit Trend Hub.",
  /** the link the words' "Settings" points at (the box on Settings carries the id "hub") */
  href: "/settings#hub",
} as const;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const bytes = (s: string): number => new TextEncoder().encode(s).length;

/** One body → the call to send, or the refusal (`why` names the rule — the log's words, not the answer's). */
export function checkHubCall(input: unknown): { ok: true; call: HubCall } | { ok: false; error: string; why: string } {
  const no = (why: string) => ({ ok: false as const, error: HUB_CALL_REFUSED, why });
  if (!isObj(input)) return no("the request is not an object");
  const path = input.path;
  if (typeof path !== "string" || !Object.prototype.hasOwnProperty.call(HUB_ACTIONS, path)) return no("not a Trend Hub path");
  const hubPath = path as HubPath;
  const method = input.method === undefined ? "POST" : typeof input.method === "string" ? input.method.toUpperCase() : "";
  if (method !== "POST" && method !== "PUT") return no("the method is POST (or PUT to add by link)");
  const body = input.body;
  if (!isObj(body)) return no("the body is not an object");
  let json: string;
  try {
    json = JSON.stringify(body);
  } catch {
    return no("the body is not JSON");
  }
  if (bytes(json) > HUB_BODY_MAX) return no(`the body is over ${HUB_BODY_MAX / 1024} KB`);
  if (body.list === "track") return no('list "track" is never sent from this app');
  if (method === "PUT") {
    if (hubPath !== "/api/trends") return no("PUT is only /api/trends (add by link)");
    if (body.action !== undefined) return no("a PUT carries links, not an action");
    const links = body.links;
    const okLinks =
      (typeof links === "string" && links.trim().length > 0) ||
      (Array.isArray(links) && links.length > 0 && links.length <= HUB_IDS_MAX && links.every((l) => typeof l === "string" && l.trim().length > 0));
    if (!okLinks) return no("links is a link or a list of links");
  } else {
    const action = body.action;
    if (typeof action !== "string") return no("a POST names its action");
    if (!(HUB_ACTIONS[hubPath] as readonly string[]).includes(action)) return no(`"${action.slice(0, 40)}" is not an action of ${hubPath}`);
  }
  if (body.ids !== undefined) {
    if (!Array.isArray(body.ids) || body.ids.length > HUB_IDS_MAX || !body.ids.every((x) => typeof x === "string" && x.length >= 1 && x.length <= ID_MAX)) {
      return no(`ids is a list of ≤ ${HUB_IDS_MAX} ids`);
    }
  }
  for (const k of ID_FIELDS) {
    const v = body[k];
    if (v !== undefined && !(typeof v === "string" && v.length >= 1 && v.length <= ID_MAX)) return no(`${k} is a string of 1–${ID_MAX} characters`);
  }
  return { ok: true, call: { path: hubPath, method, body } };
}

/** the call's action as the audit line names it (a PUT = "add") */
export const hubActionOf = (call: Pick<HubCall, "method" | "body">): string =>
  call.method === "PUT" ? "add" : typeof call.body.action === "string" ? call.body.action : "?";

/** The calls that delete on Trend Hub — Adam's feed, not our database, so the Trash cannot keep them (docs/TRASH.md). Only an
 *  OWNER may send them (POST /api/trending/hub answers a manager 403 HUB_DELETE_OWNER_ONLY). The app has no button for them. */
const HUB_DELETES: Readonly<Record<string, readonly string[]>> = {
  "/api/trends": ["delete", "deleteTag"],
  "/api/trends/profiles": ["delete"],
  "/api/trends/account-types": ["deletePersonal", "removeMember"],
};
export const isHubDelete = (call: Pick<HubCall, "path" | "method" | "body">): boolean => (HUB_DELETES[call.path] ?? []).includes(hubActionOf(call));
export const HUB_DELETE_OWNER_ONLY = "Only an owner can delete on the Trend Hub — it cannot be restored from the Trash.";

/** A route's answer (an Error carrying `status` + `code`, or a parsed { error, code } body) is the 428 "no connection". */
export function isHubNoConnection(v: unknown): boolean {
  if (!v || typeof v !== "object") return false;
  const o = v as { status?: unknown; code?: unknown };
  return o.code === HUB_NO_CONNECTION.code && (o.status === undefined || o.status === 428);
}

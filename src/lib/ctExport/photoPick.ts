// CA2 (2026-12-14) — "From Content Tracker": the Content Tracker opened in its own window, where the person picks photos
// from their own view (favorites, tags, filters); it sends the picked ones back by postMessage. Client side; the photos are
// then added by photosClient.ts. The contract, which the Content Tracker follows too:
//   Lab → CT   the address: ?labPick=<nonce>&from=<our origin>&for=<her name>&names=<JSON: the CT models she may be>
//   CT → Lab   { type: "ascensus-ct-pick", v: 1, nonce, photos: [{ id, name, thumb }] } — 1 to 100
//   Lab → CT   { type: "ascensus-ct-pick-ok", v: 1, nonce } = received, it closes itself. Not answered, it keeps the
//              selection and says so. The same nonce again: only the photos not taken yet under it are added, then answered.

export const CT_ORIGIN = "https://app.ascensusagency.com";
const WINDOW_NAME = "ascensus-ct-pick";
const PICK_TYPE = "ascensus-ct-pick";
export const CT_PICK_MAX = 100;
const ID_MAX = 200;
const NAME_MAX = 200;

/** a picked photo; `thumb` = a picture for its waiting tile, null = none */
export type CtPick = { id: string; name: string; thumb: string | null };

/** the window's address. Pure. */
export function ctPickUrl(a: { nonce: string; from: string; name: string; names: readonly string[] }): string {
  return `${CT_ORIGIN}/?${new URLSearchParams({ labPick: a.nonce, from: a.from, for: a.name, names: JSON.stringify(a.names) })}`;
}

/** a message's data → the photos picked under `nonce`, each once; null = not that message, or not well formed. Pure. */
export function readCtPick(data: unknown, nonce: string): CtPick[] | null {
  const d = (data ?? {}) as Record<string, unknown>;
  if (d.type !== PICK_TYPE || d.v !== 1 || d.nonce !== nonce) return null;
  if (!Array.isArray(d.photos) || !d.photos.length || d.photos.length > CT_PICK_MAX) return null;
  const out = new Map<string, CtPick>();
  for (const p of d.photos as unknown[]) {
    const { id, name, thumb } = (p ?? {}) as Record<string, unknown>;
    if (typeof id !== "string" || !id.trim() || id.length > ID_MAX) return null;
    if (out.has(id)) continue;
    out.set(id, {
      id,
      name: (typeof name === "string" && name.trim().slice(0, NAME_MAX)) || "Photo",
      thumb: typeof thumb === "string" && /^(data:image\/|https:\/\/)/.test(thumb) ? thumb : null,
    });
  }
  return [...out.values()];
}

/** the window open now, whose photos it picks, and the ids taken from it. Kept here, not in a page: leaving her page and coming back still finds it */
let opened: { win: Window; nonce: string; characterId: string; taken: Set<string> } | null = null;

/** the Content Tracker's window for her: the one already open for her is brought forward (its selection kept) until it
 *  has sent photos, else a new one — on a phone, a tab. To be called in the click itself. false = the browser blocked it */
export function openCtPick(c: { id: string; name: string; names: readonly string[] }, phone: boolean): boolean {
  if (opened && !opened.taken.size && opened.characterId === c.id && !opened.win.closed) {
    opened.win.focus();
    return true;
  }
  const nonce = crypto.randomUUID();
  const w = Math.min(1280, window.screen.availWidth);
  const h = Math.min(860, window.screen.availHeight);
  const left = Math.round(window.screenX + (window.outerWidth - w) / 2);
  const top = Math.round(window.screenY + (window.outerHeight - h) / 2);
  const win = window.open(ctPickUrl({ nonce, from: window.location.origin, name: c.name, names: c.names }), WINDOW_NAME, phone ? undefined : `popup,width=${w},height=${h},left=${left},top=${top}`);
  if (!win) return false;
  opened = { win, nonce, characterId: c.id, taken: new Set() };
  return true;
}

/** listen for the photos picked for this character → stop. `add` takes them, or says false: then nothing is answered and
 *  the Content Tracker keeps the selection — as when another character's page, or none, is open */
export function onCtPick(characterId: string, add: (picks: CtPick[]) => boolean): () => void {
  const onMessage = (e: MessageEvent) => {
    const o = opened;
    if (!o || o.characterId !== characterId || e.origin !== CT_ORIGIN || e.source !== o.win) return;
    const picks = readCtPick(e.data, o.nonce);
    if (!picks) return;
    const fresh = picks.filter((p) => !o.taken.has(p.id));
    if (fresh.length && !add(fresh)) return;
    for (const p of fresh) o.taken.add(p.id);
    o.win.postMessage({ type: `${PICK_TYPE}-ok`, v: 1, nonce: o.nonce }, CT_ORIGIN);
  };
  window.addEventListener("message", onMessage);
  return () => window.removeEventListener("message", onMessage);
}

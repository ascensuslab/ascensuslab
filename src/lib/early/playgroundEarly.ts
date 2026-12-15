// PG-G1 (2026-12-14, walk 7 plan 6 — b-results/playground-models-plan.md): a document load of /playground starts the
// catalogue's reads with the page instead of after its code. Measured live (b-results/playground-split.md): every read of
// the catalogue started as the code ended, 0.33–0.63 s after the first byte, and the panel was final 70–77 ms after the
// catalogue's answer — 1.13–1.40 s after the first byte. So PLAYGROUND_EARLY_BOOT (an async inline module in the root
// layout, beside the other boots) starts three GETs, each in its own slot:
//   grid        — GET /api/models?providers=all&all=1&view=grid (the grid's shape + the curated order; gridShape.ts),
//   library     — GET /api/workflows (the "used" counts: they move the used models to the top when they land),
//   favourites  — GET /api/models/favourites (the Favourites section on top: it would push the grid down when it lands).
// The house rules (the Library's, History's, the Characters' boots): the path exactly /playground; a slot is taken ONCE
// by the page's first read of it, the taken mark set first (a boot that runs after the take starts nothing); an answer
// older than PLAYGROUND_EARLY_MAX_MS is dropped; the reader shape-checks what it takes and reads normally on anything
// else; sign-out drops every slot, a favourites write the favourites slot, a preset write the library slot.
// No dependencies but gridShape's constants: the root layout (a server component) imports this file.

import { GRID_VIEW } from "@/lib/models/gridShape";

/** the page whose document load starts them */
export const PLAYGROUND_EARLY_PATH = "/playground";
/** the grid's read — the boot's and usePlaygroundData's one address */
export const MODELS_GRID_URL = `/api/models?providers=all&all=1&view=${GRID_VIEW}`;
/** the library's read (lib/workflows/client.ts getLibrary, without the nodes) */
export const PLAYGROUND_LIBRARY_URL = "/api/workflows";
/** the favourites' read (components/playground/useFavourites.ts) */
export const MODEL_FAVOURITES_URL = "/api/models/favourites";

/** each slot's address and where the boot keeps its promise, the time it started (Date.now()) and the take's mark */
export const PLAYGROUND_EARLY_SLOTS = {
  grid: { url: MODELS_GRID_URL, answer: "__rsPgGridEarly", at: "__rsPgGridEarlyAt", taken: "__rsPgGridEarlyTaken" },
  library: { url: PLAYGROUND_LIBRARY_URL, answer: "__rsPgLibraryEarly", at: "__rsPgLibraryEarlyAt", taken: "__rsPgLibraryEarlyTaken" },
  favourites: { url: MODEL_FAVOURITES_URL, answer: "__rsPgFavEarly", at: "__rsPgFavEarlyAt", taken: "__rsPgFavEarlyTaken" },
} as const;
export type PlaygroundSlot = keyof typeof PLAYGROUND_EARLY_SLOTS;
const SLOTS = Object.keys(PLAYGROUND_EARLY_SLOTS) as PlaygroundSlot[];
/** an early answer older than this is dropped (the other boots' 10 s) */
export const PLAYGROUND_EARLY_MAX_MS = 10_000;

const j = JSON.stringify;
const startOf = (s: (typeof PLAYGROUND_EARLY_SLOTS)[PlaygroundSlot]) => `if(!w[${j(s.taken)}]){w[${j(s.at)}]=Date.now();w[${j(s.answer)}]=get(${j(s.url)})}`;
export const PLAYGROUND_EARLY_BOOT = `(function(){try{var w=window;if(location.pathname!==${j(PLAYGROUND_EARLY_PATH)}||typeof fetch!=="function")return;var get=function(u){return fetch(u,{cache:"no-store",credentials:"same-origin"}).then(function(r){return r.ok?r.json():null}).catch(function(){return null})};${SLOTS.map((k) => startOf(PLAYGROUND_EARLY_SLOTS[k])).join("")}}catch(e){}})()`;

type Host = Record<string, unknown>;
const windowHost = (): Host | undefined => (typeof window === "undefined" ? undefined : (window as unknown as Host));

/** a slot's early read, once: its promise (the answer, or null on any failure), or null when there is none, it was taken,
 *  or it started more than PLAYGROUND_EARLY_MAX_MS ago. The taken mark is set first, whatever is there. */
export function takePlaygroundEarly(slot: PlaygroundSlot, host: Host | undefined = windowHost(), now = Date.now()): Promise<unknown> | null {
  if (!host) return null;
  const s = PLAYGROUND_EARLY_SLOTS[slot];
  host[s.taken] = true;
  const p = host[s.answer];
  const at = host[s.at];
  host[s.answer] = undefined;
  host[s.at] = undefined;
  if (!p || typeof (p as Promise<unknown>).then !== "function") return null;
  if (typeof at !== "number" || !(now - at >= 0 && now - at <= PLAYGROUND_EARLY_MAX_MS)) return null;
  return p as Promise<unknown>;
}

/** sign-out (every slot), a favourites write (favourites), a preset write (library): what the boot read is dropped, and
 *  no later boot of this document reads it */
export function dropPlaygroundEarly(slots: readonly PlaygroundSlot[] = SLOTS, host: Host | undefined = windowHost()): void {
  if (!host) return;
  for (const k of slots) {
    const s = PLAYGROUND_EARLY_SLOTS[k];
    host[s.taken] = true;
    host[s.answer] = undefined;
    host[s.at] = undefined;
  }
}

/** the library's clean answer: its built-ins, workflows and presets as arrays */
export const isLibraryListAnswer = (v: unknown): boolean => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return Array.isArray(o.builtins) && Array.isArray(o.workflows) && Array.isArray(o.presets);
};
/** the favourites' clean answer: `available` a boolean, `ids` an array when it is true */
export const isFavouritesAnswer = (v: unknown): boolean => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return typeof o.available === "boolean" && (o.available === false || Array.isArray(o.ids));
};

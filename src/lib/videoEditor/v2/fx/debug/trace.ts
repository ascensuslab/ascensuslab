// Retouch (fx) — trace de débogage du rendu (banc de parité, spec §18 point 3).
//
// Anneau de {item, frameTime, k0, k1, a, productsHash, planKey} rempli par le moteur à chaque
// rendu, seulement quand la trace est allumée (fxTraceEnable(true), ou globalThis.__FX_TRACE__
// = true avant le premier rendu). Le banc compare la trace d'un export à celle d'un lecteur en
// pause qui revisite chaque image : la géométrie doit être la même au bit près.
// Pur ; aucun coût quand la trace est éteinte (le moteur ne calcule pas l'empreinte).

export interface FxTraceEntry {
  /** Clé du calque (ex. `${itemId}|export`). */
  item: string;
  mode: "preview" | "export";
  frameTime: number;
  timelineTime: number;
  k0: number;
  k1: number;
  a: number;
  /** Empreinte des produits envoyés au GPU (demi-flottants du champ et des lignes, gains, a). */
  productsHash: string;
  planKey: string | null;
  /** Matrice de stabilisation (9 nombres) arrondie, null sans stabilisation. */
  stab: number[] | null;
}

let enabled: boolean | null = null;
let cap = 4096;
let ring: FxTraceEntry[] = [];
let head = 0;

/** Allume ou éteint la trace (vide l'anneau). */
export function fxTraceEnable(on: boolean, capacity = 4096): void {
  enabled = on;
  cap = Math.max(1, Math.floor(capacity));
  ring = [];
  head = 0;
}

export function fxTraceEnabled(): boolean {
  if (enabled === null) enabled = (globalThis as { __FX_TRACE__?: unknown }).__FX_TRACE__ === true;
  return enabled;
}

export function fxTraceRecord(e: FxTraceEntry): void {
  if (!fxTraceEnabled()) return;
  if (ring.length < cap) ring.push(e);
  else { ring[head] = e; head = (head + 1) % cap; }
}

/** Entrées dans l'ordre d'arrivée. */
export function fxTraceEntries(): FxTraceEntry[] {
  return ring.length < cap ? ring.slice() : ring.slice(head).concat(ring.slice(0, head));
}

export function fxTraceClear(): void {
  ring = [];
  head = 0;
}

/** FNV-1a 32 bits sur des octets, poursuivi depuis `h` (empreinte des produits). */
export function fnv1aBytes(bytes: Uint8Array, h = 0x811c9dc5): number {
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

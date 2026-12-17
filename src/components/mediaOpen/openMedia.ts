// FI1 · openMedia(id): show the file a copied id names in the Lightbox, over the page you are on (MediaOpener.tsx, mounted
// once in AppShell, loaded after the page). No CSS, no React: Search's surfaces (shell/Palette.tsx, shell/PhoneSearch.tsx)
// and the goldens import it. An ask made before the opener has mounted waits for it (takePendingMedia).
export const OPEN_MEDIA_EVENT = "rs:open-media";

let pending: string | null = null;
let listening = false;

/** open the file a copied id names in the Lightbox, over the page you are on */
export function openMedia(id: string): void {
  if (typeof window === "undefined" || !id) return;
  if (!listening) pending = id;
  window.dispatchEvent(new CustomEvent(OPEN_MEDIA_EVENT, { detail: { id } }));
}
/** the opener is (not) listening; on, it takes the ask that came before it */
export function listenMedia(on: boolean): string | null {
  listening = on;
  const p = on ? pending : null;
  pending = null;
  return p;
}

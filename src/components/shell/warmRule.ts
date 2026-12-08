// OP10 / OP9 (2026-12-08): which page a press on a link leads to, in this tab — the shell's warmers' one rule (warmers.ts).
// No imports: openEarly.ts (the Studio's row) and the golden read it too.

/** the link's own bits */
export type PressLink = { href: string; target?: string; download?: boolean };
/** the press's bits */
export type PressKeys = { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean };

/** the path a press on this link leads to in this tab, or null: same origin, a plain left press (no new tab / window /
 *  download), not the page already open. Pure. */
export function pressedPathOf(a: PressLink, ev: PressKeys, here: { origin: string; pathname: string }): string | null {
  if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return null;
  if ((a.target && a.target !== "_self") || a.download) return null;
  let u: URL;
  try {
    u = new URL(a.href, here.origin);
  } catch {
    return null;
  }
  if (u.origin !== here.origin || u.pathname === here.pathname) return null;
  return u.pathname;
}

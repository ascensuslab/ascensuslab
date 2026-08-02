// Tiny coordination channel between the persistent header (root layout) and
// the AppShell (Phase C): Studio ↔ Bulk switch IN PLACE when a shell is
// mounted — no navigation, no unmount, no state loss — and fall back to a
// normal route push when there isn't one (e.g. clicking Bulk from /history).

export type ShellTab = "studio" | "bulk";
type Listener = (t: ShellTab) => void;

// the one mounted shell (or none)
let shellListener: Listener | null = null;
// header(s) tracking the active tab for their active-link styling —
// pushState doesn't update Next's usePathname, so the shell announces.
const tabWatchers = new Set<Listener>();

export function registerShell(l: Listener): () => void {
  shellListener = l;
  return () => {
    if (shellListener === l) shellListener = null;
  };
}

/** Ask the mounted shell to switch. Returns false when no shell is mounted. */
export function requestShellTab(t: ShellTab): boolean {
  if (!shellListener) return false;
  shellListener(t);
  return true;
}

export function announceShellTab(t: ShellTab) {
  for (const w of tabWatchers) w(t);
}

export function watchShellTab(l: Listener): () => void {
  tabWatchers.add(l);
  return () => {
    tabWatchers.delete(l);
  };
}

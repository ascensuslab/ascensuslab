// The keyboard of a Menu that stands for a form field (bits.tsx `field`), as a native <select>'s open list: ↑ ↓ Home End
// move, typing finds. Pure — scripts/native-export-golden.mts.

/** the option a key moves to; null = not a moving key */
export function menuKeyTo(key: string, at: number, count: number): number | null {
  if (count <= 0) return null;
  if (key === "ArrowDown") return Math.min(count - 1, at + 1);
  if (key === "ArrowUp") return Math.max(0, at - 1);
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

/** the option what was typed finds (case aside): the same letter again goes to the next one; -1 = none */
export function menuTypeTo(labels: readonly string[], typed: string, at: number): number {
  const q = typed.toLowerCase();
  if (!q) return -1;
  const again = [...q].every((c) => c === q[0]);
  const look = again ? q[0] : q;
  const from = again ? at + 1 : at;
  for (let i = 0; i < labels.length; i++) {
    const j = (from + i) % labels.length;
    if (labels[j].toLowerCase().startsWith(look)) return j;
  }
  return -1;
}

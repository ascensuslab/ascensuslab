// Server-Timing for a route's reads (SP-W5 9, 2026-12-12): each part's time in ms, kept on a plain object, and the
// header's value built from it in a fixed order. Measure only: a part that throws keeps no time and throws as before;
// no timings object = the read as it was. The Trending view keeps its own copy (lib/trending/view.ts, SP-W5 4).
// No dependencies: any route or lib may import it.

export type Timings<K extends string> = Partial<Record<K, number>>;

/** the Server-Timing header's value: `name;dur=ms` per part measured, in `parts`' order (0.1 ms). Pure. */
export const timingOf = <K extends string>(parts: readonly K[], t: Timings<K>): string =>
  parts
    .filter((k) => typeof t[k] === "number" && Number.isFinite(t[k]))
    .map((k) => `${k};dur=${Math.round(t[k]! * 10) / 10}`)
    .join(", ");

/** `read()`'s answer, its time kept as t[k] */
export async function timedPart<K extends string, T>(t: Timings<K> | undefined, k: K, read: () => Promise<T>, now: () => number = () => performance.now()): Promise<T> {
  if (!t) return read();
  const t0 = now();
  const v = await read();
  t[k] = now() - t0;
  return v;
}

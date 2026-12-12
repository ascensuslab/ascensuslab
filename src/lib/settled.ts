// A read started ahead of where its answer is needed (SP-W5 10, 2026-12-12; the run route keeps its own copy, SP-W5 8):
// kept settled, so a route that answers (or throws) before reading it leaves no unhandled rejection; valueOf gives its
// value, or throws its error at the place the answer was read before. No dependencies.

export type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };

export const settled = <T>(p: Promise<T>): Promise<Settled<T>> =>
  p.then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  );

export function valueOf<T>(s: Settled<T>): T {
  if (!s.ok) throw s.error;
  return s.value;
}

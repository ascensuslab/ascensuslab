// Bounded-concurrency runner: N lanes pull from a shared cursor until the list is drained. Workers must not throw
// (handle their own errors) — a lane that throws would stop pulling and strand the remaining items.
export async function parallel<T>(
  list: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<void>,
): Promise<void> {
  let next = 0;
  const lanes = Array.from({ length: Math.max(1, Math.min(limit, list.length)) }, async () => {
    while (next < list.length) {
      const i = next++;
      await worker(list[i], i);
    }
  });
  await Promise.all(lanes);
}

/** Reads every part, `limit` at a time, and joins the answers in PART order — the same rows in the same order as one
 *  read after the other. A read that throws stops new reads from starting; once the running ones end, the error of the
 *  FIRST part that threw (by place in the list, as the one-after-the-other read would have met it) is thrown. Parts start
 *  in list order, so every part before a failed one has started. */
export async function readInLanes<T, R>(parts: readonly T[], limit: number, read: (part: T) => PromiseLike<R[]>): Promise<R[]> {
  const got: R[][] = parts.map(() => []);
  const fails: { i: number; e: unknown }[] = [];
  await parallel(parts, limit, async (part, i) => {
    if (fails.length) return;
    try {
      got[i] = await read(part);
    } catch (e) {
      fails.push({ i, e });
    }
  });
  if (fails.length) throw fails.reduce((a, b) => (b.i < a.i ? b : a)).e;
  return got.flat();
}

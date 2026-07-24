// Bounded-concurrency runner for the client-orchestrated bulk phases (Phase K
// §2): N lanes pull from a shared cursor until the list is drained. Workers
// must not throw (handle their own errors) — a lane that throws would stop
// pulling and strand the remaining items.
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

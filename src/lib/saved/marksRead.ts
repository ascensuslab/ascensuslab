// The Feed's saved marks read (F1, 2026-12-13; moved out of components/feed/useSavedMarks.ts unchanged): which Saved
// folders hold each row — saved_items (generation_id, folder_id) for ≤ READ_MAX row ids a read. ONE reader: useSavedMarks
// reads with the browser's client, GET /api/feed/first with the server's SESSION client (row security decides, as in
// the browser). No client import here.

/** the most row ids one read asks for */
export const MARKS_READ_MAX = 100;
/** a client as the marks read calls it (the browser's, the server's session client, a golden's fake) */
export type MarksReadClient = {
  from: (table: "saved_items") => { select: (cols: string) => { in: (col: "generation_id", ids: string[]) => PromiseLike<{ data: unknown; error: { message: string } | null }> } };
};

/** each of `ids` → the folders that hold it ([] = none), in `ids`' order; a failed read throws */
export async function readSavedMarks(client: MarksReadClient, ids: readonly string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (let i = 0; i < ids.length; i += MARKS_READ_MAX) {
    const { data, error } = await client.from("saved_items").select("generation_id, folder_id").in("generation_id", ids.slice(i, i + MARKS_READ_MAX));
    if (error) throw error;
    for (const r of (data ?? []) as { generation_id: string | null; folder_id: string }[]) {
      const at = r.generation_id ? out.get(r.generation_id) : undefined;
      if (at && !at.includes(r.folder_id)) at.push(r.folder_id);
    }
  }
  return out;
}

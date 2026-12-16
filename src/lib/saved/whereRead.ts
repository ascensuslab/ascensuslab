// SL5 (2026-12-16 — the owner: "instead of where it's saved, show who saved it. And then if you click on that button, it
// will show where it's saved"): every folder that holds one saved item, read when its tile's saved tag is pressed —
// saved_items by the item (a reel / post / picture: item_id + media_index; an output: generation_id), row security
// deciding (select-own), with the browser's client. The page shows the saves it already holds at once and this answer
// when it lands (a folder outside the open view included). No client import here (a golden passes a fake).

/** what was saved: an output's row, or a Trending item — `slide` null = the whole reel / post, else that picture */
export type WhereOf = { kind: "output"; id: string } | { kind: "entry"; id: string; slide: number | null };
/** one pointer: the folder it sits in, who saved it (null = not signed), when */
export type WhereSave = { folder_id: string; saved_by: string | null; saved_at: string };

type Answer = PromiseLike<{ data: unknown; error: { message: string } | null }>;
/** a client as the read calls it (the browser's, a golden's fake) */
export type WhereClient = {
  from: (table: "saved_items") => { select: (cols: string) => { eq: (col: "generation_id" | "item_id", id: string) => Answer } };
};

/** the read's rows → the item's pointers, newest first; a picture's only (`slide`), a whole post's only (null / < 0) */
export function whereSavesOf(data: unknown, of: WhereOf): WhereSave[] {
  const out: WhereSave[] = [];
  for (const r of (Array.isArray(data) ? data : []) as { folder_id?: unknown; saved_by?: unknown; created_at?: unknown; media_index?: unknown }[]) {
    if (typeof r.folder_id !== "string" || typeof r.created_at !== "string") continue;
    if (of.kind === "entry") {
      const mi = typeof r.media_index === "number" && r.media_index >= 0 ? r.media_index : null;
      if (mi !== of.slide) continue;
    }
    out.push({ folder_id: r.folder_id, saved_by: typeof r.saved_by === "string" ? r.saved_by : null, saved_at: r.created_at });
  }
  return out.sort((a, b) => (a.saved_at < b.saved_at ? 1 : a.saved_at > b.saved_at ? -1 : 0));
}

/** every pointer to the item; a failed read (a column not there yet) throws — the caller keeps what it has */
export async function readWhere(client: WhereClient, of: WhereOf): Promise<WhereSave[]> {
  const q = client.from("saved_items").select(of.kind === "output" ? "folder_id, saved_by, created_at" : "folder_id, saved_by, created_at, media_index");
  const { data, error } = await (of.kind === "output" ? q.eq("generation_id", of.id) : q.eq("item_id", of.id));
  if (error) throw error;
  return whereSavesOf(data, of);
}

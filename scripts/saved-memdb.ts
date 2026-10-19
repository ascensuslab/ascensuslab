// A memory SavedDb for the Saved goldens (slice SV1, 2026-10-19 — scripts/saved-golden.mts, scripts/mcp-saved-golden.mts).
// It keeps phase-bg's rules the way the database would: one folder name per parent (case aside — the unique index), one
// pointer per (user, folder, item) (a second insert is ignored — upsert ignoreDuplicates), a folder's delete takes its
// pointers (the FK cascade), a pointer only to a stored item (the FK). Nothing here reaches a network.
import { SavedRefusal, type SavedDb } from "@/lib/saved/store";
import { SAVED_ERR, type SaveRow, type SavedFolderRow } from "@/lib/saved/model";
import type { TrendingItem } from "@/lib/trending/types";

type FolderRec = SavedFolderRow & { user_id: string };
type SaveRec = SaveRow & { user_id: string };

export class MemSaved implements SavedDb {
  folderRows: FolderRec[] = [];
  saveRows: SaveRec[] = [];
  /** the trending store: id → item */
  store = new Map<string, TrendingItem>();
  characters = new Map<string, string>(); // id → user_id
  asked: string[] = [];
  private n = 0;
  private t = Date.parse("2026-10-19T09:00:00.000Z");
  private id(prefix: string): string {
    const k = (++this.n).toString(16).padStart(12, "0");
    return `${prefix}-0000-4000-8000-${k}`;
  }
  private now(): string {
    this.t += 1000;
    return new Date(this.t).toISOString();
  }

  async folders(userId: string) {
    return this.folderRows.filter((f) => f.user_id === userId).map(({ user_id: _u, ...r }) => (void _u, r));
  }
  async insertFolder(userId: string, row: { parent_id: string | null; name: string }) {
    const clash = this.folderRows.some((f) => f.user_id === userId && (f.parent_id ?? null) === (row.parent_id ?? null) && f.name.toLowerCase() === row.name.toLowerCase());
    if (clash) throw new SavedRefusal(SAVED_ERR.clash(row.name), 409);
    const at = this.now();
    const rec: FolderRec = { id: this.id("f0f0f0f0"), user_id: userId, parent_id: row.parent_id, name: row.name, sort: 0, created_at: at, updated_at: at };
    this.folderRows.push(rec);
    const { user_id: _u, ...out } = rec;
    void _u;
    return out;
  }
  async updateFolder(userId: string, id: string, patch: { name?: string; parent_id?: string | null }) {
    const f = this.folderRows.find((x) => x.user_id === userId && x.id === id);
    if (!f) return;
    const name = patch.name ?? f.name;
    const parent = "parent_id" in patch ? (patch.parent_id ?? null) : f.parent_id;
    if (this.folderRows.some((x) => x.user_id === userId && x.id !== id && (x.parent_id ?? null) === (parent ?? null) && x.name.toLowerCase() === name.toLowerCase())) {
      throw new SavedRefusal(SAVED_ERR.clash(name), 409);
    }
    Object.assign(f, { name, parent_id: parent, updated_at: this.now() });
  }
  async deleteFolders(userId: string, ids: readonly string[]) {
    const gone = new Set(ids);
    this.folderRows = this.folderRows.filter((f) => !(f.user_id === userId && gone.has(f.id)));
    this.saveRows = this.saveRows.filter((s) => !(s.user_id === userId && gone.has(s.folder_id)));
  }
  async saves(userId: string, q: { folderIds?: readonly string[]; itemIds?: readonly string[] } = {}) {
    return this.saveRows
      .filter((s) => s.user_id === userId && (!q.folderIds || q.folderIds.includes(s.folder_id)) && (!q.itemIds || q.itemIds.includes(s.item_id)))
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id))
      .map(({ user_id: _u, ...r }) => (void _u, r));
  }
  async insertSaves(userId: string, rows: readonly { folder_id: string; item_id: string; character_id: string | null; note: string | null }[]) {
    let n = 0;
    for (const r of rows) {
      if (!this.store.has(r.item_id)) throw new SavedRefusal("One of those reels is not in the trending store (yet) — nothing was saved for it.", 404);
      if (this.saveRows.some((s) => s.user_id === userId && s.folder_id === r.folder_id && s.item_id === r.item_id)) continue;
      this.saveRows.push({ id: this.id("5a5a5a5a"), user_id: userId, folder_id: r.folder_id, item_id: r.item_id, character_id: r.character_id, note: r.note, sort: 0, created_at: this.now() });
      n++;
    }
    return n;
  }
  async deleteSaves(userId: string, ids: readonly string[]) {
    const before = this.saveRows.length;
    this.saveRows = this.saveRows.filter((s) => !(s.user_id === userId && ids.includes(s.id)));
    return before - this.saveRows.length;
  }
  async moveSaves(userId: string, ids: readonly string[], to: string) {
    for (const s of this.saveRows) if (s.user_id === userId && ids.includes(s.id)) s.folder_id = to;
  }
  async storedIds(ids: readonly string[]) {
    return new Set(ids.filter((id) => this.store.has(id)));
  }
  async items(_userId: string, ids: readonly string[]) {
    return new Map(ids.filter((id) => this.store.has(id)).map((id) => [id, this.store.get(id)!]));
  }
  async ownsCharacter(userId: string, id: string) {
    return this.characters.get(id) === userId;
  }
  ask(ids: readonly string[]) {
    this.asked.push(...ids);
  }
}

/** a trending item for the fakes */
export function memItem(id: string, o: Partial<TrendingItem> = {}): TrendingItem {
  return {
    id,
    type: "reel",
    network: "instagram",
    country: "US",
    status: "todo",
    author_handle: "@lena.moves",
    original_url: `https://www.instagram.com/reel/${id.slice(-4)}/`,
    caption: "walking in the rain",
    tags: [],
    model: null,
    models: [],
    models_done: [],
    added_by: { id: "x", name: "x" },
    created_at: "2026-10-10T10:00:00.000Z",
    updated_at: "2026-10-10T10:00:00.000Z",
    media: [{ kind: "video", url: `https://storage.realstagram.ai/trending/instagram/${id}/0.mp4`, poster_url: null, width: 0, height: 0, duration_seconds: 12, bytes: null, content_type: "video/mp4" }],
    source: "profile",
    ...o,
  };
}

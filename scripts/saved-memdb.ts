// A memory SavedDb for the Saved goldens (slice SV1, 2026-10-19 — scripts/saved-golden.mts).
// It keeps phase-bg's rules the way the database would: one folder name per parent (case aside — the unique index), one
// pointer per (user, folder, item) (a second insert is ignored — upsert ignoreDuplicates), a folder's delete takes its
// pointers (the FK cascade), a pointer only to a stored item (the FK). Nothing here reaches a network.
// AR5 (2026-10-24): MemTrash — phase-bk's rules over the same memory: a generations table (trashed_at), the owner's ONE
// system Trash folder in the same folder rows (system 'trash' — kept out of MemSaved's folders, as dbSaved's `system is
// null`), its pointers in the same pointer rows (generation_id set, item_id null — SO1: MemSaved's saves answers them, as
// dbSaved now does), one pointer per (owner, folder, generation); `missing` = phase-bk not applied (every call throws
// TrashMissingError, nothing written).
// SO1 (2026-10-28): the generations live on MemSaved (`gens` — MemTrash reads the same map), `saves` answers BOTH kinds
// (as dbSaved now does — the Trash's pointers too), `insertSaves` writes either kind (one pointer per (owner, folder,
// generation); a generation that is not there → the FK's refusal), `ownRows` (the owner's, not archived; lean = id +
// trashed_at), `characterNames` (charNames: id → name).
// PI1 (2026-10-28): phase-bq's column — a pointer's `media_index` (0-based; -1 = the whole post), one pointer per (owner,
// folder, item, media_index); `pictures = false` = phase-bq not applied: `saves` answers every pointer as a whole one
// (-1), a picture insert → SavedMissingError with the pictures' words (nothing written), the old one-per-(folder, item)
// rule for a whole post; `picturesReady` answers the switch.
// SV2a (2026-12-05): the file column — `fileCol = false` = not applied (no file read, none written, nothing pinned); a
// pointer's `file` is set only where it is null (setFile); `pin` runs the store's pinPictures over this memory with
// `copier` (the golden's fake copy — no network) and keeps the run in `pending` (await `settle()`).
// SV2c (2026-12-05): `replaceSharedFile` — the one replacement, only a row still holding exactly that shared file.
import { SavedMissingError, SavedRefusal, isSharedSavedFile, pinPictures, type NewSave, type OwnRow, type PictureCopier, type PicturePin, type SavedDb, type ShownTarget } from "@/lib/saved/store";
import { SAVED_ERR, savedFileOf, type SaveRow, type SavedFile, type SavedFolderRow } from "@/lib/saved/model";
import { TrashMissingError, type FeedQuery, type TrashDb, type TrashRow } from "@/lib/saved/trash";
import { FEED_HIDDEN_STATUSES, TRASH_ERR } from "@/lib/saved/trashModel";
import type { TrendingItem } from "@/lib/trending/types";
import { storageBase } from "@/lib/brand";

type FolderRec = SavedFolderRow & { user_id: string; system?: string | null };
type SaveRec = Omit<SaveRow, "item_id" | "generation_id" | "media_index"> & { user_id: string; item_id: string | null; generation_id?: string | null; media_index?: number };

export class MemSaved implements SavedDb {
  folderRows: FolderRec[] = [];
  saveRows: SaveRec[] = [];
  /** the trending store: id → item */
  store = new Map<string, TrendingItem>();
  characters = new Map<string, string>(); // id → user_id
  /** SO1: the characters' names (id → name) */
  charNames = new Map<string, string>();
  /** SO1: the generations table (MemTrash reads and writes the same map) */
  gens = new Map<string, MemGen>();
  asked: string[] = [];
  /** PI1: phase-bq applied (saved_items.media_index there) */
  pictures = true;
  /** SV2a: the file column there (supabase/2026-12-05-saved-picture-file.sql applied) */
  fileCol = true;
  /** SV2a: the pin's copy (the golden sets it; the default answers an own-storage file named by the post and picture) */
  copier: PictureCopier = async (_u, item, index) => ({ url: `${storageBase()}/uploads/u/trending/${item.id}/${index}-mem.jpg`, content_type: "image/jpeg" });
  /** SV2a: the pins started (pin is after the answer) — settle() awaits them */
  pending: Promise<number>[] = [];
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
    // the owner's own folders (the system Trash stays out — dbSaved's `system is null`)
    return this.folderRows.filter((f) => f.user_id === userId && !f.system).map(({ user_id: _u, system: _s, ...r }) => (void _u, void _s, r));
  }
  async insertFolder(userId: string, row: { parent_id: string | null; name: string; character_id?: string }) {
    const clash = this.folderRows.some((f) => f.user_id === userId && !f.system && (f.parent_id ?? null) === (row.parent_id ?? null) && f.name.toLowerCase() === row.name.toLowerCase());
    // saved_folders_character_idx: one folder per character
    if (clash || (row.character_id && this.folderRows.some((f) => f.character_id === row.character_id))) throw new SavedRefusal(SAVED_ERR.clash(row.name), 409);
    const at = this.now();
    const rec: FolderRec = { id: this.id("f0f0f0f0"), user_id: userId, parent_id: row.parent_id, name: row.name, sort: 0, created_at: at, updated_at: at, ...(row.character_id ? { character_id: row.character_id } : {}) };
    this.folderRows.push(rec);
    const { user_id: _u, ...out } = rec;
    void _u;
    return out;
  }
  async updateFolder(userId: string, id: string, patch: { name?: string; parent_id?: string | null; character_id?: string | null }) {
    const f = this.folderRows.find((x) => x.user_id === userId && x.id === id);
    if (!f) return;
    const name = patch.name ?? f.name;
    const parent = "parent_id" in patch ? (patch.parent_id ?? null) : f.parent_id;
    if (this.folderRows.some((x) => x.user_id === userId && !x.system && x.id !== id && (x.parent_id ?? null) === (parent ?? null) && x.name.toLowerCase() === name.toLowerCase())) {
      throw new SavedRefusal(SAVED_ERR.clash(name), 409);
    }
    if (patch.character_id && this.folderRows.some((x) => x.id !== id && x.character_id === patch.character_id)) throw new SavedRefusal(SAVED_ERR.clash(name), 409);
    // saved_folders_character_top (CF1's check): only a top-level folder carries a character — SV3a: null unlinks
    const her = "character_id" in patch ? (patch.character_id ?? null) : (f.character_id ?? null);
    if (her && parent) throw new Error("saved_folders_character_top: a character's folder stays at the top level");
    Object.assign(f, { name, parent_id: parent, updated_at: this.now(), ...("character_id" in patch ? { character_id: patch.character_id ?? null } : {}) });
  }
  async deleteFolders(userId: string, ids: readonly string[]) {
    const gone = new Set(ids);
    this.folderRows = this.folderRows.filter((f) => !(f.user_id === userId && gone.has(f.id)));
    this.saveRows = this.saveRows.filter((s) => !(s.user_id === userId && gone.has(s.folder_id)));
  }
  async saves(userId: string, q: { folderIds?: readonly string[]; itemIds?: readonly string[]; generationIds?: readonly string[] } = {}): Promise<SaveRow[]> {
    // SO1: both kinds (dbSaved's): a list given = that kind; both lists = the union; neither = every pointer
    const kind = (s: SaveRec) => {
      if (!q.itemIds && !q.generationIds) return true;
      return (!!q.itemIds && !!s.item_id && q.itemIds.includes(s.item_id)) || (!!q.generationIds && !s.item_id && !!s.generation_id && q.generationIds.includes(s.generation_id));
    };
    return this.saveRows
      .filter((s) => s.user_id === userId && (!q.folderIds || q.folderIds.includes(s.folder_id)) && kind(s))
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id))
      .map(({ user_id: _u, file, ...r }) => (void _u, { ...r, item_id: r.item_id ?? null, generation_id: r.generation_id ?? null, media_index: this.pictures ? (r.media_index ?? -1) : -1, ...(this.pictures && this.fileCol ? { file: file ?? null } : {}) }));
  }
  async insertSaves(userId: string, rows: readonly NewSave[]) {
    let n = 0;
    // PI1: no column before phase-bq — a picture is refused before anything is written (dbSaved's check)
    if (!this.pictures && rows.some((r) => !!r.item_id && (r.media_index ?? -1) >= 0)) throw new SavedMissingError(SAVED_ERR.picturesMissing);
    for (const r of rows) {
      if (r.item_id) {
        if (!this.store.has(r.item_id)) throw new SavedRefusal("One of those reels is not in the trending store (yet) — nothing was saved for it.", 404);
        const mi = this.pictures ? (r.media_index ?? -1) : -1;
        // the unique key: (owner, folder, item, media_index) — before phase-bq (owner, folder, item)
        if (this.saveRows.some((s) => s.user_id === userId && s.folder_id === r.folder_id && s.item_id === r.item_id && (!this.pictures || (s.media_index ?? -1) === mi))) continue;
        this.saveRows.push({ id: this.id("5a5a5a5a"), user_id: userId, folder_id: r.folder_id, item_id: r.item_id, generation_id: null, media_index: mi, character_id: r.character_id, note: r.note, sort: 0, created_at: this.now() });
      } else if (r.generation_id) {
        if (!this.gens.has(r.generation_id)) throw new SavedRefusal("One of those outputs is not one of yours — nothing was saved for it.", 404);
        if (this.saveRows.some((s) => s.user_id === userId && s.folder_id === r.folder_id && s.generation_id === r.generation_id)) continue;
        this.saveRows.push({ id: this.id("6b6b6b6b"), user_id: userId, folder_id: r.folder_id, item_id: null, generation_id: r.generation_id, character_id: r.character_id, note: r.note, sort: 0, created_at: this.now() });
      } else continue;
      n++;
    }
    return n;
  }
  async deleteSaves(userId: string, ids: readonly string[]) {
    const before = this.saveRows.length;
    this.saveRows = this.saveRows.filter((s) => !(s.user_id === userId && ids.includes(s.id)));
    return before - this.saveRows.length;
  }
  async setNote(userId: string, ids: readonly string[], note: string | null) {
    const hit = this.saveRows.filter((x) => x.user_id === userId && ids.includes(x.id));
    for (const s of hit) s.note = note;
    return hit.length;
  }
  async notesOf(userId: string, ids: readonly string[]) {
    return this.saveRows.filter((x) => x.user_id === userId && ids.includes(x.id)).map((x) => ({ id: x.id, note: x.note }));
  }
  async moveSaves(userId: string, ids: readonly string[], to: string, from: string) {
    let n = 0;
    for (const s of this.saveRows)
      if (s.user_id === userId && s.folder_id === from && ids.includes(s.id)) {
        s.folder_id = to;
        n++;
      }
    return n;
  }
  /** the golden's own clock and ids, for MemTrash */
  tick(): string {
    return this.now();
  }
  newId(prefix: string): string {
    return this.id(prefix);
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
  /** OP7: supabase saved_shown_targets over this memory; `shownFn = false` = the function not there (null: the old reads) */
  shownFn = true;
  async shownTargets(userId: string, folderIds?: readonly string[]): Promise<ShownTarget[] | null> {
    if (!this.shownFn) return null;
    const own = new Set(this.folderRows.filter((f) => f.user_id === userId && !f.system).map((f) => f.id));
    const by = new Map<string, ShownTarget>();
    for (const r of this.saveRows) {
      if (r.user_id !== userId || !own.has(r.folder_id) || (folderIds && !folderIds.includes(r.folder_id))) continue;
      const item = r.item_id || null;
      const g = item ? null : (r.generation_id ?? null);
      if (!item) {
        const row = g ? this.gens.get(g) : undefined;
        if (!row || row.user_id !== userId || row.archived_at || row.trashed_at) continue;
      }
      const mi = item && this.pictures ? Math.max(r.media_index ?? -1, -1) : -1;
      const k = `${r.folder_id}|${item}|${g}|${mi}`;
      const was = by.get(k);
      if (!was || was.created_at < r.created_at) by.set(k, { folder_id: r.folder_id, item_id: item, generation_id: g, media_index: mi, created_at: r.created_at });
    }
    return [...by.values()];
  }
  async ownRows(userId: string, ids: readonly string[], lean = false): Promise<OwnRow[]> {
    return ids.flatMap((id) => {
      const g = this.gens.get(id);
      if (!g || g.user_id !== userId || g.archived_at) return [];
      const { user_id: _u, archived_at: _a, dismissed_at: _d, ...row } = g;
      void _u;
      void _a;
      void _d;
      return [lean ? ({ id: g.id, trashed_at: g.trashed_at } as OwnRow) : row];
    });
  }
  async characterNames(userId: string) {
    return new Map([...this.charNames].filter(([id]) => this.characters.get(id) === userId));
  }
  /** SS3: the owner's rows (not archived) holding these files → file URL → row id */
  async rowIdsOfUrls(userId: string, urls: readonly string[]) {
    const want = new Set(urls);
    const out = new Map<string, string>();
    for (const g of this.gens.values()) {
      if (g.user_id !== userId || g.archived_at) continue;
      for (const u of g.image_urls ?? []) if (want.has(u) && !out.has(u)) out.set(u, g.id);
    }
    return out;
  }
  async picturesReady() {
    return this.pictures;
  }
  async fileReady() {
    return this.fileCol;
  }
  async setFile(userId: string, at: { id: string } | { folder_id: string; item_id: string; media_index: number }, file: SavedFile) {
    const f = savedFileOf(file);
    if (!f || !this.fileCol) return 0;
    let n = 0;
    for (const s of this.saveRows) {
      if (s.user_id !== userId || s.file) continue;
      if ("id" in at ? s.id === at.id : s.folder_id === at.folder_id && s.item_id === at.item_id && (s.media_index ?? -1) === at.media_index) {
        s.file = f;
        n++;
      }
    }
    return n;
  }
  /** SV2c: the one sanctioned replacement — only a row still holding exactly `from` (by url), `from` shared, `to` own and
   *  not shared (dbSaved's rule) */
  async replaceSharedFile(userId: string, id: string, from: SavedFile, to: SavedFile) {
    const f = savedFileOf(to);
    if (!f || isSharedSavedFile(f) || !isSharedSavedFile(from) || !this.fileCol) return 0;
    let n = 0;
    for (const s of this.saveRows) {
      if (s.user_id !== userId || s.id !== id || s.file?.url !== from.url) continue;
      s.file = f;
      n++;
    }
    return n;
  }
  pin(userId: string, pins: readonly PicturePin[]) {
    this.pending.push(pinPictures(this, userId, pins, this.copier));
  }
  /** the pins started so far, done → how many rows took a file */
  async settle(): Promise<number> {
    const all = await Promise.all(this.pending.splice(0));
    return all.reduce((a, b) => a + b, 0);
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

// ── AR5: the Trash over the same memory ──────────────────────────────────────────────────────────────────────────────
export type MemGen = TrashRow & { user_id: string; archived_at?: string | null; dismissed_at?: string | null };
export class MemTrash implements TrashDb {
  /** SO1: MemSaved's generations (one table) */
  get gens(): Map<string, MemGen> {
    return this.saved.gens;
  }
  /** phase-bk not applied: every call throws, nothing is written */
  missing = false;
  /** the reads list_feed / the store made (the golden reads which filter was asked) */
  asked: string[] = [];
  constructor(readonly saved: MemSaved) {}
  /** as dbTrash words it: a write "nothing was moved", a read "nothing is in Trash" */
  private gate(read = false) {
    if (this.missing) throw new TrashMissingError(read ? TRASH_ERR.missingList : TRASH_ERR.missing);
  }
  /** a generations row for the fakes */
  add(userId: string, id: string, o: Partial<MemGen> = {}): MemGen {
    const g: MemGen = {
      id, user_id: userId, provider_job_id: null, status: "completed", prompt: "", mode: "video", model: "wan3",
      params: {}, image_urls: [`https://storage.realstagram.ai/generations/${userId}/${id}/output_0.mp4`], error: null,
      created_at: "2026-10-24T08:00:00.000Z", completed_at: null, character_id: null, trashed_at: null, ...o,
    };
    this.gens.set(id, g);
    return g;
  }
  trashFolderOf(userId: string) {
    return this.saved.folderRows.find((f) => f.user_id === userId && f.system === "trash") ?? null;
  }
  pointersOf(userId: string) {
    return this.saved.saveRows.filter((r) => r.user_id === userId && !!r.generation_id);
  }
  async rows(userId: string, ids: readonly string[]) {
    this.gate();
    return ids.flatMap((id) => {
      const g = this.gens.get(id);
      return g && g.user_id === userId && !g.archived_at ? [{ id: g.id, trashed_at: g.trashed_at }] : [];
    });
  }
  async folder(userId: string, create: boolean) {
    this.gate();
    const f = this.trashFolderOf(userId);
    if (f || !create) return f?.id ?? null;
    const at = this.saved.tick();
    const rec: FolderRec = { id: this.saved.newId("7a5h7a5h"), user_id: userId, parent_id: null, name: "Trash", sort: 0, created_at: at, updated_at: at, system: "trash" };
    this.saved.folderRows.push(rec);
    return rec.id;
  }
  async setTrashed(userId: string, ids: readonly string[], at: string | null) {
    this.gate();
    for (const id of ids) {
      const g = this.gens.get(id);
      if (g && g.user_id === userId) g.trashed_at = at;
    }
  }
  async addPointers(userId: string, folderId: string, ids: readonly string[]) {
    this.gate();
    for (const id of ids) {
      if (this.saved.saveRows.some((r) => r.user_id === userId && r.folder_id === folderId && r.generation_id === id)) continue;
      this.saved.saveRows.push({ id: this.saved.newId("9e9e9e9e"), user_id: userId, folder_id: folderId, item_id: null, generation_id: id, character_id: null, note: null, sort: 0, created_at: this.saved.tick() });
    }
  }
  async dropPointers(userId: string, folderId: string, ids: readonly string[]) {
    this.gate();
    this.saved.saveRows = this.saved.saveRows.filter((r) => !(r.user_id === userId && r.folder_id === folderId && r.generation_id && ids.includes(r.generation_id)));
  }
  private mine(userId: string) {
    return [...this.gens.values()].filter((g) => g.user_id === userId && !g.archived_at);
  }
  private out(g: MemGen): TrashRow {
    const { user_id: _u, archived_at: _a, dismissed_at: _d, ...r } = g;
    void _u;
    void _a;
    void _d;
    return r;
  }
  async list(userId: string, limit: number) {
    this.gate(true);
    const all = this.mine(userId).filter((g) => !!g.trashed_at).sort((a, b) => (b.trashed_at ?? "").localeCompare(a.trashed_at ?? "") || a.id.localeCompare(b.id));
    return { rows: all.slice(0, limit).map((g) => this.out(g)), total: all.length };
  }
  async count(userId: string) {
    this.gate(true);
    return this.mine(userId).filter((g) => !!g.trashed_at).length;
  }
  async trashedIds(userId: string) {
    this.gate(true);
    return this.mine(userId).filter((g) => !!g.trashed_at).map((g) => g.id);
  }
  async feed(userId: string, q: FeedQuery) {
    if (this.missing && q.trash) throw new TrashMissingError(TRASH_ERR.missingList);
    this.asked.push(`feed trash=${q.trash}${this.missing ? " (no column)" : ""}`);
    const rows = this.mine(userId)
      .filter((g) => !g.dismissed_at && !FEED_HIDDEN_STATUSES.includes(g.status) && (q.trash || this.missing || !g.trashed_at))
      .filter((g) => (!q.mode || g.mode === q.mode) && (!q.characterId || g.character_id === q.characterId) && (!q.cursor || g.created_at < q.cursor))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, q.limit)
      .map((g) => this.out(g));
    return { rows, trashReady: !this.missing };
  }
}

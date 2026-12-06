// SV2b (2026-12-05 — Daniel: "store the file itself"; docs/changes/2026-12-05-sv2-saved-picture-file.md): the backfill
// of the picture saves made BEFORE SV2a (and of pins that failed). Run by Fable from the shell, never by an agent with
// --apply, never from the app:
//   npm run saved:pin-backfill                                    DRY-RUN (the default): per account (its id's first 8
//                                                                 characters), the picture pointers without a file and
//                                                                 how many of their posts still have a picture at that
//                                                                 position. Reads only: writes nothing, copies nothing.
//   npm run saved:pin-backfill -- --apply [--limit N] [--account <uuid>]
//                                                                 pins them: for each pointer, the SAME code as a new save
//                                                                 (store.ts pinPictures → copySavedPicture: a remote
//                                                                 picture through copy.ts copyMany, one on our storage
//                                                                 → copyStoredPicture, SV2c; `file` set only where it is
//                                                                 still null — "pinned" = the save's OWN copy),
//                                                                 4 at a time, account by account. Prints pinned /
//                                                                 already pinned / position gone / failed. Re-runnable:
//                                                                 it only ever reads pointers whose file is null.
//   npm run saved:pin-backfill -- --repin-shared [--apply] [--limit N] [--account <uuid>]
//                                                                 SV2c: the pointers pinned BEFORE SV2c whose file is a
//                                                                 SHARED object (its key / url under trends/ or
//                                                                 trending/ — the agency's positional file, passed
//                                                                 through). Dry-run: how many per account. --apply:
//                                                                 each copied from THAT file's own address to the
//                                                                 user's pin key (store.ts repinSharedFile →
//                                                                 copyStoredPicture), then its `file` REPLACED
//                                                                 (replaceSharedFile — the one sanctioned replacement,
//                                                                 only where the row still holds that file). Prints
//                                                                 repinned / moved meanwhile / failed (the shared file
//                                                                 gone). Re-runnable. Never writes under trends/ or
//                                                                 trending/. Limit: a shared key the agency already
//                                                                 re-wrote holds ITS picture now — copied as it is.
// HONEST LIMIT: the backfill pins the picture that sits at that position TODAY. A save whose post was already re-sent
// with its pictures reordered before the backfill runs gets today's picture at that place — the one it pointed at
// first cannot be recovered (nothing remembered it). A position the post no longer has is counted "position gone" and
// left as it is (its pointer stays — originals are sacred; the list keeps leaving it out).
// Without the saved_items.file column (supabase/2026-12-05-saved-picture-file.sql not applied) it says so in one line
// and exits 0 having done nothing.
// Settings: the environment first; .env.local fills only what is missing (process.loadEnvFile never overrides). Needs
// NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (the service role — every read and write scoped to one account in
// code), and for --apply the R2 names (src/lib/r2.ts). Values are never printed; no URL is printed with its query string.

import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const envFile = resolve(root, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const repinShared = args.includes("--repin-shared");
const valueOf = (name: string): string | undefined => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const limitArg = valueOf("--limit");
const limit = limitArg !== undefined ? Number(limitArg) : Infinity;
const account = valueOf("--account");
/** a pointer to pin */
type Pointer = { id: string; user_id: string; folder_id: string; item_id: string; media_index: number };
const short = (id: string) => id.slice(0, 8);
/** a message without any URL's query string */
const bare = (s: string) => s.replace(/(https?:\/\/[^\s?#"')]+)[?#][^\s"')]*/g, "$1").slice(0, 300);

async function main() {
  if (limitArg !== undefined && !(Number.isInteger(limit) && limit > 0)) throw new Error("--limit takes a whole number above 0");
  if (account !== undefined && !UUID_RE.test(account)) throw new Error("--account takes an account id (a uuid)");
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("needs NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY");
  const { createClient } = await import("@supabase/supabase-js");
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const S = await import("@/lib/saved/store");
  if (!(await S.savedPicturesReady(admin)) || !(await S.savedFileReady(admin))) {
    console.log("saved_items.file is not there yet (supabase/2026-12-05-saved-picture-file.sql not applied) — nothing done.");
    return;
  }

  if (repinShared) return repin(admin, S);

  // the picture pointers without a file (every account, or the one asked), oldest first
  const pointers: Pointer[] = [];
  for (let from = 0; from < 1_000_000; from += 1000) {
    let q = admin.from("saved_items").select("id, user_id, folder_id, item_id, media_index").gte("media_index", 0).is("file", null).not("item_id", "is", null);
    if (account) q = q.eq("user_id", account);
    const { data, error } = await q.order("created_at", { ascending: true }).order("id", { ascending: true }).range(from, from + 999);
    if (error) throw new Error(`saved read: ${error.message}`);
    pointers.push(...((data ?? []) as Pointer[]));
    if ((data ?? []).length < 1000) break;
  }
  const byAccount = new Map<string, Pointer[]>();
  for (const p of pointers) byAccount.set(p.user_id, [...(byAccount.get(p.user_id) ?? []), p]);
  console.log(`${apply ? "APPLY" : "DRY-RUN"} · ${pointers.length} picture pointer${pointers.length === 1 ? "" : "s"} without a file · ${byAccount.size} account${byAccount.size === 1 ? "" : "s"}${account ? ` (account ${short(account)})` : ""}`);
  if (!pointers.length) return;

  const db = S.dbSaved(admin);
  const total = { pointers: 0, readable: 0, pinned: 0, already: 0, gone: 0, failed: 0 };
  let left = limit;
  for (const [userId, list] of byAccount) {
    if (left <= 0) break;
    // the posts as the store answers them for this account (the save's own read — db.items)
    const items = await db.items(userId, [...new Set(list.map((p) => p.item_id))]);
    const readable = list.filter((p) => !!items.get(p.item_id)?.media[p.media_index]?.url);
    total.pointers += list.length;
    total.readable += readable.length;
    if (!apply) {
      console.log(`${short(userId)}  pointers ${list.length}  readable at their position ${readable.length}`);
      continue;
    }
    const gone = list.length - readable.length;
    const take = readable.slice(0, left);
    left -= take.length;
    // the SAME code as a new save: pinPictures (4 at a time) with the default copier; only the counts are added around it
    const n = { pinned: 0, already: 0, failed: 0 };
    const copy: import("@/lib/saved/store").PictureCopier = (u, item, index) =>
      S.copySavedPicture(u, item, index).catch((e: unknown) => {
        n.failed++;
        throw e;
      });
    const counted: Pick<import("@/lib/saved/store").SavedDb, "fileReady" | "setFile"> = {
      fileReady: () => db.fileReady(),
      setFile: async (u, at, file) => {
        const took = await db.setFile(u, at, file);
        if (took > 0) n.pinned++;
        else n.already++;
        return took;
      },
    };
    for (let i = 0; i < take.length; i += 40) {
      const pins = take.slice(i, i + 40).map((p) => ({ folder_id: p.folder_id, item: items.get(p.item_id)!, index: p.media_index }));
      await S.pinPictures(counted, userId, pins, copy);
    }
    // a copy that answered off our storage is refused inside pinPictures (one warn line) — counted as failed
    const refused = take.length - n.pinned - n.already - n.failed;
    n.failed += Math.max(0, refused);
    total.pinned += n.pinned;
    total.already += n.already;
    total.gone += gone;
    total.failed += n.failed;
    console.log(`${short(userId)}  pinned ${n.pinned}  already pinned ${n.already}  position gone ${gone}  failed ${n.failed}${take.length < readable.length ? `  (limit: ${readable.length - take.length} left for a next run)` : ""}`);
  }
  console.log(
    apply
      ? `total · pinned ${total.pinned} · already pinned ${total.already} · position gone ${total.gone} · failed ${total.failed}`
      : `total · ${total.pointers} pointers · ${total.readable} readable at their position · ${total.pointers - total.readable} position gone — nothing written (--apply pins them)`,
  );
}

/** SV2c --repin-shared: pointers whose file is a SHARED object (pinned before SV2c) → their own copy, `file` replaced */
async function repin(admin: import("@supabase/supabase-js").SupabaseClient, S: typeof import("@/lib/saved/store")) {
  type Row = Pointer & { file: unknown };
  const rows: (Pointer & { file: import("@/lib/saved/model").SavedFile })[] = [];
  const { savedFileOf } = await import("@/lib/saved/model");
  for (let from = 0; from < 1_000_000; from += 1000) {
    let q = admin.from("saved_items").select("id, user_id, folder_id, item_id, media_index, file").gte("media_index", 0).not("file", "is", null).not("item_id", "is", null);
    if (account) q = q.eq("user_id", account);
    const { data, error } = await q.order("created_at", { ascending: true }).order("id", { ascending: true }).range(from, from + 999);
    if (error) throw new Error(`saved read: ${error.message}`);
    for (const r of (data ?? []) as Row[]) {
      const file = savedFileOf(r.file);
      if (file && S.isSharedSavedFile(file)) rows.push({ ...r, file });
    }
    if ((data ?? []).length < 1000) break;
  }
  const byAccount = new Map<string, typeof rows>();
  for (const r of rows) byAccount.set(r.user_id, [...(byAccount.get(r.user_id) ?? []), r]);
  console.log(`${apply ? "APPLY" : "DRY-RUN"} · --repin-shared · ${rows.length} pinned file${rows.length === 1 ? "" : "s"} on a shared object · ${byAccount.size} account${byAccount.size === 1 ? "" : "s"}${account ? ` (account ${short(account)})` : ""}`);
  if (!rows.length) return;
  const db = S.dbSaved(admin);
  const { parallel } = await import("@/lib/parallel");
  const total = { repinned: 0, moved: 0, failed: 0 };
  let left = limit;
  for (const [userId, list] of byAccount) {
    if (left <= 0) break;
    if (!apply) {
      console.log(`${short(userId)}  on a shared object ${list.length}`);
      continue;
    }
    const take = list.slice(0, left);
    left -= take.length;
    const n = { repinned: 0, moved: 0, failed: 0 };
    await parallel(take, 4, async (r) => {
      try {
        if ((await S.repinSharedFile(db, userId, r)) > 0) n.repinned++;
        else n.moved++;
      } catch (e) {
        n.failed++;
        console.warn(`repin ${r.item_id}#${r.media_index + 1}: ${bare(e instanceof Error ? e.message : String(e))}`);
      }
    });
    total.repinned += n.repinned;
    total.moved += n.moved;
    total.failed += n.failed;
    console.log(`${short(userId)}  repinned ${n.repinned}  moved meanwhile ${n.moved}  failed ${n.failed}${take.length < list.length ? `  (limit: ${list.length - take.length} left for a next run)` : ""}`);
  }
  console.log(
    apply
      ? `total · repinned ${total.repinned} · moved meanwhile ${total.moved} · failed ${total.failed}`
      : `total · ${rows.length} pinned files on a shared object — nothing written (--apply copies each to its own key and replaces its file)`,
  );
}

main().catch((e) => {
  console.error(bare(e instanceof Error ? e.message : String(e)));
  process.exit(1);
});

// Library view parity on the LIVE store (OP6 PR 3, 2026-12-07 — lib/trending/view.ts libraryViewOf). Read-only: the
// store source is built with a no-op `ask` (no copy is queued) and nothing is written. Prints counts only — never
// handles, names or captions. Needs the app's server env (NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY) and the
// account id:
//   npx tsx --env-file=.env.local scripts/trending-library-parity.mts <account uuid> [libraries, default 24]
// For the largest libraries and a spread of smaller ones, every library sort × Status × character × window:
//   TODAY  the library's pages as GET /api/trending/profiles/[h]/reels|posts answered them (stored.ts library(), every
//          page to the end — the page read up to 1,000 of them), then the page's own functions over the full items
//          (inLibrary, reelRowsOf, libRows; To do = window + Status To do)
//   VIEW   stored.ts libraryIndex (light rows, the same order and multipliers) → view.ts libraryViewOf
// plus the first page's full items: libraryItems(ids) against the page's items, field for field.
// Exit 0 = no difference.
import { storedSource } from "@/lib/trending/stored";
import { libraryViewOf } from "@/lib/trending/view";
import { isRetired } from "@/lib/charactersServer";
import { createAdminClient } from "@/lib/supabase/server";
import { inWindow, libRows, LIB_SORT_ORDER, ourCharactersOf, reelRowsOf, statusOfRow, type LibFilters, type MarkLite, type TrStatus } from "@/components/trending/trendingModel";
import { inLibrary } from "@/lib/trending/shape";
import type { TrendingItem, TrendingProfileLibrary } from "@/lib/trending/types";

const account = process.argv[2] ?? "";
if (!/^[0-9a-f-]{36}$/.test(account)) throw new Error("usage: trending-library-parity.mts <account uuid> [libraries]");
const want = Number(process.argv[3] ?? 24);
const admin = createAdminClient();
const src = storedSource(admin, { ask: () => {} });
const NOW = Date.now();
const t0 = Date.now();

const { data: charRows } = await admin.from("characters").select("id, name, settings, agency_names").eq("user_id", account).order("created_at", { ascending: false });
const chars = ourCharactersOf(((charRows ?? []) as { id: string; name: string; settings: unknown; agency_names?: unknown }[]).filter((r) => !isRetired(r.settings)));
const { data: markRows } = await admin.from("source_marks").select("source_key, character_id, run_id, marked_at, handle, network").eq("user_id", account).order("marked_at", { ascending: false }).limit(5000);
const marks = (markRows ?? []) as MarkLite[];

// the libraries: the largest, then every k-th of the rest
const { data: profs } = await admin.from("trending_profiles").select("handle, network, stored_reels, stored_posts").is("removed_at", null);
const libs: { handle: string; network: string; library: TrendingProfileLibrary; n: number }[] = [];
for (const p of (profs ?? []) as { handle: string; network: string; stored_reels: number | null; stored_posts: number | null }[]) {
  libs.push({ handle: p.handle, network: p.network, library: "reels", n: p.stored_reels ?? 0 });
  libs.push({ handle: p.handle, network: p.network, library: "posts", n: p.stored_posts ?? 0 });
}
libs.sort((a, b) => b.n - a.n);
const big = libs.slice(0, Math.ceil(want / 3));
const rest = libs.slice(big.length).filter((l) => l.n > 0);
const step = Math.max(1, Math.floor(rest.length / (want - big.length)));
const picked = [...big, ...rest.filter((_, i) => i % step === 0).slice(0, want - big.length)];

let combos = 0;
let diffs = 0;
let itemDiffs = 0;
let rowsSeen = 0;
let over1000 = 0;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
for (const lib of picked) {
  const libChars = [null, ...chars.slice(0, 3).map((c) => c.id)];
  for (const sort of LIB_SORT_ORDER) {
    const read = lib.library === "posts" ? src.profilePosts : src.profileReels;
    const today: TrendingItem[] = [];
    let cursor: string | undefined;
    do {
      const page = await read.call(src, lib.handle, { network: lib.network, sort, limit: 100, ...(cursor ? { cursor } : {}) });
      if (!page) break;
      today.push(...page.items);
      cursor = page.next_cursor ?? undefined;
    } while (cursor);
    const ix = await src.libraryIndex({ handle: lib.handle, network: lib.network, library: lib.library, sort });
    if (!ix) continue;
    rowsSeen += today.length;
    if (today.length > 1000) over1000++;
    const rows = reelRowsOf(today.filter(inLibrary), chars, null, marks);
    for (const character of libChars) {
      for (const status of ["todo", "done", "all"] as TrStatus[]) {
        for (const win of ["all", "month"] as const) {
          const f: LibFilters = { kind: lib.library, status, character, sort, win };
          const c = character ? (chars.find((x) => x.id === character) ?? null) : null;
          const want = libRows(rows, f, c, true, NOW).map((r) => r.item.id);
          const wantTodo = rows.filter((r) => inWindow(r, f.win, NOW) && statusOfRow(r, c) === "todo").length;
          const got = libraryViewOf(ix, f, chars, marks, NOW);
          combos++;
          if (!same(got.ids, want) || got.summary.todo !== wantTodo || got.summary.total !== rows.length) {
            diffs++;
            if (diffs <= 5) console.log(`DIFF ${lib.library} n=${today.length} ${sort} ${status} ${character ? "char" : "all"} ${win}: ids ${got.ids.length} vs ${want.length}, todo ${got.summary.todo} vs ${wantTodo}`);
          }
        }
      }
    }
    // the first page's full items, as the page got them
    const first = today.slice(0, 60);
    const full = await src.libraryItems({ handle: lib.handle, network: lib.network, library: lib.library, sort }, first.map((i) => i.id));
    if (!full || !same(full, first)) {
      itemDiffs++;
      if (itemDiffs <= 3) console.log(`ITEMS DIFF ${lib.library} ${sort}: ${full?.length ?? "null"} vs ${first.length}`);
    }
  }
}
console.log(`${picked.length} libraries (${over1000} over 1,000 — the page held only 1,000 of those), ${rowsSeen} rows read, ${combos} combinations: ${diffs} differences; first-page items: ${itemDiffs} differences · ${Math.round((Date.now() - t0) / 1000)} s`);
process.exit(diffs || itemDiffs ? 1 : 0);

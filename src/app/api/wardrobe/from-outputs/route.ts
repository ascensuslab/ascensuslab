import { NextRequest, NextResponse, after } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { actorOf } from "@/lib/team";
import { warmDisplayVariants } from "@/lib/thumb";
import { LinksNotSetUp, PathsNotSetUp } from "@/lib/wardrobeLinks";
import { readFromOutputsBody } from "@/lib/wardrobeFromOutputs";
import { saveOutputsToLibrary } from "@/lib/wardrobeFromOutputsServer";

// SV5 · the Studio's "Save to Library" (2026-12-06, Adam: an extracted outfit belongs in the Library, in her Clean folder;
// docs/LIBRARY.md "From the Studio"). The account's own Studio outputs → COPIED into the Library's storage (the originals
// never move) → one row each (kind outfit, folder "outfits"; the same output again → its row, nothing copied twice) → linked
// to her at the chosen Clean path. The logic: src/lib/wardrobeFromOutputs.ts.
//   POST { urls: string[] (1–50), character_id (a UUID, or null = no model), path? ("clean" when absent; "clean/<folder>…") }
//        → { items: WardrobeItem[] (one per url, with characters / paths), copied, already, character: { id, name } | null, path }
// Any person of the account (added_by / uploaded_by = the person). Service role, scoped by the account.
// 400 a bad body, a path outside her Clean, a file that is not a picture · 404 a character that is not the account's, a url
// that is not one of the account's generation pictures (nothing written), a source no longer on storage · 503 "run
// supabase/<file>.sql first" while the links' table / path column is missing · 500 on a storage or database error.
// RD1 (2026-12-06): the answer's `rawDone: { moved: [{ id, from }] }` — the extraction's raw photos of hers moved to her
// Raw's Done folder (the server finds them from the outputs' runs; the logic and its checks: wardrobeFromOutputs.ts).
// RD1c (2026-12-06, Adam: ≈ 10 s a save): every read at once (the core), the rows already filed in ONE read, the new rows
// in ONE insert (its sort read started with the reads), the size from the SOURCE's first 64 KB (the whole 2 MB probe only
// when those do not give it), the generations' stamps read beside the ownership read.
// RD1l (2026-12-06, Adam: a raw and its outfit are found at ANY time): each filed copy's `made_from` = the raw its output
// was extracted from (written only where null, only once the column is there), and the account's outfit index dropped.
// RD1p (2026-12-06, the audit): made_from = EVERY raw (uuid[] + made_from_checked, written where not checked); the new
// pairs ADDED to the account's cached index (dropped only when a filed copy's raws could not be told); the insert is
// conflict-safe — two saves of the same output at once: the late one's row comes back from the database ("already"),
// never a 500 on the unique (user_id, url) index.
// RD2a (2026-12-07): the deps and the save moved, unchanged, to src/lib/wardrobeFromOutputsServer.ts saveOutputsToLibrary —
// the Library's "Clean outfits" auto-save (src/lib/wardrobeCleanBatchServer.ts) files through the very same code.
// SV-U (2026-12-12, Adam: All outfits' Raw / Clean / Done for pictures with no model): `character_id: null` (explicit null;
// a missing or bad id is still the 404) = filed with NO link, path "clean" itself only (400 a folder) → no character read,
// `character: null`, each copy Unassigned Clean in All outfits; its raws' made_from / Done as for the Clean-outfits auto-save
// (docs/changes/2026-12-12-sv-unassigned.md).

export async function POST(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  const read = readFromOutputsBody(await req.json().catch(() => null));
  if ("error" in read) return NextResponse.json({ error: read.error }, { status: read.status });
  try {
    const out = await saveOutputsToLibrary(createAdminClient(), { id: user.id, ownerIds: user.ownerIds, actor: actorOf(user) }, read.ok);
    if ("error" in out) return NextResponse.json({ error: out.error }, { status: out.status });
    // RD1h: once the answer is sent, Cloudflare is asked for each filed outfit's display variant (the url the "See extracted
    // outfit" Lightbox shows, thumb.ts displayUrl) so its cold transform happens now, not when Adam opens it; never awaited
    // here, errors swallowed, bounded, no retries
    const filedUrls = out.items.map((it) => it.url);
    after(() => warmDisplayVariants(filedUrls).then(() => undefined, () => undefined));
    return NextResponse.json(out);
  } catch (e) {
    if (e instanceof LinksNotSetUp || e instanceof PathsNotSetUp) return NextResponse.json({ error: e.message }, { status: 503 });
    return failed(e);
  }
}

// Copy a character (MK1, 2026-12-21 — Bartolic: "new model to add as well - emma, it's isa but for french market …
// basically isa"): a NEW character with the source's references (the 18 slots, her sheets, extras, candid photos, every
// no-background copy), her turn and its videos, her templates, her card cover, her description and video defaults, her
// Krea 2 LoRAs and her Library outfits (the same wardrobe items, linked to her too). Every file is COPIED into the new
// character's own folder (characters/{user}/{new id}/…) with R2's server-side copy — byte for byte, nothing re-encoded
// (originals are sacred) — so the two never share a file and nothing of the source changes.
// Not copied: her generations, Saved content and History (the new one starts with her own empty Saved folder, made the
// app's way — CF1), her agency names (the new one gets her own: --agency, default her name), her Content Tracker model,
// her sheet builds. Her Native Export settings come along with the country set to her market (--market) and the city
// left to chance in it, unless the market is the source's own.
//   npx tsx scripts/copy-character.mts --from <id | name> --name Emma [--market fr] [--agency Emma] [--user UUID]
//       DRY (the default): prints what would be made and copied; nothing is written anywhere
//   npx tsx scripts/copy-character.mts … --apply
//       writes it. Safe to run again: the character made by an earlier run (same name, settings.copied_from = the
//       source) is finished instead of a second one being made; a file already copied is not copied again; a picture
//       already recorded is not recorded twice.
// Env (.env.local is read when present, values are never printed): NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
// R2_ENDPOINT, CLOUDFLARE_R2_ACCESS_KEY_ID, CLOUDFLARE_R2_SECRET_ACCESS_KEY, R2_BUCKET (default "ascensuslab").
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CopyObjectCommand, HeadObjectCommand, ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import { createClient } from "@supabase/supabase-js";
import { isMarket, marketName, type MarketKey } from "@/lib/markets";
import { characterFolder, dbSaved } from "@/lib/saved/store";
import { storageKeySegments } from "@/lib/storagePath";

const ROOT = resolve(import.meta.dirname, "..");
const TEAM = "561c2781-1ac1-4914-8501-82ccb4669f37";
const ENV = resolve(ROOT, ".env.local");
if (existsSync(ENV)) {
  for (const line of readFileSync(ENV, "utf8").split("\n")) {
    const m = /^([A-Z0-9_]+)=([^#\n]*)/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^"|"$/g, "").split(/\s/)[0];
  }
}
const arg = (name: string): string | null => (process.argv.includes(name) ? (process.argv[process.argv.indexOf(name) + 1] ?? null) : null);
const apply = process.argv.includes("--apply");
const from = arg("--from");
const name = arg("--name")?.trim() ?? "";
const user = arg("--user") ?? TEAM;
const marketArg = arg("--market");
if (!from || !name) throw new Error("usage: --from <id | name> --name <new name> [--market fr] [--agency <name>] [--apply]");
if (marketArg !== null && !isMarket(marketArg)) throw new Error(`--market must be a market key (us, fr, es, uk, de, it, nl, pt)`);
const market: MarketKey | null = marketArg as MarketKey | null;
const agency = (arg("--agency") ?? name).trim();

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const s3 = new S3Client({
  region: "auto",
  endpoint: process.env.R2_ENDPOINT,
  credentials: { accessKeyId: process.env.CLOUDFLARE_R2_ACCESS_KEY_ID ?? "", secretAccessKey: process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY ?? "" },
});
const BUCKET = process.env.R2_BUCKET ?? "ascensuslab";

type Row = Record<string, unknown>;
const must = <T,>(r: { data: T | null; error: { message: string } | null }, what: string): T => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data as T;
};
const without = (o: Row, keys: readonly string[]): Row => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

// ── the source ──
const sources = must<Row[]>(await admin.from("characters").select("*").eq("user_id", user).eq(isUuid(from) ? "id" : "name", from), "the source");
if (sources.length !== 1) throw new Error(`the source: ${sources.length} characters match ${from}`);
const src = sources[0];
const srcId = String(src.id);
const srcPrefix = `characters/${user}/${srcId}/`;
const assets = must<Row[]>(await admin.from("character_assets").select("*").eq("user_id", user).eq("character_id", srcId).order("sort").order("created_at"), "her pictures");
const outfits = must<Row[]>(await admin.from("wardrobe_character_items").select("*").eq("user_id", user).eq("character_id", srcId), "her Library outfits");

// ── the new one: made by an earlier run, else made now (with no pictures yet) ──
const same = must<Row[]>(await admin.from("characters").select("id, settings").eq("user_id", user).ilike("name", name), "the name");
const earlier = same.find((r) => (r.settings as Row | null)?.copied_from && ((r.settings as Row).copied_from as Row).id === srcId);
if (same.length && !earlier) throw new Error(`a character called ${name} already exists (not a copy of ${String(src.name)}): nothing written`);

const srcSettings = (src.settings ?? {}) as Row;
/** her settings, the source's: minus what is hers alone (the Content Tracker model, sheet builds, retired), the market
 *  and its Native Export country set, the copy marked */
function settingsOf(id: string): Row {
  const out: Row = without(srcSettings, ["ct_model", "sheet_builds", "retired", "copied_from"]);
  if (typeof out.card_cover === "string") out.card_cover = moved(out.card_cover, id);
  if (market) out.market = market;
  const ne = out.native_export as Row | undefined;
  if (ne && market && ne.country !== market) out.native_export = { ...ne, country: market, city: null };
  out.copied_from = { id: srcId, name: src.name, at: new Date().toISOString() };
  return out;
}

/** a URL under the source's folder → the same file under the new one's (any other URL stays as it is) */
function moved(url: string, id: string): string {
  const k = keyOf(url);
  return k && k.startsWith(srcPrefix) ? url.replace(`/${srcPrefix}`, `/characters/${user}/${id}/`) : url;
}
function keyOf(url: unknown): string | null {
  const seg = storageKeySegments(url);
  return seg ? seg.join("/") : null;
}

// every file of hers the new one points at: her pictures, her turn (every frame under its base), its videos, her
// templates, her card cover, her thumbnail
const urls = new Set<string>();
for (const a of assets) for (const k of ["url", "nobg_url"]) if (typeof a[k] === "string") urls.add(a[k] as string);
const turn = (src.turn ?? null) as Row | null;
for (const v of (turn?.videos as Row[] | undefined) ?? []) for (const k of ["url", "h264", "poster"]) if (typeof v[k] === "string") urls.add(v[k] as string);
for (const v of Object.values((src.templates ?? {}) as Row)) if (typeof v === "string") urls.add(v);
if (typeof srcSettings.card_cover === "string") urls.add(srcSettings.card_cover);
if (typeof src.avatar_url === "string") urls.add(src.avatar_url);
const keys = new Set<string>();
for (const u of urls) {
  const k = keyOf(u);
  if (k?.startsWith(srcPrefix)) keys.add(k);
}
const turnBase = keyOf(turn?.base);
if (turnBase?.startsWith(srcPrefix)) {
  let token: string | undefined;
  do {
    const page = await s3.send(new ListObjectsV2Command({ Bucket: BUCKET, Prefix: turnBase, ContinuationToken: token }));
    for (const o of page.Contents ?? []) if (o.Key) keys.add(o.Key);
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
}
const outside = [...urls].filter((u) => !keyOf(u)?.startsWith(srcPrefix));

console.log(`${String(src.name)} (${srcId}) → ${name}${market ? ` · market ${marketName(market)}` : ""} · agency name ${agency}`);
console.log(`  ${assets.length} pictures · ${keys.size} files to copy · ${outfits.length} Library outfits · turn ${turn ? "yes" : "no"} · templates ${Object.keys((src.templates ?? {}) as Row).length}`);
if (outside.length) console.log(`  ${outside.length} files outside her folder stay where they are`);
if (earlier) console.log(`  finishing the copy made earlier: ${String(earlier.id)}`);
if (!apply) {
  console.log("DRY: nothing written (--apply writes it)");
  process.exit(0);
}

// ── write ──
const id = earlier
  ? String(earlier.id)
  : String(
      must<Row>(
        await admin
          .from("characters")
          .insert({ user_id: user, name, gender: src.gender, notes: src.notes ?? "", extra: src.extra ?? "", settings: { copied_from: { id: srcId, name: src.name, at: new Date().toISOString() } } })
          .select("id")
          .single(),
        "the new character",
      ).id,
    );
console.log(`  character ${id}`);

// the files, copied server-side (a file already there is left alone)
let copied = 0;
let there = 0;
const queue = [...keys];
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (let k = queue.shift(); k; k = queue.shift()) {
      const to = `characters/${user}/${id}/${k.slice(srcPrefix.length)}`;
      const exists = await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: to })).then(
        () => true,
        () => false,
      );
      if (exists) {
        there++;
        continue;
      }
      await s3.send(new CopyObjectCommand({ Bucket: BUCKET, Key: to, CopySource: `${BUCKET}/${k.split("/").map(encodeURIComponent).join("/")}`, MetadataDirective: "COPY" }));
      copied++;
    }
  }),
);
console.log(`  files: ${copied} copied, ${there} already there`);

// her row: everything but the pictures
const movedTurn = turn
  ? {
      ...turn,
      base: moved(String(turn.base), id),
      ...(Array.isArray(turn.videos) ? { videos: (turn.videos as Row[]).map((v) => Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === "string" ? moved(x, id) : x]))) } : {}),
    }
  : null;
const movedTemplates = src.templates ? Object.fromEntries(Object.entries(src.templates as Row).map(([k, v]) => [k, typeof v === "string" ? moved(v, id) : v])) : null;
must(
  await admin
    .from("characters")
    .update({
      settings: settingsOf(id),
      height_cm: src.height_cm ?? null,
      template_id: src.template_id ?? null,
      default_outfit_id: src.default_outfit_id ?? null,
      avatar_url: typeof src.avatar_url === "string" ? moved(src.avatar_url, id) : null,
      turn: movedTurn,
      templates: movedTemplates,
      agency_names: agency ? [agency] : [],
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("user_id", user)
    .select("id")
    .single(),
  "her row",
);

// her pictures (one already recorded — the same file — is left alone)
const have = new Set(must<Row[]>(await admin.from("character_assets").select("url").eq("character_id", id), "her pictures so far").map((r) => String(r.url)));
const rows = assets
  .map((a): Row => {
    return { ...without(a, ["id", "created_at", "character_id"]), character_id: id, url: moved(String(a.url), id), nobg_url: typeof a.nobg_url === "string" ? moved(a.nobg_url, id) : null };
  })
  .filter((r) => !have.has(String(r.url)));
// in her order (her ★ and slots are the source's: one per kind / slot there, so one here)
for (const r of rows) must(await admin.from("character_assets").insert(r).select("id").single(), `the picture ${String(r.label ?? r.name ?? "")}`);
console.log(`  pictures: ${rows.length} recorded, ${assets.length - rows.length} already there`);

// her Library outfits: the same wardrobe items, linked to her too
if (outfits.length) {
  const links = outfits.map((o) => ({ ...o, character_id: id }));
  must(await admin.from("wardrobe_character_items").upsert(links, { onConflict: "item_id,character_id", ignoreDuplicates: true }).select("item_id"), "her Library outfits");
  console.log(`  Library outfits: ${outfits.length} linked`);
}

// her Saved folder, the app's way (CF1)
const folder = await characterFolder(dbSaved(admin), user, { id, name });
console.log(`  Saved folder: ${folder.name}`);
console.log("done");

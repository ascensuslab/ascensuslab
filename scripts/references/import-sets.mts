// Import the 2026-11-10 reference sets into the app by slot (reference slots, SL5 — opus5-changes/2026-11-11-reference-slots/
// DECISIONS.md 4; Daniel, 2026-11-11: "delete old pics like only what we discussed will go in final references").
//   npx tsx scripts/references/import-sets.mts --dry-run [--only Aria]     lists everything, writes nothing
//   npx tsx scripts/references/import-sets.mts --go [--only Aria]          Fable runs it, on Daniel's word
// For each character of the team account: every kept picture NN.png goes up UNCHANGED under her refs/ folder (the bytes
// are the file's; md5-checked against the named set), its no-background copy goes up beside it (cut to her outline, so
// she fills a tile), and the row is recorded through addCharacterAsset — 01–18 into their slots, 19 and up as extras
// labelled from the named file. Then her templates (the eight sheets) and her height are recorded, and every reference
// row she had BEFORE this run is deleted: ROWS only — no file is ever deleted, moved or rewritten (originals are sacred).
// Idempotent: a key carries its content hash, a picture already recorded under that URL is skipped, and old rows are
// the ones that are not from this import. Reads .env.local itself; values are never printed.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";
import { SLOT_COUNT, slotDef } from "@/lib/characterSlots";

const ROOT = resolve(import.meta.dirname, "../..");
const SETS = resolve(ROOT, "opus5-changes/2026-11-10-references");
const TEAM = "561c2781-1ac1-4914-8501-82ccb4669f37";
const TAG = "set-2026-11-10";
/** folder → the character's name in the app · height (Daniel, 2026-11-11) */
const WHO: { folder: string; app: string; cm: number }[] = [
  { folder: "Anna-Lush", app: "Anna Lush", cm: 168 },
  { folder: "Aria", app: "Aria", cm: 166 },
  { folder: "Katzu", app: "Katzu", cm: 166 },
  { folder: "Elena", app: "Elena", cm: 162 },
  { folder: "Isa", app: "Ember", cm: 165 },
  { folder: "Elena", app: "Valentine", cm: 162 }, // she shares Elena's face and set (DECISIONS.md 4)
];
const TEMPLATE_KEYS: Record<string, string> = { "1_face": "face", "2_angles": "angles", "3_expressions": "expressions", "4_body": "body", "5_poses": "poses", "6_upper-body": "upper-body", "7_character": "character", "8_everything": "everything" };

for (const line of readFileSync(resolve(ROOT, ".env.local"), "utf8").split("\n")) {
  const m = /^([A-Z0-9_]+)=([^#\n]*)/.exec(line);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^"|"$/g, "").split(/\s/)[0];
}
const go = process.argv.includes("--go");
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : null;
if (!go && !process.argv.includes("--dry-run")) { console.error("say --dry-run or --go"); process.exit(2); }

const { putBytesToR2 } = await import("@/lib/r2");
const { addCharacterAsset } = await import("@/lib/charactersServer");
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const sha8 = (b: Buffer) => createHash("sha256").update(b).digest("hex").slice(0, 8);
const md5 = (b: Buffer) => createHash("md5").update(b).digest("hex");
const pretty = (s: string) => { const t = s.replace(/-/g, " ").replace(/\s+/g, " ").trim(); return t.charAt(0).toUpperCase() + t.slice(1); };

const { data: daniel } = await admin.from("profiles").select("id").eq("username", "daniel").maybeSingle();
const { data: chars, error: ce } = await admin.from("characters").select("id, name").eq("user_id", TEAM);
if (ce || !chars) throw new Error("characters could not be read: " + ce?.message);
let failed = 0;

for (const w of WHO) {
  if (only && only.toLowerCase() !== w.app.toLowerCase()) continue;
  const c = chars.find((x) => x.name.toLowerCase() === w.app.toLowerCase());
  if (!c) { console.log(`\n${w.app}: NOT FOUND in the team account`); failed++; continue; }
  const dir = resolve(SETS, `${w.folder}-clean-numbered`);
  const named = resolve(SETS, `${w.folder}-reference-set-2026-11-10`);
  const nobgDir = resolve(SETS, `${w.folder}-no-background`);
  const nums = readdirSync(dir).filter((f) => /^\d\d\.png$/.test(f)).sort();
  const namedFiles = readdirSync(named).filter((f) => /^\d\d_.+\.png$/.test(f));
  const { data: before, error: be } = await admin.from("character_assets").select("id, role, url, name, label, slot, is_default").eq("character_id", c.id);
  if (be) throw new Error(be.message);
  const prefix = `characters/${TEAM}/${c.id}/refs/${TAG}-`;
  const mine = (before ?? []).filter((r) => String(r.url).includes(`/${prefix}`));
  const old = (before ?? []).filter((r) => !String(r.url).includes(`/${prefix}`));
  console.log(`\n${w.app} (${c.id.slice(0, 8)}) ← ${w.folder}: ${nums.length} pictures; in the app now: ${before?.length ?? 0} rows (${mine.length} from this import, ${old.length} old)`);

  for (const f of nums) {
    const nn = f.slice(0, 2); const n = Number(nn);
    const bytes = readFileSync(resolve(dir, f));
    const nf = namedFiles.find((x) => x.startsWith(nn + "_"));
    if (!nf) { console.log(`  ${nn}: no named file`); failed++; continue; }
    // Katzu's 08–10 were redrawn on 2026-11-11 and written to both folders; any other difference is an error
    if (md5(readFileSync(resolve(named, nf))) !== md5(bytes)) { console.log(`  ${nn}: differs from ${nf}`); failed++; continue; }
    const meta = await sharp(bytes).metadata();
    const key = `${prefix}${nn}-${sha8(bytes)}.png`;
    const base = process.env.CLOUDFLARE_R2_PUBLIC_URL?.replace(/\/+$/, "");
    const have = mine.find((r) => String(r.url).endsWith(key));
    const slot = n <= SLOT_COUNT ? n : null;
    const label = slot ? slotDef(slot)!.name : pretty(nf.replace(/^\d\d_[a-z]+_/, "").replace(/\.png$/, ""));
    const nobgSrc = resolve(nobgDir, f);
    if (!existsSync(nobgSrc)) { console.log(`  ${nn}: no no-background copy`); failed++; continue; }
    if (have) { console.log(`  ${nn} ${slot ? "slot" : "extra"} "${label}": already in`); continue; }
    if (!go) { console.log(`  ${nn} → ${slot ? `slot ${nn}` : `extra "${label}"`}  ${meta.width}×${meta.height}  ${(bytes.length / 1048576).toFixed(1)} MB  ${base ? "" : "(storage base from the brand)"}`); continue; }
    const cut = await sharp(readFileSync(nobgSrc)).trim({ threshold: 6 }).extend({ top: 8, bottom: 8, left: 8, right: 8, background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
    const up = await putBytesToR2(key, bytes, "image/png");
    const cp = await putBytesToR2(`${prefix}${nn}-${sha8(bytes)}.nobg-${sha8(cut)}.png`, cut, "image/png");
    const r = await addCharacterAsset(admin, TEAM, {
      characterId: c.id, role: slot ? (slot === 1 ? "face" : slot === 8 ? "body" : "extra") : "extra", url: up.url, name: nf, width: meta.width ?? null, height: meta.height ?? null,
      makeDefault: false, label: slot ? undefined : label, addedBy: daniel?.id ?? null, slot, replace: slot ? true : undefined, nobgUrl: cp.url,
    });
    if (!("asset" in r) && !(r as { ok?: boolean }).ok) { console.log(`  ${nn}: REFUSED`, JSON.stringify(r).slice(0, 200)); failed++; continue; }
    console.log(`  ${nn} → ${slot ? `slot ${nn}` : `extra "${label}"`}  in`);
  }

  // her templates and her height
  const tdir = resolve(SETS, `${w.folder}-templates`);
  const templates: Record<string, string> = {};
  for (const [file, key] of Object.entries(TEMPLATE_KEYS)) {
    const p = resolve(tdir, `${file}.png`);
    if (!existsSync(p)) { console.log(`  template ${key}: missing file`); continue; }
    if (!go) { console.log(`  template ${key} ← ${file}.png`); continue; }
    const jpg = await sharp(readFileSync(p)).flatten({ background: "#ffffff" }).jpeg({ quality: 92, chromaSubsampling: "4:4:4" }).toBuffer();
    templates[key] = (await putBytesToR2(`characters/${TEAM}/${c.id}/templates/${TAG}-${key}-${sha8(jpg)}.jpg`, jpg, "image/jpeg")).url;
  }
  if (go) {
    const { error } = await admin.from("characters").update({ height_cm: w.cm, templates }).eq("id", c.id);
    if (error) { console.log("  height / templates NOT saved:", error.message); failed++; } else console.log(`  height ${w.cm} cm, ${Object.keys(templates).length} templates saved`);
  } else console.log(`  height ${w.cm} cm`);

  // the pictures she had before: rows only
  if (old.length) {
    console.log(`  old rows to delete (rows only, files stay): ${old.length}`);
    for (const r of old) console.log(`    ${r.id.slice(0, 8)} ${r.role}${r.is_default ? " ★" : ""} ${r.label ?? r.name ?? ""}`.slice(0, 110));
    if (go) {
      const { data: after } = await admin.from("character_assets").select("id, slot").eq("character_id", c.id).not("slot", "is", null);
      if ((after?.length ?? 0) < SLOT_COUNT) { console.log(`  NOT deleting: only ${after?.length ?? 0} of ${SLOT_COUNT} slots are filled`); failed++; continue; }
      const { error, count } = await admin.from("character_assets").delete({ count: "exact" }).in("id", old.map((r) => r.id));
      if (error) { console.log("  delete failed:", error.message); failed++; } else console.log(`  deleted ${count} old rows`);
    }
  }
}
console.log(failed ? `\n${failed} problems` : go ? "\ndone" : "\ndry run: nothing was written");
process.exit(failed ? 1 : 0);

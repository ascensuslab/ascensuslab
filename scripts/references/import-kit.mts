// Put the reference kit into the app: the three templates a character has since 2026-11-13 (TP1; Daniel: "now remove all
// other templates and just add these 3"). kit.py makes the pictures; this records them in characters.templates.
//   npx tsx scripts/references/import-kit.mts --dry-run [--only Aria]     lists everything, writes nothing
//   npx tsx scripts/references/import-kit.mts --go [--only Aria]          step 1: the three files go up UNCHANGED (the bytes
//                                                                         are the PNG's) and their keys are ADDED to her
//                                                                         templates; the eight old keys stay, so the code
//                                                                         that is live keeps showing what it shows
//   npx tsx scripts/references/import-kit.mts --go --only-kit             step 2, after TP1 is live: her templates become
//                                                                         exactly the three kit keys. ROWS only: no file is
//                                                                         deleted, moved or rewritten (originals are sacred)
// A file's name carries its size and content hash (kit-2026-11-13-<key>-<W>x<H>-<sha8>.png): the app reads the picture's
// ratio from it, and a second run uploads nothing new. Fable runs it, on Daniel's word. Reads .env.local itself; values
// are never printed.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";

const ROOT = resolve(import.meta.dirname, "../..");
const KITS = resolve(ROOT, "opus5-changes/2026-11-10-references/three-quarter/templates");
const TEAM = "561c2781-1ac1-4914-8501-82ccb4669f37";
const TAG = "kit-2026-11-13";
/** folder → the character's name in the app */
const WHO: { folder: string; app: string }[] = [
  { folder: "anna", app: "Anna Lush" },
  { folder: "aria", app: "Aria" },
  { folder: "katzu", app: "Katzu" },
  { folder: "elena", app: "Elena" },
  { folder: "isa", app: "Isa" },
  { folder: "elena", app: "Valentine" }, // Daniel, 2026-11-13: "valentine and elena are the same"
];
/** the template's key (characterSlots SLOT_TEMPLATES) → kit.py's file */
const FILES: Record<string, string> = {
  bodies: "body close (front · side · back).png",
  "face-front": "face front.png",
  faces: "faces 2x2 (smile · three-quarter · profiles).png",
};

for (const line of readFileSync(resolve(ROOT, ".env.local"), "utf8").split("\n")) {
  const m = /^([A-Z0-9_]+)=([^#\n]*)/.exec(line);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^"|"$/g, "").split(/\s/)[0];
}
const go = process.argv.includes("--go");
const onlyKit = process.argv.includes("--only-kit");
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : null;
if (!go && !process.argv.includes("--dry-run")) { console.error("say --dry-run or --go"); process.exit(2); }

const { putBytesToR2 } = await import("@/lib/r2");
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const sha8 = (b: Buffer) => createHash("sha256").update(b).digest("hex").slice(0, 8);
const { data: chars, error: ce } = await admin.from("characters").select("id, name, templates").eq("user_id", TEAM);
if (ce || !chars) throw new Error("characters could not be read: " + ce?.message);
let failed = 0;

for (const w of WHO) {
  if (only && only.toLowerCase() !== w.app.toLowerCase()) continue;
  const c = chars.find((x) => x.name.toLowerCase() === w.app.toLowerCase());
  if (!c) { console.log(`\n${w.app}: NOT FOUND in the team account`); failed++; continue; }
  const have: Record<string, string> = c.templates && typeof c.templates === "object" && !Array.isArray(c.templates) ? { ...(c.templates as Record<string, string>) } : {};
  console.log(`\n${w.app}  (${c.id.slice(0, 8)})  templates now: ${Object.keys(have).join(", ") || "none"}`);

  if (onlyKit) {
    const kit = Object.fromEntries(Object.keys(FILES).filter((k) => typeof have[k] === "string" && have[k].includes(`/templates/${TAG}-`)).map((k) => [k, have[k]]));
    const drop = Object.keys(have).filter((k) => !(k in kit));
    if (Object.keys(kit).length !== Object.keys(FILES).length) { console.log("  NOT touched: a kit picture is not recorded yet (run step 1 first)"); failed++; continue; }
    console.log(`  keys to drop (the row's keys only, files stay): ${drop.join(", ") || "none"}`);
    if (go && drop.length) {
      const { error } = await admin.from("characters").update({ templates: kit }).eq("id", c.id);
      if (error) { console.log("  NOT saved:", error.message); failed++; } else console.log("  templates = bodies, face-front, faces");
    }
    continue;
  }

  const add: Record<string, string> = {};
  for (const [key, file] of Object.entries(FILES)) {
    const p = resolve(KITS, w.folder, file);
    if (!existsSync(p)) { console.log(`  ${key}: missing file ${file}`); failed++; continue; }
    const png = readFileSync(p);
    const { width, height } = await sharp(png).metadata();
    const name = `${TAG}-${key}-${width}x${height}-${sha8(png)}.png`;
    if (!go) { console.log(`  ${key} ← ${file}  →  templates/${name}  (${(png.length / 1e6).toFixed(1)} MB)`); continue; }
    add[key] = (await putBytesToR2(`characters/${TEAM}/${c.id}/templates/${name}`, png, "image/png")).url;
    console.log(`  ${key} up: templates/${name}`);
  }
  if (go && Object.keys(add).length === Object.keys(FILES).length) {
    const { error } = await admin.from("characters").update({ templates: { ...have, ...add } }).eq("id", c.id);
    if (error) { console.log("  NOT saved:", error.message); failed++; } else console.log(`  recorded beside the ${Object.keys(have).filter((k) => !(k in add)).length} older keys`);
  }
}
console.log(failed ? `\n${failed} problems` : go ? "\ndone" : "\ndry run: nothing was written");
process.exit(failed ? 1 : 0);

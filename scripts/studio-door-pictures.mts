// The Studio's front door pictures (round 11, SR1 2026-10-31 — CHANGES §2.2: "9:16 stills of real outputs, not the model
// cards"). Run: `npx tsx scripts/studio-door-pictures.mts [source dir]`. One WebP per tile, 360 × 640 (9:16; the tile
// draws it 158 × 280, so 2× and a little), centre-cropped like the tile's `object-fit: cover`, ≤ 120 KB each (refused
// otherwise). The default source is the designer's round 11 media (design/ is never committed — round 10's mock stills,
// placeholders until Daniel drops real outputs in public/studio/door/ under the same names). Idempotent: a file whose
// bytes would not change is left alone.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const SRC = process.argv[2] ?? join(ROOT, "design/2026-10-31-saturday-studio-brief/handoff/studio-round-11/design/media");
const OUT = join(ROOT, "public/studio/door");
// the tile → its still (Main.dc.html: picWan, picSd, picImage, picCarousel)
const PICS: Record<string, string> = { wan: "out-069f-1.jpg", seedance: "pick-239d.jpg", image: "v8.jpg", carousel: "q1.jpg" };
const MAX_BYTES = 120 * 1024;

mkdirSync(OUT, { recursive: true });
let bad = 0;
for (const [mode, file] of Object.entries(PICS)) {
  const buf = await sharp(readFileSync(join(SRC, file))).rotate().resize(360, 640, { fit: "cover", position: "centre" }).webp({ quality: 78 }).toBuffer();
  const to = join(OUT, `${mode}.webp`);
  const same = existsSync(to) && readFileSync(to).equals(buf);
  if (!same && buf.length <= MAX_BYTES) writeFileSync(to, buf);
  if (buf.length > MAX_BYTES) bad++;
  console.log(`${buf.length > MAX_BYTES ? "TOO BIG" : same ? "same" : "wrote"}  public/studio/door/${mode}.webp  360×640  ${(buf.length / 1024).toFixed(1)} KB  ← ${file}`);
}
process.exit(bad ? 1 : 0);

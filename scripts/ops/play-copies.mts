// VL1 (2026-12-14) — the playback copies of videos stored before the settle made them (lib/playCopy.ts: a light H.264
// copy with its index first, `<video key>.play.mp4`, shown by the players instead of a heavy original; the original is
// only ever read). Video URLs on stdin, one per line. Dry run by default: each video's size, facts and whether it would
// get a copy — nothing written. `--write` makes the copies (ensurePlayCopy: If-None-Match, never over a key that exists).
// Writes only on Bartolic's word. Env: R2_ENDPOINT, CLOUDFLARE_R2_ACCESS_KEY_ID / _SECRET_ACCESS_KEY, the brand's
// CLOUDFLARE_R2_PUBLIC_URL (else the brand's storage URL), R2_BUCKET; ffmpeg = ffmpeg-static as on Vercel, or
// PLAY_COPY_FFMPEG (a system ffmpeg, where the network needs a proxy the static build cannot use).
//   npx tsx scripts/ops/play-copies.mts [--write] < urls.txt

import { playCopyWay } from "@/lib/playCopy";
import { ensurePlayCopy, playCopyPlan } from "@/lib/playCopyServer";

const write = process.argv.includes("--write");
const urls = (await new Promise<string>((r) => {
  let s = "";
  process.stdin.on("data", (d) => (s += d));
  process.stdin.on("end", () => r(s));
}))
  .split(/\s+/)
  .filter((u) => u.startsWith("https://"));

let need = 0, has = 0, fine = 0, made = 0, failed = 0;
for (const u of urls) {
  const plan = await playCopyPlan(u);
  const name = u.split("/").slice(-3).join("/");
  if (!plan) {
    console.log(`skip   ${name} (not a video of our own folders, or unreadable)`);
    continue;
  }
  const f = plan.facts;
  const words = f ? `${(plan.bytes / 1048576).toFixed(1)} MB ${f.codec} ${f.width}x${f.height} ${f.mbps?.toFixed(1)} Mbit/s${f.lateIndex ? " index-at-end" : ""}` : "";
  if (plan.has) {
    has++;
    console.log(`has    ${name}`);
  } else if (!f) {
    failed++;
    console.log(`UNREAD ${name} ${(plan.bytes / 1048576).toFixed(1)} MB (its facts could not be read)`);
  } else if (!plan.reason) {
    fine++;
    console.log(`fine   ${name} ${words}`);
  } else if (!write) {
    need++;
    console.log(`would  ${name} ${words} — ${plan.reason} → ${playCopyWay(f, plan.bytes)}`);
  } else {
    const r = await ensurePlayCopy(u);
    if (r?.made) made++;
    else failed++;
    console.log(`${r?.made ? "made  " : "FAILED"} ${name} ${words}`);
  }
}
console.log(`\n${urls.length} videos: ${has} have a copy, ${fine} play well as they are, ${write ? `${made} made, ${failed} failed` : `${need} would get one, ${failed} unreadable (dry run: nothing written)`}`);

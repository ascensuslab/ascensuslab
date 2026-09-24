// Gate 1: re-caption real bulk sources (that hold stored Grok captions) with
// the new OpenRouter/Gemini module, one Describe, one carousel plan. Pennies.
import { readFileSync, writeFileSync } from "node:fs";
for (const l of readFileSync(".env.local", "utf8").split("\n")) {
  const m = l.match(/^([A-Z0-9_]+)=([^#\n]*)/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().split(/\s/)[0];
}
const { createClient } = await import("@supabase/supabase-js");
const { captionForCharacter, describeImage } = await import("@/lib/openrouter");
const { planCarousel } = await import("@/lib/carouselPlan");
const { fetchAsDataUri } = await import("@/lib/atlas");
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

const { data: batches } = await sb.from("bulk_batches").select("id, params, created_at").order("created_at", { ascending: false }).limit(40);
type Batch = { id: string; params: { kind?: string; features?: string; showcase?: boolean } | null };
const imgBatches = ((batches ?? []) as Batch[]).filter((b) => b.params?.kind !== "video" && b.params?.features && !b.params?.showcase);
const feats: Record<string, string> = Object.fromEntries(imgBatches.map((b) => [b.id, b.params!.features as string]));
const { data: items } = await sb.from("bulk_items").select("batch_id, source_url, prompt, created_at")
  .in("batch_id", imgBatches.map((b) => b.id)).not("prompt", "is", null).order("created_at", { ascending: false }).limit(200);
type Item = { batch_id: string; source_url: string; prompt: string | null };
const seen = new Set<string>(); const picks: Item[] = [];
for (const it of (items ?? []) as Item[]) { if (!seen.has(it.source_url) && it.prompt?.trim()) { seen.add(it.source_url); picks.push(it); } if (picks.length >= 20) break; }
console.log(`A/B on ${picks.length} sources from ${imgBatches.length} image batches`);

type Row = { src: string; features: string; grok: string | null; gemini: string; ok: boolean; refused: boolean; usd: number; ms: number };
const t0 = Date.now(); let usd = 0; const rows: Row[] = [];
let i = 0; const worker = async () => { while (i < picks.length) { const it = picks[i++]; const s = Date.now();
  const r = await captionForCharacter(it.source_url, feats[it.batch_id]);
  const ms = Date.now() - s; if (r.ok) usd += r.usd;
  rows.push({ src: it.source_url, features: feats[it.batch_id], grok: it.prompt, gemini: r.ok ? r.caption : `ERROR ${r.status}: ${r.error}${r.refused ? " [REFUSED]" : ""}`, ok: r.ok, refused: !r.ok && !!r.refused, usd: r.ok ? r.usd : 0, ms });
  console.log(`  ${rows.length}/${picks.length} ${r.ok ? "ok" : "FAIL"} ${ms}ms ${r.ok ? "$" + r.usd.toFixed(4) : r.error.slice(0, 80)}`);
} };
if (!process.env.AB_SKIP_CAPTIONS) await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
const ok = rows.filter((r) => r.ok).length, refused = rows.filter((r) => r.refused).length;
console.log(`\ncaptions: ${ok}/${rows.length} ok, ${refused} refused, $${usd.toFixed(4)} total ($${(usd / Math.max(ok, 1)).toFixed(4)}/caption), avg ${Math.round(rows.reduce((a, r) => a + r.ms, 0) / rows.length)} ms, wall ${((Date.now() - t0) / 1000).toFixed(0)} s`);

// Describe (1 call)
const d = await describeImage(picks[0].source_url, "Write one plain, factual sentence describing what is in this image.");
console.log("\ndescribe:", d.ok ? `ok $${d.usd.toFixed(4)} — ${d.caption.slice(0, 160)}` : `FAIL ${d.error}`);
// Carousel plan (1 call) on the same photo
const src = await fetchAsDataUri(picks[0].source_url);
const p = src.ok ? await planCarousel(src.dataUri) : { ok: false as const, error: src.error };
console.log("carousel plan:", p.ok ? `ok $${p.usd.toFixed(4)} — adult_confirmed=${p.manifest.adult_confirmed}, prompts: ${Object.keys(p.manifest.prompts).join(",")}; side_profile → ${String(p.manifest.prompts.side_profile).slice(0, 140)}…` : `FAIL ${p.error}`);

const md = ["# Gate 1 caption A/B — Grok 4.6 (stored) vs Gemini 3.8 Flash via OpenRouter", "", `${ok}/${rows.length} ok · ${refused} refused · $${usd.toFixed(4)} total`, ""];
rows.forEach((r, n) => md.push(`## ${n + 1}. ${r.src.split("/").pop()}  ·  features: ${r.features}`, "", `**Grok:** ${r.grok}`, "", `**Gemini${r.ok ? ` ($${r.usd.toFixed(4)}, ${r.ms} ms)` : ""}:** ${r.gemini}`, ""));
if (!process.env.AB_SKIP_CAPTIONS) { writeFileSync(process.env.SC_OUT!, md.join("\n")); console.log("\nwrote", process.env.SC_OUT); }

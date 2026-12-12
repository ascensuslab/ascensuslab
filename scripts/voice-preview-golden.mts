// VP1 golden (2026-12-12 — docs/VOICE.md "Hear her voice"): the pure helpers of lib/voice/preview.ts — which free file a
// voice previews with (the agency's sample; none = not previewable, with the reason), the orb's hover tip ("Play her
// voice" / "Stop" / why not), and the one-at-a-time toggle. No network, nothing paid.   npm run voice:preview-golden
import { NO_SAMPLE_WHY, SAMPLE_FAILED_WHY, nextPreview, previewSourceOf, previewTipOf } from "@/lib/voice/preview";

let fail = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) console.log(`ok   ${name}`);
  else {
    fail++;
    console.log(`FAIL ${name}\n     got  ${g}\n     want ${w}`);
  }
};

const SAMPLE = "https://ascensus-storage.adam-mgmt-pro.workers.dev/o/voiceovers/samples/vAnnaLush01.mp3";

// the source: the agency's sample only — never another host, never http, nothing made per click
eq("source: the agency's sample", previewSourceOf({ sample_url: SAMPLE }), { url: SAMPLE, why: null });
eq("source: no sample", previewSourceOf({ sample_url: "" }), { url: null, why: NO_SAMPLE_WHY });
eq("source: no voice", previewSourceOf(null), { url: null, why: NO_SAMPLE_WHY });
eq("source: another host", previewSourceOf({ sample_url: "https://evil.example.com/a.mp3" }), { url: null, why: NO_SAMPLE_WHY });
eq("source: http", previewSourceOf({ sample_url: SAMPLE.replace("https:", "http:") }), { url: null, why: NO_SAMPLE_WHY });

// the tip
const ok = previewSourceOf({ sample_url: SAMPLE });
const none = previewSourceOf({ sample_url: "" });
eq("tip: idle", previewTipOf({ name: "Anna Lush", playing: false, source: ok }), { name: "Play her voice", say: "Anna Lush · a short sample of this voice, free (nothing is generated)." });
eq("tip: playing", previewTipOf({ name: "Anna Lush", playing: true, source: ok }).name, "Stop");
eq("tip: failed before", previewTipOf({ name: "Anna Lush", playing: false, source: ok, failed: true }), { name: "Play her voice", say: SAMPLE_FAILED_WHY });
eq("tip: playing wins over failed", previewTipOf({ name: "Anna Lush", playing: true, source: ok, failed: true }).name, "Stop");
eq("tip: no sample", previewTipOf({ name: "Anna Lush", playing: false, source: none }), { name: "No preview", say: NO_SAMPLE_WHY });

// the toggle: click again = stop; another voice = switch
eq("toggle: none → A", nextPreview(null, "A"), "A");
eq("toggle: A → A stops", nextPreview("A", "A"), null);
eq("toggle: A → B switches", nextPreview("A", "B"), "B");

if (fail) {
  console.log(`\n${fail} FAILED`);
  process.exit(1);
}
console.log("\nvoice preview golden: all ok");

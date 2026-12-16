// Dubbing golden (DB1 → DB4, docs/changes/2026-12-14-dubbing-page-out.md): what the Studio's Dubbing + Lip-sync engine
// uses of lib/dubbing — the Dubbing v2 languages, the price, the error words, ElevenLabs' answers read — and the Dubbing
// page gone: no file, no menu row (the old address: op8-golden). The credits and the engine itself: voice-engine-golden.
// Offline, nothing paid.   npm run dubbing:golden
import { existsSync } from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_DUB_TARGET, DUB_LANGUAGES, DUB_SOURCE_LANGUAGES, DUB_TARGET_LANGUAGES, ELEVENLABS_DUB_ORDER, dubLanguageGroups, dubLanguageName, isDubLanguage, isDubSourceLanguage } from "@/lib/dubbing/languages";
import { DUB_WORDS, dubFailureOf } from "@/lib/dubbing/model";
import { DUB_CREDIT_USD, DUB_V2_CREDITS_PER_SEC, dubCredits, dubMoney, dubPartSeconds, dubPriceOf, dubPriceText } from "@/lib/dubbing/price";
import { elProjectOf, elRefusalText } from "@/lib/dubbing/eleven";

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

// ── the languages (Dubbing v2's BCP-47 tags) ──
eq("languages: unique tags, a base tag or a listed dialect", [new Set(DUB_LANGUAGES.map((l) => l.code)).size === DUB_LANGUAGES.length, DUB_LANGUAGES.every((l) => /^[a-z]{2,3}(-[A-Z]{2})?$/.test(l.code))], [true, true]);
eq("languages: 108 tags (94 languages + 14 dialects)", [DUB_LANGUAGES.length, DUB_SOURCE_LANGUAGES.length], [108, 94]);
eq("languages: A–Z by name", DUB_LANGUAGES.map((l) => l.name).join("|"), [...DUB_LANGUAGES].map((l) => l.name).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())).join("|"));
eq("languages: ElevenLabs' order is all real tags, no repeat; the default = American English", [ELEVENLABS_DUB_ORDER.every(isDubLanguage) && new Set(ELEVENLABS_DUB_ORDER).size === ELEVENLABS_DUB_ORDER.length, DEFAULT_DUB_TARGET, dubLanguageName(DEFAULT_DUB_TARGET)], [true, "en-US", "American English"]);
eq("languages: es, en-US, es-MX, pt-BR in; ES, en-us, de-AT, auto, '' out", [isDubLanguage("es"), isDubLanguage("en-US"), isDubLanguage("es-MX"), isDubLanguage("pt-BR"), isDubLanguage("ES"), isDubLanguage("en-us"), isDubLanguage("de-AT"), isDubLanguage("auto"), isDubLanguage("")], [true, true, true, true, false, false, false, false, false]);
eq("source languages: base tags only", [isDubSourceLanguage("en"), isDubSourceLanguage("en-US"), isDubSourceLanguage("auto")], [true, false, false]);
eq("language names (a v1 tag v2 lacks → its English name)", [dubLanguageName("es"), dubLanguageName("auto"), dubLanguageName(null), dubLanguageName("pt-BR"), dubLanguageName("ast"), dubLanguageName("xx-QQ")], ["Spanish", "Auto-detect", "Auto-detect", "Brazilian Portuguese", "Asturian", "XX-QQ"]);
eq("menu groups: target = one flat list of all 108; source = All base", [dubLanguageGroups().map((g) => [g.group, g.items.length]), dubLanguageGroups("source").map((g) => [g.group, g.items.length])], [[["All languages", DUB_LANGUAGES.length]], [["All languages", 94]]]);
eq("target menu: ElevenLabs' order (103 of their 104, Tagalog unmapped), then ours they lack A–Z", [ELEVENLABS_DUB_ORDER.length, DUB_TARGET_LANGUAGES.slice(0, 12).map((l) => l.code).join(" "), DUB_TARGET_LANGUAGES.slice(-5).map((l) => l.code).join(" "), new Set(DUB_TARGET_LANGUAGES.map((l) => l.code)).size], [103, "en-US en-AU en-CA en-GB af ak sq am ar ar-EG hy as", "en fil fr pt es", 108]);
eq("target menu: dialects follow their language in the site's order", ["fr-FR fr-CA", "pt-PT pt-BR", "es-ES es-AR es-CL es-MX"].map((run) => DUB_TARGET_LANGUAGES.map((l) => l.code).join(" ").includes(run)), [true, true, true]);

// ── the price ──
eq("price: 225 credits a second, the plan's credit value", [DUB_V2_CREDITS_PER_SEC, DUB_CREDIT_USD.toFixed(8)], [225, (22 / 121000).toFixed(8)]);
eq("price: the measured dub (17.53 s → 3,937 credits on the site) within 0.2 %", Math.abs(dubCredits(17.53) - 3937) / 3937 < 0.002, true);
eq("price: 10 s", [dubPriceOf(10).credits, dubMoney(dubPriceOf(10).usd), dubPriceText(dubPriceOf(10), true), dubPriceText(dubPriceOf(60), false)], [2250, "$0.41", "≈ 2,250 credits · $0.41", "13,500 credits · $2.45"]);
eq("price: the part From / To", [dubPartSeconds(30, null, null), dubPartSeconds(30, 5, null), dubPartSeconds(30, 5, 15), dubPartSeconds(30, 5, 99), dubPartSeconds(null, 5, 15), dubPartSeconds(null, 5, null), dubPartSeconds(30, 40, null)], [30, 25, 10, 25, 10, null, null]);
eq("money form", [dubMoney(2.4545), dubMoney(0.041), dubMoney(0.004)], ["$2.45", "$0.041", "$0.004"]);

// ── the error words ──
eq("failures", [
  dubFailureOf(new Error("ELEVENLABS_API_KEY is not configured.")).code,
  dubFailureOf(new Error("ElevenLabs 401 [quota_exceeded]: This request exceeds your quota of 100.")).code,
  dubFailureOf(new Error("ElevenLabs 401 [invalid_api_key]: Invalid API key")).code,
  dubFailureOf(new Error("ElevenLabs 401 [missing_permissions]: The API key you used is missing the permission dubbing_write to execute this operation.")).code,
  dubFailureOf(new Error("ElevenLabs 429: busy")).code,
  dubFailureOf(new Error("ElevenLabs 400: The file duration is longer than the maximum allowed of 45 minutes")).code,
  dubFailureOf(new Error("ElevenLabs 400: Could not download the video from the url")).code,
  dubFailureOf(new Error("ElevenLabs 500: oops")).code,
  dubFailureOf(new Error("ElevenLabs did not answer in 110s.")).code,
  dubFailureOf(new Error("something else")).code,
], ["not_configured", "quota", "elevenlabs_refused", "missing_permissions", "elevenlabs_busy", "too_long", "unsupported_link", "elevenlabs_failed", "elevenlabs_timeout", "failed"]);
eq("failure status and words (quota)", [dubFailureOf(new Error("ElevenLabs 401 [quota_exceeded]: x")).status, dubFailureOf(new Error("ElevenLabs 401 [quota_exceeded]: x")).error], [402, DUB_WORDS.quota]);
eq("ElevenLabs refusal bodies", [
  elRefusalText(JSON.stringify({ detail: { status: "quota_exceeded", message: "no credits" } })),
  elRefusalText(JSON.stringify({ detail: [{ msg: "field required" }, { msg: "bad" }] })),
  elRefusalText(JSON.stringify({ detail: "plain" })),
  elRefusalText("<html>"),
], [{ code: "quota_exceeded", message: "no credits" }, { code: null, message: "field required; bad" }, { code: null, message: "plain" }, { code: null, message: "<html>" }]);
eq("a v2 project's answer read (its id kept when the answer has none)", [
  elProjectOf({ project_id: "proj_A", status: "ready", source_language: "en", media: { duration_s: 10.02, has_video: true }, language_ids: ["lang_1"], error: null }, "x"),
  elProjectOf({ status: "failed", language_ids: null, error: { code: "source_unreadable", message: "Could not download the source" } }, "proj_B"),
], [
  { project_id: "proj_A", status: "ready", source_language: "en", media: { duration_s: 10.02, has_video: true }, language_ids: ["lang_1"], error: null },
  { project_id: "proj_B", status: "failed", source_language: null, media: null, language_ids: [], error: { code: "source_unreadable", message: "Could not download the source" } },
]);

// ── the Dubbing page is gone (DB4) ──
eq("no page, no component, no route left", ["src/app/(app)/dubbing", "src/components/dubbing", "src/app/api/voice/dubbing"].filter((p) => existsSync(p)), []);
const { MenuView } = await import("@/components/shell/AccountMenu");
const menu = (phone: boolean) => renderToStaticMarkup(h(MenuView, { name: "adam", email: null, spend: "$—", keyLast4: null, themePref: "system", phone }));
const rowsOf = (html: string) => [...(html.split('<div class="rows">')[1] ?? "").matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
// SR1 REPIN (2026-12-15 — the Settings frame): the menu's Connect row went (Settings › Connections holds the connector)
eq("account menu: no Dubbing row, the others as before (the phone leads with Library)", [rowsOf(menu(false)), rowsOf(menu(true))], [["/credits", "/settings"], ["/library", "/credits", "/settings"]]);

console.log(fail ? `\n${fail} FAILED` : "\nall passed");
process.exit(fail ? 1 : 0);

// RD1m (2026-12-06, Adam) golden: the Library → Studio hand-off's clearing rule (src/lib/studio/libraryHandoff.ts) and
// the Library's Esc order (src/components/library/LibraryDetail.tsx). Pure checks + the wiring read from the source.
//   A  leftoverExtractionCleared / handedDraft: "Use in Studio" (no template named) over a page left on an outfit-extraction
//      template (OUTFIT EXTRACT, by its name or its prompt) → the template unset, the prompt cleared; another template, a
//      prompt typed without a template, an empty page → kept as they were; "Extract outfit in Studio" (a template named)
//      → the page kept (the ?template= path applies the named one)
//   B  the wiring: StudioPlay still goes through handedDraft; the detail's Esc is not taken while a Lightbox or the
//      Library window is over the page (only the top layer closes)
// Run: npx tsx scripts/library-handoff-golden.mts
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) {
    pass++;
    console.log(`PASS  ${name}`);
  } else {
    fail++;
    console.log(`FAIL  ${name}\n  got  ${g?.slice(0, 900)}\n  want ${w?.slice(0, 900)}`);
  }
}

const H = await import("@/lib/studio/libraryHandoff");
const P = await import("@/lib/studio/play");
const { storageBase } = await import("@/lib/brand");

const HER = "22222222-2222-4222-8222-222222222222";
const TPL = "aaaaaaaa-0000-4000-8000-000000000062";
const PIC = `${storageBase()}/wardrobe/${HER}/clean/top.png`;
const EXTRACT_PROMPT =
  "Product photography of the exact outfit from the reference image, displayed on an invisible ghost mannequin, seamless pure white background";
const kindOf = (m: string) => P.studioKindOf(m);

const useHref = H.libraryStudioHref({ url: PIC, label: "top", characterId: HER });
const use = H.readLibraryHandoff(useHref.split("?")[1]);
const extractHref = H.libraryStudioHref({ url: PIC, label: "top", characterId: HER, templateId: TPL, model: "google/nano-banana-pro/edit" });
const extract = H.readLibraryHandoff(extractHref.split("?")[1]);
check("A the two hand-offs read back (Use in Studio: no template; Extract outfit: the template)", [use?.templateId, extract?.templateId], [null, TPL]);

const page = (prompt: string, template: { id: string; name: string } | null) => ({ ...P.newDraft(), model: "google/nano-banana/edit", prompt, template });
const pt = (d: { prompt: string; template: unknown }) => [d.prompt, d.template];

check("A Use in Studio over OUTFIT EXTRACT (its prompt) → template unset, prompt cleared", pt(H.handedDraft(page(EXTRACT_PROMPT, { id: TPL, name: "OUTFIT EXTRACT" }), use!, kindOf)), ["", null]);
check("A Use in Studio over an extraction template known by its name only (prompt edited) → cleared", pt(H.handedDraft(page("Use picture 1.", { id: TPL, name: "Ghost mannequin" }), use!, kindOf)), ["", null]);
check("A Use in Studio over an extraction template known by its prompt only → cleared", pt(H.handedDraft(page(EXTRACT_PROMPT, { id: TPL, name: "My template" }), use!, kindOf)), ["", null]);
check("A Use in Studio over another template → kept", pt(H.handedDraft(page("She sits at a cafe in Paris, golden hour", { id: TPL, name: "Cafe" }), use!, kindOf)), [
  "She sits at a cafe in Paris, golden hour",
  { id: TPL, name: "Cafe" },
]);
check("A Use in Studio over a prompt typed without a template (even an extraction one) → kept", [
  pt(H.handedDraft(page("Her at the beach wearing this outfit", null), use!, kindOf)),
  pt(H.handedDraft(page(EXTRACT_PROMPT, null), use!, kindOf)),
], [["Her at the beach wearing this outfit", null], [EXTRACT_PROMPT, null]]);
check("A Use in Studio over an empty page → as it was", pt(H.handedDraft(page("", null), use!, kindOf)), ["", null]);
check("A Extract outfit in Studio (a template named) → the page kept, the ?template= path applies it", pt(H.handedDraft(page(EXTRACT_PROMPT, { id: TPL, name: "OUTFIT EXTRACT" }), extract!, kindOf)), [
  EXTRACT_PROMPT,
  { id: TPL, name: "OUTFIT EXTRACT" },
]);
{
  const d = H.handedDraft(page(EXTRACT_PROMPT, { id: TPL, name: "OUTFIT EXTRACT" }), use!, kindOf);
  check("A the rest of the hand-off unchanged: this one picture, her, the page's picture engine", [d.pictures.map((p) => p.url), d.characterId, d.model], [[PIC], HER, "google/nano-banana/edit"]);
}
{
  const base = page(EXTRACT_PROMPT, { id: TPL, name: "OUTFIT EXTRACT" });
  const before = JSON.stringify(base);
  H.leftoverExtractionCleared(base, use!);
  check("A pure: the page given is not changed", JSON.stringify(base), before);
}

// ── B the wiring ──
const sp = src("src/components/studio/play/StudioPlay.tsx");
const det = src("src/components/library/LibraryDetail.tsx");
check("B StudioPlay hands the page through handedDraft (the clearing rule applies there)", /handedDraft\(base, hand,/.test(sp), true);
check("B the detail's Esc: a Lightbox or the Library window over the page → not taken (the top layer closes first)", [
  /const ESC_LAYERS_ABOVE = "\[data-lightbox\], \[data-library-host\] > \*";/.test(det),
  /const onEscape = \(\) => \{\s*if \(document\.querySelector\(ESC_LAYERS_ABOVE\)\) return false;/.test(det),
], [true, true]);
check("B every Lightbox the Library opens carries data-lightbox (desktop, phone, retouch)", [
  /role="dialog"[^>]*data-lightbox/.test(src("src/components/lightbox/Lightbox.tsx")),
  /data-lightbox data-phone/.test(src("src/components/lightbox/PhoneLightbox.tsx")),
  /data-lightbox data-phone data-retouch/.test(src("src/components/lightbox/LightboxEditors.tsx")),
  /import Lightbox from "@\/components\/lightbox\/Lightbox"/.test(src("src/components/library/ExtractedOutfits.tsx")),
  /import Lightbox from "@\/components\/lightbox\/Lightbox"/.test(src("src/components/lightbox/CompareLightbox.tsx")),
], [true, true, true, true, true]);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);

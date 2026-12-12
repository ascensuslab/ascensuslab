// RD1m (2026-12-06, Adam) golden: the Library → Studio hand-off's clearing rule (src/lib/studio/libraryHandoff.ts) and
// the Library's Esc order (src/components/library/LibraryDetail.tsx). Pure checks + the wiring read from the source.
//   A  leftoverExtractionCleared / handedDraft: "Use in Studio" (no template named) over a page left on an outfit-extraction
//      template (OUTFIT EXTRACT, by its name or its prompt) → the template unset, the prompt cleared; another template, a
//      prompt typed without a template, an empty page → kept as they were; "Extract outfit in Studio" (a template named)
//      → the page kept (the ?template= path applies the named one)
//   B  the wiring: StudioPlay still goes through handedDraft; the detail's Esc is not taken while a Lightbox or the
//      Library window is over the page (only the top layer closes)
//   C  RD1q (the audit): the engine kept only when a plain picture engine (custom:* / tool:* → the template's, else the
//      default); no character (for=none); the extract tip's three states; the hand-off applied once per navigation
//      (StudioPlay's ref); Esc yields to any open menu / dialog / marked layer (a DOM stub); the body's selection off in
//      All outfits; the extracted / raw opens race-safe; the All outfits panel's status actions and its trash words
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
// OP7 repin (LIB-8): the Esc rule (ESC_LAYERS_ABOVE, TOP_LAYERS, layerAboveDetail) moved to escLayers.ts, re-exported by the detail
const escRule = src("src/components/library/escLayers.ts");
check("B StudioPlay hands the page through handedDraft (the clearing rule applies there)", /handedDraft\(base, hand,/.test(sp), true);
check("B the detail's Esc: a Lightbox or the Library window over the page → not taken (the top layer closes first)", [
  /const ESC_LAYERS_ABOVE = "\[data-lightbox\], \[data-library-host\] > \*";/.test(escRule),
  /if \(doc\.querySelector\(ESC_LAYERS_ABOVE\)\) return true;/.test(escRule),
  /const onEscape = \(\) => \{\s*if \(layerAboveDetail\(\)\) return false;/.test(det),
], [true, true, true]);
check("B every Lightbox the Library opens carries data-lightbox (desktop, phone, retouch)", [
  /role="dialog"[^>]*data-lightbox/.test(src("src/components/lightbox/Lightbox.tsx")),
  /data-lightbox data-phone/.test(src("src/components/lightbox/PhoneLightbox.tsx")),
  /data-lightbox data-phone data-retouch/.test(src("src/components/lightbox/LightboxEditors.tsx")),
  /import Lightbox from "@\/components\/lightbox\/Lightbox"/.test(src("src/components/library/ExtractedOutfits.tsx")),
  /import Lightbox from "@\/components\/lightbox\/Lightbox"/.test(src("src/components/lightbox/CompareLightbox.tsx")),
], [true, true, true, true, true]);

// ── C RD1q: the audit's fixes ──
{
  const vid = "alibaba/wan-3.0-prime/reference-to-video";
  const on = (model: string) => H.handedDraft({ ...P.newDraft(), model }, use!, kindOf).model;
  const D = P.STUDIO_DEFAULT_MODEL.image;
  check("C a page on a Studio engine or a tool (no picture bar) → the image default, never kept", [
    on("custom:character-swap"),
    on("custom:carousel"),
    on("custom:describe"),
    on("custom:character-swap-video"),
    on("tool:cutout"),
    on("tool:draw"),
    on(vid),
  ], [D, D, D, D, D, D, D]);
  check("C a plain picture engine on the page → kept", on("google/nano-banana/edit"), "google/nano-banana/edit");
  check("C the template's engine wins over any page engine", H.handedDraft({ ...P.newDraft(), model: "custom:character-swap" }, extract!, kindOf).model, "google/nano-banana-pro/edit");
  check("C isPlainImageEngine", [H.isPlainImageEngine("bytedance/seedream-v5.5/edit", kindOf), H.isPlainImageEngine("custom:carousel", kindOf), H.isPlainImageEngine("tool:neon", kindOf), H.isPlainImageEngine(vid, kindOf), H.isPlainImageEngine("", kindOf)], [true, false, false, false, false]);
  const none = H.readLibraryHandoff(H.libraryStudioHref({ url: PIC, label: "top", characterId: null }).split("?")[1]);
  check("C no character: for=none → characterId null, the page's character unset", [none?.characterId, none && H.handedDraft({ ...P.newDraft(), characterId: HER }, none, kindOf).characterId], [null, null]);
  check("C no `for` at all, or a bad one → no hand-off", [H.readLibraryHandoff(`?handoff=library&pic=${encodeURIComponent(PIC)}`), H.readLibraryHandoff(`?handoff=library&pic=${encodeURIComponent(PIC)}&for=nobody`)], [null, null]);
  const tips = [H.HANDOFF_WORDS.extractTip(undefined, "Valentine"), H.HANDOFF_WORDS.extractTip(null, "Valentine"), H.HANDOFF_WORDS.extractTip("OUTFIT EXTRACT", null)];
  check("C the extract tip: looking ≠ none found; no character said", [/looking for the extraction template/.test(tips[0]), /no outfit extraction template found/.test(tips[1]), tips[0] !== tips[1], /no character picked/.test(tips[2])], [true, true, true, true]);

  // Esc yields to any open top layer (a DOM stub: the selectors are the ones the detail asks)
  const { layerAboveDetail } = await import("@/components/library/LibraryDetail");
  type El = { inside: boolean; holds: boolean; hidden: boolean };
  const stub = (above: boolean, layers: El[]) => ({
    querySelector: (q: string) => (above && q.includes("[data-lightbox]") ? ({} as Element) : null),
    querySelectorAll: () =>
      layers.map((l) => ({
        closest: (q: string) => (q === "[data-detail]" ? (l.inside ? {} : null) : l.hidden ? {} : null),
        querySelector: () => (l.holds ? {} : null),
      })) as unknown as NodeListOf<Element>,
  });
  const L = (o: Partial<El> = {}): El => ({ inside: false, holds: false, hidden: false, ...o });
  check("C Esc: an open menu / dialog over the page → the panel waits; its own menu, its frame, a hidden one, none → not in the way", [
    layerAboveDetail(stub(false, [L()]) as unknown as Document),
    layerAboveDetail(stub(true, []) as unknown as Document),
    layerAboveDetail(stub(false, [L({ inside: true })]) as unknown as Document),
    layerAboveDetail(stub(false, [L({ holds: true })]) as unknown as Document),
    layerAboveDetail(stub(false, [L({ hidden: true })]) as unknown as Document),
    layerAboveDetail(stub(false, []) as unknown as Document),
  ], [true, true, false, false, false, false]);
  check("C Esc: the layers are found by role (menu, dialog, aria-modal, data-top-layer), not by a list of classes", [
    /const TOP_LAYERS = '\[role="dialog"\], \[role="alertdialog"\], \[role="menu"\]/.test(escRule),
    /\[aria-modal="true"\], \[data-top-layer\]/.test(escRule),
    /libp-asmenu|ch-dlg-ov/.test(escRule),
  ], [true, true, false]);

  // the hand-off applied once per navigation (a ref keyed on its params); a later re-run never loads a saved draft over it
  // (OP8 D4 / ST-6: one ref for every hand-off query, the Library's included; addTry read through a ref, not a dependency)
  check("C StudioPlay: the hand-off once (a ref keyed on the query), then the effect stops", [
    /const urlHanded = useRef<string \| null>\(null\);/.test(sp),
    // applied once while in the URL, forgotten once the URL is clean (the same hand-off twice in a visit applies twice)
    /if \(search\) \{\s*if \(urlHanded\.current === search\) return;\s*urlHanded\.current = search;\s*\} else if \(urlHanded\.current !== null\) \{\s*urlHanded\.current = "";\s*return;\s*\}/.test(sp),
    // NT1 repin (12-12): + setDraft (?write= lands Neon's prompt), urlQuery (a tray click while already on the Studio
    // re-runs the effect; urlHanded still applies each query once), showOutput + setSessFull (?show= opens the try)
    /\}, \[router, studio, BASE, vids, who, setDraftState, setDraft, urlQuery, showOutput, setSessFull\]\);/.test(sp),
  ], [true, true, true]);

  const body = src("src/components/library/LibraryBody.tsx");
  const pg = src("src/components/library/LibraryPage.tsx");
  // REPIN (12-12, CH1): See extracted outfit, See raw photo and toStudio moved unchanged from LibraryPage.tsx into
  // useDetailExtras.tsx (useDetailActions), which her character page's Library section calls too; the panel's picture is
  // the page's ref (shownId), kept by useDetailPairs
  const ex = src("src/components/library/useDetailExtras.tsx");
  check("C the body's selection: cleared on the way into All outfits, never active there (no phone bar, no Esc)", [
    /const inAllOutfits = page && isAllOutfitsFolder\(folder\);\s*if \(inAllOutfits && sel\.size > 0\) setSel\(new Set\(\)\);\s*const selecting = select \? sel\.size > 0 && !inAllOutfits : manage;/.test(body),
    /\{selecting && <LibPhoneBar body=\{body\}(?: extra=\{[^}]*\})? \/>\}/.test(pg), // RD2b: + her Raw's Clean outfits button
  ], [true, true]);
  check("C See extracted outfit: opens only if the panel still shows that photo; a second click waits for the same read", [
    /if \(shownRef\.current !== raw\.id\) return;/.test(ex),
    /if \(lookingNow\.current === raw\.id\) return;/.test(ex),
    /shownRef\.current = openId;/.test(ex) && /const actions = useDetailActions\(lib, shownId\);/.test(pg) && /openId: detail\.openId,/.test(pg),
  ], [true, true, true]);
  check("C See raw photo: a raw not among the pictures read opens from the server's answer (never a dead button)", [
    /lib\.data\?\.items\.find\(\(x\) => x\.id === raw\.id\) \?\? \{/.test(ex),
    /if \(!rawItem \|\| !path\) return;/.test(ex),
  ], [true, false]);
  check("C toStudio: one at a time (a double click opens the Studio once), its buttons say Opening…", [
    /if \(goingNow\.current\) return;\s*goingNow\.current = true;/.test(ex),
    /busy: going/.test(ex) && /\.\.\.actions\.options,/.test(pg),
    (det.match(/going \? HANDOFF_WORDS\.opening/g) ?? []).length >= 4,
  ], [true, true, true]);
  check("C the All outfits panel: the status actions (Raw → Extract, Clean → Use in Studio, Done → See extracted + Extract again), the model pick, the trash for all models", [
    /aoStatus === "raw" && aoStudioButton\(false, HANDOFF_WORDS\.extract,/.test(det),
    /aoStatus === "clean" && aoStudioButton\(true, HANDOFF_WORDS\.useInStudio,/.test(det),
    /aoStatus === "done" && aoSeeing &&/.test(det),
    /aoStatus === "done" && aoStudioButton\(false, HANDOFF_WORDS\.extractAgain,/.test(det),
    /className="lib-menu hl-pop libp-amenu libp-dmenu" role="menu" aria-label=\{AO_DETAIL_WORDS\.pickModel\}/.test(det),
    // RD5a REPIN: on the page the trash goes through the page's ops (no confirm, Undo in the toast); elsewhere removeOne
    /\) : ao \? \([\s\S]{0,400}data-remove="all-models"[\s\S]{0,400}onClick=\{\(\) => \(ops \? ops\.trashOne\(it\) : void removeOne\(it\)\)\}/.test(det),
    /detail\.render\(body, it, foundOf\(it\), rawsOf\(it\), aoContext\)/.test(pg),
  ], [true, true, true, true, true, true, true]);
  const { AO_DETAIL_WORDS } = await import("@/components/library/LibraryDetail");
  check("C the trash words say every model", [AO_DETAIL_WORDS.trashAll, /every model/.test(AO_DETAIL_WORDS.trashAllTip)], ["Move to Trash (all models)", true]);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);

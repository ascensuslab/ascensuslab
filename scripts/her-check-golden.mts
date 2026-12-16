// HC1 (2026-12-16, docs/changes/2026-12-16-her-check-hc1.md): a Generate with a picture of ANOTHER character than the one
// selected asks first.
//   P  the pure rule (lib/studio/herCheck.ts): a picture made for her (the database) · her own · no one selected · no one's
//      (Trending, uploads) · gone / retired · her mark · her folder · a file two characters share · several characters ·
//      reels · the key (asked once per set) · what the database is asked about · the words
//   S  the sources: every engine's press and the plain model's go through the check; the app's dialog, never a native one
// `npm run her-check:golden`.
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { HER_CHECK_COPY as W, herCheckOf, herCheckText, herFactUrls, ownUrlsOf, type HerCheckPic, type HerFacts } from "@/lib/studio/herCheck";
import type { Her } from "@/lib/studio/herSwitch";

let n = 0;
const ok = (name: string, f: () => void) => {
  f();
  n++;
  console.log(`  ✓ ${name}`);
};

const ACCT = "99999999-9999-4999-8999-999999999999";
const ARIA = "11111111-1111-4111-8111-111111111111";
const ELENA = "22222222-2222-4222-8222-222222222222";
const KATZU = "33333333-3333-4333-8333-333333333333";
const VALENTINE = "44444444-4444-4444-8444-444444444444";
const OLD_ARIA = "55555555-5555-4555-8555-555555555555";
const S = "https://storage.ascensuslab.com";
const names = new Map([
  [ARIA, "Aria"],
  [ELENA, "Elena"],
  [KATZU, "Katzu"],
  [VALENTINE, "Valentine"],
]);
const asset = (character_id: string, url: string, slot: number | null, nobg_url: string | null = null) =>
  ({ id: `a-${url}`, character_id, role: "face", url, name: null, width: null, height: null, is_default: slot === 1, sort: 0, created_at: "", slot, nobg_url }) as never;
const her = (id: string, name: string, files: { url: string; slot: number | null; nobg?: string }[]): Her => ({
  id,
  name,
  assets: { face: files.map((f) => asset(id, f.url, f.slot, f.nobg ?? null)) },
  templates: {},
}) as unknown as Her;

const ariaFace = `${S}/characters/${ACCT}/${ARIA}/face-01.png`;
const ariaCut = `${S}/characters/${ACCT}/${ARIA}/face-01.nobg.png`;
const aria = her(ARIA, "Aria", [{ url: ariaFace, slot: 1, nobg: ariaCut }]);
// Elena's slot 01 is Valentine's file (the 12-14 finding): the same url under Valentine's folder
const sharedFace = `${S}/characters/${ACCT}/${VALENTINE}/face-01.png`;
const elena = her(ELENA, "Elena", [{ url: sharedFace, slot: 1 }]);

const elenaOut = `${S}/generations/${ACCT}/aaaa1111/output_0.png`;
const katzuOut = `${S}/generations/${ACCT}/bbbb2222/output_0.png`;
const oldAriaOut = `${S}/generations/${ACCT}/cccc3333/output_0.png`;
const trending = (k: number) => `${S}/trending/ig/post${k}/0.jpg`;
const facts: HerFacts = new Map<string, readonly string[]>([
  [elenaOut, [ELENA]],
  [katzuOut, [KATZU]],
  [oldAriaOut, [OLD_ARIA]],
  [trending(1), []],
  [sharedFace, [VALENTINE, ELENA]],
]);
const pic = (url: string, extra: Partial<HerCheckPic> = {}): HerCheckPic => ({ url, kind: "image", ...extra });
const check = (selected: Her | null, pics: HerCheckPic[], f: HerFacts = facts) => herCheckOf({ selected, pics, facts: f, names });

console.log("P · the rule");
ok("the Carousel case: Elena's picture with Aria selected asks, with Switch to Elena", () => {
  const g = check(aria, [pic(elenaOut)])!;
  assert.ok(g);
  assert.equal(g.selected.name, "Aria");
  assert.deepEqual(g.origins.map((o) => o.name), ["Elena"]);
  assert.equal(g.instead?.id, ELENA);
  assert.equal(herCheckText(g), "This picture is of Elena. Aria is selected. Switch to Elena, or generate with Aria anyway?");
  assert.equal(W.switchTo(g), "Switch to Elena");
  assert.equal(W.anyway(g), "Generate with Aria");
});
ok("her own picture, and her own picture's cut-out, never ask", () => {
  assert.equal(check(aria, [pic(ariaFace), pic(ariaCut)]), null);
  // her face beside Elena's picture: only Elena's counts ("This picture", not "1 of 2")
  assert.equal(W.title(check(aria, [pic(ariaFace), pic(elenaOut)])!), "This picture is of Elena");
});
ok("no character selected: no question", () => assert.equal(check(null, [pic(elenaOut)]), null));
ok("the same character: no question", () => assert.equal(check(elena, [pic(elenaOut)]), null));
ok("no one's files (a Trending frame, an upload no row stores) never ask", () => {
  assert.equal(check(aria, [pic(trending(1)), pic(`${S}/uploads/${ACCT}/x.png`)]), null);
});
ok("a character that is gone or retired (not in the page's list) never asks", () => assert.equal(check(aria, [pic(oldAriaOut)]), null));
ok("her mark (Her photos) of another character asks", () => {
  const g = check(aria, [pic(`${S}/somewhere/else.png`, { her: { id: KATZU.toUpperCase() } })])!;
  assert.equal(g.instead?.name, "Katzu");
});
ok("a file in another character's folder asks (no row needed)", () => {
  const g = check(aria, [pic(`${S}/characters/${ACCT}/${KATZU}/extra-7.png`)], new Map())!;
  assert.equal(g.instead?.name, "Katzu");
});
ok("a file two characters share is hers when she is one of them (Elena's slot 01 = Valentine's file)", () => {
  assert.equal(check(elena, [pic(sharedFace)]), null);
  // the database alone says so too, for a file not among her pictures today
  const elenaNow = her(ELENA, "Elena", []);
  assert.equal(check(elenaNow, [pic(sharedFace)]), null);
  // with Aria selected the shared file asks — for its first character
  assert.equal(check(aria, [pic(sharedFace)])!.origins[0].name, "Valentine");
});
ok("several pictures, two other characters: one question, no Switch", () => {
  const g = check(aria, [pic(trending(1)), pic(trending(2)), pic(elenaOut), pic(katzuOut), pic(trending(3))])!;
  assert.equal(g.off, 2);
  assert.equal(g.total, 5);
  assert.equal(g.instead, null);
  assert.equal(herCheckText(g), "2 of 5 pictures are of Elena and Katzu. Aria is selected. Generate with Aria anyway?");
});
ok("every other one hers: These 2 pictures, Switch offered", () => {
  const elena2 = `${S}/generations/${ACCT}/dddd4444/output_0.png`;
  const g = check(aria, [pic(elenaOut), pic(elena2)], new Map([...facts, [elena2, [ELENA]]]))!;
  assert.equal(W.title(g), "These 2 pictures are of Elena");
  assert.equal(g.instead?.name, "Elena");
});
ok("1 of 3 is", () => assert.equal(W.title(check(aria, [pic(trending(1)), pic(trending(2)), pic(elenaOut)])!), "1 of 3 pictures is of Elena"));
ok("reels: the words say video", () => {
  const reel = `${S}/generations/${ACCT}/eeee5555/output_0.mp4`;
  assert.equal(W.title(check(aria, [pic(reel, { kind: "video" })], new Map([[reel, [ELENA]]]))!), "This video is of Elena");
});
ok("the key: the same files and character whatever the order or repeats; another character, another key", () => {
  const a = check(aria, [pic(elenaOut), pic(katzuOut)])!.key;
  assert.equal(check(aria, [pic(katzuOut), pic(elenaOut), pic(elenaOut)])!.key, a);
  assert.notEqual(check(her(VALENTINE, "Valentine", []), [pic(elenaOut), pic(katzuOut)])!.key, a);
});
ok("what the database is asked: not her own files, not a her-marked one, only https without list-breaking characters", () => {
  const urls = herFactUrls(
    [pic(ariaFace), pic(ariaCut), pic(elenaOut), pic(elenaOut), pic(`${S}/x.png`, { her: { id: KATZU } }), pic("blob:abc"), pic(`${S}/a,b.png`), pic(trending(1))],
    aria,
  );
  assert.deepEqual(urls, [elenaOut, trending(1)]);
  assert.deepEqual(herFactUrls([pic(elenaOut)], null), []);
  assert.ok(ownUrlsOf(aria).has(ariaCut));
});
ok("the switch's toast says nothing was sent", () => assert.equal(W.switched("Elena").detail, "Nothing was sent. Check the bar, then press Generate."));

console.log("S · the sources");
const page = readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8");
const gen = page.slice(page.indexOf("const generate = async () => {"), page.indexOf("// ⌘↵ generates from anywhere on the page"));
ok("every engine's press asks first (one path, after its own refusal)", () => {
  assert.match(gen, /const engine: \{ blocked: unknown; generate: \(\) => unknown \} \| null = swapOn \? swap : describeOn \? describe : krea2On \? krea2 : qwen21On \? qwen21 : voiceOn \? voice : scOn \? sc : hwOn \? hw : carouselOn \? carousel : videoSwapOn \? vswap : null;/);
  assert.match(gen, /if \(!engine\.blocked\) \{\s*if \(!\(await herCheckOk\(\)\)\) return;/);
  // the old one-line dispatches are gone
  assert.doesNotMatch(gen, /if \(carouselOn\) return void/);
});
ok("the plain model's press asks too, before the missing-tag question", () => {
  const at = gen.indexOf("if (!(await herCheckOk())) return;", gen.indexOf("buildStudioInputs("));
  assert.ok(at > 0 && at < gen.indexOf("missingTags("));
});
ok("each engine hands its own files over (the Carousel's pictures (CB7: several), the engines' places / reels / Inputs)", () => {
  for (const f of ["? (carouselPics ?? [])", "swap.places", "[...describe.places, ...describe.refs]", "krea2.places", "qwen21.places", "voice.reels", "vswap.reels", "hw.sentView?.refs", "sc.sentView?.refs", ": used;"]) assert.ok(page.includes(f), f);
});
ok("the app's dialog, never a native one; Switch goes through the character picker's own path", () => {
  const fn = page.slice(page.indexOf("const herCheckOk = async"), page.indexOf("// a reference opened big"));
  assert.match(fn, /await ask\(/);
  assert.match(fn, /followHer\(\{ draft, setDraft, tools, characters, id: to\.id \}\)/);
  assert.doesNotMatch(page, /window\.confirm\(/);
});

console.log(`\n${n} checks passed`);

// Tests du panneau Retouch, partie pure (retouch/labels.ts) : libellés de chaque curseur,
// patchs imbriqués, onglets ↔ parties, remises à zéro, écritures via ops, traductions.
// Lancement : npm run video-editor:test (Lab port, 2026-12-05: English only — the CRM's French
// dictionary checks and the photo-editor phrase check are not ported, the Lab has neither).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { type MediaItem, type MediaRef, type Project, newProject } from "@/lib/videoEditor/v2/model";
import * as ops from "@/lib/videoEditor/v2/ops";
import { FX_RANGES, RETOUCH_PRESETS, applyCard, cardById, mergeFx, readFx } from "@/lib/videoEditor/v2/fx/schema";
import { FX_PARTS, type ClipFx } from "@/lib/videoEditor/v2/fx/types";
import {
  BODY_PAIRS, FACE_PAIRS, FX_LABELS, RETOUCH_TABS, TAB_PARTS, TAB_PATHS,
  analysisLevelFor, fmtSigned, fxOf, initialTab, labelFor, nextLeakSeed, patchAt, patchClip, replaceClipFx, resetTabFx,
  tabActive, tabsFor, tr, trStatus, valueAt,
} from "../labels";

const vid = (id: string, duration: number): MediaRef => ({ id, kind: "video", name: `${id}.mp4`, source: { type: "r2", key: `k/${id}` }, duration, width: 1080, height: 1920, hasAudio: true });
const img = (id: string): MediaRef => ({ id, kind: "image", name: `${id}.jpg`, source: { type: "r2", key: `k/${id}` }, width: 1080, height: 1350 });
const media = (p: Project, id: string) => ops.findItem(p, id)!.item as MediaItem;

/** A et B (vidéos), C (photo). */
function base(): Project {
  let p = newProject("test@example.com");
  p = ops.addMedia(p, { media: vid("a", 10), id: "A", duration: 5 });
  p = ops.addMedia(p, { media: vid("b", 6), id: "B" });
  p = ops.addMedia(p, { media: img("c"), id: "C" });
  return p;
}

const tabPaths = Object.values(TAB_PATHS).flat();

describe("labels", () => {
  it("every FX_RANGES path used by a tab has a label", () => {
    for (const p of tabPaths) {
      assert.ok(FX_LABELS[p], `label for ${p}`);
      assert.equal(labelFor(p), FX_LABELS[p]);
      assert.ok(FX_RANGES.some((s) => s.path === p), `${p} is an FX_RANGES path`);
    }
  });

  it("the tabs expose every FX_RANGES path exactly once", () => {
    const seen = new Set<string>();
    for (const p of tabPaths) {
      assert.ok(!seen.has(p), `${p} listed twice`);
      seen.add(p);
    }
    for (const s of FX_RANGES) assert.ok(seen.has(s.path), `${s.path} is reachable from a tab`);
    // Chaque chemin vit dans l'onglet de sa partie.
    for (const [tab, paths] of Object.entries(TAB_PATHS)) {
      for (const p of paths) assert.ok(TAB_PARTS[tab as keyof typeof TAB_PARTS].includes(p.split(".")[0] as never), `${p} belongs to ${tab}`);
    }
  });

  it("the tab-to-parts map covers all parts except preset", () => {
    assert.deepEqual([...TAB_PARTS.presets], []);
    const all = RETOUCH_TABS.flatMap((tab) => TAB_PARTS[tab]);
    assert.deepEqual([...all].sort(), [...FX_PARTS].sort());
    assert.equal(new Set(all).size, all.length, "a part belongs to one tab");
    assert.deepEqual(RETOUCH_TABS, ["presets", "body", "face", "skin", "color", "film", "detail", "stabilize"]);
  });

  it("body and face pairs are complete", () => {
    for (const [plus, minus] of Object.values(BODY_PAIRS)) assert.ok(plus && minus);
    assert.equal(Object.keys(FACE_PAIRS).length, 7);
  });
});

describe("patchAt", () => {
  it("builds the nested patch of a path", () => {
    assert.deepEqual(patchAt("body.waist", 20), { body: { waist: 20 } });
    assert.deepEqual(patchAt("color.hsl.red.h", -12), { color: { hsl: { red: { h: -12 } } } });
    assert.deepEqual(patchAt("color.split.shadowHue", 190), { color: { split: { shadowHue: 190 } } });
    assert.deepEqual(patchAt("lut.intensity", 40), { lut: { intensity: 40 } });
    assert.deepEqual(patchAt("detail.protectSkin", false), { detail: { protectSkin: false } });
    assert.deepEqual(patchAt("on", false), { on: false });
    assert.throws(() => patchAt("body.nope", 1), /Unknown retouch setting/);
  });

  it("merges into a clip without touching the other bands and keys", () => {
    let fx: ClipFx | undefined = mergeFx(undefined, patchAt("color.hsl.red.h", 10));
    fx = mergeFx(fx, patchAt("color.hsl.blue.s", -30));
    fx = mergeFx(fx, patchAt("color.split.shadowSat", 25));
    fx = mergeFx(fx, patchAt("color.split.shadowHue", 190));
    assert.deepEqual(fx, { color: { hsl: { red: { h: 10 }, blue: { s: -30 } }, split: { shadowHue: 190, shadowSat: 25 } } });
    // null = défaut.
    fx = mergeFx(fx, patchAt("color.hsl.red.h", null));
    assert.deepEqual(fx, { color: { hsl: { blue: { s: -30 } }, split: { shadowHue: 190, shadowSat: 25 } } });
  });
});

describe("values", () => {
  it("valueAt reads canonical values with their defaults", () => {
    const fx = mergeFx(undefined, { skin: { smooth: 30 }, color: { hsl: { aqua: { l: 8 } } }, grain: { size: 50 }, detail: { protectSkin: false } });
    assert.equal(valueAt(fx, "skin.smooth"), 30);
    assert.equal(valueAt(fx, "skin.texture"), 60);
    assert.equal(valueAt(fx, "color.hsl.aqua.l"), 8);
    assert.equal(valueAt(fx, "color.hsl.red.h"), 0);
    assert.equal(valueAt(fx, "color.split.highlightHue"), 40);
    assert.equal(valueAt(fx, "grain.size"), 50);
    assert.equal(valueAt(fx, "grain.cadence"), 30);
    assert.equal(valueAt(fx, "detail.protectSkin"), false);
    assert.equal(valueAt(undefined, "lut.intensity"), 100);
    assert.equal(valueAt(undefined, "stabilize.mode"), "off");
  });

  it("tab dots follow active parts; Stabilize is hidden for stills", () => {
    const fx = mergeFx(undefined, { grain: { size: 50 }, film: { vignette: -20 }, stabilize: { mode: "smooth" } });
    assert.equal(tabActive(fx, "film"), true);
    assert.equal(tabActive(fx, "color"), false);
    assert.equal(tabActive(fx, "stabilize"), true);
    assert.equal(tabActive(fx, "stabilize", { still: true }), false);
    const card = applyCard(undefined, cardById("film-35")!);
    assert.equal(tabActive(card, "presets"), true);
    assert.equal(tabActive(fx, "presets"), false);
    assert.deepEqual(tabsFor(true), ["presets", "body", "face", "skin", "color", "film", "detail"]);
    assert.equal(tabsFor(false).length, 8);
  });

  it("initial tab: Presets without fx, else the stored tab when it exists here", () => {
    const fx = mergeFx(undefined, { skin: { smooth: 20 } });
    assert.equal(initialTab("color", undefined, false), "presets");
    assert.equal(initialTab("color", fx, false), "color");
    assert.equal(initialTab("stabilize", fx, true), "presets");
    assert.equal(initialTab("nope", fx, false), "presets");
    assert.equal(initialTab(null, fx, false), "presets");
  });

  it("analysis level per tab (Stabilize follows its target)", () => {
    assert.equal(analysisLevelFor("body", undefined), "body");
    assert.equal(analysisLevelFor("face", undefined), "face");
    assert.equal(analysisLevelFor("skin", undefined), "face");
    assert.equal(analysisLevelFor("stabilize", undefined), "face");
    assert.equal(analysisLevelFor("stabilize", mergeFx(undefined, { stabilize: { target: "body" } })), "body");
    assert.equal(analysisLevelFor("color", undefined), null);
    assert.equal(analysisLevelFor("presets", undefined), null);
  });
});

describe("writes", () => {
  it("Reset tab removes the tab's parts only; Presets removes the applied cards", () => {
    const fx = mergeFx(undefined, { color: { contrast: 10 }, lut: { id: "a".repeat(64), name: "Look", size: 33 }, grain: { amount: 20 }, body: { waist: 10 } });
    const r = resetTabFx(fx, "color");
    assert.equal(r.changed, true);
    assert.deepEqual(r.next, { grain: { amount: 20 }, body: { waist: 10 } });
    assert.equal(resetTabFx(fx, "skin").changed, false);
    const withCard = applyCard(fx, cardById("film-35")!);
    const rp = resetTabFx(withCard, "presets");
    assert.equal(rp.changed, true);
    assert.deepEqual(rp.next, { lut: { id: "a".repeat(64), name: "Look", size: 33 }, body: { waist: 10 } });
    assert.equal(resetTabFx(fx, "presets").changed, false);
    assert.deepEqual(resetTabFx(undefined, "body"), { next: undefined, changed: false });
  });

  it("a slider edit turns a paused retouch back on", () => {
    let p = ops.setFx(base(), { id: "A", fx: { skin: { smooth: 30 }, on: false } });
    p = patchClip(p, "A", patchAt("skin.smooth", 40));
    assert.deepEqual(media(p, "A").fx, { skin: { smooth: 40 } });
    p = patchClip(p, "A", patchAt("on", false));
    assert.equal(media(p, "A").fx?.on, false);
  });

  it("cards replace their parts, keep the others, and leave a photo's stabilization alone", () => {
    let p = ops.setFx(base(), { id: "A", fx: { body: { waist: 30 } } });
    const film = cardById("film-16")!;
    p = replaceClipFx(p, "A", applyCard(fxOf(p, "A"), film));
    assert.equal(media(p, "A").fx?.body?.waist, 30);
    assert.equal(media(p, "A").fx?.preset, "film-16");
    assert.equal(media(p, "A").fx?.grain?.amount, film.parts.grain?.amount);
    // Pro Reels sur une photo : tout sauf la stabilisation.
    const pro = cardById("pro-reel")!;
    p = replaceClipFx(p, "C", applyCard(fxOf(p, "C"), pro, { still: true }), { still: true });
    assert.equal(media(p, "C").fx?.stabilize, undefined);
    assert.equal(media(p, "C").fx?.preset, "pro-reel");
    // Retirer la dernière carte enlève le champ.
    p = replaceClipFx(p, "B", applyCard(undefined, film));
    p = replaceClipFx(p, "B", undefined);
    assert.ok(!("fx" in media(p, "B")));
  });

  it("turnOn clears a pause when a card or chip is applied", () => {
    let p = ops.setFx(base(), { id: "A", fx: { skin: { smooth: 30 }, on: false } });
    p = replaceClipFx(p, "A", applyCard(fxOf(p, "A"), cardById("film-35")!), { turnOn: true });
    assert.equal(media(p, "A").fx?.on, undefined);
    assert.equal(readFx(media(p, "A"))?.skin?.smooth, 30);
  });

  it("nextLeakSeed always changes the seed and stays in range", () => {
    let s = 0;
    for (let i = 0; i < 200; i++) {
      const n = nextLeakSeed(s);
      assert.notEqual(n, s);
      assert.ok(Number.isInteger(n) && n >= 0 && n <= 9999);
      s = n;
    }
    assert.notEqual(nextLeakSeed(5, () => 0.0005), 5); // le hasard retombe sur la même graine : on décale
  });

  it("formats", () => {
    assert.equal(fmtSigned(24), "+24");
    assert.equal(fmtSigned(-10), "-10");
    assert.equal(fmtSigned(0), "0");
  });
});

// ── Traductions ────────────────────────────────────────────────────────

const RETOUCH_DIR = path.join(process.cwd(), "src/components/videoEditor/retouch");

/** Chaînes passées à L("…") ou L("…", "ctx") dans les fichiers du panneau. */
function sourceStrings(): { text: string; ctx?: string; file: string }[] {
  const out: { text: string; ctx?: string; file: string }[] = [];
  const files = fs.readdirSync(RETOUCH_DIR).filter((f) => f.endsWith(".tsx")).map((f) => path.join(RETOUCH_DIR, f));
  for (const f of files) {
    const src = fs.readFileSync(f, "utf8");
    // L("texte") / L("texte", "ctx") et tr("texte", locale) / tr("texte", locale, "ctx").
    const reL = /\bL\(\s*"((?:[^"\\]|\\.)*)"(?:\s*,\s*"([^"]+)")?\s*\)/g;
    const reTr = /\btr\(\s*"((?:[^"\\]|\\.)*)"\s*,\s*[\w.]+(?:\s*,\s*"([^"]+)")?\s*\)/g;
    for (const re of [reL, reTr]) {
      for (let m = re.exec(src); m; m = re.exec(src)) out.push({ text: JSON.parse(`"${m[1]}"`), ctx: m[2], file: path.basename(f) });
    }
  }
  return out;
}

/** Phrases anglaises affichées par le panneau sans littéral L("…") : libellés en variable,
 *  pastille de l'aperçu, états et erreurs du pont fx et de l'export (spec §17). */
describe("English", () => {
  it("tr and trStatus give the English text", () => {
    assert.equal(tr("Highlights", "en", "color"), "Highlights");
    assert.equal(trStatus("Analyzing the body… 42%", "en"), "Analyzing the body… 42%");
    assert.equal(trStatus(null, "en"), "");
  });

  it("the scan finds the panel strings", () => {
    // Lab LE2 : le panneau de la lightbox ne garde que Body, Face et Skin (21 chaînes au 2026-12-05).
    assert.ok(new Set(sourceStrings().map((s) => s.text)).size >= 15);
  });

  it("“Reels” is always plural", () => {
    const all = [...sourceStrings().map((s) => s.text), ...RETOUCH_PRESETS.map((c) => c.label)];
    for (const s of all) assert.ok(!/\bReel\b/.test(s), `singular Reel in « ${s} »`);
  });
});

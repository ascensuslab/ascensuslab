// Tests des identités et clés R2 des analyses et LUT Retouch (lib/video-editor/fx-keys.ts, spec §8.1, §8.4).
// Lancement : npx tsx --test lib/video-editor/v2/__tests__/*.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  LUT_ID_RE, fxAnalysisPrefix, fxCoveringSidecar, fxIdentity, fxLutKey, fxParentKey, fxSidecarFits, fxSidecarKey, fxWriterKey, parseSidecarKey, safeContentId,
} from "../../fx-keys";
import { chooseSidecar } from "../fx/cache/store";
import { ANALYSIS_VERSION, type FxAnalysisLevel, type FxaHeader, type SidecarListing } from "../fx/types";
import type { MediaRef } from "../model";

const V = `v${ANALYSIS_VERSION}`;
const media = (source: MediaRef["source"], extra: Partial<MediaRef> = {}): MediaRef => ({ id: "m1", kind: "video", name: "a.mov", source, duration: 7, width: 464, height: 848, ...extra });

describe("fxIdentity", () => {
  it("r2, ct (même avec une copie), local, emplacement vide", () => {
    assert.deepEqual(fxIdentity(media({ type: "r2", key: "crm/editor/media/p1/abc.mov" })), { kind: "r2", key: "crm/editor/media/p1/abc.mov" });
    assert.deepEqual(fxIdentity(media({ type: "ct", contentId: "Xy_9-z" })), { kind: "ct", contentId: "Xy_9-z" });
    assert.deepEqual(fxIdentity(media({ type: "ct", contentId: "Xy_9-z", cacheKey: "crm/editor/media/p1/copy.mp4" })), { kind: "ct", contentId: "Xy_9-z" }, "la copie ne change pas l'identité");
    assert.deepEqual(fxIdentity(media({ type: "local", fileKey: "f-123" })), { kind: "local", fileKey: "f-123" });
    assert.equal(fxIdentity(media({ type: "slot" } as MediaRef["source"])), null);
  });
});

describe("dossiers et clés des analyses", () => {
  it("r2 : à côté du média, avec la version d'analyse", () => {
    const p = fxAnalysisPrefix({ kind: "r2", key: "crm/editor/media/p1/abc.mov" });
    assert.equal(p, `crm/editor/media/p1/abc.mov.fx/${V}/`);
    assert.ok(p!.startsWith("crm/editor/media/p1/"), "sous le dossier privé du projet");
  });

  it("ct : dossier partagé ; un id bizarre devient de l'hexadécimal", () => {
    assert.equal(fxAnalysisPrefix({ kind: "ct", contentId: "AbC_12-x" }), `crm/editor/fx/ct/AbC_12-x/${V}/`);
    const odd = fxAnalysisPrefix({ kind: "ct", contentId: "../../crm/x?y#z é" })!;
    assert.equal(odd, `crm/editor/fx/ct/~${Buffer.from("../../crm/x?y#z é", "utf8").toString("hex")}/${V}/`);
    assert.ok(!odd.includes("..") && !/[?#\\]/.test(odd), "aucun segment dangereux");
    assert.equal(safeContentId("ab cd"), `~${Buffer.from("ab cd").toString("hex")}`);
    assert.notEqual(safeContentId("~616263"), "~616263", "« ~ » n'est jamais gardé tel quel : pas de collision");
    const long = safeContentId("é".repeat(200));
    assert.match(long, /^~h[0-9a-f]{64}$/, "id démesuré : sha256");
    assert.equal(safeContentId("x".repeat(120)), "x".repeat(120));
    assert.match(safeContentId("x".repeat(121)), /^~[0-9a-f]+$/);
  });

  it("local : pas de clé (IndexedDB seulement)", () => {
    assert.equal(fxAnalysisPrefix({ kind: "local", fileKey: "f" }), null);
  });

  it("fxSidecarKey arrondit à la milliseconde ; parseSidecarKey fait l'aller-retour", () => {
    const prefix = fxAnalysisPrefix({ kind: "r2", key: "crm/editor/media/p1/abc.mov" })!;
    const k = fxSidecarKey(prefix, "body", 0, 7.03333333);
    assert.equal(k, `crm/editor/media/p1/abc.mov.fx/${V}/body-0-7033.fxa`);
    assert.deepEqual(parseSidecarKey(k), { level: "body", t0: 0, t1: 7.033 });
    const k2 = fxSidecarKey("crm/editor/fx/ct/abc/v1/", "face", 117.2, 186.9996);
    assert.deepEqual(parseSidecarKey(k2), { level: "face", t0: 117.2, t1: 187 });
    for (const bad of ["x/body-1-2.fxl", "x/hand-0-1.fxa", "x/body-5-2.fxa", "x/body--1-2.fxa", "body-0-1.fxa.tmp"]) assert.equal(parseSidecarKey(bad), null, bad);
  });

  it("fxParentKey : le média d'une analyse, null sinon", () => {
    const key = "crm/editor/media/p1/abc.mov";
    assert.equal(fxParentKey(fxSidecarKey(fxAnalysisPrefix({ kind: "r2", key })!, "face", 0, 3)), key);
    assert.equal(fxParentKey("crm/editor/media/p1/abc.mov.fx/v7/body-0-1.fxa"), key, "toute version");
    assert.equal(fxParentKey(key), null);
    assert.equal(fxParentKey("crm/editor/media/p1/thumb.jpg"), null);
    assert.equal(fxParentKey("crm/editor/media/p1/abc.mov.fx/v1/sub/body-0-1.fxa"), null, "pas de sous-dossier");
    assert.equal(fxParentKey(".fx/v1/body-0-1.fxa"), null);
  });

  it("fiche d'auteur : à côté de l'analyse, jamais listée comme analyse, gardée avec son média", () => {
    const key = "crm/editor/media/p1/abc.mov";
    const sc = fxSidecarKey(fxAnalysisPrefix({ kind: "r2", key })!, "body", 0, 7);
    const by = fxWriterKey(sc);
    assert.equal(by, `${sc}.by.json`);
    assert.equal(parseSidecarKey(by), null, "pas une analyse");
    assert.equal(fxParentKey(by), key, "purgée (ou gardée) avec son média");
    assert.equal(fxParentKey("crm/editor/media/p1/abc.mov.fx/v1/sub/body-0-1.fxa.by.json"), null);
  });
});

describe("fxCoveringSidecar (dépôt déjà couvert : « exists », rien n'est écrit)", () => {
  const L = (level: FxAnalysisLevel, t0: number, t1: number): SidecarListing => ({ level, t0, t1, size: 1, url: `${level}-${t0}-${t1}` });
  const H = (level: FxAnalysisLevel, t0: number, t1: number) => ({ level, t0, t1 });
  const legit = L("body", 0, 14.75);

  it("une plage à peine plus étroite sous une analyse existante est refusée (renvoie l'existante)", () => {
    assert.equal(fxCoveringSidecar([legit], H("body", 0.001, 14.749)), legit);
    assert.equal(fxCoveringSidecar([legit], H("body", 1, 10)), legit);
    assert.equal(fxCoveringSidecar([legit], H("body", 0, 14.75)), legit, "même plage");
  });

  it("un corps couvre un visage ; un visage ne couvre pas un corps", () => {
    assert.equal(fxCoveringSidecar([legit], H("face", 0.001, 14.749)), legit);
    const face = L("face", 0, 14.75);
    assert.equal(fxCoveringSidecar([face], H("body", 0, 14.75)), null, "le corps est un niveau au-dessus");
    assert.equal(fxCoveringSidecar([face, legit], H("face", 2, 9)), face, "visage d'abord");
  });

  it("une plage qui dépasse l'existante est acceptée (média long, autre morceau)", () => {
    assert.equal(fxCoveringSidecar([legit], H("body", 8, 20)), null);
    assert.equal(fxCoveringSidecar([L("body", 0, 10)], H("body", 12, 14)), null);
    assert.equal(fxCoveringSidecar([], H("face", 0, 7)), null);
  });

  it("une plage acceptée ne passe jamais devant l'existante pour un besoin « média entier »", () => {
    for (const [t0, t1] of [[0, 14.752], [0.0005, 14.76], [0.001, 15.75], [0, 20]] as const) {
      assert.equal(fxCoveringSidecar([legit], H("body", t0, t1)), null, `${t0}-${t1} accepté`);
      const pick = chooseSidecar([legit, L("body", t0, t1)], { level: "body", t0: 0, t1: 14.75 });
      assert.equal(pick, legit, `${t0}-${t1} ne gagne pas`);
    }
  });
});

describe("LUT", () => {
  it("id sha256 hexadécimal minuscule, clé globale", () => {
    const id = "0123456789abcdef".repeat(4);
    assert.ok(LUT_ID_RE.test(id));
    assert.ok(!LUT_ID_RE.test(id.toUpperCase()));
    assert.ok(!LUT_ID_RE.test(`${id}0`));
    assert.equal(fxLutKey(id), `crm/editor/luts/${id}.fxl`);
    assert.throws(() => fxLutKey("../x"));
  });
});

describe("fxSidecarFits (contrôle serveur)", () => {
  const h = (o: Partial<FxaHeader> = {}): Pick<FxaHeader, "v" | "t0" | "t1" | "n" | "rate" | "media"> => ({
    v: ANALYSIS_VERSION, t0: 0, t1: 7, n: 210, rate: 30,
    media: { w: 464, h: 848, dur: 7, fps: 30, hdr: false, tsOrigin: 0, rotation: 0 }, ...o,
  });
  const m = media({ type: "r2", key: "k" });
  it("accepte une analyse cohérente", () => {
    assert.ok(fxSidecarFits(h(), m));
    assert.ok(fxSidecarFits(h({ t1: 7.9, n: 237 }), m), "fin ≤ durée + 1 s");
    assert.ok(fxSidecarFits(h({ media: { ...h().media, w: 470, h: 848 } }), m), "proportions à ± 2 %");
    assert.ok(fxSidecarFits(h(), { ...m, width: undefined, height: undefined, duration: undefined }), "taille et durée inconnues");
  });
  it("refuse version, durée, proportions, cadence", () => {
    assert.ok(!fxSidecarFits(h({ v: ANALYSIS_VERSION + 1 }), m));
    assert.ok(!fxSidecarFits(h({ t1: 8.5, n: 255 }), m), "au-delà de la durée");
    assert.ok(!fxSidecarFits(h({ media: { ...h().media, w: 848, h: 464 } }), m), "orientation fausse");
    assert.ok(!fxSidecarFits(h({ n: 120 }), m), "trop peu d'échantillons");
    assert.ok(!fxSidecarFits(h({ rate: 0, n: 1 }), m), "une vidéo a une cadence");
    assert.ok(!fxSidecarFits(h({ t0: 5, t1: 4 }), m));
  });
  it("photo : un échantillon à t = 0", () => {
    const img = media({ type: "r2", key: "k" }, { kind: "image", duration: undefined, width: 1080, height: 1350 });
    const still = h({ t0: 0, t1: 0, n: 1, rate: 0, media: { ...h().media, w: 1024, h: 1280 } });
    assert.ok(fxSidecarFits(still, img));
    assert.ok(!fxSidecarFits({ ...still, n: 3 }, img));
  });
});

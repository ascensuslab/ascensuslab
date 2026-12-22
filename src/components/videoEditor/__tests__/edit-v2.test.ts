import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { packUniforms } from "@/lib/videoEditor/v2/fx/gpu/uniforms";
import { fxActive, fxNeeds } from "@/lib/videoEditor/v2/fx/schema";
import { fromOfEdit } from "@/components/feed/feedItems";

const ctx = {
  out: { w: 720, h: 1280 },
  frame: { w: 720, h: 1280, toFrame: [1, 0, 0, 1, 0, 0] as [number, number, number, number, number, number] },
  timelineTime: 0,
  faceHOut: 220,
};

describe("Edit V2 video skin tone & undertone (skin-only mask)", () => {
  it("activates skin finish + liveMask without activating full-frame color pass", () => {
    const fx = { on: true, skin: { tone: 45, warmth: -30 } };
    assert.equal(fxActive(fx), true);
    const needs = fxNeeds(fx);
    assert.equal(needs.active, true);
    assert.equal(needs.liveMask, true);
    assert.equal(needs.features, true);
    assert.deepEqual(needs.parts, ["skin"]);

    const u = packUniforms(fx, ctx);
    assert.equal(u.skin.finish, true);
    assert.equal(u.warp.skinMask, true);
    assert.equal(u.skin.tone, 0.45);
    assert.equal(u.skin.warmth, -0.3);
    assert.equal(u.color.on, false);
  });

  it("stays neutral at tone=0, warmth=0", () => {
    const fx = { on: true, skin: { tone: 0, warmth: 0 } };
    assert.equal(fxActive(fx), false);
    const u = packUniforms(fx, ctx);
    assert.equal(u.skin.finish, false);
    assert.equal(u.color.on, false);
  });
});

describe("Edit V2 fromOfEdit (Made from & Side by side)", () => {
  it("extracts original URL and kind from params.edit.from", () => {
    const pic = fromOfEdit({ edit: { kind: "image", from: { url: "https://storage.ascensuslab.com/uploads/u/a.jpg" } } });
    assert.deepEqual(pic, {
      url: "https://storage.ascensuslab.com/uploads/u/a.jpg",
      video: false,
      label: "Original",
      meta: "The picture before retouch",
      exact: true,
    });

    const vid = fromOfEdit({ edit: { kind: "video", from: { url: "https://storage.ascensuslab.com/uploads/u/b.mp4" } } });
    assert.deepEqual(vid, {
      url: "https://storage.ascensuslab.com/uploads/u/b.mp4",
      video: true,
      label: "Original",
      meta: "The video before retouch",
      exact: true,
    });

    assert.equal(fromOfEdit({ edit: { kind: "image" } }), null);
  });
});

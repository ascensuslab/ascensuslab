"use client";
// The Skin tab (from the CRM editor's Retouch panel), drawn as the photo retouch's (LE3): the Natural / Creamy / Dewy /
// Velvet looks as the photo's skin cards (its swatches and lines), then the chips of the fine-tune settings and ONE slider
// for the chosen one — smoothing (frequency bands, texture kept), even tone, concealer, glow or matte, brighten, shine,
// teeth, eyes, dark circles. Smoothing shows at once (live mask); teeth, eyes and circles wait for the face analysis.
import { SKIN_LOOKS, chipActive } from "@/lib/videoEditor/v2/fx/schema";
import { AnalysisStatus } from "./analysis-status";
import { valueAt } from "./labels";
import { Note, PresetCards, ZonePicker, useFxEdit, useFxStatus, useRetouch, type CardText, type Zone } from "./retouch-ui";

/** the photo editor's skin cards (txs_* and its swatches: the skin's own colours, not the kit's) */
const CARDS: Readonly<Record<string, CardText>> = {
  natural: { desc: "Light smoothing", swatch: "linear-gradient(135deg,#f3d2bd,#d8a487)" },
  creamy: { desc: "Soft, even", swatch: "linear-gradient(135deg,#fff3e6,#f0cdb0)" },
  dewy: { desc: "Fresh glow", swatch: "radial-gradient(circle at 35% 30%,#fff 0 18%,#f5c8ae 45%,#d99a7c)" },
  velvet: { desc: "Matte finish", swatch: "linear-gradient(135deg,#d9b39b,#a9785f)" },
};

const FEATURES = ["skin.teeth", "skin.eyes", "skin.circles"] as const;

export function TabSkin() {
  const r = useRetouch();
  const edit = useFxEdit();
  const { L } = r;
  const st = useFxStatus(r.item.mediaId);
  const off = r.tooLong;
  // matte on the left, glow on the right
  const glow = (v: number) => (v < 0 ? `${L("Matte")} ${-v}` : v > 0 ? `${L("Glow", "skin")} ${v}` : "0");
  const zones: readonly Zone[] = [
    { path: "skin.smooth", chip: "Smooth" },
    { path: "skin.texture", chip: "Texture" },
    { path: "skin.even", chip: "Even tone" },
    { path: "skin.conceal", chip: "Conceal" },
    { path: "skin.glow", chip: "Glow", ctx: "skin", format: glow, ends: ["Matte", "Glow"] },
    { path: "skin.brighten", chip: "Brighten" },
    { path: "skin.shine", chip: "Shine" },
    { path: "skin.teeth", chip: "Teeth" },
    { path: "skin.eyes", chip: "Eyes" },
    { path: "skin.circles", chip: "Dark circles" },
  ];
  const usesFeatures = FEATURES.some((p) => Number(valueAt(r.fx, p)) > 0);
  const noFace = st.state === "no-face" || st.state === "no-person";
  const faceMissing = !(st.state === "ready" || st.state === "local-only") && st.state !== "analyzing" && st.state !== "models" && st.state !== "queued" && st.state !== "paused";
  return (
    <>
      <AnalysisStatus level="face" />
      <PresetCards chips={SKIN_LOOKS} cards={CARDS} cols={2} active={(c) => chipActive(r.fx, c)} onTap={edit.chip} disabled={off} />
      <ZonePicker tab="skin" title={L("Fine-tune")} zones={zones} disabled={off} />
      {!off && (noFace || (faceMissing && usesFeatures)) && <Note>{L("Teeth, eyes and dark circles need a visible face.")}</Note>}
    </>
  );
}

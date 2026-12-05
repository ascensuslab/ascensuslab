"use client";
// The Face tab (from the CRM editor's Retouch panel), drawn as the photo retouch's Body tab (LE3): the Natural / V-line /
// Doll / Soft cards, the zone chips and ONE two-way slider for the chosen zone ("+" = a slimmer face, a longer chin,
// bigger eyes…). The quick face analysis is enough (level "face").
import { FACE_CHIPS, chipActive } from "@/lib/videoEditor/v2/fx/schema";
import { FX_FACE_KEYS } from "@/lib/videoEditor/v2/fx/types";
import { AnalysisStatus } from "./analysis-status";
import { FACE_PAIRS, labelFor } from "./labels";
import { PresetCards, ZonePicker, useFxEdit, useRetouch, type CardText, type Zone } from "./retouch-ui";

const CARDS: Readonly<Record<string, CardText>> = {
  natural: { desc: "Barely visible" },
  "v-line": { desc: "V-shaped jaw" },
  doll: { desc: "Bigger eyes" },
  soft: { desc: "Very light" },
};

/** left = the "−" phrase, right = the "+" one */
const ZONES: readonly Zone[] = FX_FACE_KEYS.map((k) => ({ path: `face.${k}`, chip: labelFor(`face.${k}`), ends: [FACE_PAIRS[k][1], FACE_PAIRS[k][0]] as const }));

export function TabFace() {
  const r = useRetouch();
  const edit = useFxEdit();
  return (
    <>
      <AnalysisStatus level="face" />
      <PresetCards chips={FACE_CHIPS} cards={CARDS} cols={2} ctx="shape" active={(c) => chipActive(r.fx, c)} onTap={edit.chip} disabled={r.tooLong} />
      <ZonePicker tab="face" title={r.L("Zones")} zones={ZONES} disabled={r.tooLong} />
    </>
  );
}

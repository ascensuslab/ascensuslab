"use client";
// The Body tab (from the CRM editor's Retouch panel), drawn as the photo retouch's Body tab (LE3): the Natural / Curvy /
// Slim cards (the photo editor's presets × 0.8), the zone chips and ONE two-way slider for the chosen zone (the photo
// editor's ± phrases under it, "+" = the "hi" side), the background protection, and the body analysis' state on top.
// A range too long for the analysis (r.tooLong): everything is off, the export would fail.
import { BODY_CHIPS, chipActive } from "@/lib/videoEditor/v2/fx/schema";
import { FX_BODY_KEYS } from "@/lib/videoEditor/v2/fx/types";
import { AnalysisStatus } from "./analysis-status";
import { BODY_PAIRS, fmtInt, labelFor } from "./labels";
import { FxSlider, PresetCards, ZonePicker, useFxEdit, useRetouch, type CardText, type Zone } from "./retouch-ui";

/** the photo editor's card lines (bps_*) */
const CARDS: Readonly<Record<string, CardText>> = {
  natural: { desc: "Subtle, flattering" },
  curvy: { desc: "Hourglass" },
  slim: { desc: "Slimmer all over" },
};

/** left = the "−" phrase, right = the "+" one */
const ZONES: readonly Zone[] = FX_BODY_KEYS.map((k) => ({ path: `body.${k}`, chip: labelFor(`body.${k}`), ends: [BODY_PAIRS[k][1], BODY_PAIRS[k][0]] as const }));

export function TabBody() {
  const r = useRetouch();
  const edit = useFxEdit();
  const off = r.tooLong;
  return (
    <>
      <AnalysisStatus level="body" readyNote />
      <PresetCards chips={BODY_CHIPS} cards={CARDS} cols={3} ctx="shape" active={(c) => chipActive(r.fx, c)} onTap={edit.chip} disabled={off} />
      <ZonePicker tab="body" title={r.L("Zones")} zones={ZONES} disabled={off} />
      <FxSlider path="body.protect" format={fmtInt} disabled={off} />
    </>
  );
}

"use client";

// SA1: the dev sheet preview's client half (page.tsx) — the real References for a real character, its handlers no-ops.
import { useEffect } from "react";
import References from "@/components/characters/References";
import { seedSubjectBoxes } from "@/components/characters/useSubjectBoxes";
import type { CharacterWithAssets } from "@/lib/characters";
import type { SubjectBox } from "@/lib/subjectBox";

const noop = () => {};

export default function SheetPreview({ c, boxes, phone, theme }: { c: CharacterWithAssets; boxes: Record<string, SubjectBox>; phone: boolean; theme: "light" | "dark" }) {
  seedSubjectBoxes(boxes);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  return (
    <div className="ch-scroll ch-one" data-flush="1" style={{ padding: phone ? "12px" : "24px 32px" }}>
      <References
        c={c}
        names={{}}
        uses={[]}
        pending={[]}
        working={new Set<string>()}
        phone={phone}
        onAddFiles={noop}
        onAddExtras={noop}
        onMoveToExtras={noop}
        onPutInSlot={noop}
        onSetUse={noop}
        onSetLabel={noop}
        onRemove={noop}
      />
    </div>
  );
}

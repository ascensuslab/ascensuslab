"use client";

// MQ1: the dev preview's client half (page.tsx) — the real References for a made-up character, its handlers no-ops.
import { useEffect } from "react";
import References from "@/components/characters/References";
import TemplatesView from "@/components/characters/TemplatesView";
import { emptyAssets, type CharacterAsset, type CharacterWithAssets } from "@/lib/characters";
import { SLOTS, slotIsDefault, slotRole } from "@/lib/characterSlots";

const noop = () => {};

function character(fill: readonly { n: number; url: string }[]): CharacterWithAssets {
  const assets = emptyAssets();
  for (const { n, url } of fill) {
    const role = slotRole(n);
    const a: CharacterAsset = {
      id: `dev-${n}`, character_id: "dev", role, url, name: `${String(n).padStart(2, "0")}.jpg`, width: null, height: null,
      is_default: slotIsDefault(n), sort: n, created_at: "2026-12-13T00:00:00Z", for_use: "any",
      label: role === "extra" ? SLOTS[n - 1].name : null, slot: n, nobg_url: null,
    };
    assets[role].push(a);
  }
  return {
    id: "dev-mannequin", user_id: "dev", name: "Preview", gender: "woman", template_id: null, notes: "", extra: "", settings: {},
    default_outfit_id: null, avatar_url: null, agency_names: [], created_at: "2026-12-13T00:00:00Z", updated_at: "2026-12-13T00:00:00Z",
    assets, default_outfit: null,
  };
}

export default function MannequinPreview({ view, phone, theme, fill }: { view: "pictures" | "templates"; phone: boolean; theme: "light" | "dark"; fill: { n: number; url: string }[] }) {
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  const c = character(fill);
  return (
    <div className="ch-scroll ch-one" data-flush="1" style={{ padding: phone ? "12px" : "24px 32px" }}>
      <References
        c={c}
        names={{}}
        uses={[]}
        pending={[]}
        working={new Set<string>()}
        phone={phone}
        view={view}
        templatesView={<TemplatesView c={c} phone={phone} />}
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

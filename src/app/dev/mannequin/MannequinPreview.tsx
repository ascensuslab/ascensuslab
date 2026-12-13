"use client";

// MQ1: the dev preview's client half (page.tsx) — the real References for a made-up character, its handlers no-ops.
// CA1: with her candid photos (the real CandidPhotos; its picker offers the same pictures as her generations).
import { useEffect } from "react";
import References, { type ReferencesView } from "@/components/characters/References";
import TemplatesView from "@/components/characters/TemplatesView";
import CandidPhotos from "@/components/characters/CandidPhotos";
import { fileNameOfUrl } from "@/components/characters/slotLightbox";
import { CANDID_ROLE, emptyAssets, type CandidPhoto, type CharacterAsset, type CharacterWithAssets } from "@/lib/characters";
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

const candidOf = (url: string, i: number): CandidPhoto => ({
  id: `dev-c${i}`, character_id: "dev", role: CANDID_ROLE, url, name: fileNameOfUrl(url), width: null, height: null, is_default: false, sort: i,
  created_at: "2026-12-13T00:00:00Z", for_use: "any", label: null,
});

export default function MannequinPreview({ view, phone, theme, fill, candids = [] }: { view: ReferencesView; phone: boolean; theme: "light" | "dark"; fill: { n: number; url: string }[]; candids?: string[] }) {
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  const c = character(fill);
  const photos = candids.map(candidOf);
  const picks = candids.map((url) => ({ key: url, url, width: null, height: null, name: fileNameOfUrl(url) }));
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
        candids={{
          count: photos.length,
          onFiles: noop,
          view: (
            <CandidPhotos
              c={c}
              photos={photos}
              pending={[]}
              working={new Set<string>()}
              phone={phone}
              generations={{ picks, hasMore: false, loadingMore: false, loadMore: noop }}
              onAddFiles={noop}
              onAddFrom={noop}
              onRemove={noop}
            />
          ),
        }}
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

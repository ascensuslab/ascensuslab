// The Studio's engine picker, one per kind (IP1, 2026-11-29): what differs between Video Studio's picker (VP1,
// lib/models/videoPicker.ts) and Image Studio's (IP1, lib/models/imagePicker.ts), as one kit each. The picker
// (components/studio/play/EnginePicker.tsx) and the specs route (/api/models/specs, lib/models/pickerSpecs.ts) read a kit;
// no React, no network here.

import { DAILY_MODELS } from "@/lib/blueprints";
import type { CatalogEntry, FieldSpec, ModelPrice } from "@/lib/models/types";
import { chipsOf, groupFamilies, specOf, splitFeatured, takesPictures, type FamilyGroup, type VideoSpec, type VideoVersion } from "@/lib/models/videoPicker";
import { groupImageFamilies, imageChipsOf, imageListed, imageSpecOf, splitImageFeatured, type ImageSpec } from "@/lib/models/imagePicker";
import { pickerPriceOf, priceChipOf } from "@/lib/models/pickerPrice";

export type EngineKind = "image" | "video";
export type EngineGroup = FamilyGroup;
export type EngineVersion = VideoVersion;
export type EngineChip = { key: string; label: string; title: string };

export type EngineKit = {
  kind: EngineKind;
  /** the browser caches' keys (the list, the chips' facts) */
  listKey: string;
  specsKey: string;
  /** a model this Studio lists */
  listed: (e: Pick<CatalogEntry, "id" | "kind" | "task">) => boolean;
  /** `groups` = the family rows; `versions` = everything listed (Search, the trigger's name) */
  build: (entries: CatalogEntry[]) => { groups: EngineGroup[]; versions: EngineVersion[] };
  split: (groups: EngineGroup[]) => { featured: EngineGroup[]; rest: EngineGroup[] };
  /** server side: a model's chips' facts from its inputs */
  specOf: (fields: FieldSpec[], price?: Pick<ModelPrice, "rows"> | null) => VideoSpec | ImageSpec;
  chips: (spec: unknown) => EngineChip[];
  /** the version's price chip, from its price tiers (PR2, lib/models/pickerPrice.ts); no price → null */
  price: (e: Pick<CatalogEntry, "price">) => EngineChip | null;
  dailyLabel: (id: string) => string | undefined;
  /** the trigger's tile when the model has no family yet */
  icon: "film" | "image";
  empty: string;
};

export const ENGINE_KITS: Readonly<Record<EngineKind, EngineKit>> = {
  video: {
    kind: "video",
    listKey: "models:list:video:picker",
    specsKey: "models:specs:video",
    listed: takesPictures,
    build: (entries) => {
      const groups = groupFamilies(entries);
      return { groups, versions: groups.flatMap((g) => g.versions) };
    },
    split: splitFeatured,
    specOf,
    chips: (s) => chipsOf(s as VideoSpec | undefined),
    price: (e) => priceChipOf(pickerPriceOf(e.price, "video")),
    dailyLabel: (id) => DAILY_MODELS.video.find((m) => m.id === id)?.label,
    icon: "film",
    empty: "No video models to show",
  },
  image: {
    kind: "image",
    listKey: "models:list:image:picker",
    specsKey: "models:specs:image",
    listed: imageListed,
    build: groupImageFamilies,
    split: splitImageFeatured,
    specOf: imageSpecOf,
    chips: (s) => imageChipsOf(s as ImageSpec | undefined),
    price: (e) => priceChipOf(pickerPriceOf(e.price, "image")),
    dailyLabel: (id) => DAILY_MODELS.image.find((m) => m.id === id)?.label,
    icon: "image",
    empty: "No image models to show",
  },
};

/** GET /api/models/specs?kind=… */
export type EngineSpecsAnswer = { specs: Record<string, VideoSpec | ImageSpec> };

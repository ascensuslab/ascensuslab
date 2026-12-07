"use client";

// RD1d (2026-12-06, Adam): a raw photo in Raw › Done → "See extracted outfit" opens THE Lightbox (Lightbox.tsx) over the
// outfit(s) extracted from it, each in Side by side (ComparePair: the raw photo on the left as its original, the outfit on
// the right; ⇄ Swap sides, c turns it off); several outfits → ← → and the strip walk them. "Open in Library" (the desktop's
// top row, with the site's hover tip; the details panel and the phone's sheet carry the same link) closes the Lightbox and
// opens that Clean picture in the Library — its folder, its detail open (libraryOpenHref → the page's `&open=`).

import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import Lightbox from "@/components/lightbox/Lightbox";
import { tipAttrs } from "@/components/ui/HoverTips";
import type { ExtractedOutfit, WardrobeItem } from "@/lib/wardrobe";
import { LIB_COPY, extractedLbItems, type LibCharacter } from "./libraryModel";
import "@/components/lightbox/lightbox.css";

// RD5b: `start` = the outfit it opens on (the detail's pair block: the thumbnail clicked); absent = the first
export default function ExtractedOutfits({ raw, outfits, roster, start, onClose }: { raw: WardrobeItem; outfits: readonly ExtractedOutfit[]; roster: readonly LibCharacter[]; start?: string; onClose: () => void }) {
  const router = useRouter();
  const items = useMemo(() => extractedLbItems(raw, outfits, roster), [raw, outfits, roster]);
  const [openKey, setOpenKey] = useState<string | null>((start && items.find((x) => x.key === start)?.key) || (items[0]?.key ?? null));
  if (!items.length || typeof document === "undefined") return null;
  return createPortal(
    <Lightbox
      items={items}
      openKey={openKey}
      onOpen={(k) => (k ? setOpenKey(k) : onClose())}
      actions={(item) =>
        item.studio ? (
          <button
            type="button"
            className="lb-btn lb-lib"
            data-open-in-library={item.key}
            title={LIB_COPY.openInLibraryTip}
            {...tipAttrs({ name: LIB_COPY.openInLibrary, say: LIB_COPY.openInLibraryTip })}
            onClick={() => {
              onClose();
              router.push(item.studio!.href, { scroll: false });
            }}
          >
            {LIB_COPY.openInLibrary}
          </button>
        ) : null
      }
    />,
    document.body,
  );
}

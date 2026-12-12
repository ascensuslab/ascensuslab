"use client";

// Her templates: what References shows in the sheet's place when its switch says `Templates` (`characters.templates`,
// key → URL).
//   - the three templates made from her slots (characterSlots.SLOT_TEMPLATES, in the order drawn: Bodies · Face · Faces),
//     3 to a row at 1440 and at 390 (characters.css: .ch-tgrid / .ch-tcard, inside the sheet's own .ch-sheet);
//   - each one in a square on white with a hairline (the stored picture contained, portrait or landscape — VID4: as sharp as
//     the card shows it, thumb.sharpSrcSet: the 400 / 1200 variant or the original, whichever is at least the card's width
//     × the screen's density; the file itself is never resized: the lightbox, Download and Open original are the
//     original), its name (12 / 500)
//     and its numbers (mono 10.5, --m-mute) under it;
//   - one still missing pictures, or not made yet (slotsModel.templateViews: ready = nothing missing AND a picture), shows
//     the missing numbers as dashed chips in place of the picture (more than six: the first five and "+N") and its name in
//     --m-mute; it opens nothing;
//   - a click (Enter, Space) opens the template in the app's lightbox (lightbox/Lightbox.tsx on document.body through
//     Portal; the phone gets its full-screen layer), the ready ones of the three as the set (← → and the strip), each at
//     its picture's own ratio (slotsModel.templateRatioOf: the W × H in its file's name, else the template's `ar`);
//   - Download, 24 px at the card's top right, 1440 only (none at 390): a real <a href download> to the stored picture; for
//     a file on our storage the click saves the file itself (downloadUrl, the lightbox's: CORS, since the storage host is
//     another origin and a browser ignores `download` across origins), anything else follows the link;
//   - titles and aria-labels from slotsModel.SLOT_COPY: "{Name} · made from {numbers}", "Open the {name} template",
//     "Download the {name} template".
// Props: the character (her slots and `templates`) and the phone flag. It renders nothing else and fetches nothing.
// scripts/slots-templates-golden.mts pins it.

import { useMemo, useState, type MouseEvent } from "react";
import { ratioWords } from "@/components/feed/feedItems";
import Lightbox from "@/components/lightbox/Lightbox";
import type { LbItem } from "@/components/lightbox/lightboxModel";
import type { CharacterWithAssets } from "@/lib/characters";
import { downloadUrl } from "@/lib/download";
import { isOwnStorageUrl } from "@/lib/media";
import { displayUrl, sharpFallback, sharpSrcSet } from "@/lib/thumb";
import { SLOT_COPY, templateSizeOf, templatesFor, type TemplateView } from "./slotsModel";
import Portal from "./Portal";

/** the stored file's own name ("…/templates/kit-2026-11-13-faces-2030x2530-0a1b2c3d.png" → the part after the last "/") */
export function templateFileName(url: string): string {
  const last = url.split("#")[0].split("?")[0].split("/").pop() ?? "";
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

/** The lightbox's set: the templates that show a picture, in the order drawn — each the ORIGINAL file (never the preview),
 *  at its own ratio (TemplateView.ar: its file's W × H, else the template's), "Faces · 14 02 03" in the top bar,
 *  "{Character} · Templates · 4:5 · 3 / 3" beside it, the card's title under the panel's line, the File row, Download
 *  original and Open original ↗ (the file). */
export function templateLightboxItems(character: string, views: readonly TemplateView[]): LbItem[] {
  return views.flatMap((t) => {
    if (!t.ready || !t.url) return [];
    const file = templateFileName(t.url);
    const ext = /\.([a-z0-9]{2,5})$/i.exec(file)?.[1].toUpperCase();
    return [
      {
        key: t.key,
        url: t.url,
        video: false,
        ar: t.ar,
        ratio: ratioWords(t.ar),
        id: `${t.name} · ${t.nums}`,
        name: `${character} · ${SLOT_COPY.templates}`,
        sub: t.title,
        seconds: 0,
        sources: [],
        info: file ? [{ label: SLOT_COPY.infoFile, value: file }] : [],
        file: { type: ext ?? "JPG", bytes: null },
        link: { href: t.url, external: true },
        thumb: t.url,
      },
    ];
  });
}

const DOWN = "M12 4v11 M7 10l5 5 5-5 M5 20h14";
/** a card's CSS width, for its srcSet (characters.css .ch-tgrid: 3 to a row in the sheet — the page's 16 px edges, the
 *  sheet's padding, the grid's gaps; at 1440 the sheet's full width, the most it gets: never too small a picture) */
const TEMPLATE_SIZES = "(max-width: 700px) calc((100vw - 76px) / 3), calc((100vw - 108px) / 3)";

export type TemplatesViewProps = {
  /** the character: her slotted pictures (what each template still misses) and `templates` (key → URL) */
  c: Pick<CharacterWithAssets, "name" | "assets" | "templates">;
  /** 390: no Download (3 to a row at both widths: the CSS) */
  phone?: boolean;
};

export default function TemplatesView({ c, phone = false }: TemplatesViewProps) {
  const views = useMemo(() => templatesFor(c), [c]);
  const items = useMemo(() => templateLightboxItems(c.name, views), [c.name, views]);
  // the open template's key (null = closed); one that stops showing a picture (a re-read) closes it — and is forgotten,
  // so it does not open again by itself when that template shows a picture later
  const [open, setOpen] = useState<string | null>(null);
  const openKey = open !== null && items.some((x) => x.key === open) ? open : null;
  if (open !== null && openKey === null) setOpen(null);

  const save = (url: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    // our storage: the file itself, saved (CORS); anything else: the link's own way (a new tab)
    if (!isOwnStorageUrl(url)) return;
    e.preventDefault();
    void downloadUrl(url);
  };

  return (
    <div className="ch-sheet" data-testid="templates">
      <div className="ch-tgrid">
        {views.map((t) => (
          <div key={t.key} className={t.ready ? "ch-tcard" : "ch-tcard wait"} data-template={t.key}>
            {t.ready && t.url ? (
              <>
                <button type="button" className="tpic" title={t.title} aria-label={t.aria} data-template-open="" onClick={() => setOpen(t.key)}>
                  {/* the stored picture as sharp as the card shows it (VID4): the smallest of the 400 / 1200 variants or the
                      original (its width from its name, above 1200) at least the card's width × the screen's density;
                      the original if a variant fails */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={displayUrl(t.url)}
                    srcSet={sharpSrcSet(t.url, templateSizeOf(t.url)?.[0] ?? null) || undefined}
                    sizes={TEMPLATE_SIZES}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    draggable={false}
                    onError={sharpFallback}
                  />
                </button>
                {!phone && (
                  <a
                    className="dl"
                    href={t.url}
                    download={templateFileName(t.url) || true}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={SLOT_COPY.download}
                    aria-label={t.downloadAria}
                    data-template-download=""
                    onClick={save(t.url)}
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d={DOWN} />
                    </svg>
                  </a>
                )}
              </>
            ) : (
              <div className="tpic" title={t.title}>
                {t.chips.length > 0 && (
                  <span className="ch-needs">
                    {t.chips.map((m) => (
                      <span key={m} className="n miss">
                        {m}
                      </span>
                    ))}
                  </span>
                )}
              </div>
            )}
            <span className="tname">
              {t.name}
              <span className="u">{t.nums}</span>
            </span>
          </div>
        ))}
      </div>
      <Portal>
        <Lightbox items={items} openKey={openKey} onOpen={setOpen} />
      </Portal>
    </div>
  );
}

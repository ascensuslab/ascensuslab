"use client";

// Create · Studio (2026-12-01 — the designer's handoff, design/2026-12-01-creation-brief/handoff/studio/README.md). The
// Image Studio and the Video Studio are one page: a feed of your results (Feed's own grid and lightbox), with the
// composer docked at the bottom — the pictures (ticked, numbered img1 / vid1 per kind), the prompt with its tag chips,
// and the model column (the model, its own settings, Generate with its price). Image | Video switches the kind (the
// two addresses /studio/images and /studio/videos stay, so links keep working). A result's "Use these inputs" fills the
// composer; "Back to your draft" undoes that once.
//
// The helper box sits left of the composer (slice 2: the Prompt tool with its Templates; helper/HelperBox.tsx holds the
// tools' list). One black button on the page: Write the prompt (prompt empty) → Copy (the answer ready, prompt empty) →
// Generate (the prompt has text).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import FeedNext, { type FeedStudio } from "@/components/feed/FeedNext";
import Lightbox from "@/components/lightbox/Lightbox";
import type { LbItem } from "@/components/lightbox/lightboxModel";
import { Setting } from "@/components/playground/InputsPanel";
import { useIsPhone } from "@/lib/useIsPhone";
import { useMediaDrop } from "@/components/ui/useMediaDrop";
import { isShapeField, ratioOf, studioKindOf, STUDIO_PATH, TRIES, type StudioKind } from "@/lib/studio/play";
import { Icon } from "@/components/blueprints/bits";
import EnginePicker from "@/components/studio/play/EnginePicker";
import ShapePicker from "@/components/studio/play/ShapePicker";
import PickSheet, { type PickTab } from "@/components/studio/play/PickSheet";
import { money } from "@/components/studio/play/shared";
import { useComposer, type HelperLink } from "./useComposer";
import PicGrid from "./PicGrid";
import TagPrompt, { type TagRef } from "./TagPrompt";
import HelperBox from "./helper/HelperBox";
import TemplatesDialog from "./helper/TemplatesDialog";
import { useHelper } from "./helper/useHelper";

export const CREATE_COPY = {
  placeholder: "Paste Neon's answer here, or write your own. Type @ to tag a picture.",
  placeholderVideo: "Write the motion, or paste Neon's motion script. Type @ to tag a picture or a reel.",
  back: "Back to your draft",
  generate: "Generate",
  sending: "Sending…",
  howMany: "How many",
  shape: "Shape",
  quality: "Quality",
  noPictures: (model: string) => `${model} takes no pictures: the prompt only.`,
} as const;

const KINDS: { key: StudioKind; label: string }[] = [
  { key: "image", label: "Image" },
  { key: "video", label: "Video" },
];

export default function CreateStudio({ studio, videoModels, trashReady }: { studio: StudioKind; videoModels: readonly string[]; trashReady: boolean }) {
  const link = useRef<HelperLink | null>(null);
  const c = useComposer(studio, videoModels, link);
  const phone = useIsPhone();
  const h = useHelper(studio, { characters: c.characters, characterId: c.draft?.characterId ?? null, phone });
  useEffect(() => {
    link.current = { snapshot: () => h.snapshot(), restore: h.restore, back: h.backToDraft };
  });
  /** the library sheet, and whose grid it fills (the composer's or the helper's) */
  const [sheet, setSheet] = useState<{ tab: PickTab; for: "composer" | "helper" } | null>(null);
  const [templates, setTemplates] = useState(false);
  /** a grid's picture seen big: whose grid, which picture */
  const [lb, setLb] = useState<{ grid: "composer" | "helper"; url: string } | null>(null);
  const vids = useMemo(() => new Set(videoModels), [videoModels]);

  // the feed: this kind's Studio runs; its lightbox's first button fills the composer
  const runIds = useMemo(() => new Set(c.runs.tries.filter((t) => studioKindOf(t.model, vids) === studio).map((t) => t.id)), [c.runs.tries, vids, studio]);
  const onUse = c.fillFromRun;
  const head = useMemo(
    () => (
      <div className="cs-kinds" role="tablist" aria-label="Image or video">
        {KINDS.map((k) => (
          <Link key={k.key} role="tab" aria-selected={k.key === studio} className={k.key === studio ? "on" : undefined} href={STUDIO_PATH[k.key]} data-kind={k.key}>
            {k.label}
          </Link>
        ))}
      </div>
    ),
    [studio],
  );
  const feed = useMemo<FeedStudio>(() => ({ kind: studio, runs: runIds, onUse, head }), [studio, runIds, onUse, head]);

  const drop = useMediaDrop({ accept: c.takes.video ? "media" : "image", off: !c.takes.any, onPics: (ps) => c.addPics(ps) });
  const refs = useMemo<TagRef[]>(() => c.pics.flatMap((p, i) => (c.tags[i] ? [{ tag: c.tags[i], url: p.url, kind: p.kind }] : [])), [c.pics, c.tags]);
  const seconds = useCallback((url: string) => c.sizes.get(url)?.seconds ?? null, [c.sizes]);
  // a picture of a grid seen big (the lightbox, ← → through that grid in its order)
  const lbPics = lb?.grid === "helper" ? h.pics : c.pics;
  const lbTags = lb?.grid === "helper" ? h.numbers : c.tags;
  const lbItems = useMemo<LbItem[]>(
    () =>
      lbPics.map((p, i) => {
        const s = c.sizes.get(p.url);
        return {
          key: p.url, url: p.url, video: p.kind === "video", ar: s ? s.w / s.h : 9 / 16, ratio: s ? ratioOf(s.w, s.h) : "",
          id: lbTags[i] || "Not used", name: p.label || p.from, sub: p.from, seconds: s?.seconds ?? 0, sources: [],
          info: [{ label: "From", value: p.from || "—" }], file: { type: p.kind === "video" ? "MP4" : "PNG", bytes: null }, link: null, thumb: p.url,
        };
      }),
    // sizes: the shared map, read again on each render its reads cause
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lbPics, lbTags, c.sizes, c.sizes.size],
  );
  const openComposerPic = useCallback((url: string) => setLb({ grid: "composer", url }), []);
  const openHelperPic = useCallback((url: string) => setLb({ grid: "helper", url }), []);

  const d = c.draft;
  const model = c.model;
  const price = c.estimate !== null ? c.estimate * c.tries : null;
  const ready = !!d?.prompt.trim() && !!model && c.sending === 0;
  const holes = Math.max(0, (h.open ? 6 : 9) - c.pics.length);
  // the page's one black button: the helper's while the prompt is empty
  const helperLeads = !d?.prompt.trim();

  return (
    <div className="cs-root" data-studio={studio}>
      <FeedNext studio={feed} trashReady={trashReady} />
      {d ? (
        <div className={`cs-dock${h.open ? " helping" : ""}`}>
          {h.draft ? (
            <HelperBox
              h={h}
              primary={helperLeads}
              onAddPicture={() => setSheet({ tab: "characters", for: "helper" })}
              onOpenPicture={openHelperPic}
              onTemplates={() => setTemplates(true)}
              seconds={seconds}
            />
          ) : null}
          <section className="cs-box cs-composer" aria-label="Composer">
            <div className="cs-zone">
              {c.takes.any ? (
                <PicGrid
                  pics={d.pictures}
                  seconds={seconds}
                  refused={c.refusedKind}
                  drop={drop}
                  onTick={c.toggleUse}
                  onRemove={c.removePic}
                  onMove={c.movePic}
                  onAdd={() => setSheet({ tab: "characters", for: "composer" })}
                  onOpen={openComposerPic}
                  holes={phone ? 0 : holes}
                />
              ) : model ? (
                <div className="cs-note">{CREATE_COPY.noPictures(model.name)}</div>
              ) : null}
              <TagPrompt
                value={d.prompt}
                onChange={(v) => c.setDraft((x) => ({ ...x, prompt: v }))}
                refs={refs}
                placeholder={studio === "video" ? CREATE_COPY.placeholderVideo : CREATE_COPY.placeholder}
                onAddPicture={() => setSheet({ tab: "characters", for: "composer" })}
              />
              {c.before ? (
                <button type="button" className="cs-back" onClick={c.backToDraft}>
                  {Icon.undo(12)} {CREATE_COPY.back}
                </button>
              ) : null}
            </div>
            <div className="cs-model">
              <div className="cs-pick">
                <EnginePicker kind={studio} value={d.model} onPick={(id) => c.setDraft((x) => ({ ...x, model: id }))} />
              </div>
              {c.infoErr ? <div className="cs-err">{c.infoErr}</div> : null}
              {model?.unsupported ? <div className="cs-err">This model cannot run here: {model.unsupported}</div> : null}
              <div className="cs-sets st-settings">
                {c.rows.map((row) =>
                  isShapeField(row.field) ? (
                    <div key={row.field.name} className="pg-row block" data-field={row.field.name}>
                      <span className="l">{CREATE_COPY.shape}</span>
                      <ShapePicker field={row.field} value={c.settings[row.field.name]} first={c.firstSize} kind={c.kind} start compact={{ limit: 3, picture: "img1", size: CREATE_COPY.quality }} onPick={(v) => c.setSetting(row.field.name, v)} />
                    </div>
                  ) : (
                    <Setting key={row.field.name} row={row} value={c.formValues[row.field.name]} phone={phone} onValue={(v) => c.setSetting(row.field.name, v)} />
                  ),
                )}
                {c.kind === "image" ? (
                  <div className="pg-row" data-field="how-many">
                    <span className="l">{CREATE_COPY.howMany}</span>
                    <div className="pg-seg" role="group" aria-label={CREATE_COPY.howMany}>
                      {TRIES.map((n) => (
                        <button key={n} type="button" aria-pressed={d.tries === n} className={d.tries === n ? "on" : undefined} onClick={() => c.setDraft((x) => ({ ...x, tries: n }))}>
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
              <span className="sp" />
              {c.built && !c.built.ok && d.prompt.trim() ? <div className="cs-err">{c.built.error}</div> : null}
              <button
                type="button"
                className={`cs-gen${ready ? " on" : ""}`}
                onClick={() => void c.generate()}
                aria-disabled={!ready}
                title={c.estimate !== null ? `${c.upTo ? "at most " : "≈ "}${money(c.estimate)} a try, on your Atlas key · ⌘↵` : "On your Atlas key · ⌘↵"}
              >
                {Icon.spark(14)}
                {c.sending > 0 ? CREATE_COPY.sending : CREATE_COPY.generate}
                {price !== null ? (
                  <span className="pr">
                    {c.upTo ? "≤ " : ""}
                    {money(price)}
                  </span>
                ) : null}
              </button>
            </div>
          </section>
        </div>
      ) : null}
      <Lightbox items={lbItems} openKey={lb?.url ?? null} onOpen={(url) => setLb(url && lb ? { grid: lb.grid, url } : null)} />
      {sheet && d ? (
        <PickSheet
          start={sheet.tab}
          reel={null}
          characters={c.characters}
          characterId={d.characterId}
          agencyName={c.characters?.find((x) => x.id === d.characterId)?.agency_names?.[0] ?? null}
          takesVideo={sheet.for === "helper" ? true : c.takes.video}
          has={sheet.for === "helper" ? h.has : c.has}
          onToggle={sheet.for === "helper" ? h.togglePic : c.togglePic}
          onAdd={(p) => (sheet.for === "helper" ? h.addPics([p]) : c.addPics([p]))}
          onDropped={(ps) => (sheet.for === "helper" ? h.addPics(ps) : c.addPics(ps))}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {templates && h.draft ? <TemplatesDialog h={h} lookName={h.character?.name ?? "Her"} onClose={() => setTemplates(false)} /> : null}
    </div>
  );
}

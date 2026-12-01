"use client";

// Create · Studio (2026-12-01 — the designer's handoff, design/2026-12-01-creation-brief/handoff/studio/README.md). The
// Image Studio and the Video Studio are one page: a feed of your results (Feed's own grid and lightbox), with the
// composer docked at the bottom — the pictures (ticked, numbered img1 / vid1 per kind), the prompt with its tag chips,
// and the model column (the model, its own settings, Generate with its price). Image | Video switches the kind (the
// two addresses /studio/images and /studio/videos stay, so links keep working). A result's "Use these inputs" fills the
// composer; "Back to your draft" undoes that once.
//
// The helper box sits left of the composer (helper/HelperBox.tsx holds the tools' list: Prompt with its Templates,
// Keyframe, Cut-out, Depth; helper/useHelperBox.ts their state). What a tool makes goes into the composer with + or a
// drag. One black button on the page: the helper tool's (prompt empty; Copy once Neon's answer is ready) → Generate
// (the prompt has text).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import FeedNext, { type FeedStudio } from "@/components/feed/FeedNext";
import Lightbox from "@/components/lightbox/Lightbox";
import type { LbItem } from "@/components/lightbox/lightboxModel";
import { stillPic, tenthClock, type HelperToolKey } from "@/lib/studio/helperTools";
import { Setting } from "@/components/playground/InputsPanel";
import { useIsPhone } from "@/lib/useIsPhone";
import { useMediaDrop } from "@/components/ui/useMediaDrop";
import { isShapeField, ratioOf, studioKindOf, STUDIO_PATH, TRIES, type StudioKind, type StudioPic } from "@/lib/studio/play";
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
import { useHelperBox } from "./helper/useHelperBox";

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
  const hb = useHelperBox(studio, { characters: c.characters, characterId: c.draft?.characterId ?? null, phone });
  const h = hb.prompt;
  useEffect(() => {
    link.current = { snapshot: () => h.snapshot(), restore: h.restore, open: hb.openCall, back: h.backToDraft };
  });
  /** the library sheet, and what it fills (the composer, or a helper tool) */
  const [sheet, setSheet] = useState<{ tab: PickTab; for: "composer" | HelperToolKey } | null>(null);
  const [templates, setTemplates] = useState(false);
  /** a picture seen big: whose pictures (the composer's, or a helper tool's), which one */
  const [lb, setLb] = useState<{ grid: "composer" | HelperToolKey; url: string } | null>(null);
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
  // a picture seen big (the lightbox, ← → through its grid in order): the composer's, or a helper tool's
  const { kf, cut, depth } = hb;
  const lbGrid = useMemo((): { pics: readonly StudioPic[]; tags: readonly string[] } => {
    const pair = (t: typeof cut) => {
      const list = [t.draft.input, t.resultPic].filter((p): p is StudioPic => !!p);
      return { pics: list, tags: list.map((p) => (p === t.resultPic ? t.spec.result : "1")) };
    };
    switch (lb?.grid) {
      case "prompt":
        return { pics: h.pics, tags: h.numbers };
      case "keyframe":
        return { pics: kf.stills.map(stillPic), tags: kf.stills.map((s) => tenthClock(s.at)) };
      case "cutout":
        return pair(cut);
      case "depth":
        return pair(depth);
      default:
        return { pics: c.pics, tags: c.tags };
    }
  }, [lb?.grid, h.pics, h.numbers, kf.stills, cut, depth, c.pics, c.tags]);
  const lbItems = useMemo<LbItem[]>(
    () =>
      lbGrid.pics.map((p, i) => {
        const s = c.sizes.get(p.url);
        return {
          key: p.url, url: p.url, video: p.kind === "video", ar: s ? s.w / s.h : 9 / 16, ratio: s ? ratioOf(s.w, s.h) : "",
          id: lbGrid.tags[i] || "Not used", name: p.label || p.from, sub: p.from, seconds: s?.seconds ?? 0, sources: [],
          info: [{ label: "From", value: p.from || "—" }], file: { type: p.kind === "video" ? "MP4" : "PNG", bytes: null }, link: null, thumb: p.url,
        };
      }),
    // sizes: the shared map, read again on each render its reads cause
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lbGrid, c.sizes, c.sizes.size],
  );
  const openComposerPic = useCallback((url: string) => setLb({ grid: "composer", url }), []);
  const openToolPic = useCallback((tool: HelperToolKey, url: string) => setLb({ grid: tool, url }), []);
  /** what a helper tool made: + puts it in the composer; its tag there once it is in */
  const toComposer = useCallback((p: StudioPic) => c.addPics([p]), [c]);
  const inComposer = useCallback(
    (url: string) => {
      const i = c.pics.findIndex((p) => p.url === url);
      return i < 0 ? null : c.tags[i] || "Off";
    },
    [c.pics, c.tags],
  );
  // the library sheet for a helper tool: Prompt takes many; Keyframe one reel; Cut-out and Depth one picture
  const sheetFor = (k: "composer" | HelperToolKey) => {
    const one = (set: (p: StudioPic | null) => void, has: (url: string) => boolean) => ({
      has,
      onToggle: (p: StudioPic) => {
        set(has(p.url) ? null : p);
        setSheet(null);
      },
      onAdd: (p: StudioPic) => {
        set(p);
        setSheet(null);
      },
      onDropped: (ps: StudioPic[]) => {
        if (ps[0]) set(ps[0]);
        setSheet(null);
      },
    });
    switch (k) {
      case "prompt":
        return { takesVideo: true, has: h.has, onToggle: h.togglePic, onAdd: (p: StudioPic) => h.addPics([p]), onDropped: h.addPics };
      case "keyframe":
        return { takesVideo: true, ...one(kf.setReel, kf.has) };
      case "cutout":
        return { takesVideo: false, ...one(cut.setInput, cut.has) };
      case "depth":
        return { takesVideo: false, ...one(depth.setInput, depth.has) };
      default:
        return { takesVideo: c.takes.video, has: c.has, onToggle: c.togglePic, onAdd: (p: StudioPic) => c.addPics([p]), onDropped: (ps: StudioPic[]) => c.addPics(ps) };
    }
  };

  const d = c.draft;
  const model = c.model;
  const price = c.estimate !== null ? c.estimate * c.tries : null;
  const ready = !!d?.prompt.trim() && !!model && c.sending === 0;
  const holes = Math.max(0, (hb.open ? 6 : 9) - c.pics.length);
  // the page's one black button: the helper's while the prompt is empty
  const helperLeads = !d?.prompt.trim();

  return (
    <div className="cs-root" data-studio={studio}>
      <FeedNext studio={feed} trashReady={trashReady} />
      {d ? (
        <div className={`cs-dock${hb.open ? " helping" : ""}`}>
          {h.draft ? (
            <HelperBox
              box={hb}
              primary={helperLeads}
              onPick={(tool) => setSheet({ tab: tool === "keyframe" ? "trending" : tool === "prompt" ? "characters" : "results", for: tool })}
              onOpenPicture={openToolPic}
              onTemplates={() => setTemplates(true)}
              seconds={seconds}
              toComposer={toComposer}
              inComposer={inComposer}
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
          {...sheetFor(sheet.for)}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {templates && h.draft ? <TemplatesDialog h={h} lookName={h.character?.name ?? "Her"} onClose={() => setTemplates(false)} /> : null}
    </div>
  );
}

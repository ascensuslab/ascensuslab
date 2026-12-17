"use client";

// The Studio's engine picker (VP1 video, IP1 image, 2026-11-29) — two levels, one component, a kit per kind
// (lib/models/enginePicker.ts). The trigger: "Engine" over the model's name. The panel: a search field, Featured (family
// rows: video = Seedance then Wan, VP1b; image = the daily image models' families, IP1), then All models by the other
// families (mark, name, "<maker> · n versions", a check on the current one's family, a chevron). A family's versions open
// BESIDE the list on desktop (hover or click) and in place of it on the phone (a Back row). Each version carries chips
// read from its own inputs (video: resolution range, length range, Audio; image: output size range, reference pictures —
// /api/models/specs; an unknown fact has no chip), then its list price (PR2: "$0.061–0.25/s", "$0.034/image" — the
// catalog's price tiers, lib/models/pickerPrice.ts; no price, no chip). EV1 (2026-11-29): a family lists each MODEL
// once (lib/models/engineVariants.ts) — "Nano Banana 2.1", not four rows of it; its variants (Edit, References, the Dev
// builds) open in a third column on desktop (hover, or the "n ›" button) and in place of the list on the phone. EV2: the
// ★ — the team's favourites, the same list as the Playground's (useModelFavourites; one list per account, so the whole
// team sees it); only an owner stars or unstars (the others see the filled ★). Favourites are listed first
// ("Favourites"), and a click on a model picks the variant in use, else its starred one, else a quiet default (EV1's
// rule, unlabelled — EV3, Bartolic: the owner's ★ is the only mark). EV4/EV5 (Bartolic 2026-11-29: "managers only see
// starred models"; "a toggle 'show all models' and by default its not selected"): the menu opens on the team favourites
// only (one list, Search within it), plus the engine in use when it is not one of them; with nothing starred it is the
// full menu. "Show all models" (off by default, for everyone; only owners star) turns the full menu on. Typing
// turns the panel into one flat list of every variant. Edit and Blueprints keep Blueprints' ModelMenu.
// CSW1 (2026-12-01, the Character swap handoff, in this menu's own look — Bartolic: "the engine visual should stay the
// same"): a Custom section on top (Character swap: the app's mark on a black tile) and a Tools section after the models
// (Keyframe · Cut-out · Depth map · Prompt; the owner, 12-01 12:57Z: "put the models before the tools", undoing CSW6's
// tools-first), rows built like the model rows (engineCustom.tsx). Character swap's detail fills the right pane when it is hovered or in use. Search finds
// them too.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { modelLabel } from "@/lib/blueprints";
import { cachedFetch } from "@/lib/clientCache";
import type { CatalogEntry, ModelListAnswer } from "@/lib/models/types";
import { familyLine, monogram, versionMatches, type FamilyGroup, type VideoFamily, type VideoVersion } from "@/lib/models/videoPicker";
import { ENGINE_KITS, type EngineKind, type EngineKit, type EngineSpecsAnswer } from "@/lib/models/enginePicker";
import { modelsOf, variantLabels, type EngineModel } from "@/lib/models/engineVariants";
import { useModelFavourites } from "@/components/playground/useFavourites";
import Star from "@/components/playground/Star";
import { STAR_PATH } from "@/components/playground/catalogView";
import { useTeam } from "@/lib/useTeam";
import { useIsPhone } from "@/lib/useIsPhone";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { Icon } from "@/components/blueprints/bits";
import { CAROUSEL_NAME, SWAP_NAME, isCarouselEngine, isCharacterSwap } from "@/lib/studio/characterSwap";
import { SWAP_VIDEO_NAME, isCharacterSwapVideo } from "@/lib/characterSwap/video";
import { CarouselDetail, CustomMark, DescribeDetail, ExtraMark, ExtraRowView, HwDetail, Krea2Detail, Qwen21Detail, ScDetail, SwapDetail, VoiceDetail, customRows, extraMatches, toolRows, type ExtraRow } from "./engineCustom";
import { VOICE_NAME, isVoiceEngine } from "@/lib/studio/voiceEngine";
import { SC_NAME, isScEngine } from "@/lib/studio/seedanceCreative";
import { HW_NAME, isHwEngine } from "@/lib/studio/happywanEngine";
import { useAccount } from "@/components/shell/AppShell";
import { DESCRIBE_NAME, isDescribeEngine } from "@/lib/studio/describeEngine";
import { KREA2_NAME, isKrea2Engine } from "@/lib/studio/krea2Engine";
import { QWEN21_NAME, isQwen21Engine } from "@/lib/studio/qwen21Engine";

const LIST_TTL = 10 * 60_000;
const SPECS_TTL = 60 * 60_000;
/** how long the pointer rests on a family row before its versions take the side (moving across rows to reach the side
 *  must not switch it) */
const HOVER_MS = 140;
/** the right pane's key for Character swap's detail (never a family's); CB1: the Carousel's */
const DETAIL_SWAP = "custom:detail";
/** CB2: the Carousel's detail (the Nano Banana carousel: the read, one edit per slide) */
const DETAIL_CAROUSEL = "custom:detail-carousel";
/** DG1: Describe & generate's detail */
const DETAIL_DESCRIBE = "custom:detail-describe";
/** K2: Krea 2's detail */
const DETAIL_KREA2 = "custom:detail-krea2";
/** Q21: Qwen 2.1's detail */
const DETAIL_QWEN21 = "custom:detail-qwen21";
/** VE1: the Voice engine's detail */
const DETAIL_VOICE = "custom:detail-voice";
/** SC1: Seedance creative's detail */
const DETAIL_SC = "custom:detail-seedance-creative";
/** HW1: Motion control's detail */
const DETAIL_HW = "custom:detail-happywan";
const DETAILS: readonly string[] = [DETAIL_SWAP, DETAIL_CAROUSEL, DETAIL_DESCRIBE, DETAIL_KREA2, DETAIL_QWEN21, DETAIL_VOICE, DETAIL_SC, DETAIL_HW];
/** the detail pane of a custom engine */
const detailOf = (id: string): string =>
  isCarouselEngine(id) ? DETAIL_CAROUSEL : isDescribeEngine(id) ? DETAIL_DESCRIBE : isKrea2Engine(id) ? DETAIL_KREA2 : isQwen21Engine(id) ? DETAIL_QWEN21 : isVoiceEngine(id) ? DETAIL_VOICE : isScEngine(id) ? DETAIL_SC : isHwEngine(id) ? DETAIL_HW : DETAIL_SWAP;

const readList = (kit: EngineKit) =>
  cachedFetch(
    kit.listKey,
    async () => {
      const res = await fetch(`/api/models?all=1&kind=${kit.kind}`, { cache: "no-store" });
      const b = (await res.json().catch(() => null)) as ModelListAnswer | null;
      if (!res.ok || !b?.models) throw new Error(`HTTP ${res.status}`);
      return b.models.filter(kit.listed);
    },
    { ttlMs: LIST_TTL },
  );
const readSpecs = (kit: EngineKit) =>
  cachedFetch(
    kit.specsKey,
    async () => {
      const res = await fetch(`/api/models/specs?kind=${kit.kind}`);
      const b = (await res.json().catch(() => null)) as EngineSpecsAnswer | null;
      if (!res.ok || !b?.specs) throw new Error(`HTTP ${res.status}`);
      return b.specs;
    },
    { ttlMs: SPECS_TTL },
  );

/** TM2: the Studio's listed models of a kind (the same cached list the picker reads): id → its version (name, mode,
 *  family); null until read. The prompt templates name a template's model with it and check it is still listed. */
export function useEngineVersions(kind: EngineKind | null): ReadonlyMap<string, VideoVersion> | null {
  const kit = kind ? ENGINE_KITS[kind] : null;
  const [got, setGot] = useState<{ kind: EngineKind; list: CatalogEntry[] } | null>(null);
  useEffect(() => {
    if (!kit) return;
    let live = true;
    readList(kit)
      .then((list) => live && setGot({ kind: kit.kind, list }))
      .catch(() => live && setGot({ kind: kit.kind, list: [] }));
    return () => {
      live = false;
    };
  }, [kit]);
  return useMemo(() => (kit && got?.kind === kit.kind ? new Map(kit.build(got.list).versions.map((v) => [v.id, v] as const)) : null), [kit, got]);
}
/** TM2: a version's words in one line ("Nano Banana 3 · Edit") */
export const versionLabel = (v: Pick<VideoVersion, "name" | "mode">): string => (v.mode ? `${v.name} · ${v.mode}` : v.name);

function Mark({ family, size = 24, icon = "film" }: { family: VideoFamily | null; size?: number; icon?: EngineKit["icon"] }) {
  return (
    <span className="vp-mark" style={{ width: size, height: size }} aria-hidden>
      {family?.mark ? (
        // eslint-disable-next-line @next/next/no-img-element -- a 16 px static mark, no optimisation to gain
        <img src={`/studio/marks/${family.mark}`} alt="" width={Math.round(size * 0.62)} height={Math.round(size * 0.62)} className={family.mono ? "mono" : undefined} />
      ) : family ? (
        <span className="mg">{monogram(family.name)}</span>
      ) : (
        Icon[icon](Math.round(size * 0.6))
      )}
    </span>
  );
}

/** a row: the button that picks, then its actions (the ★, the variants' "n ›") on its right edge — buttons side by side,
 *  never one inside the other */
function Row({ main, acts, lit = false, onEnter, onLeave }: { main: ReactNode; acts: ReactNode[]; lit?: boolean; onEnter?: () => void; onLeave: () => void }) {
  return (
    <div className={`vp-row a${acts.length}${lit ? " lit" : ""}`} onMouseEnter={onEnter} onMouseLeave={onLeave}>
      {main}
      <span className="vp-acts">{acts}</span>
    </div>
  );
}


export default function EnginePicker({ kind, value, onPick, allowSwitch = false, modelsOnly = false, label = "Engine", task, compact = false }: {
  kind: EngineKind;
  value: string;
  onPick: (id: string) => void;
  /** US1: show Image | Video tabs inside the menu so the user can switch between image and video engines in one Studio */
  allowSwitch?: boolean;
  /** DG7c: the models alone (no Custom, no Tools) — Describe & generate's Generate with */
  modelsOnly?: boolean;
  /** the trigger's small label ("Engine") */
  label?: string;
  /** DG7c: only models of this catalog task are listed ("image-to-image": the ones that take her pictures) */
  task?: string;
  /** CB7: a one-line trigger (a row's own label beside it names it: no small label, a small mark) — the Carousel's models */
  compact?: boolean;
}) {
  const canSwitch = allowSwitch && !modelsOnly;
  const activeKit = ENGINE_KITS[kind];
  const btn = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const hover = useRef<number | null>(null);
  const phone = useIsPhone();
  const [open, setOpen] = useState(false);
  const [browseKind, setBrowseKind] = useState<EngineKind>(kind);
  const [q, setQ] = useState("");
  /** EV5: "Show all models" — off by default, kept while the page lives */
  const [showAll, setShowAll] = useState(false);
  const [lists, setLists] = useState<Partial<Record<EngineKind, CatalogEntry[]>>>({});
  const [specsByKind, setSpecsByKind] = useState<Partial<Record<EngineKind, Record<string, unknown>>>>({});
  /** desktop: the family whose versions sit beside the list · phone: the family opened in place of the list */
  const [active, setActive] = useState<string | null>(null);
  const [drill, setDrill] = useState<string | null>(null);
  /** the model whose variants are open: beside the versions on desktop, in place of them on the phone */
  const [variantsOf, setVariantsOf] = useState<string | null>(null);

  const menuKind: EngineKind = canSwitch ? browseKind : kind;
  const kit = ENGINE_KITS[menuKind];

  // ST-4 (OP3): read what is shown — the list of the engine in use at once (the trigger names it); once the menu is
  // opened or the pointer rests on the trigger, the specs (its chips) and, with the Image | Video tabs, the other tab's
  // list and specs too, so a switch of tab finds them read (cached for the tab's life: one read each)
  const [wantMenu, setWantMenu] = useState(false);
  const menuWanted = open || wantMenu;
  useEffect(() => {
    let live = true;
    readList(ENGINE_KITS[kind])
      .then((l) => live && setLists((prev) => ({ ...prev, [kind]: l })))
      .catch(() => live && setLists((prev) => ({ ...prev, [kind]: prev[kind] ?? [] })));
    return () => {
      live = false;
    };
  }, [kind]);
  useEffect(() => {
    if (!menuWanted) return;
    let live = true;
    const kinds: readonly EngineKind[] = canSwitch ? ["image", "video"] : [menuKind];
    for (const k of kinds) {
      const ek = ENGINE_KITS[k];
      if (k !== kind)
        readList(ek)
          .then((l) => live && setLists((prev) => ({ ...prev, [k]: l })))
          .catch(() => live && setLists((prev) => ({ ...prev, [k]: prev[k] ?? [] })));
      readSpecs(ek)
        .then((sp) => live && setSpecsByKind((prev) => ({ ...prev, [k]: sp })))
        .catch(() => live && setSpecsByKind((prev) => ({ ...prev, [k]: prev[k] ?? {} })));
    }
    return () => {
      live = false;
    };
  }, [menuWanted, canSwitch, menuKind, kind]);
  useEffect(() => () => {
    if (hover.current) window.clearTimeout(hover.current);
  }, []);

  const all = lists[menuKind] ?? null;
  const specs = specsByKind[menuKind] ?? null;
  const activeAll = lists[kind] ?? null;
  const activeBuilt = useMemo(() => activeKit.build((activeAll ?? []).filter((e) => !task || e.task === task)), [activeKit, activeAll, task]);
  const menuBuilt = useMemo(() => (menuKind === kind ? activeBuilt : kit.build((all ?? []).filter((e) => !task || e.task === task))), [menuKind, kind, activeBuilt, kit, all, task]);
  const { groups, versions } = menuBuilt;
  const rv = useAccount().rv === true;
  const customs = useMemo(() => (modelsOnly ? [] : customRows(menuKind, { voice: rv })), [menuKind, modelsOnly, rv]);
  const tools = useMemo(
    () => (modelsOnly ? [] : canSwitch ? toolRows("image") : toolRows(menuKind)),
    [menuKind, modelsOnly, canSwitch],
  );
  const activeTools = useMemo(() => (modelsOnly ? [] : canSwitch || menuKind === kind ? tools : toolRows(kind)), [kind, menuKind, modelsOnly, canSwitch, tools]);
  // CSW3: a tool in use (the trigger shows its mark and name)
  const toolInUse = activeTools.find((r) => r.id === value) ?? null;
  const custom = isCharacterSwap(value) || isCharacterSwapVideo(value) || isCarouselEngine(value) || isDescribeEngine(value) || isKrea2Engine(value) || isQwen21Engine(value) || isVoiceEngine(value) || isScEngine(value) || isHwEngine(value);
  const activeById = useMemo(() => new Map(activeBuilt.versions.map((v) => [v.id, v] as const)), [activeBuilt.versions]);
  const byId = useMemo(() => (menuKind === kind ? activeById : new Map(versions.map((v) => [v.id, v] as const))), [menuKind, kind, activeById, versions]);
  const cur = activeById.get(value) ?? null;
  const curInMenu = byId.get(value) ?? null;
  const curName = custom ? (isCarouselEngine(value) ? CAROUSEL_NAME : isDescribeEngine(value) ? DESCRIBE_NAME : isKrea2Engine(value) ? KREA2_NAME : isQwen21Engine(value) ? QWEN21_NAME : isVoiceEngine(value) ? VOICE_NAME : isScEngine(value) ? SC_NAME : isHwEngine(value) ? HW_NAME : isCharacterSwapVideo(value) ? SWAP_VIDEO_NAME : SWAP_NAME) : toolInUse ? toolInUse.name : (cur?.name ?? activeKit.dailyLabel(value) ?? modelLabel(value));
  const { featured, rest } = useMemo(() => kit.split(groups), [kit, groups]);
  const needle = q.trim();
  const found = needle ? versions.filter((v) => versionMatches(v, needle)) : [];
  const groupOf = (key: string | null): FamilyGroup | null => groups.find((g) => g.family.key === key) ?? null;
  const customInMenu = custom && menuKind === kind;
  /** the right pane: Character swap's detail when it is hovered, or in use (in this tab) and no family is hovered */
  const swapPane = DETAILS.includes(active ?? "") || (customInMenu && !groupOf(active));
  /** which custom engine's detail: the hovered one, else the one in use */
  const pane = active && DETAILS.includes(active) ? active : detailOf(value);
  const side = swapPane ? null : (groupOf(active) ?? groupOf(curInMenu?.family.key ?? null) ?? featured[0] ?? groups[0] ?? null);
  const drilled = phone ? groupOf(drill) : null;
  const fav = useModelFavourites();
  const owner = useTeam().role === "owner";
  /** the favourites this tab lists, the order starred */
  const favs = useMemo(() => (fav.ids ?? []).map((id) => byId.get(id)).filter((v): v is VideoVersion => v !== undefined), [fav.ids, byId]);
  /** the tab's list is still being read (a failed read lands as an empty list) */
  const reading = all === null;
  /** the team has favourites in this tab; while reading, whether it has any at all (the shape the menu will land on;
   *  the ★ list not read yet counts as yes) */
  const starred = reading ? fav.ids === null || fav.ids.length > 0 : favs.length > 0;
  /** the short menu: the favourites only; nothing starred → the full menu, so nobody is left with an empty one. A read
   *  never changes the panel's shape: while the tab's list is on its way it stays the short menu (the 12-12 glitch: a
   *  switch of the Image | Video tab showed the wide two-column menu, empty on the right, until the list landed) */
  const shortMenu = !showAll && starred;
  /** the short menu's rows (Search within them), and the engine in use when it is not one of them (a selection
   *  never breaks) */
  const hit = (v: VideoVersion) => !needle || versionMatches(v, needle);
  const shortList = shortMenu ? favs.filter(hit) : [];
  const inUse = shortMenu && curInMenu && !favs.some((v) => v.id === curInMenu.id) && hit(curInMenu) ? curInMenu : null;
  const sideGroup = phone ? drilled : side;
  // a family's models: a handful of rows, rebuilt per render (cheap); the React Compiler memoizes the component
  const models = sideGroup ? modelsOf(sideGroup.versions) : [];
  const opened = models.find((m) => m.key === variantsOf && m.variants.length > 1) ?? null;

  const toggle = () => {
    setOpen((o) => !o);
    setBrowseKind(kind);
    setQ("");
    setDrill(null);
    setVariantsOf(null);
    setActive(custom ? detailOf(value) : (cur?.family.key ?? null));
    if (!phone) requestAnimationFrame(() => search.current?.focus());
  };
  const switchKind = (next: EngineKind) => {
    if (next === menuKind) return;
    restOff();
    setBrowseKind(next);
    setDrill(null);
    setVariantsOf(null);
    setActive(next === kind ? (custom ? detailOf(value) : (cur?.family.key ?? null)) : null);
  };
  const close = () => {
    setOpen(false);
    setQ("");
    setDrill(null);
    setVariantsOf(null);
  };
  const pick = (id: string) => {
    onPick(id);
    close();
  };
  const later = (fn: () => void) => {
    if (phone) return;
    if (hover.current) window.clearTimeout(hover.current);
    hover.current = window.setTimeout(fn, HOVER_MS);
  };
  const openFamily = (key: string) => {
    setActive(key);
    if (key !== side?.family.key) setVariantsOf(null);
  };
  const restOn = (key: string) => later(() => openFamily(key));
  const restOff = () => {
    if (hover.current) window.clearTimeout(hover.current);
    hover.current = null;
  };

  const chipsOf = (v: VideoVersion) => {
    const price = kit.price(v.entry);
    return price ? [...kit.chips(specs?.[v.id]), price] : kit.chips(specs?.[v.id]);
  };
  const chipRow = (v: VideoVersion, tag: string) => (
    <span className="vp-chips">
      {tag ? <span className="md">{tag}</span> : null}
      {chipsOf(v).map((c) => (
        <span key={c.key} className={`vp-chip ${c.key}`} title={c.title}>
          {c.label}
        </span>
      ))}
    </span>
  );
  /** the ★: an owner's button; for everyone else the filled ★ on a favourite, nothing on the rest */
  const favBtn = (id: string): ReactNode[] =>
    owner
      ? [<Star key="fav" on={fav.isFav(id)} onStar={() => fav.toggle(id)} className="vp-fav" />]
      : fav.isFav(id)
        ? [
            <span key="fav" className="vp-fav on" title="A team favourite" role="img" aria-label="A team favourite">
              <svg width={13} height={13} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d={STAR_PATH} />
              </svg>
            </span>,
          ]
        : [];
  /** a variant as a row: in Search and Favourites (`withMark`: the family's mark, the version's name), as a one-variant
   *  model, or in its model's variants (`label`: "Edit · Dev" for the name) */
  const versionRow = (v: VideoVersion, withMark = false, label?: string) => {
    const on = v.id === value;
    const main = (
      <button
        type="button"
        role="option"
        aria-selected={on}
        className={`bp-mrow vp-ver${on ? " on" : ""}`}
        title={v.entry.name}
        onClick={() => pick(v.id)}
      >
        {withMark ? <Mark family={v.family} /> : null}
        <span className="tx">
          <span className="n">{label ?? v.name}</span>
          {chipRow(v, label !== undefined ? "" : v.mode)}
        </span>
        <span className="ck">{on ? Icon.check(13) : null}</span>
      </button>
    );
    // hovering: a marked row shows its family beside the list; a one-variant model closes the variants column
    return (
      <Row
        key={v.id}
        main={main}
        acts={favBtn(v.id)}
        onEnter={withMark ? () => restOn(v.family.key) : label === undefined ? () => later(() => setVariantsOf(null)) : undefined}
        onLeave={restOff}
      />
    );
  };
  /** a model in its family's list: one row; a click picks the variant in use, else its favourite, else the recommended
   *  one; its ★ stars that variant; "n ›" opens its variants */
  const modelRow = (m: EngineModel) => {
    if (m.variants.length === 1) return versionRow(m.variants[0]);
    const labels = variantLabels(m);
    const mine = m.variants.find((v) => v.id === value) ?? null;
    const shown = mine ?? m.variants.find((v) => fav.isFav(v.id)) ?? m.preferred;
    const lit = opened?.key === m.key;
    const main = (
      <button
        type="button"
        role="option"
        aria-selected={mine !== null}
        className={`bp-mrow vp-ver${mine ? " on" : ""}`}
        title={`${m.name} · ${labels.get(shown.id)}`}
        onClick={() => pick(shown.id)}
      >
        <span className="tx">
          <span className="n">{m.name}</span>
          {chipRow(shown, labels.get(shown.id) ?? shown.mode)}
        </span>
        <span className="ck">{mine ? Icon.check(13) : null}</span>
      </button>
    );
    const more = (
      <button
        key="more"
        type="button"
        className="vp-more"
        aria-expanded={lit}
        aria-label={`${m.name}: ${m.variants.length} variants`}
        title={`${m.variants.length} variants`}
        onClick={() => {
          restOff();
          setVariantsOf(lit && !phone ? null : m.key);
        }}
      >
        <span>{m.variants.length}</span>
        <span className="vp-go">{Icon.chevron(11)}</span>
      </button>
    );
    return <Row key={m.key} main={main} acts={[...favBtn(shown.id), more]} lit={lit} onEnter={() => later(() => setVariantsOf(m.key))} onLeave={restOff} />;
  };
  const variantsHead = (m: EngineModel) => (
    <div className="vp-sidehd">
      <Mark family={m.preferred.family} />
      <span className="tx">
        <span className="n">{m.name}</span>
        <span className="s">{m.variants.length} variants</span>
      </span>
    </div>
  );
  const variantRows = (m: EngineModel) => {
    const labels = variantLabels(m);
    return (
      <>
        {m.variants.map((v) => versionRow(v, false, labels.get(v.id) ?? v.mode))}
        {owner ? <p className="vp-note">★ makes one a team favourite: picked when you click the model, listed first here and in the Playground, for everyone.</p> : null}
      </>
    );
  };
  const familyRow = (g: FamilyGroup) => {
    const mine = curInMenu?.family.key === g.family.key;
    const lit = !phone && side?.family.key === g.family.key;
    return (
      <button
        key={g.family.key}
        type="button"
        className={`bp-mrow vp-fam${lit ? " lit" : ""}`}
        aria-expanded={phone ? undefined : lit}
        onClick={() => {
          restOff();
          if (phone) setDrill(g.family.key);
          else openFamily(g.family.key);
        }}
        onMouseEnter={() => restOn(g.family.key)}
        onMouseLeave={restOff}
      >
        <Mark family={g.family} />
        <span className="tx">
          <span className="n">{g.family.name}</span>
          <span className="s">{familyLine(g)}</span>
        </span>
        <span className="ck">{mine ? Icon.check(13) : null}</span>
        <span className="vp-go">{Icon.chevron(11)}</span>
      </button>
    );
  };

  /** a Custom or Tools row; hovering Character swap shows its detail, a tool leaves the pane as it was */
  const extraRow = (r: ExtraRow) => (
    <Row
      key={r.id}
      main={<ExtraRowView row={r} on={value === r.id} onPick={() => pick(r.id)} />}
      acts={[]}
      onEnter={r.custom ? () => later(() => setActive(detailOf(r.id))) : () => later(() => setVariantsOf(null))}
      onLeave={restOff}
    />
  );
  const hitX = (r: ExtraRow) => !needle || extraMatches(r, needle);
  const customList = customs.filter(hitX);
  const toolList = tools.filter(hitX);
  const customSec = customList.length ? [<div key="h-custom" className="bp-mgrp">Custom</div>, ...customList.map(extraRow)] : null;
  const toolSec = toolList.length ? [<div key="h-tools" className="bp-mgrp">Tools</div>, ...toolList.map(extraRow)] : null;
  const loading = reading ? <div className="bp-mnone">Loading the model list…</div> : null;
  let body;
  if (shortMenu && reading) {
    // the Tools wait with the favourites, so the rows land in one go
    body = (
      <div className="vp-col vp-flat" role="listbox" aria-label="Team favourites">
        {customSec}
        {loading}
      </div>
    );
  } else if (shortMenu) {
    body = (
      <div className="vp-col vp-flat" role="listbox" aria-label="Team favourites">
        {customSec}
        {shortList.length ? <div className="bp-mgrp">Team favourites</div> : null}
        {shortList.map((v) => versionRow(v, true))}
        {inUse ? <div className="bp-mgrp">In use</div> : null}
        {inUse ? versionRow(inUse, true) : null}
        {toolSec}
        {!shortList.length && !inUse && !customSec && !toolSec ? <div className="bp-mnone">Nothing matches “{needle}”</div> : null}
      </div>
    );
  } else if (needle) {
    body = (
      <div className="vp-col vp-flat" role="listbox" aria-label="Models">
        {customSec}
        {found.length ? <div className="bp-mgrp">{found.length === 1 ? "1 model" : `${found.length} models`}</div> : null}
        {found.map((v) => versionRow(v, true))}
        {toolSec}
        {loading}
        {all !== null && !found.length && !customSec && !toolSec ? <div className="bp-mnone">Nothing matches “{needle}”</div> : null}
      </div>
    );
  } else if (drilled && opened) {
    body = (
      <div className="vp-col" role="listbox" aria-label={opened.name}>
        <button type="button" className="bp-mrow vp-back" onClick={() => setVariantsOf(null)}>
          <span className="vp-go">{Icon.chevron(11)}</span>
          <span className="v">{drilled.family.name}</span>
        </button>
        {variantsHead(opened)}
        {variantRows(opened)}
      </div>
    );
  } else if (drilled) {
    body = (
      <div className="vp-col" role="listbox" aria-label={drilled.family.name}>
        <button type="button" className="bp-mrow vp-back" onClick={() => setDrill(null)}>
          <span className="vp-go">{Icon.chevron(11)}</span>
          <span className="v">All models</span>
        </button>
        <div className="vp-sidehd">
          <Mark family={drilled.family} />
          <span className="tx">
            <span className="n">{drilled.family.name}</span>
            <span className="s">{familyLine(drilled)}</span>
          </span>
        </div>
        {models.map(modelRow)}
      </div>
    );
  } else {
    body = (
      <div className={`vp-cols${opened ? " three" : ""}`}>
        <div className="vp-col" role="listbox" aria-label="Models">
          {customSec}
          {favs.length ? <div className="bp-mgrp">Favourites</div> : null}
          {favs.map((v) => versionRow(v, true))}
          {featured.length ? <div className="bp-mgrp">Featured</div> : null}
          {featured.map(familyRow)}
          {rest.length ? <div className="bp-mgrp">All models</div> : null}
          {rest.map(familyRow)}
          {toolSec}
          {loading}
          {all !== null && !groups.length ? <div className="bp-mnone">{kit.empty}</div> : null}
        </div>
        {!phone && swapPane ? (
          <div className="vp-col vp-side" aria-label={`${pane === DETAIL_CAROUSEL ? CAROUSEL_NAME : pane === DETAIL_DESCRIBE ? DESCRIBE_NAME : pane === DETAIL_KREA2 ? KREA2_NAME : pane === DETAIL_QWEN21 ? QWEN21_NAME : pane === DETAIL_VOICE ? VOICE_NAME : pane === DETAIL_SC ? SC_NAME : pane === DETAIL_HW ? HW_NAME : menuKind === "video" ? SWAP_VIDEO_NAME : SWAP_NAME}: what one press runs`}>
            {pane === DETAIL_CAROUSEL ? <CarouselDetail /> : pane === DETAIL_DESCRIBE ? <DescribeDetail /> : pane === DETAIL_KREA2 ? <Krea2Detail /> : pane === DETAIL_QWEN21 ? <Qwen21Detail /> : pane === DETAIL_VOICE ? <VoiceDetail /> : pane === DETAIL_SC ? <ScDetail /> : pane === DETAIL_HW ? <HwDetail /> : <SwapDetail kind={menuKind} />}
          </div>
        ) : !phone && side ? (
          <div className="vp-col vp-side" role="listbox" aria-label={side.family.name}>
            <div className="vp-sidehd">
              <Mark family={side.family} />
              <span className="tx">
                <span className="n">{side.family.name}</span>
                <span className="s">{familyLine(side)}</span>
              </span>
            </div>
            {models.map(modelRow)}
          </div>
        ) : null}
        {!phone && opened ? (
          <div className="vp-col vp-side vp-variants" role="listbox" aria-label={`${opened.name} variants`}>
            {variantsHead(opened)}
            {variantRows(opened)}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`bp-model vp-trigger${compact ? " vp-compact" : ""}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={compact ? `${label}: ${curName}. Change the model` : `Engine: ${curName}. Change engine`}
        onClick={toggle}
        onPointerEnter={() => setWantMenu(true)}
        onFocus={() => setWantMenu(true)}
      >
        {custom ? <CustomMark size={compact ? 20 : 30} /> : toolInUse ? <ExtraMark row={toolInUse} size={compact ? 20 : 30} /> : <Mark family={cur?.family ?? null} size={compact ? 20 : 30} icon={activeKit.icon} />}
        <span className="tx">
          {compact ? null : <span className="k">{canSwitch ? (kind === "video" ? "Video engine" : "Image engine") : label}</span>}
          <span className="n">
            <span className="v">{curName}</span>
            {cur && !custom ? <span className="nt">{cur.mode}</span> : null}
          </span>
        </span>
        <span className="vp-tch">{Icon.chevron(12)}</span>
      </button>
      <AnchoredPop anchor={btn} open={open} onClose={close} align="left" className={`bp-menu vp-pop${shortMenu ? " one" : opened && !phone && !needle ? " wide" : ""}`} role="dialog" label="Engine">
        {canSwitch ? (
          <div className="vp-tabs" role="tablist" aria-label="Engine type">
            {(["image", "video"] as const).map((k) => {
              const on = menuKind === k;
              return (
                <button key={k} type="button" role="tab" aria-selected={on} className={`vp-tab${on ? " on" : ""}`} onClick={() => switchKind(k)}>
                  {Icon[ENGINE_KITS[k].icon](13)}
                  <span>{k === "image" ? "Image" : "Video"}</span>
                </button>
              );
            })}
          </div>
        ) : null}
        <label className="bp-msearch">
          <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <circle cx="11" cy="11" r="6.5" />
            <path d="M16 16l4.5 4.5" />
          </svg>
          <input ref={search} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search models and tools" aria-label="Search models and tools" />
        </label>
        {body}
        {starred ? (
          <label className="vp-all">
            <input type="checkbox" role="switch" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
            <span className="vp-switch" aria-hidden />
            <span>Show all models</span>
          </label>
        ) : null}
      </AnchoredPop>
    </>
  );
}

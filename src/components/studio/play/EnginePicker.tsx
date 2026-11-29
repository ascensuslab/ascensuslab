"use client";

// The Studio's engine picker (VP1 video, IP1 image, 2026-11-29) — two levels, one component, a kit per kind
// (lib/models/enginePicker.ts). The trigger: "Engine" over the model's name. The panel: a search field, Featured (family
// rows: video = Seedance then Wan, VP1b; image = the daily image models' families, IP1), then All models by the other
// families (mark, name, "<maker> · n versions", a check on the current one's family, a chevron). A family's versions open
// BESIDE the list on desktop (hover or click) and in place of it on the phone (a Back row). Each version carries chips
// read from its own inputs (video: resolution range, length range, Audio; image: output size range, reference pictures —
// /api/models/specs; an unknown fact has no chip), then its list price (PR2: "$0.061–0.25/s", "$0.034/image" — the
// catalog's price tiers, lib/models/pickerPrice.ts; no price, no chip). EV1 (2026-11-29): a family lists each MODEL
// once (lib/models/engineVariants.ts) — "Nano Banana 2.1", not four rows of it; a click picks its ★ variant (the best
// quality for the lowest price), and its variants (Edit, References, the Dev builds) open in a third column on desktop
// (hover, or the "n ›" button) and in place of the list on the phone. Typing turns the panel into one flat list of every
// variant, ★ marked. Edit and Blueprints keep Blueprints' ModelMenu.

import { useEffect, useMemo, useRef, useState } from "react";
import { modelLabel } from "@/lib/blueprints";
import { cachedFetch } from "@/lib/clientCache";
import type { CatalogEntry, ModelListAnswer } from "@/lib/models/types";
import { familyLine, monogram, versionMatches, type FamilyGroup, type VideoFamily, type VideoVersion } from "@/lib/models/videoPicker";
import { ENGINE_KITS, type EngineKind, type EngineKit, type EngineSpecsAnswer } from "@/lib/models/enginePicker";
import { modelsOf, preferredIds, variantLabels, type EngineModel } from "@/lib/models/engineVariants";
import { useIsPhone } from "@/lib/useIsPhone";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { Icon } from "@/components/blueprints/bits";

const LIST_TTL = 10 * 60_000;
const SPECS_TTL = 60 * 60_000;
/** how long the pointer rests on a family row before its versions take the side (moving across rows to reach the side
 *  must not switch it) */
const HOVER_MS = 140;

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

const STAR_TITLE = "Recommended: the best quality for the lowest price";
function Star() {
  return (
    <svg className="vp-star" width={11} height={11} viewBox="0 0 24 24" fill="currentColor" aria-label="Recommended" role="img">
      <title>{STAR_TITLE}</title>
      <path d="M12 3.2l2.7 5.5 6 .9-4.35 4.25 1.03 6L12 17l-5.38 2.85 1.03-6L3.3 9.6l6-.9z" />
    </svg>
  );
}

export default function EnginePicker({ kind, value, onPick }: { kind: EngineKind; value: string; onPick: (id: string) => void }) {
  const kit = ENGINE_KITS[kind];
  const btn = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const hover = useRef<number | null>(null);
  const phone = useIsPhone();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [all, setAll] = useState<CatalogEntry[] | null>(null);
  const [specs, setSpecs] = useState<Record<string, unknown> | null>(null);
  /** desktop: the family whose versions sit beside the list · phone: the family opened in place of the list */
  const [active, setActive] = useState<string | null>(null);
  const [drill, setDrill] = useState<string | null>(null);
  /** the model whose variants are open: beside the versions on desktop, in place of them on the phone */
  const [variantsOf, setVariantsOf] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    readList(kit)
      .then((l) => live && setAll(l))
      .catch(() => live && setAll([]));
    readSpecs(kit)
      .then((s) => live && setSpecs(s))
      .catch(() => live && setSpecs({}));
    return () => {
      live = false;
    };
  }, [kit]);
  useEffect(() => () => {
    if (hover.current) window.clearTimeout(hover.current);
  }, []);

  const { groups, versions } = useMemo(() => kit.build(all ?? []), [kit, all]);
  const byId = useMemo(() => new Map(versions.map((v) => [v.id, v] as const)), [versions]);
  const cur = byId.get(value) ?? null;
  const curName = cur?.name ?? kit.dailyLabel(value) ?? modelLabel(value);
  const { featured, rest } = useMemo(() => kit.split(groups), [kit, groups]);
  const needle = q.trim();
  const found = needle ? versions.filter((v) => versionMatches(v, needle)) : [];
  const groupOf = (key: string | null): FamilyGroup | null => groups.find((g) => g.family.key === key) ?? null;
  const side = groupOf(active) ?? groupOf(cur?.family.key ?? null) ?? featured[0] ?? groups[0] ?? null;
  const drilled = phone ? groupOf(drill) : null;
  const stars = useMemo(() => preferredIds(versions), [versions]);
  const sideGroup = phone ? drilled : side;
  const models = useMemo(() => (sideGroup ? modelsOf(sideGroup.versions) : []), [sideGroup]);
  const opened = models.find((m) => m.key === variantsOf && m.variants.length > 1) ?? null;

  const toggle = () => {
    setOpen((o) => !o);
    setQ("");
    setDrill(null);
    setVariantsOf(null);
    setActive(cur?.family.key ?? null);
    if (!phone) requestAnimationFrame(() => search.current?.focus());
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
  const chipRow = (v: VideoVersion, tag: string, star: boolean) => (
    <span className="vp-chips">
      {star ? <Star /> : null}
      {tag ? <span className="md">{tag}</span> : null}
      {chipsOf(v).map((c) => (
        <span key={c.key} className={`vp-chip ${c.key}`} title={c.title}>
          {c.label}
        </span>
      ))}
    </span>
  );
  /** a variant as a row: in Search (`withMark`: the family's mark, the version's name), as a one-variant model, or in
   *  its model's variants (`label`: "Edit · Dev" for the name, the ★ before it) */
  const versionRow = (v: VideoVersion, withMark = false, label?: string) => {
    const star = stars.has(v.id);
    const on = v.id === value;
    return (
      <button
        key={v.id}
        type="button"
        role="option"
        aria-selected={on}
        className={`bp-mrow vp-ver${on ? " on" : ""}`}
        title={v.entry.name}
        onClick={() => pick(v.id)}
        onMouseEnter={withMark ? () => restOn(v.family.key) : label === undefined ? () => later(() => setVariantsOf(null)) : undefined}
        onMouseLeave={withMark || label === undefined ? restOff : undefined}
      >
        {withMark ? <Mark family={v.family} /> : null}
        <span className="tx">
          {label !== undefined ? (
            <>
              <span className="n">
                {star ? <Star /> : null}
                {label}
              </span>
              {chipRow(v, star ? "Recommended" : "", false)}
            </>
          ) : (
            <>
              <span className="n">{v.name}</span>
              {chipRow(v, v.mode, withMark && star)}
            </>
          )}
        </span>
        <span className="ck">{on ? Icon.check(13) : null}</span>
      </button>
    );
  };
  /** a model in its family's list: one row; a click picks its ★ variant (or the one in use); "n ›" opens its variants */
  const modelRow = (m: EngineModel) => {
    if (m.variants.length === 1) return versionRow(m.variants[0]);
    const labels = variantLabels(m);
    const mine = m.variants.find((v) => v.id === value) ?? null;
    const shown = mine ?? m.preferred;
    const lit = opened?.key === m.key;
    return (
      <div
        key={m.key}
        className={`vp-model${lit ? " lit" : ""}`}
        onMouseEnter={() => later(() => setVariantsOf(m.key))}
        onMouseLeave={restOff}
      >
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
            {chipRow(shown, labels.get(shown.id) ?? shown.mode, shown === m.preferred)}
          </span>
          <span className="ck">{mine ? Icon.check(13) : null}</span>
        </button>
        <button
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
      </div>
    );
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
        <p className="vp-note">
          <Star /> {STAR_TITLE}.
        </p>
      </>
    );
  };
  const familyRow = (g: FamilyGroup) => {
    const mine = cur?.family.key === g.family.key;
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

  const loading = all === null ? <div className="bp-mnone">Loading the model list…</div> : null;
  let body;
  if (needle) {
    body = (
      <div className="vp-col vp-flat" role="listbox" aria-label="Models">
        {found.length ? <div className="bp-mgrp">{found.length === 1 ? "1 model" : `${found.length} models`}</div> : null}
        {found.map((v) => versionRow(v, true))}
        {loading}
        {all !== null && !found.length ? <div className="bp-mnone">Nothing matches “{needle}”</div> : null}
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
          {featured.length ? <div className="bp-mgrp">Featured</div> : null}
          {featured.map(familyRow)}
          {rest.length ? <div className="bp-mgrp">All models</div> : null}
          {rest.map(familyRow)}
          {loading}
          {all !== null && !groups.length ? <div className="bp-mnone">{kit.empty}</div> : null}
        </div>
        {!phone && side ? (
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
        className="bp-model vp-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Engine: ${curName}. Change engine`}
        onClick={toggle}
      >
        <Mark family={cur?.family ?? null} size={30} icon={kit.icon} />
        <span className="tx">
          <span className="k">Engine</span>
          <span className="n">
            <span className="v">{curName}</span>
            {cur ? <span className="nt">{cur.mode}</span> : null}
          </span>
        </span>
        <span className="vp-tch">{Icon.chevron(12)}</span>
      </button>
      <AnchoredPop anchor={btn} open={open} onClose={close} align="left" className={`bp-menu vp-pop${opened && !phone && !needle ? " wide" : ""}`} role="dialog" label="Engine">
        <label className="bp-msearch">
          <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <circle cx="11" cy="11" r="6.5" />
            <path d="M16 16l4.5 4.5" />
          </svg>
          <input ref={search} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search models" aria-label="Search models" />
        </label>
        {body}
      </AnchoredPop>
    </>
  );
}

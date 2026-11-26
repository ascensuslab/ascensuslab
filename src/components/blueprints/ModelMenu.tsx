"use client";

// A step's model, the first thing on the step: a full-width card (the model's name big, vendor · task · price under it,
// "Change" on the right). It opens a searchable list: the daily models on top, then every model of the step's kind that
// takes pictures (image → image-to-image; video → image-to-video, reference-to-video), from the app's model list.
// `tab`: the same list from the model line under a step's name in the top bar.

import { useEffect, useMemo, useRef, useState } from "react";
import { DAILY_MODELS, modelLabel } from "@/lib/blueprints";
import { cachedFetch } from "@/lib/clientCache";
import type { CatalogEntry, ModelListAnswer } from "@/lib/models/types";
import { lowestPrice, vendorLine } from "@/components/models/modelsView";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { Icon } from "./bits";

const LIST_TTL = 10 * 60_000;
/** a model that takes pictures — or one of the daily models whatever its catalog task says (Wan 3.0's reference-to-video
 *  is filed as video-to-video) */
const takesPictures = (kind: "image" | "video", e: CatalogEntry) =>
  e.kind === kind &&
  (DAILY_MODELS[kind].some((m) => m.id === e.id) || (kind === "image" ? e.task === "image-to-image" : e.task === "image-to-video" || e.task === "reference-to-video"));

const readList = (kind: "image" | "video") =>
  cachedFetch(
    `models:list:${kind}:all`,
    async () => {
      const res = await fetch(`/api/models?all=1&kind=${kind}`, { cache: "no-store" });
      const b = (await res.json().catch(() => null)) as ModelListAnswer | null;
      if (!res.ok || !b?.models) throw new Error(`HTTP ${res.status}`);
      return b.models.filter((e) => takesPictures(kind, e));
    },
    { ttlMs: LIST_TTL },
  );

type Row = { id: string; name: string; sub: string; price: string };

export default function ModelMenu({ kind, value, blueprint, onPick, tab }: {
  /** "any": the Studio's menu — the daily picture models, then the daily video models, then every model of both kinds */
  kind: "image" | "video" | "any";
  /** the small trigger under a step's name in the top bar */
  tab?: boolean;
  value: string;
  /** the blueprint's own model for this step (marked "Blueprint"); none on the Studio */
  blueprint?: string;
  onPick: (id: string) => void;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [all, setAll] = useState<CatalogEntry[] | null>(null);

  useEffect(() => {
    let live = true;
    const kinds = kind === "any" ? (["image", "video"] as const) : [kind];
    Promise.all(kinds.map((k) => readList(k)))
      .then((ls) => live && setAll(ls.flat()))
      .catch(() => live && setAll([]));
    return () => {
      live = false;
    };
  }, [kind]);

  const byId = useMemo(() => new Map((all ?? []).map((e) => [e.id, e])), [all]);
  const rowOf = (id: string, name?: string): Row => {
    const e = byId.get(id);
    return { id, name: name ?? e?.name ?? modelLabel(id), sub: e ? vendorLine(e) : "", price: e ? lowestPrice(e) : "" };
  };
  const dailyList = kind === "any" ? [...DAILY_MODELS.image, ...DAILY_MODELS.video] : DAILY_MODELS[kind];
  const labelOf = (id: string) => dailyList.find((m) => m.id === id)?.label;
  const daily = [...(blueprint ? [blueprint] : []), ...dailyList.map((m) => m.id)]
    .filter((id, i, a) => a.indexOf(id) === i)
    .map((id) => rowOf(id, labelOf(id)));
  const dailyIds = new Set(daily.map((r) => r.id));
  const needle = q.trim().toLowerCase();
  const hit = (r: Row) => !needle || `${r.name} ${r.sub} ${r.id}`.toLowerCase().includes(needle);
  const top = daily.filter(hit);
  const rest = (all ?? []).filter((e) => !dailyIds.has(e.id)).map((e) => rowOf(e.id)).filter(hit);
  const cur = rowOf(value, labelOf(value));
  const isVideo = kind === "video" || (kind === "any" && (byId.get(value)?.kind === "video" || DAILY_MODELS.video.some((m) => m.id === value)));
  const word = kind === "any" ? "" : `${kind} `;

  const pick = (id: string) => {
    onPick(id);
    setOpen(false);
    setQ("");
  };
  const row = (r: Row) => (
    <button key={r.id} type="button" role="option" aria-selected={r.id === value} className={`bp-mrow${r.id === value ? " on" : ""}`} onClick={() => pick(r.id)}>
      <span className="tx">
        <span className="n">
          {r.name}
          {r.id === blueprint ? <span className="nt">Blueprint</span> : null}
        </span>
        {r.sub || r.price ? <span className="s">{[r.sub, r.price].filter(Boolean).join(" · ")}</span> : null}
      </span>
      <span className="ck">{r.id === value ? Icon.check(13) : null}</span>
    </button>
  );

  return (
    <>
      {tab ? (
        <button
          ref={btn}
          type="button"
          className="bp-tabm"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={`Model: ${cur.name}. Change model`}
          title="Change model"
          onClick={() => {
            setOpen((o) => !o);
            requestAnimationFrame(() => search.current?.focus());
          }}
        >
          <span className="v">{cur.name}</span>
          {Icon.chevron(10)}
        </button>
      ) : (
        <button
          ref={btn}
          type="button"
          className="bp-model"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={`Model: ${cur.name}. Change model`}
          onClick={() => {
            setOpen((o) => !o);
            requestAnimationFrame(() => search.current?.focus());
          }}
        >
          <span className="ic">{isVideo ? Icon.film(18) : Icon.image(18)}</span>
          <span className="tx">
            <span className="n">
              {cur.name}
              {value === blueprint ? <span className="nt">Blueprint</span> : null}
            </span>
            <span className="s">{[cur.sub, cur.price].filter(Boolean).join(" · ") || "Model"}</span>
          </span>
          <span className="ch">
            Change {Icon.chevron(12)}
          </span>
        </button>
      )}
      <AnchoredPop anchor={btn} open={open} onClose={() => setOpen(false)} align="left" className="bp-menu bp-models" role="listbox" label="Model">
        <label className="bp-msearch">
          <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <circle cx="11" cy="11" r="6.5" />
            <path d="M16 16l4.5 4.5" />
          </svg>
          <input ref={search} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${word}models`} aria-label="Search models" />
        </label>
        {kind === "any" ? (
          <>
            {top.some((r) => DAILY_MODELS.image.some((m) => m.id === r.id)) ? <div className="bp-mgrp">Daily · pictures</div> : null}
            {top.filter((r) => DAILY_MODELS.image.some((m) => m.id === r.id)).map(row)}
            {top.some((r) => DAILY_MODELS.video.some((m) => m.id === r.id)) ? <div className="bp-mgrp">Daily · video</div> : null}
            {top.filter((r) => DAILY_MODELS.video.some((m) => m.id === r.id)).map(row)}
          </>
        ) : (
          <>
            {top.length ? <div className="bp-mgrp">Daily</div> : null}
            {top.map(row)}
          </>
        )}
        {rest.length ? <div className="bp-mgrp">All {word}models that take pictures · {rest.length}</div> : null}
        {rest.map(row)}
        {all === null ? <div className="bp-mnone">Loading the model list…</div> : null}
        {all !== null && !top.length && !rest.length ? <div className="bp-mnone">Nothing matches “{q.trim()}”</div> : null}
      </AnchoredPop>
    </>
  );
}

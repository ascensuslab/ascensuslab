"use client";

// The Playground's models catalogue /playground (slice U4, 2026-10-12 — Hairline README §4 "Playground — models
// catalogue", ModelCatalog.dc.html inside Playground.dc.html; shot 28. Phone: the phone package CHANGES §5 "Models",
// P-Models.dc.html; shot 35). Browse every model by what it does (input → output) and open one to try it.
// Desktop: the Filters rail (220 px glass, rows 32 px: the 15 px box, the type icon, the label, the count — Input Text ·
// Image · Video · Audio; Output Image · Video · Audio; "Used in my workflows"; "Clear"), the title row (56 px: "Models" +
// "413 models · showing N"; the grid / list toggle and − / + float in the corner since VT3), the grid (square tiles,
// N [9, 7, 6, 5] default 7, 2 px gaps: the picture with the "used" badge, the caption — the input icon(s) → the output
// icon + the capability, the
// name, the price "$0.0612 / s · your key") or the list (Model with a 36 px thumb + the id in mono, What it does as chips,
// Price, Used in). NO search box (README §4: the strip's field does it). The view and size persist on this device.
// Phone: the Workflows | Models switch in the strip, one sideways row of 36 px toggles, the meta row with Clear (only
// while a filter is on), two cards across (no list, no − / +).
// The picture (PC1, 2026-10-31 — Daniel: "show the input and output right in the cards"): the model's designed file, else
// its family's (public/models/<slug>.webp — catalogView.pictureOf over the generated manifest modelPictures.ts), drawn as
// it is; else the account's newest still made with the model (its own outputs), else the model's own cover; with none, an
// audio model is a waveform on --m-btn, a chat model / the GPU worker its output's glyph. The provider is never named (the
// ids read "realstagram/…" for its own models).
// AR4 (2026-10-24 — Daniel: "display a couple that are important to us and then have others listed as others … maybe add
// some to the favorites and they are displayed first"): the grid / list in three sections — Favourites (the user's own ★,
// the order starred), the important set (src/lib/models/important.json, with the app's own Qwen 2.1 BFS and Gemini 3.8
// Flash as tiles that open where they run), then a collapsed "Others  N" row that opens the rest of the catalogue; the
// filters apply to every section (an empty one hides). A ★ on every tile (shown on hover, always when on; always on the
// phone) — useFavourites; until the favourites table exists it says "not available yet". A twin's tile carries one line
// under its name saying what it is for (catalogView.forLineOf). The Others row's state persists on this device.
// VT3 (2026-10-26 — opus5-changes/2026-10-26-corner-filter/BRIEF.md; Daniel: "in playground put the + − and view to the
// bottom right same way that it works in other tabs"): the grid / list toggle and − / + left the title row for the shell's
// corner control (src/components/shell/ViewTools.tsx — CatalogTools through useViewTools): the view glyph (the state:
// grid / list) · | · − · + (the grid only; − / + dim at the ends of COLS) — the same handlers, the size and the view kept
// as before; no sound (no video plays here). The title row keeps "Models" + the meta; the main column keeps 68 px at its
// foot (the last row scrolls clear of the control). The phone: no control (the catalogue has no toggle or − / + there).
// PV1 (2026-10-30 — Daniel: "show both OpenRouter and Atlas … it needs to show if it's from OpenRouter or from Atlas";
// decisions: the provider QUIET — a badge + a filter; the LLM list = the curated seven as tiles + "Others" with search and
// filters over all of them): the ONE catalogue over every provider (GET /api/models?providers=all — media models, chat
// models, the GPU worker). Each tile / list row carries a small `.pg-prov` badge beside the price (`data-provider`, its
// title "Served by OpenRouter"); the rail adds a Provider group (one row per provider, with counts) and, while any
// language model is in play, "Language models" (JSON answers · Free); the Others head carries a search box (desktop and
// phone — a word filters every section and shows the matching Others). A chat model's tile opens /playground/llm/<id>
// (PC1: the chat family's picture; its text glyph without one); the face swap's opens the Studio (`external`). The app's
// own list (appModels.ts) is gone.

import Link from "next/link";
import { memo, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import VideoStill from "@/components/ui/VideoStill";
import Segmented from "@/components/shell/Segmented";
import { useStripSwitch } from "@/components/shell/phoneSlots";
import { VT_ICON, ViewToolsView, VtButton, VtDivider, useViewTools } from "@/components/shell/ViewTools";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { useIsPhone } from "@/lib/useIsPhone";
import {
  ARROW_PATH,
  CAT_COPY,
  CHECK_PATH,
  COLS,
  DEFAULT_Z,
  IN_TYPES,
  NO_FILTERS,
  OUT_TYPES,
  STAR_PATH,
  TYPE_ICON,
  VIEW_ICON,
  WAVE,
  WORKFLOW_PATH,
  catalogRows,
  catalogSections,
  clampZ,
  filterCounts,
  matchesFilters,
  priceLine,
  tileLabel,
  type CatFilters,
  type CatLayout,
  type CatRow,
  type CatSections,
  type FilterCounts,
  type InType,
  type OutType,
} from "@/components/playground/catalogView";
import { PROVIDERS, PROVIDER_LIST, type ProviderId } from "@/lib/providers";
import { useAccountOutputs, useCatalogLists, useUsedCounts } from "@/components/playground/usePlaygroundData";
import { useModelFavourites } from "@/components/playground/useFavourites";
import Star from "@/components/playground/Star";

const PREF_KEY = "rs.playground.catalog";

function Icon({ d, size, stroke = 1.9, className, style }: { d: string; size: number; stroke?: number; className?: string; style?: React.CSSProperties }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" className={className} style={style} aria-hidden>
      <path d={d} />
    </svg>
  );
}

/** the tile's picture: PC1 a designed / family file as it is (our own square: no thumb, no Referer rule, never hidden);
 *  else the account's still through thumbUrl / VideoStill, the cover as it is */
function Picture({ r }: { r: CatRow }) {
  const [gone, setGone] = useState(false);
  if (r.designed && r.picture) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="pg-pic designed" src={r.picture} alt="" loading="lazy" decoding="async" draggable={false} />;
  }
  if (!r.picture && (r.external || r.kind === "llm")) {
    // a chat model (text) or the GPU worker with no still of the account's yet: its output's glyph
    return (
      <div className="pg-glyph" aria-hidden>
        <Icon d={TYPE_ICON[r.cap.out]} size={34} stroke={1.3} />
      </div>
    );
  }
  if (!r.picture) {
    return (
      <div className="pg-wave" aria-hidden>
        {WAVE.map((h, i) => (
          <span key={i} style={{ height: h }} />
        ))}
      </div>
    );
  }
  if (r.own && r.video) return <VideoStill src={r.picture} hoverPlay={false} className="pg-pic" />;
  if (gone) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="pg-pic"
      src={r.own ? thumbUrl(r.picture, 400) : r.picture}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
      // the cover's host refuses a request that carries another site's Referer (hotlink protection: 403)
      referrerPolicy={r.own ? undefined : "no-referrer"}
      onError={r.own ? thumbFallback : () => setGone(true)}
    />
  );
}

/** PV1: the quiet provider badge (beside the price): its short name, "Served by <name>" on hover */
function Prov({ p }: { p: ProviderId }) {
  return (
    <span className="pg-prov" data-provider={p} title={CAT_COPY.providerTitle(PROVIDERS[p].name)}>
      {PROVIDERS[p].badge}
    </span>
  );
}

/** the caption's first line: the input icon(s) → the output icon + the capability */
function Does({ r, size }: { r: CatRow; size: number }) {
  return (
    <span className="does">
      <span className="io">
        {r.cap.ins.map((t) => (
          <Icon key={t} d={TYPE_ICON[t]} size={size} />
        ))}
        <Icon d={ARROW_PATH} size={9} stroke={2.6} />
        <Icon d={TYPE_ICON[r.cap.out]} size={size} className="out" />
      </span>
      <span className="cap">{r.cap.cap}</span>
    </span>
  );
}

const Tile = memo(function Tile({ r, fav, onStar }: { r: CatRow; fav: boolean; onStar: (id: string) => void }) {
  return (
    <div className={`pg-cell${fav ? " fav" : ""}`}>
      <Link href={r.href} className="pg-tile" title={r.shownId} aria-label={tileLabel(r)} data-model={r.shownId}>
        <span className="media">
          <Picture r={r} />
          {r.used > 0 && (
            <span className="used" title={CAT_COPY.usedTitle(r.used)}>
              <Icon d={WORKFLOW_PATH} size={10} stroke={2.2} />
              {r.used}
            </span>
          )}
        </span>
        <span className="cap-box">
          <Does r={r} size={12} />
          <span className="nm">{r.name}</span>
          {r.forLine && (
            <span className="for" title={r.forLine}>
              {r.forLine}
            </span>
          )}
          <span className="pr">
            {r.price.main && <b>{r.price.main}</b>}
            <span className="u">{r.price.unit}</span>
            <Prov p={r.provider} />
          </span>
        </span>
      </Link>
      <Star on={fav} onStar={() => onStar(r.id)} />
    </div>
  );
});

const ListRow = memo(function ListRow({ r, fav }: { r: CatRow; fav: boolean }) {
  return (
    <Link href={r.href} className="pg-lrow" aria-label={tileLabel(r)} data-model={r.shownId}>
      <span className="m">
        <span className="th">{(r.picture || r.external || r.kind === "llm") && <Picture r={r} />}</span>
        <span className="t">
          <b>
            {fav && (
              <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" className="fv" aria-label={CAT_COPY.favourites}>
                <path d={STAR_PATH} />
              </svg>
            )}
            {r.name}
          </b>
          <span className="id">{r.shownId}</span>
        </span>
      </span>
      <span className="d">
        {r.cap.ins.map((t) => (
          <span key={t} className="chip">
            <Icon d={TYPE_ICON[t]} size={13} />
            {t}
          </span>
        ))}
        <Icon d={ARROW_PATH} size={12} stroke={2.4} className="arr" />
        <span className="chip out">
          <Icon d={TYPE_ICON[r.cap.out]} size={13} />
          {r.cap.out}
        </span>
        {r.forLine && (
          <span className="for" title={r.forLine}>
            {r.forLine}
          </span>
        )}
      </span>
      <span className="p">
        {priceLine(r.price)}
        <Prov p={r.provider} />
      </span>
      <span className="u">{CAT_COPY.usedCell(r.used)}</span>
      <Icon d="M9 6l6 6-6 6" size={12} stroke={2.2} className="chev" />
    </Link>
  );
});

function Box({ on }: { on: boolean }) {
  return <span className={`box${on ? " on" : ""}`}>{on && <Icon d={CHECK_PATH} size={10} stroke={3.2} />}</span>;
}

export type CatalogViewProps = {
  total: number;
  /** the catalog's rows (the filter counts are theirs) */
  rows: readonly CatRow[];
  /** AR4: Favourites · the important set · Others (catalogSections); absent = every row as one grid (the old catalogue) */
  sections?: CatSections;
  /** AR4: the Others section is open */
  others?: boolean;
  onOthers?: () => void;
  /** AR4: the user's favourites (ids) and the ★ */
  favs?: ReadonlySet<string>;
  onStar?: (id: string) => void;
  counts: FilterCounts;
  filters: CatFilters;
  layout: CatLayout;
  z: number;
  phone: boolean;
  onIn: (t: InType) => void;
  onOut: (t: OutType) => void;
  onUsed: () => void;
  onClear: () => void;
  /** PV1: the Provider rows, the language models' two (JSON answers · Free), the Others head's search */
  onProvider?: (p: ProviderId) => void;
  onJson?: () => void;
  onFree?: () => void;
  onQuery?: (q: string) => void;
};

function Chev({ open }: { open: boolean }) {
  return <Icon d={open ? "M6 9l6 6 6-6" : "M9 6l6 6-6 6"} size={12} stroke={2.2} className="chev" />;
}

const NO_FAVS: ReadonlySet<string> = new Set();
const noStar = () => {};

/** The catalogue's markup, pure (scripts/models-page-golden.mts renders it). */
export function CatalogView(p: CatalogViewProps) {
  const favs = p.favs ?? NO_FAVS;
  const onStar = p.onStar ?? noStar;
  const keep = (list: readonly CatRow[]) => list.filter((r) => matchesFilters(r, p.filters));
  // AR4: the three sections (or, without them, every row as one block)
  const secs = p.sections
    ? [
        { key: "favourites", label: CAT_COPY.favourites, rows: keep(p.sections.favourites), fold: false },
        { key: "important", label: CAT_COPY.important, rows: keep(p.sections.important), fold: false },
        { key: "others", label: CAT_COPY.others, rows: keep(p.sections.others), fold: true },
      ]
    : [{ key: "all", label: "", rows: keep(p.rows), fold: false }];
  // PV1: a search word shows the Others it matches (the fold opens while there is one)
  const q = p.filters.q ?? "";
  const open = (s: (typeof secs)[number]) => !s.fold || !!p.others || !!q.trim();
  const shown = secs.reduce((n, s) => n + (open(s) ? s.rows.length : 0), 0);
  const matching = secs.reduce((n, s) => n + s.rows.length, 0);
  const anyOn =
    p.filters.ins.length > 0 || p.filters.outs.length > 0 || p.filters.used || (p.filters.providers?.length ?? 0) > 0 || !!p.filters.json || !!p.filters.free || !!q.trim();
  // PV1: the language models' two filters show while any of them is in play (none filtered away by the Provider rows)
  const llmsInPlay = (p.counts.providers?.openrouter ?? 0) > 0 && (!(p.filters.providers?.length) || p.filters.providers.includes("openrouter"));
  const search = p.onQuery ? (
    <input
      key="osearch"
      type="search"
      className="pg-osearch"
      value={q}
      placeholder={CAT_COPY.search}
      title={CAT_COPY.searchHint}
      aria-label={CAT_COPY.search}
      onChange={(e) => p.onQuery?.(e.target.value)}
    />
  ) : null;
  const grid = p.phone || p.layout === "grid";
  const empty = !matching && p.rows.length > 0;
  const cols = p.phone ? undefined : { gridTemplateColumns: `repeat(${COLS[clampZ(p.z)]},minmax(0,1fr))` };
  /** a section's head: the label and its count; Others is a button that opens / closes the rest (PV1: + the search box
   *  beside it) */
  const head = (s: (typeof secs)[number]) =>
    !s.label ? null : s.fold ? (
      <div key={`h:${s.key}`} className="pg-ohead">
        <button type="button" className="pg-sec fold" data-section={s.key} aria-expanded={open(s)} onClick={p.onOthers}>
          <span className="t">{s.label}</span>
          <span className="n">{s.rows.length.toLocaleString("en-US")}</span>
          <span className="sp" />
          <span className="act">{open(s) ? CAT_COPY.othersHide : CAT_COPY.othersShow}</span>
          <Chev open={open(s)} />
        </button>
        {search}
      </div>
    ) : (
      <div key={`h:${s.key}`} className="pg-sec" data-section={s.key}>
        <span className="t">{s.label}</span>
        <span className="n">{s.rows.length.toLocaleString("en-US")}</span>
      </div>
    );
  // a section with nothing to show hides — but the Others row stays while it holds any match (it is how the rest opens);
  // PV1: and while a search word is in its box (so the word can be taken back)
  const visible = secs.filter((s) => s.rows.length > 0 || (s.fold && !!q.trim()));
  const body: ReactNode = empty && !q.trim() ? (
    <div className="pg-empty">{CAT_COPY.empty}</div>
  ) : grid ? (
    <>
      {visible.map((s) => (
        <section key={s.key} className="pg-block" data-block={s.key}>
          {head(s)}
          {open(s) && (
            <div className="pg-grid" style={cols}>
              {s.rows.map((r) => (
                <Tile key={r.id} r={r} fav={favs.has(r.id)} onStar={onStar} />
              ))}
            </div>
          )}
        </section>
      ))}
    </>
  ) : (
    <div className="pg-list">
      <div className="hd">
        <span>{CAT_COPY.colModel}</span>
        <span>{CAT_COPY.colDoes}</span>
        <span>{CAT_COPY.colPrice}</span>
        <span>{CAT_COPY.colUsed}</span>
        <span />
      </div>
      {visible.map((s) => (
        <section key={s.key} className="pg-block" data-block={s.key}>
          {head(s)}
          {open(s) && s.rows.map((r) => <ListRow key={r.id} r={r} fav={favs.has(r.id)} />)}
        </section>
      ))}
    </div>
  );
  const meta = CAT_COPY.meta(p.total, shown);

  if (p.phone) {
    return (
      <div className="pg-cat phone">
        <div className="pg-frow" role="group" aria-label={CAT_COPY.filtersLabel}>
          <span className="lab">{CAT_COPY.input}</span>
          {IN_TYPES.map((t) => {
            const on = p.filters.ins.includes(t);
            return (
              <button key={t} type="button" aria-pressed={on} className={on ? "on" : undefined} onClick={() => p.onIn(t)}>
                <Icon d={TYPE_ICON[t]} size={15} stroke={1.8} />
                {t}
                <span className="n">{p.counts.ins[t]}</span>
              </button>
            );
          })}
          <span className="lab o">{CAT_COPY.output}</span>
          {OUT_TYPES.map((t) => {
            const on = p.filters.outs.includes(t);
            return (
              <button key={t} type="button" aria-pressed={on} className={on ? "on" : undefined} onClick={() => p.onOut(t)}>
                <Icon d={TYPE_ICON[t]} size={15} stroke={1.8} />
                {t}
                <span className="n">{p.counts.outs[t]}</span>
              </button>
            );
          })}
          <span className="div" />
          <button type="button" aria-pressed={p.filters.used} className={p.filters.used ? "on" : undefined} onClick={p.onUsed}>
            <Icon d={WORKFLOW_PATH} size={15} stroke={1.8} />
            {CAT_COPY.used}
          </button>
          {p.onProvider && (
            <>
              <span className="lab o">{CAT_COPY.provider}</span>
              {PROVIDER_LIST.map((pv) => {
                const on = p.filters.providers.includes(pv.id);
                return (
                  <button key={pv.id} type="button" aria-pressed={on} className={on ? "on" : undefined} data-provider={pv.id} onClick={() => p.onProvider?.(pv.id)}>
                    {pv.name}
                    <span className="n">{p.counts.providers[pv.id]}</span>
                  </button>
                );
              })}
            </>
          )}
          {llmsInPlay && p.onJson && p.onFree && (
            <>
              <span className="lab o">{CAT_COPY.llms}</span>
              <button type="button" aria-pressed={p.filters.json} className={p.filters.json ? "on" : undefined} onClick={p.onJson}>
                {CAT_COPY.json}
                <span className="n">{p.counts.json}</span>
              </button>
              <button type="button" aria-pressed={p.filters.free} className={p.filters.free ? "on" : undefined} onClick={p.onFree}>
                {CAT_COPY.free}
                <span className="n">{p.counts.free}</span>
              </button>
            </>
          )}
        </div>
        <div className="pg-pmeta">
          <span className="m">{meta}</span>
          {anyOn && (
            <button type="button" onClick={p.onClear}>
              {CAT_COPY.clear}
            </button>
          )}
        </div>
        {body}
      </div>
    );
  }

  return (
    <div className="pg-cat">
      <aside className="pg-filters" aria-label={CAT_COPY.filters}>
        <div className="hd">
          <span className="t">{CAT_COPY.filters}</span>
          <button type="button" className="clear" onClick={p.onClear}>
            {CAT_COPY.clear}
          </button>
        </div>
        <span className="lab">{CAT_COPY.input}</span>
        {IN_TYPES.map((t) => {
          const on = p.filters.ins.includes(t);
          return (
            <button key={t} type="button" className="row" role="checkbox" aria-checked={on} onClick={() => p.onIn(t)}>
              <Box on={on} />
              <Icon d={TYPE_ICON[t]} size={14} stroke={1.8} className="ic" />
              <span className="nm">{t}</span>
              <span className="n">{p.counts.ins[t]}</span>
            </button>
          );
        })}
        <span className="lab o">{CAT_COPY.output}</span>
        {OUT_TYPES.map((t) => {
          const on = p.filters.outs.includes(t);
          return (
            <button key={t} type="button" className="row" role="checkbox" aria-checked={on} onClick={() => p.onOut(t)}>
              <Box on={on} />
              <Icon d={TYPE_ICON[t]} size={14} stroke={1.8} className="ic" />
              <span className="nm">{t}</span>
              <span className="n">{p.counts.outs[t]}</span>
            </button>
          );
        })}
        <span className="div" />
        <button type="button" className="row" role="checkbox" aria-checked={p.filters.used} onClick={p.onUsed}>
          <Box on={p.filters.used} />
          <span className="nm">{CAT_COPY.used}</span>
        </button>
        {p.onProvider && (
          <>
            <span className="lab o">{CAT_COPY.provider}</span>
            {PROVIDER_LIST.map((pv) => {
              const on = p.filters.providers.includes(pv.id);
              return (
                <button key={pv.id} type="button" className="row" role="checkbox" aria-checked={on} data-provider={pv.id} title={CAT_COPY.providerTitle(pv.name)} onClick={() => p.onProvider?.(pv.id)}>
                  <Box on={on} />
                  <span className="nm">{pv.name}</span>
                  <span className="n">{p.counts.providers[pv.id]}</span>
                </button>
              );
            })}
          </>
        )}
        {llmsInPlay && p.onJson && p.onFree && (
          <>
            <span className="lab o">{CAT_COPY.llms}</span>
            <button type="button" className="row" role="checkbox" aria-checked={p.filters.json} onClick={p.onJson}>
              <Box on={p.filters.json} />
              <span className="nm">{CAT_COPY.json}</span>
              <span className="n">{p.counts.json}</span>
            </button>
            <button type="button" className="row" role="checkbox" aria-checked={p.filters.free} onClick={p.onFree}>
              <Box on={p.filters.free} />
              <span className="nm">{CAT_COPY.free}</span>
              <span className="n">{p.counts.free}</span>
            </button>
          </>
        )}
      </aside>
      <div className="pg-main" data-flush>
        <div className="pg-title">
          <span className="t">{CAT_COPY.title}</span>
          <span className="meta">{meta}</span>
        </div>
        {body}
      </div>
    </div>
  );
}

/** VT3: the catalogue's view tools in the corner control (the desktop): the view glyph — the state, grid or list — · | ·
 *  − · + (the grid only; the ends of COLS dim). The same handlers the title row had. Pure (the golden renders it). */
export function CatalogTools({ layout, z, onLayout, onZ }: { layout: CatLayout; z: number; onLayout: (l: CatLayout) => void; onZ: (z: number) => void }) {
  const grid = layout === "grid";
  return (
    <ViewToolsView>
      <VtButton d={VIEW_ICON[grid ? "grid" : "list"]} size={17} sw={1.6} label={grid ? CAT_COPY.gridTitle : CAT_COPY.listTitle} onClick={() => onLayout(grid ? "list" : "grid")} tool="view" />
      {grid && (
        <>
          <VtDivider />
          <VtButton d={VT_ICON.minus} size={15} sw={2} label={CAT_COPY.smaller} off={z <= 0} onClick={() => onZ(z - 1)} tool="smaller" />
          <VtButton d={VT_ICON.plus} size={15} sw={2} label={CAT_COPY.bigger} off={z >= COLS.length - 1} onClick={() => onZ(z + 1)} tool="bigger" />
        </>
      )}
    </ViewToolsView>
  );
}

type Prefs = { layout: CatLayout; z: number; others: boolean };
function readPrefs(): Prefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREF_KEY) ?? "null") as Partial<Prefs> | null;
    return { layout: raw?.layout === "list" ? "list" : "grid", z: clampZ(typeof raw?.z === "number" ? raw.z : DEFAULT_Z), others: raw?.others === true };
  } catch {
    return { layout: "grid", z: DEFAULT_Z, others: false };
  }
}

/** PV1: every provider's models in one catalogue (the GPU worker's and the chat models' prices come with their rows) */
export default function Catalog() {
  const phone = useIsPhone();
  const { all, curated } = useCatalogLists();
  const used = useUsedCounts();
  const known = useMemo(() => {
    if (!all) return null;
    const ids = new Set(all.map((e) => e.id));
    return (id: string) => ids.has(id);
  }, [all]);
  const outputs = useAccountOutputs(known);
  const stills = useMemo(() => {
    const m = new Map<string, { url: string; video: boolean }>();
    for (const [id, list] of outputs) if (list[0]) m.set(id, { url: list[0].url, video: list[0].video });
    return m;
  }, [outputs]);
  const rows = useMemo(
    () => (all ? catalogRows(all, { used: used ?? undefined, stills, curatedOrder: curated?.map((e) => e.id) }) : []),
    [all, used, stills, curated],
  );
  const fav = useModelFavourites();
  const sections = useMemo(() => catalogSections(rows, { favourites: fav.ids }), [rows, fav.ids]);
  const favSet = useMemo(() => new Set(fav.ids ?? []), [fav.ids]);
  const counts = useMemo(() => filterCounts(rows), [rows]);

  const [filters, setFilters] = useState<CatFilters>(NO_FILTERS);
  // the view, the size and the Others section persist per screen on this device (README "Interactions": "The current
  // choice should persist per screen"); read after mount (the server renders the default)
  const [prefs, setPrefs] = useState<Prefs>({ layout: "grid", z: DEFAULT_Z, others: false });
  useEffect(() => {
    const p = readPrefs();
    queueMicrotask(() => setPrefs(p));
  }, []);
  const save = useCallback((p: Prefs) => {
    setPrefs(p);
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify(p));
    } catch {}
  }, []);

  const flip = <T,>(list: readonly T[], t: T): T[] => (list.includes(t) ? list.filter((x) => x !== t) : [...list, t]);
  const stripSwitch = useMemo(
    () => (
      <Segmented
        label="Workflows or Models"
        value="playground"
        items={[
          { key: "workflows", label: "Workflows", href: "/workflows" },
          { key: "playground", label: "Models", href: "/playground" },
        ]}
      />
    ),
    [],
  );
  useStripSwitch(stripSwitch);
  // VT3: the view tools float in the corner (the desktop; the phone's catalogue has none)
  useViewTools(
    phone ? null : <CatalogTools layout={prefs.layout} z={prefs.z} onLayout={(layout) => save({ ...prefs, layout })} onZ={(z) => save({ ...prefs, z: clampZ(z) })} />,
  );

  return (
    <CatalogView
      total={all?.length ?? 0}
      rows={rows}
      sections={rows.length ? sections : undefined}
      others={prefs.others}
      onOthers={() => save({ ...prefs, others: !prefs.others })}
      favs={favSet}
      onStar={fav.toggle}
      counts={counts}
      filters={filters}
      layout={prefs.layout}
      z={prefs.z}
      phone={phone}
      onIn={(t) => setFilters((f) => ({ ...f, ins: flip(f.ins, t) }))}
      onOut={(t) => setFilters((f) => ({ ...f, outs: flip(f.outs, t) }))}
      onUsed={() => setFilters((f) => ({ ...f, used: !f.used }))}
      onClear={() => setFilters(NO_FILTERS)}
      onProvider={(pv) => setFilters((f) => ({ ...f, providers: flip(f.providers, pv) }))}
      onJson={() => setFilters((f) => ({ ...f, json: !f.json }))}
      onFree={() => setFilters((f) => ({ ...f, free: !f.free }))}
      onQuery={(q) => setFilters((f) => ({ ...f, q }))}
    />
  );
}

"use client";

// The Playground's models catalogue /playground. ONE catalogue over every provider (GET /api/models?providers=all — media
// models, chat models, the GPU worker), by FAMILY, newest version first (PG1, Adam 2026-11-29 — the approved prototype;
// docs/changes/2026-11-29-playground-families.md; the families and their order: lib/models/families.ts).
// Desktop: the Filters rail (220 px glass: Input Text · Image · Video · Audio; Output Image · Video · Audio · Text; "Used
// in my workflows"; Provider (one row per provider, with counts); while any language model is in play "Language models"
// (JSON answers · Free); "Clear"), the title row ("Models" + "889 models · showing N in F families", then on the right
// "Your runs" (/playground/runs — every Playground run), the view switch and "Search models"), then the families in one of two views the user picks (remembered on this device):
//   A · Families list   — one row per family (its mark, name, "<maker> · N versions", "Newest <version>" + its price and
//                         date, the output kinds, a chevron); a row opens in place on its versions, newest first (name +
//                         New, the date, input → output, the price + the provider's badge, ★, Try); 12 shown, then
//                         "Show all N".
//   B · Family sections — each family a section head with its newest versions as small cards (4, then a "+N Show all"
//                         card that opens the rest).
// Sections in both: Favourites (the user's ★ versions, the order starred), Featured (families.ts PLAYGROUND_FEATURED),
// All families. The filters keep a version when it matches (catalogView.matchesFilters); a family shows while any of its
// versions does. A search word that names the family keeps all its versions (closed in A); one that names versions keeps
// those and opens the family in A. Try and a card open the model's page (a chat model's /playground/llm/<id>, the face
// swap's the Studio) — nothing runs from the list.
// Phone: one sideways row of 36 px toggles (the filters), the meta row with Clear (only while a filter is on), then the
// search + the view switch, one column.

import Link from "next/link";
import { Suspense, memo, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useIsPhone } from "@/lib/useIsPhone";
import { useBackState } from "@/lib/ui/useBackState";
import {
  ARROW_PATH,
  CAT_COPY,
  CHECK_PATH,
  IN_TYPES,
  NO_FILTERS,
  OUT_TYPES,
  TYPE_ICON,
  WORKFLOW_PATH,
  catalogRows,
  filterCounts,
  matchesFilters,
  priceLine,
  type CatFilters,
  type CatRow,
  type FilterCounts,
  type InType,
  type OutType,
} from "@/components/playground/catalogView";
import { PROVIDERS, PROVIDER_LIST, type ProviderId } from "@/lib/providers";
import { RUNS_HREF } from "@/components/playground/modelPageView";
import { dayLabel, groupFamilies, isFeatured, isRecent, type FamilyBlock, type ModelFamily } from "@/lib/models/families";
import { monogram } from "@/lib/models/videoPicker";
import { useAccountOutputs, useCatalogLists, useUsedCounts } from "@/components/playground/usePlaygroundData";
import { useModelFavourites } from "@/components/playground/useFavourites";
import Star from "@/components/playground/Star";
import { NewModelsButton } from "@/components/playground/NewModels";

const PREF_KEY = "rs.playground.catalog";
/** the two views (A · Families list, B · Family sections) */
export type CatView = "families" | "sections";
const VIEWS: readonly { id: CatView; label: string; icon: string }[] = [
  { id: "families", label: CAT_COPY.viewFamilies, icon: "M4 6h16 M4 12h16 M4 18h16" },
  { id: "sections", label: CAT_COPY.viewSections, icon: "M4 5h16 M4 10h7v9H4z M13 10h7v9h-7z" },
];
/** A: versions shown before "Show all" (a family of at most A_LIMIT + 2 shows them all) · B: cards before the "+N" card */
export const A_LIMIT = 12;
export const B_LIMIT = 4;
const KIND_ORDER = ["Image", "Video", "Audio", "Text", "3D"] as const;
const SEARCH_PATH = "M11 4.5a6.5 6.5 0 1 1 0 13a6.5 6.5 0 0 1 0-13z M20 20l-4.2-4.2";

function Icon({ d, size, stroke = 1.9, className }: { d: string; size: number; stroke?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d={d} />
    </svg>
  );
}

/** the quiet provider badge (beside the price): its short name, "Served by <name>" on hover */
function Prov({ p }: { p: ProviderId }) {
  return (
    <span className="pg-prov" data-provider={p} title={CAT_COPY.providerTitle(PROVIDERS[p].name)}>
      {PROVIDERS[p].badge}
    </span>
  );
}

/** input icon(s) → output icon + the capability */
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

function Price({ r }: { r: CatRow }) {
  return (
    <span className="pg-price">
      {r.price.main && <b>{r.price.main}</b>}
      <span className="u">{r.price.unit}</span>
    </span>
  );
}

/** "Added 5 Nov 2026" / "Released 2 Oct 2026" — nothing when the day is unknown */
function When({ r }: { r: CatRow }) {
  return r.date ? (
    <span className="pg-when">
      {r.date.word} {dayLabel(r.date.ymd)}
    </span>
  ) : null;
}

/** the "New" tag: dated less than 14 days ago */
function New({ r, now }: { r: CatRow; now: number }) {
  return r.date && isRecent(r.date.ymd, now) ? (
    <span className="pg-new" title={CAT_COPY.newTitle(r.date.word)}>
      {CAT_COPY.newTag}
    </span>
  ) : null;
}

/** used in the account's workflows: the workflow icon + the count */
function Used({ r }: { r: CatRow }) {
  return r.used > 0 ? (
    <span className="pg-used" title={CAT_COPY.usedTitle(r.used)}>
      <Icon d={WORKFLOW_PATH} size={10} stroke={2.2} />
      {r.used}
    </span>
  ) : null;
}

/** the family's mark (public/studio/marks/<file>; a one-colour mark inverts in dark), else its monogram */
function Mark({ f, small }: { f: ModelFamily; small?: boolean }) {
  return f.mark ? (
    <span className={`pg-mk${small ? " sm" : ""}`} aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className={f.mono ? "mono" : undefined} src={`/studio/marks/${f.mark}`} alt="" draggable={false} />
    </span>
  ) : (
    <span className={`pg-mk mg${small ? " sm" : ""}`} aria-hidden>
      {monogram(f.name)}
    </span>
  );
}

/** the output kinds a family's versions make */
function Kinds({ vs }: { vs: readonly CatRow[] }) {
  const kinds = KIND_ORDER.filter((k) => vs.some((r) => r.cap.out === k));
  return (
    <span className="pg-kinds">
      {kinds.map((k) => (
        <span key={k} className="kind">
          <Icon d={TYPE_ICON[k]} size={11} />
          {k}
        </span>
      ))}
    </span>
  );
}

const famLine = (f: ModelFamily, n: number) => [f.maker, CAT_COPY.versions(n)].filter(Boolean).join(" · ");

type RowProps = { r: CatRow; fav: boolean; onStar: (id: string) => void; now: number };

/** A · a version row: name (+ New, used) · date · input → output · price + badge · ★ · Try */
const VersionRow = memo(function VersionRow({ r, fav, onStar, now }: RowProps) {
  return (
    <div className="pg-vrow" data-model={r.shownId}>
      <span className="vn">
        <Link href={r.href} title={r.forLine ?? r.name}>
          {r.vname}
        </Link>
        <New r={r} now={now} />
        <Used r={r} />
      </span>
      <span className="dt">
        <When r={r} />
      </span>
      <span className="task">
        <Does r={r} size={13} />
      </span>
      <span className="pp">
        <Price r={r} />
        <Prov p={r.provider} />
      </span>
      <span className="act">
        <Star on={fav} onStar={() => onStar(r.id)} className="pg-vstar" />
        <Link href={r.href} className="pg-try" aria-label={CAT_COPY.tryLabel(r.vname, r.cap.cap)}>
          {CAT_COPY.try}
        </Link>
      </span>
    </div>
  );
});

/** B · a version card: input → output · name (+ New, used) · date · price + badge; the card opens the model, ★ beside */
const VersionCard = memo(function VersionCard({ r, fav, onStar, now }: RowProps) {
  return (
    <div className="pg-card" data-model={r.shownId}>
      <Link href={r.href} className="in" title={r.forLine ?? r.name} aria-label={`${r.vname} · ${r.cap.cap} · ${priceLine(r.price)}`}>
        <span className="task">
          <Does r={r} size={12} />
        </span>
        <span className="cn">
          <span className="t">{r.vname}</span>
          <New r={r} now={now} />
          <Used r={r} />
        </span>
        <When r={r} />
        <span className="pr">
          <Price r={r} />
          <Prov p={r.provider} />
        </span>
      </Link>
      <Star on={fav} onStar={() => onStar(r.id)} className="pg-cstar" />
    </div>
  );
});

function Box({ on }: { on: boolean }) {
  return <span className={`box${on ? " on" : ""}`}>{on && <Icon d={CHECK_PATH} size={10} stroke={3.2} />}</span>;
}

/** the view switch: two icon segments, "Families list" · "Family sections" */
export function ViewSwitch({ view, onView, phone }: { view: CatView; onView?: (v: CatView) => void; phone?: boolean }) {
  return (
    <div className={`hl-segc pg-vsw${phone ? " s36" : ""}`} role="group" aria-label={CAT_COPY.viewLabel}>
      {VIEWS.map((v) => {
        const on = v.id === view;
        return (
          <button key={v.id} type="button" className={on ? "on" : undefined} aria-pressed={on} aria-label={v.label} title={v.label} data-view={v.id} onClick={() => onView?.(v.id)}>
            <Icon d={v.icon} size={phone ? 17 : 15} stroke={1.8} />
          </button>
        );
      })}
    </div>
  );
}

export type CatalogViewProps = {
  total: number;
  /** the catalog's rows (the filter counts are theirs) */
  rows: readonly CatRow[];
  /** the user's favourites, the order starred (the Favourites section) and the ★ */
  favourites?: readonly string[] | null;
  onStar?: (id: string) => void;
  counts: FilterCounts;
  filters: CatFilters;
  view: CatView;
  onView?: (v: CatView) => void;
  phone: boolean;
  onIn: (t: InType) => void;
  onOut: (t: OutType) => void;
  onUsed: () => void;
  onClear: () => void;
  /** the Provider rows, the language models' two (JSON answers · Free), the search */
  onProvider?: (p: ProviderId) => void;
  onJson?: () => void;
  onFree?: () => void;
  onQuery?: (q: string) => void;
  /** "now" for the New tag (the golden pins it; the page reads the clock) */
  now?: number;
  /** A: the families open at first paint (the golden) */
  initialOpen?: readonly string[];
  /** MU1: the title row's own tools after "Your runs" (the page: the owner's New models; the golden: none) */
  tools?: ReactNode;
};

function Chev({ open }: { open: boolean }) {
  return <Icon d="M9 6l6 6-6 6" size={16} stroke={2} className={`chev${open ? " open" : ""}`} />;
}

const noStar = () => {};
type Shown = { block: FamilyBlock<CatRow>; vs: CatRow[]; hit: boolean };
const words = (q: string) => q.toLowerCase().split(/\s+/).filter(Boolean);
const famHay = (f: ModelFamily) => `${f.name} ${f.maker}`.toLowerCase();
const rowHay = (r: CatRow) => [r.vname, r.name, r.shownId, r.developer, r.cap.cap, r.forLine ?? ""].join(" ").toLowerCase();

/** The families that show: each with its versions the filters keep; with a search, a family whose name / maker holds every
 *  word keeps all of them (`hit` false), else the versions that hold every word with the family's words (`hit` true). */
export function visibleFamilies(blocks: readonly FamilyBlock<CatRow>[], f: CatFilters): Shown[] {
  const ws = words(f.q ?? "");
  const nq = { ...f, q: "" };
  const out: Shown[] = [];
  for (const block of blocks) {
    const ok = block.versions.filter((r) => matchesFilters(r, nq));
    if (!ok.length) continue;
    if (!ws.length) {
      out.push({ block, vs: ok, hit: false });
      continue;
    }
    const hf = famHay(block.family);
    if (ws.every((w) => hf.includes(w))) {
      out.push({ block, vs: ok, hit: false });
      continue;
    }
    const vs = ok.filter((r) => {
      const h = `${hf} ${rowHay(r)}`;
      return ws.every((w) => h.includes(w));
    });
    if (vs.length) out.push({ block, vs, hit: true });
  }
  return out;
}

/** The catalogue's markup, pure (scripts/models-page-golden.mts renders it). */
export function CatalogView(p: CatalogViewProps) {
  const onStar = p.onStar ?? noStar;
  const favIds = p.favourites ?? null;
  const favSet = useMemo(() => new Set(favIds ?? []), [favIds]);
  const [clock] = useState(() => Date.now());
  const now = p.now ?? clock;
  const q = p.filters.q ?? "";
  const blocks = useMemo(() => groupFamilies(p.rows), [p.rows]);
  const shown = useMemo(() => visibleFamilies(blocks, p.filters), [blocks, p.filters]);
  // the Favourites: the starred versions the filters and the search keep, the order starred
  const favRows = useMemo(() => {
    if (!favIds?.length) return [];
    const byId = new Map(p.rows.map((r) => [r.id, r]));
    const ws = words(q);
    const nq = { ...p.filters, q: "" };
    return favIds.flatMap((id) => {
      const r = byId.get(id);
      if (!r || !matchesFilters(r, nq)) return [];
      const h = `${famHay(r.version.family)} ${rowHay(r)}`;
      return ws.every((w) => h.includes(w)) ? [r] : [];
    });
  }, [favIds, p.rows, p.filters, q]);

  // A: the families opened by a click; those a search opened and a click closed (for this search only); "Show all"
  const [opened, setOpened] = useBackState<ReadonlySet<string>>("catalog-open", () => new Set(p.initialOpen ?? []));
  const [closed, setClosed] = useState<{ q: string; keys: ReadonlySet<string> }>({ q: "", keys: new Set() });
  const [allA, setAllA] = useState<ReadonlySet<string>>(() => new Set());
  // B: the families whose cards all show
  const [openB, setOpenB] = useState<ReadonlySet<string>>(() => new Set());
  const add = (set: ReadonlySet<string>, k: string) => new Set([...set, k]);
  const drop = (set: ReadonlySet<string>, k: string) => new Set([...set].filter((x) => x !== k));
  const closedNow = closed.q === q ? closed.keys : new Set<string>();
  const isOpen = (s: Shown) => opened.has(s.block.family.key) || (s.hit && !closedNow.has(s.block.family.key));
  const toggle = (s: Shown) => {
    const k = s.block.family.key;
    if (isOpen(s)) {
      setOpened((o) => drop(o, k));
      if (q.trim()) setClosed({ q, keys: add(closedNow, k) });
    } else {
      setOpened((o) => add(o, k));
      if (closedNow.has(k)) setClosed({ q, keys: drop(closedNow, k) });
    }
  };

  const nVersions = shown.reduce((n, s) => n + s.vs.length, 0);
  const meta = CAT_COPY.famMeta(p.total, nVersions, shown.length);
  const anyOn =
    p.filters.ins.length > 0 || p.filters.outs.length > 0 || p.filters.used || (p.filters.providers?.length ?? 0) > 0 || !!p.filters.json || !!p.filters.free || !!q.trim();
  // the language models' two filters show while any of them is in play (none filtered away by the Provider rows)
  const llmsInPlay = (p.counts.providers?.openrouter ?? 0) > 0 && (!(p.filters.providers?.length) || p.filters.providers.includes("openrouter"));
  const search = p.onQuery ? (
    <label className="pg-search">
      <Icon d={SEARCH_PATH} size={14} stroke={2} />
      <input
        type="search"
        value={q}
        placeholder={CAT_COPY.search}
        title={CAT_COPY.searchHint}
        aria-label={CAT_COPY.search}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => p.onQuery?.(e.target.value)}
      />
    </label>
  ) : null;
  const sw = <ViewSwitch view={p.view} onView={p.onView} phone={p.phone} />;

  // ── A · Families list ──
  const famRow = (s: Shown) => {
    const f = s.block.family;
    const open = isOpen(s);
    const top = s.vs[0];
    const all = allA.has(f.key) || s.vs.length <= A_LIMIT + 2;
    const list = all ? s.vs : s.vs.slice(0, A_LIMIT);
    const vid = `pg-v-${f.key.replace(/[^a-z0-9]+/gi, "-")}`;
    return (
      <div key={f.key} className={`pg-fam${open ? " open" : ""}`} data-family={f.key}>
        <button type="button" className="pg-fhead" aria-expanded={open} aria-controls={open ? vid : undefined} onClick={() => toggle(s)}>
          <Mark f={f} />
          <span className="fname">
            <b>{f.name}</b>
            <span>{famLine(f, s.vs.length)}</span>
          </span>
          <span className="newest">
            <span className="v">
              <i>{CAT_COPY.newest}</i>
              {top.vname}
              <New r={top} now={now} />
            </span>
            <span className="pl">
              <Price r={top} />
              <When r={top} />
            </span>
          </span>
          <Kinds vs={s.vs} />
          <Chev open={open} />
        </button>
        {open && (
          <div className="pg-vers" id={vid}>
            {list.map((r) => (
              <VersionRow key={r.id} r={r} fav={favSet.has(r.id)} onStar={onStar} now={now} />
            ))}
            {!all && (
              <button type="button" className="pg-more" onClick={() => setAllA((a) => add(a, f.key))}>
                {CAT_COPY.showAll(s.vs.length)}
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  // ── B · Family sections ──
  const famSec = (s: Shown) => {
    const f = s.block.family;
    const all = openB.has(f.key) || (s.hit && s.vs.length <= A_LIMIT);
    const list = all ? s.vs : s.vs.slice(0, B_LIMIT);
    const rest = s.vs.length - list.length;
    return (
      <section key={f.key} className="pg-bsec" aria-label={f.name} data-family={f.key}>
        <div className="pg-bhead">
          <Mark f={f} small />
          <span className="fname">
            <b>{f.name}</b>
            <span>{famLine(f, s.vs.length)}</span>
          </span>
          <Kinds vs={s.vs} />
        </div>
        <div className={`pg-cards${all ? " all" : ""}`}>
          {list.map((r) => (
            <VersionCard key={r.id} r={r} fav={favSet.has(r.id)} onStar={onStar} now={now} />
          ))}
          {rest > 0 ? (
            <button type="button" className="pg-plus" aria-label={CAT_COPY.showAllOf(s.vs.length, f.name)} onClick={() => setOpenB((o) => add(o, f.key))}>
              <b>+{rest}</b>
              <span>{CAT_COPY.showAllShort}</span>
            </button>
          ) : openB.has(f.key) && s.vs.length > B_LIMIT ? (
            <button type="button" className="pg-plus" onClick={() => setOpenB((o) => drop(o, f.key))}>
              <b>−</b>
              <span>{CAT_COPY.showLess}</span>
            </button>
          ) : null}
        </div>
      </section>
    );
  };

  const sections = p.view === "sections";
  const head = (key: string, label: string, n: number) => (
    <div className="pg-sec" data-section={key}>
      <span className="t">{label}</span>
      <span className="n">{n.toLocaleString("en-US")}</span>
    </div>
  );
  const featured = shown.filter((s) => isFeatured(s.block.family.key));
  const rest = shown.filter((s) => !isFeatured(s.block.family.key));
  const body: ReactNode = !p.rows.length ? null : !shown.length && !favRows.length ? (
      <div className="pg-empty">
        <span className="tile">
          <Icon d={SEARCH_PATH} size={24} stroke={1.8} />
        </span>
        <b>{CAT_COPY.empty}</b>
        {anyOn && (
          <button type="button" className="pg-qbtn" onClick={p.onClear}>
            {CAT_COPY.clear}
          </button>
        )}
      </div>
    ) : (
      <div className={`pg-fams ${sections ? "b" : "a"}`} data-view={p.view}>
        {favRows.length > 0 && (
          <section className="pg-block" data-block="favourites">
            {head("favourites", CAT_COPY.favourites, favRows.length)}
            {sections ? (
              <div className="pg-cards all fav">
                {favRows.map((r) => (
                  <VersionCard key={r.id} r={r} fav onStar={onStar} now={now} />
                ))}
              </div>
            ) : (
              <div className="pg-vers flat">
                {favRows.map((r) => (
                  <VersionRow key={r.id} r={r} fav onStar={onStar} now={now} />
                ))}
              </div>
            )}
          </section>
        )}
        {featured.length > 0 && (
          <section className="pg-block" data-block="featured">
            {head("featured", CAT_COPY.featured, featured.length)}
            {sections ? featured.map(famSec) : <div className="pg-flist">{featured.map(famRow)}</div>}
          </section>
        )}
        {rest.length > 0 && (
          <section className="pg-block" data-block="families">
            {head("families", CAT_COPY.allFamilies, rest.length)}
            {sections ? rest.map(famSec) : <div className="pg-flist">{rest.map(famRow)}</div>}
          </section>
        )}
      </div>
    );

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
        <div className="pg-ptools">
          {search}
          <Link href={RUNS_HREF} className="pg-qbtn pg-runsl">
            {CAT_COPY.yourRuns}
          </Link>
          {p.tools}
          {sw}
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
          <span className="sp" />
          <Link href={RUNS_HREF} className="pg-qbtn pg-runsl">
            {CAT_COPY.yourRuns}
          </Link>
          {p.tools}
          {sw}
          {search}
        </div>
        {body}
      </div>
    </div>
  );
}

/** the view chosen on this device (A by default); a bad or missing value → A */
function readView(): CatView {
  try {
    const raw = JSON.parse(localStorage.getItem(PREF_KEY) ?? "null") as { view?: unknown } | null;
    return raw?.view === "sections" ? "sections" : "families";
  } catch {
    return "families";
  }
}

/** every provider's models in one catalogue, by family; `canSync` = whether this person may add new models (the page's
 *  read of their agency owner seat — the "New models" button waits for it, the catalogue does not) */
export default function Catalog({ canSync }: { canSync: Promise<boolean> }) {
  const phone = useIsPhone();
  const { all, curatedIds } = useCatalogLists();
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
    () => (all ? catalogRows(all, { used: used ?? undefined, stills, curatedOrder: curatedIds ?? undefined }) : []),
    [all, used, stills, curatedIds],
  );
  const fav = useModelFavourites();
  const counts = useMemo(() => filterCounts(rows), [rows]);

  // BK1: Back from a model finds the filters, the search and the opened families
  const [filters, setFilters] = useBackState<CatFilters>("catalog", NO_FILTERS);
  // the view persists on this device; read after mount (the server renders the default, A)
  const [view, setView] = useState<CatView>("families");
  useEffect(() => {
    const v = readView();
    queueMicrotask(() => setView(v));
  }, []);
  const pick = useCallback((v: CatView) => {
    setView(v);
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify({ view: v }));
    } catch {}
  }, []);

  const flip = <T,>(list: readonly T[], t: T): T[] => (list.includes(t) ? list.filter((x) => x !== t) : [...list, t]);

  return (
    <CatalogView
      total={all?.length ?? 0}
      rows={rows}
      favourites={fav.ids}
      onStar={fav.toggle}
      counts={counts}
      filters={filters}
      view={view}
      onView={pick}
      phone={phone}
      onIn={(t) => setFilters((f) => ({ ...f, ins: flip(f.ins, t) }))}
      onOut={(t) => setFilters((f) => ({ ...f, outs: flip(f.outs, t) }))}
      onUsed={() => setFilters((f) => ({ ...f, used: !f.used }))}
      onClear={() => setFilters(NO_FILTERS)}
      onProvider={(pv) => setFilters((f) => ({ ...f, providers: flip(f.providers, pv) }))}
      onJson={() => setFilters((f) => ({ ...f, json: !f.json }))}
      onFree={() => setFilters((f) => ({ ...f, free: !f.free }))}
      onQuery={(q) => setFilters((f) => ({ ...f, q }))}
      tools={
        <Suspense fallback={null}>
          <NewModelsButton phone={phone} canSync={canSync} />
        </Suspense>
      }
    />
  );
}

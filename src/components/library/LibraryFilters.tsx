"use client";

// The Library page's Filters button (FL2, 2026-12-14): Saved's (ui/filters/Filters.tsx) with the Library's sections — Added by
// (team mode), Model (Pictures only), Added. The rules: libraryFilterModel.ts; the state lives in the page's URL
// (useLibraryBody `filters`).

import { DateFilter, FiltersButton, PersonFilter, RowFilter, type FilterRow } from "@/components/ui/filters/Filters";
import { togglePerson } from "@/lib/filters/people";
import { ModelSearchField, NoModelMatch, useMenuModels } from "./ModelList";
import { FILTERS_NONE, NO_MODEL, filtersOn, type LibraryFilters } from "./libraryFilterModel";
import { LIB_COPY, type LibCharacter } from "./libraryModel";

/** the models as every menu of them shows them: her photo before her name, the ticked ones first (the order taken as it
 *  opens), « Search models » past 8 */
function ModelSection({ models, picked, onToggle }: { models: readonly LibCharacter[]; picked: readonly string[]; onToggle: (key: string) => void }) {
  const m = useMenuModels(true, models, picked);
  return (
    <RowFilter
      label={LIB_COPY.filterModel}
      rows={m.list.map((c) => ({ key: c.id, label: c.name, avatar: c.photo, letter: (c.name.trim()[0] ?? "?").toUpperCase() }))}
      picked={picked}
      onPick={onToggle}
      top={
        m.search ? (
          <>
            <ModelSearchField q={m.q} onQ={m.setQ} autoFocus={false} />
            {m.none && <NoModelMatch />}
          </>
        ) : undefined
      }
      last={{ key: NO_MODEL, label: LIB_COPY.filterNoModel }}
    />
  );
}

export type LibraryFiltersProps = {
  value: LibraryFilters;
  onChange: (f: LibraryFilters) => void;
  /** the Added by rows (lib/filters/people peopleRowsOf); null = no section (no team) */
  people: readonly FilterRow[] | null;
  /** the Model rows; null = no section (a model's folder, All outfits) */
  models: readonly LibCharacter[] | null;
  phone: boolean;
};
export function LibraryFiltersButton({ value, onChange, people, models, phone }: LibraryFiltersProps) {
  return (
    <FiltersButton count={filtersOn(value)} onClear={() => onChange(FILTERS_NONE)} phone={phone}>
      {people && <PersonFilter label={LIB_COPY.addedBy} people={people} picked={value.who} onToggle={(k) => onChange({ ...value, who: togglePerson(value.who, k) })} />}
      {models && <ModelSection models={models} picked={value.models} onToggle={(k) => onChange({ ...value, models: togglePerson(value.models, k) })} />}
      <DateFilter label={LIB_COPY.added} value={value.when} onPick={(when) => onChange({ ...value, when })} />
    </FiltersButton>
  );
}

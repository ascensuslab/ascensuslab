"use client";

// The Library page's one filter (FL3, 2026-12-14): "Added by ▾", who added the pictures, on the app's dropdown
// (trending/TrendingFilter.tsx Drop). Team mode only; the people: lib/filters/people.ts; the choice lives in the page's
// URL (`who`, LibraryPage).

import { Drop, MenuRow } from "@/components/trending/TrendingFilter";
import type { PersonRow } from "@/lib/filters/people";
import { LIB_COPY } from "./libraryModel";

const letterOf = (name: string) => (name.trim()[0] ?? "").toUpperCase();

export default function AddedByDrop({ people, who, onPick, phone }: { people: readonly PersonRow[]; who: string | null; onPick: (id: string | null) => void; phone: boolean }) {
  const one = people.find((p) => p.key === who);
  return (
    <Drop label={one?.label ?? LIB_COPY.addedBy} letter={one && letterOf(one.label)} chosen={!!one} title={LIB_COPY.addedByTip} control="added-by" phone={phone}>
      {(close) =>
        [null, ...people].map((p) => (
          <MenuRow
            key={p?.key ?? "all"}
            on={p?.key === one?.key}
            letter={p ? letterOf(p.label) : undefined}
            label={p?.label ?? LIB_COPY.everyone}
            data={p?.key ?? "all"}
            onPick={() => {
              onPick(p?.key ?? null);
              close();
            }}
          />
        ))
      }
    </Drop>
  );
}

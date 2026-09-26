"use client";

// Woman / Man as the Stone pill seg (App Screens `screen=character`: track --surface-3, padding 3,
// the active one --text on --ground 600) — the character page's panel and the New character dialog.

import type { WanGender } from "@/lib/wan/types";
import { GENDERS } from "./characterUi";

export default function GenderSeg({
  value,
  onChange,
  disabled,
}: {
  value: WanGender;
  onChange: (g: WanGender) => void;
  disabled?: boolean;
}) {
  return (
    <div className="st-gseg" role="radiogroup" aria-label="gender">
      {GENDERS.map((g) => (
        <button
          key={g.value}
          type="button"
          role="radio"
          aria-checked={g.value === value}
          className={g.value === value ? "on" : undefined}
          disabled={disabled}
          onClick={() => g.value !== value && onChange(g.value)}
        >
          {g.label}
        </button>
      ))}
    </div>
  );
}

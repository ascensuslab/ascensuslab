"use client";

// rs-native renderer for a worker-parameter override surface — replaces the
// legacy ParamSurface's expanding <details> boxes with ALWAYS-OPEN groups
// (Daniel: "same UX as the normal generation, no weird boxes").
// Override semantics preserved EXACTLY: an untouched control sends nothing and
// the worker uses its baked tuned value (shown as placeholder); seed is random
// unless pinned; a footer line counts changes and offers reset.

import { useState } from "react";
import type { ParamSpec } from "@/lib/param-spec";
import { Group } from "@/components/studio/Inspector";
import { Check, Hint, Input, Label, ParamRow, Select, Textarea } from "@/components/ui/fields";
import { Chip } from "@/components/ui/chips";

/** UI slider bounds for one param. Deliberately NOT the spec's min/max: those
 *  are the ComfyUI node's limits (expand −16384…16384, steps …10000) and make
 *  an unusable slider. The tab supplies human ranges instead. */
export type ParamRange = { min: number; max: number; step: number };

type Props = {
  spec: ParamSpec[];
  overrides: Record<string, unknown>;
  onOverrides: (next: Record<string, unknown>) => void;
  groupOrder?: string[]; // "" = root group; unlisted groups append alphabetically
  groupLabels?: Record<string, string>;
  ranges?: Record<string, ParamRange>; // param → slider bounds; absent = text input
};

const groupOf = (param: string) => (param.includes(".") ? param.split(".", 1)[0] : "");
const leafOf = (param: string) => (param.includes(".") ? param.slice(param.indexOf(".") + 1) : param);

/** Snap to the step grid and drop float noise — a range input happily yields
 *  2.2000000000000006, which looks wrong AND would never equal the default. */
function snap(v: number, step: number): number {
  const decimals = (String(step).split(".")[1] ?? "").length;
  return Number((Math.round(v / step) * step).toFixed(decimals));
}

export default function RsParamSurface({
  spec,
  overrides,
  onOverrides,
  groupOrder,
  groupLabels,
  ranges,
}: Props) {
  const set = (param: string, value: unknown) => {
    const next = { ...overrides };
    if (value === "" || value === undefined) delete next[param];
    else next[param] = value;
    onOverrides(next);
  };

  const groups = new Map<string, ParamSpec[]>();
  for (const p of spec) {
    const g = groupOf(p.param);
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(p);
  }
  const ordered = [
    ...(groupOrder ?? []).filter((g) => groups.has(g)),
    ...[...groups.keys()].filter((g) => !(groupOrder ?? []).includes(g)).sort(),
  ];

  const changed = Object.keys(overrides).length;

  return (
    <>
      {ordered.map((g) => (
        <Group key={g || "general"} title={groupLabels?.[g] ?? (g === "" ? "General" : g)}>
          {groups.get(g)!.map((p) => (
            <Control
              key={p.param}
              spec={p}
              value={overrides[p.param]}
              range={ranges?.[p.param]}
              onSet={set}
            />
          ))}
        </Group>
      ))}
      {changed > 0 && (
        <Hint>
          {changed} parameter{changed === 1 ? "" : "s"} changed from the tuned defaults ·{" "}
          <a onClick={() => onOverrides({})} style={{ cursor: "pointer" }}>
            reset all
          </a>
        </Hint>
      )}
    </>
  );
}

function Control({
  spec,
  value,
  range,
  onSet,
}: {
  spec: ParamSpec;
  value: unknown;
  range?: ParamRange;
  onSet: (param: string, value: unknown) => void;
}) {
  const name = leafOf(spec.param);
  const hint = [
    spec.min != null || spec.max != null ? `${spec.min ?? "…"}–${spec.max ?? "…"}` : null,
    spec.note || null,
  ]
    .filter(Boolean)
    .join(" · ");

  if (spec.type === "BOOLEAN") {
    const cur = typeof value === "boolean" ? value : (spec.default as boolean);
    return (
      <div style={{ marginBottom: 8 }} title={hint}>
        <Check
          on={!!cur}
          onChange={(v) => onSet(spec.param, v === spec.default ? "" : v)}
        >
          {name}
        </Check>
      </div>
    );
  }

  if (spec.type === "COMBO" && spec.options) {
    return (
      <div style={{ marginBottom: 8 }} title={hint}>
        <Label>{name}</Label>
        <Select
          value={typeof value === "string" ? value : String(spec.default ?? "")}
          onChange={(e) => onSet(spec.param, e.target.value === spec.default ? "" : e.target.value)}
        >
          {spec.options.map((o) => (
            <option key={o} value={o}>
              {o}
              {o === spec.default ? " (default)" : ""}
            </option>
          ))}
        </Select>
      </div>
    );
  }

  // Seed is random unless pinned: no override sent → a fresh seed per run.
  if (spec.param === "seed") {
    const pinned = value !== undefined;
    return (
      <div style={{ marginBottom: 8 }} title="empty or -1 = new random seed every run">
        <Label>{name}</Label>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <Input
            className="rs-mono"
            inputMode="numeric"
            placeholder="random"
            value={pinned ? String(value) : ""}
            onChange={(e) => {
              const v = e.target.value;
              if (v === "" || Number(v) < 0) onSet(spec.param, "");
              else onSet(spec.param, Math.floor(Number(v)));
            }}
          />
          {pinned ? (
            <Chip outline onClick={() => onSet(spec.param, "")}>
              ↻ random
            </Chip>
          ) : (
            <span style={{ fontSize: "var(--rs-t-meta)", color: "var(--rs-text-faint)", whiteSpace: "nowrap" }}>
              random each run
            </span>
          )}
        </div>
      </div>
    );
  }

  if (spec.type === "INT" || spec.type === "FLOAT") {
    // Slider whenever the tab supplied bounds — the same ParamRow the Compose
    // and Engine tabs use. Untouched still means "send nothing": the thumb
    // rests on the tuned default, and dragging back onto it clears the
    // override again so the footer's change count stays honest.
    if (range) {
      const def = Number(spec.default);
      const cur = typeof value === "number" ? value : def;
      // The generic hint would show the SCHEMA's min–max (ComfyUI node limits,
      // e.g. expand −16384…16384) and contradict the control it sits on.
      const rangeHint = [`${range.min}–${range.max}`, spec.note || null]
        .filter(Boolean)
        .join(" · ");
      return (
        <div title={rangeHint}>
          <ParamRow
            label={name}
            value={Number.isFinite(cur) ? cur : range.min}
            min={range.min}
            max={range.max}
            step={range.step}
            onChange={(v) => {
              const next = snap(v, range.step);
              onSet(spec.param, next === def ? "" : next);
            }}
          />
        </div>
      );
    }
    return (
      <div style={{ marginBottom: 8 }} title={hint}>
        <Label>{name}</Label>
        <NumOverride
          value={value}
          placeholder={`${spec.default ?? ""} (default)`}
          onCommit={(v) => onSet(spec.param, v)}
        />
      </div>
    );
  }

  // STRING — prompts get a textarea, the rest a text input.
  if (spec.param.includes("prompt")) {
    return (
      <div style={{ marginBottom: 8 }} title={hint}>
        <Label>{name}</Label>
        <Textarea
          placeholder={String(spec.default ?? "")}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onSet(spec.param, e.target.value)}
        />
      </div>
    );
  }
  return (
    <div style={{ marginBottom: 8 }} title={hint}>
      <Label>{name}</Label>
      <Input
        placeholder={String(spec.default ?? "")}
        value={typeof value === "string" ? value : ""}
        onChange={(e) => onSet(spec.param, e.target.value)}
      />
    </div>
  );
}

/** Numeric override field that survives in-progress typing. Parsing on every
 *  keystroke turned "0." into 0 and re-rendered the field without the dot, so a
 *  decimal could never be entered, and a lone "." committed NaN and rendered as
 *  "NaN". The draft holds the raw string while focused and only finite values
 *  are committed. Empty clears the override — which is why NumInput, whose
 *  value is a required number, can't be dropped in here. */
function NumOverride({
  value,
  placeholder,
  onCommit,
}: {
  value: unknown;
  placeholder: string;
  onCommit: (v: number | "") => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = value === undefined ? "" : String(value);
  return (
    <Input
      className="rs-mono"
      inputMode="decimal"
      placeholder={placeholder}
      value={draft ?? shown}
      onFocus={() => setDraft(shown)}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        if (raw.trim() === "") {
          onCommit("");
          return;
        }
        const n = Number(raw);
        if (Number.isFinite(n)) onCommit(n);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

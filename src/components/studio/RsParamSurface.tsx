"use client";

// rs-native renderer for a worker-parameter override surface — replaces the
// legacy ParamSurface's expanding <details> boxes with ALWAYS-OPEN groups
// (Daniel: "same UX as the normal generation, no weird boxes").
// Override semantics preserved EXACTLY: an untouched control sends nothing and
// the worker uses its baked tuned value (shown as placeholder); seed is random
// unless pinned; a footer line counts changes and offers reset.

import type { ParamSpec } from "@/lib/param-spec";
import { Group } from "@/components/studio/Inspector";
import { Check, Hint, Input, Label, Select, Textarea } from "@/components/ui/fields";
import { Chip } from "@/components/ui/chips";

type Props = {
  spec: ParamSpec[];
  overrides: Record<string, unknown>;
  onOverrides: (next: Record<string, unknown>) => void;
  groupOrder?: string[]; // "" = root group; unlisted groups append alphabetically
  groupLabels?: Record<string, string>;
};

const groupOf = (param: string) => (param.includes(".") ? param.split(".", 1)[0] : "");
const leafOf = (param: string) => (param.includes(".") ? param.slice(param.indexOf(".") + 1) : param);

export default function RsParamSurface({ spec, overrides, onOverrides, groupOrder, groupLabels }: Props) {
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
            <Control key={p.param} spec={p} value={overrides[p.param]} onSet={set} />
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
  onSet,
}: {
  spec: ParamSpec;
  value: unknown;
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
    return (
      <div style={{ marginBottom: 8 }} title={hint}>
        <Label>{name}</Label>
        <Input
          className="rs-mono"
          inputMode="decimal"
          placeholder={`${spec.default ?? ""} (default)`}
          value={value === undefined ? "" : String(value)}
          onChange={(e) => onSet(spec.param, e.target.value === "" ? "" : Number(e.target.value))}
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

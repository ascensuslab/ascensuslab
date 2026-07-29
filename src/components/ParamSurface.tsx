"use client";

import type { ParamSpec } from "@/lib/param-spec";

// Generic renderer for a generated worker-parameter surface (Phase N).
// Groups dotted params, shows the graph's tuned value as placeholder/default —
// an untouched control sends nothing and the worker uses its baked value.
// Used by the faceswap tab and the /video admin page.

type Props = {
  spec: ParamSpec[];
  overrides: Record<string, unknown>;
  onOverrides: (next: Record<string, unknown>) => void;
  groupOrder?: string[]; // "" = root group; unlisted groups append alphabetically
  groupLabels?: Record<string, string>;
};

function groupOf(param: string): string {
  return param.includes(".") ? param.split(".", 1)[0] : "";
}

function leafOf(param: string): string {
  return param.includes(".") ? param.slice(param.indexOf(".") + 1) : param;
}

export default function ParamSurface({ spec, overrides, onOverrides, groupOrder, groupLabels }: Props) {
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
        <details className="field fsw-group" key={g || "general"} open={g === "" || (groupOrder?.[0] ?? "") === g}>
          <summary>{groupLabels?.[g] ?? (g === "" ? "General" : g)}</summary>
          {groups.get(g)!.map((p) => (
            <Control key={p.param} spec={p} value={overrides[p.param]} onSet={set} />
          ))}
        </details>
      ))}
      {changed > 0 && (
        <p className="cfg-note">
          {changed} parameter{changed === 1 ? "" : "s"} changed from the tuned defaults{" "}
          <button type="button" className="reuse-notice-x" onClick={() => onOverrides({})}>
            reset all
          </button>
        </p>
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
      <label className="preserve fsw-row" title={hint}>
        <input
          type="checkbox"
          checked={!!cur}
          onChange={(e) =>
            onSet(spec.param, e.target.checked === spec.default ? "" : e.target.checked)
          }
        />
        {name}
      </label>
    );
  }

  if (spec.type === "COMBO" && spec.options) {
    return (
      <div className="fsw-row" title={hint}>
        <span className="fsw-name">{name}</span>
        <select
          value={typeof value === "string" ? value : String(spec.default ?? "")}
          onChange={(e) => onSet(spec.param, e.target.value === spec.default ? "" : e.target.value)}
        >
          {spec.options.map((o) => (
            <option key={o} value={o}>
              {o}
              {o === spec.default ? " (default)" : ""}
            </option>
          ))}
        </select>
      </div>
    );
  }

  // Seed is random unless pinned: no override sent → the route rolls a fresh
  // seed per run. Typing -1 (the studio's random convention) or clearing the
  // field goes back to random; the dice button does the same.
  if (spec.param === "seed") {
    const pinned = value !== undefined;
    return (
      <div className="fsw-row" title="empty or -1 = new random seed every run">
        <span className="fsw-name">{name}</span>
        <input
          type="number"
          step={1}
          placeholder="random"
          value={pinned ? String(value) : ""}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "" || Number(v) < 0) onSet(spec.param, "");
            else onSet(spec.param, Math.floor(Number(v)));
          }}
        />
        {pinned ? (
          <button type="button" className="chip" onClick={() => onSet(spec.param, "")}>
            🎲 random
          </button>
        ) : (
          <span className="fsw-seed-state">random each run</span>
        )}
      </div>
    );
  }

  if (spec.type === "INT" || spec.type === "FLOAT") {
    return (
      <div className="fsw-row" title={hint}>
        <span className="fsw-name">{name}</span>
        <input
          type="number"
          step={spec.type === "INT" ? 1 : 0.01}
          min={spec.min ?? undefined}
          max={spec.max ?? undefined}
          placeholder={String(spec.default ?? "")}
          value={value === undefined ? "" : String(value)}
          onChange={(e) => onSet(spec.param, e.target.value === "" ? "" : Number(e.target.value))}
        />
      </div>
    );
  }

  // STRING — prompts get a textarea, the rest a text input.
  if (spec.param.includes("prompt")) {
    return (
      <div className="fsw-row fsw-row-wide" title={hint}>
        <span className="fsw-name">{name}</span>
        <textarea
          rows={2}
          placeholder={String(spec.default ?? "")}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onSet(spec.param, e.target.value)}
        />
      </div>
    );
  }
  return (
    <div className="fsw-row" title={hint}>
      <span className="fsw-name">{name}</span>
      <input
        type="text"
        placeholder={String(spec.default ?? "")}
        value={typeof value === "string" ? value : ""}
        onChange={(e) => onSet(spec.param, e.target.value)}
      />
    </div>
  );
}

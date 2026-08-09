"use client";

// Form primitives — sheet.css .rs-label/.rs-input/.rs-select/.rs-textarea/
// .rs-hint/.rs-seg/.rs-check/.rs-param(+.rs-slider).
// The param slider keeps the designed 3px-track visuals and lays a transparent
// native <input type=range> over them for drag/keyboard/a11y.

import {
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";

export function Label({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return (
    <label className="rs-label" htmlFor={htmlFor}>
      {children}
    </label>
  );
}

export function Input(
  props: InputHTMLAttributes<HTMLInputElement> & { ref?: React.Ref<HTMLInputElement> },
) {
  const { className, ...rest } = props;
  return <input className={["rs-input", className].filter(Boolean).join(" ")} {...rest} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  const { className, children, ...rest } = props;
  return (
    <select className={["rs-select", className].filter(Boolean).join(" ")} {...rest}>
      {children}
    </select>
  );
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const { className, ...rest } = props;
  return <textarea className={["rs-textarea", className].filter(Boolean).join(" ")} {...rest} />;
}

export function Hint({ bad, children }: { bad?: boolean; children: ReactNode }) {
  return <p className={`rs-hint ${bad ? "bad" : ""}`}>{children}</p>;
}

/** Segmented control (Mode t2i/i2i, Model turbo/raw). Active cell fills solid. */
export function Seg<T extends string>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <div className="rs-seg" role="radiogroup" aria-disabled={disabled || undefined}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={o.value === value ? "it on" : "it"}
          disabled={disabled}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Check({
  on,
  onChange,
  children,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  children: ReactNode;
}) {
  return (
    <span
      className={`rs-check ${on ? "on" : ""}`}
      role="checkbox"
      aria-checked={on}
      onClick={() => onChange(!on)}
    >
      <i />
      {children}
    </span>
  );
}

/** Numeric input that tolerates in-progress typing ("0.", "-") and commits
 *  parsed values; shows the canonical value whenever it isn't being edited
 *  (draft-while-focused — no effects, no external-sync race). */
export function NumInput({
  value,
  onValue,
  min,
  max,
  step,
  className,
}: {
  value: number;
  onValue: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      className={["rs-input", "rs-input-num", className].filter(Boolean).join(" ")}
      inputMode="decimal"
      value={draft ?? String(value)}
      step={step}
      onFocus={() => setDraft(String(value))}
      onChange={(e) => {
        setDraft(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value.trim() !== "" && Number.isFinite(n)) {
          onValue(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n)));
        }
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

/** Engine-table row: label (78px) · designed slider · right-aligned numeric. */
export function ParamRow({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  return (
    <div className="rs-param">
      <span>{label}</span>
      <span className="rs-slider-wrap">
        <span className="rs-slider">
          <i style={{ width: `${pct}%` }} />
          <b style={{ left: `${pct}%` }} />
        </span>
        <input
          type="range"
          className="rs-slider-native"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-label={label}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      </span>
      <NumInput value={value} onValue={onChange} min={min} max={max} step={step} />
    </div>
  );
}

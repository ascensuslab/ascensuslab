// Small helpers the recipes share: reading a value deep inside a step's outputs, and a switch read as an outline's
// `when` reads it.
export type Obj = Record<string, unknown>;

/** the value at a path through objects and lists (a number = a list index); anything missing = undefined */
export const get = (o: unknown, ...path: (string | number)[]): unknown => {
  let cur: unknown = o;
  for (const k of path) {
    if (typeof k === "number") {
      if (!Array.isArray(cur)) return undefined;
      cur = cur[k];
    } else {
      if (!cur || typeof cur !== "object" || Array.isArray(cur)) return undefined;
      cur = (cur as Obj)[k];
    }
  }
  return cur;
};

/** a switch: false / empty / "false" / 0 / [] / missing = off */
export const on = (v: unknown): boolean => {
  if (v === undefined || v === null) return false;
  if (typeof v === "boolean") return v;
  if (typeof v === "string") return v.trim() !== "" && v.trim().toLowerCase() !== "false";
  if (typeof v === "number") return v !== 0 && !Number.isNaN(v);
  if (Array.isArray(v)) return v.length > 0;
  return true;
};

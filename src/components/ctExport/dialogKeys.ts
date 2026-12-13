// What a key does while a Content Tracker dialog is up (CtDialog's window listener). One question decides it: is one of the
// dialog's dropdowns open? Its list is portalled to <body>, outside the card: an Enter there picks an option, it never sends,
// and Esc closes the list, not the dialog. Pure — scripts/native-export-golden.mts.

export type CtDialogKey = {
  key: string;
  composing?: boolean;
  /** held down (the key repeats) */
  repeat?: boolean;
  /** a dropdown of the dialog is open */
  listOpen: boolean;
  /** where the key landed: an option of the open list · a dropdown's button · another control of the dialog · anywhere else */
  on: "list" | "trigger" | "control" | "page";
};

/** cancel · primary = the dialog answers; own = the control under the focus takes it; list = left to the open list;
 *  swallow = nothing happens; none = not a key of the dialog's */
export type CtDialogDoes = "cancel" | "primary" | "own" | "list" | "swallow" | "none";

export function ctDialogDoes({ key, composing = false, repeat = false, listOpen, on }: CtDialogKey): CtDialogDoes {
  if (key === "Escape") return listOpen ? "list" : "cancel";
  if (key !== "Enter" || composing) return "none";
  // a held Enter neither opens and picks in one go nor reopens the list it just closed
  if (repeat && (listOpen || on === "trigger")) return "swallow";
  if (listOpen) return on === "list" || on === "trigger" ? "own" : "swallow";
  return on === "page" || on === "list" ? "primary" : "own";
}

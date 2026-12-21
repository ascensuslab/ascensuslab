// The local editor has no account to save to: "Save as new" belongs to the app. The hooks call this only from their
// save(); this page offers Download instead. Same exports as src/lib/editedMedia.ts (the types the hooks import).
// (type-only imports vanish in the bundle, so the build's alias of this module to this file is not circular)
import type { SavedEdit as AppSavedEdit, EditFrom as AppEditFrom, EditKind as AppEditKind } from "@/lib/editedMedia";

export type SavedEdit = AppSavedEdit;
export type EditFrom = AppEditFrom;
export type EditKind = AppEditKind;

export async function saveEditedMedia(): Promise<SavedEdit> {
  throw new Error("Saving to the app is not available here. Use Download.");
}

// A blueprint made for one character (its `own`, e.g. Anna) and used for another: the step's prompt for anyone else
// (`promptAny`) says her hair and tattoos from her own lines (Characters › her settings: Hair, Tattoos) instead of the
// blueprint character's. In a prompt, {{hair:…<hair>…}} is that text with her hair line when she has one, else nothing;
// {{tattoos:A||B}} is A with her tattoos line when she has one, else B. Pure (scripts/blueprints-golden.mts reads it).

import type { Blueprint, BlueprintStep } from "./types";

export type Look = { name: string; hair: string; tattoos: string };

/** the character as the prompts need her (null = none picked) */
export const lookOf = (c: { name: string; settings?: { hair?: string; tattoos?: string } | null } | null): Look | null =>
  c ? { name: c.name, hair: c.settings?.hair?.trim() ?? "", tattoos: c.settings?.tattoos?.trim() ?? "" } : null;

/** whether she is the character the blueprint was made with (her name starts with the blueprint's `own`) */
export const isOwn = (bp: Blueprint, look: Look | null): boolean => !!bp.own && !!look && look.name.trim().toLowerCase().startsWith(bp.own.trim().toLowerCase());

/** the step's prompt before her lines go in: the user's own edit, else the blueprint's prompt for her (its own
 *  character's, word for word; anyone else's with the {{…}} parts) */
export function promptTemplate(bp: Blueprint, step: BlueprintStep, current: string, look: Look | null): string {
  const untouched = current === step.prompt || (!!step.promptAny && current === step.promptAny);
  if (!untouched) return current;
  return step.promptAny && !isOwn(bp, look) ? step.promptAny : step.prompt;
}

const PART = /\{\{(hair|tattoos):([\s\S]*?)(?:\|\|([\s\S]*?))?\}\}/g;

/** the {{…}} parts filled from her lines; a prompt without them is returned as it is */
export function fillLook(template: string, look: Look | null): string {
  return template.replace(PART, (_m, key: "hair" | "tattoos", yes: string, no: string | undefined) => {
    const v = look?.[key] ?? "";
    return v ? yes.replaceAll(`<${key}>`, v) : (no ?? "");
  });
}

/** the prompt that is sent for her */
export const promptSent = (bp: Blueprint, step: BlueprintStep, current: string, look: Look | null): string => fillLook(promptTemplate(bp, step, current, look), look);

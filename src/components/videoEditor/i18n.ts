// Video editor (port of the CRM's "Ascensus Edits") — English only.
// The CRM translated through `t()` / `tc()` (lib/i18n) and `tMsg()` (lib/i18n-messages). The Lab is
// English: these are identity functions with the same signatures, so the ported files keep the CRM's
// code line for line (an easier re-sync) and every text shows as its English literal.
export type Locale = "en";

export const t = (text: string, locale?: Locale): string => (void locale, text);
export const tc = (text: string, ctx?: string, locale?: Locale): string => (void ctx, void locale, text);
export const tMsg = (text: string | null | undefined, locale?: Locale): string => (void locale, text ?? "");
/** The CRM read the dashboard's language; the Lab is English. */
export const useDashLocale = (): Locale => "en";

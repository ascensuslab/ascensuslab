// Feature freeze flags (Phase F). Server-side reads use PAYMENTS_ENABLED;
// the NEXT_PUBLIC_ mirror exists only for client-side conditional rendering
// (Next inlines it at build time). Flip both to "true" (+ re-enable the
// Supabase toggles) to fully restore self-serve payments — nothing is deleted.

export const paymentsEnabled = () => process.env.PAYMENTS_ENABLED === "true";

export const paymentsEnabledClient = () =>
  process.env.NEXT_PUBLIC_PAYMENTS_ENABLED === "true";

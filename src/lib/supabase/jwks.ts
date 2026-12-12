// OP9 M1 (2026-12-12, audit-1207/wave3/op9.md "The middleware's hops" (ii)): the project's PUBLIC signing keys, committed,
// so getClaims verifies a session's JWT without first fetching /auth/v1/.well-known/jwks.json. auth-js (2.110, fetchJwk)
// looks in the keys passed first and goes to its own 10-minute cache, then the network, only for a key id it does not
// find here, so a new key after a rotation still verifies (one fetch, as today).
//
// These are public keys (the same document anyone can GET from the project's well-known URL; no private part: the golden
// refuses a "d"). Keyed by project ref: another project (staging, a local stack) finds no entry and fetches as before.
//
// ROTATION: when a signing key is REVOKED in Supabase (Auth › JWT signing keys), remove it here in the same hour. A key
// listed here keeps verifying until it is removed (today's cache would drop it within 10 minutes). Adding the new key
// is optional (an unknown kid is fetched).
// Read 2026-12-12 from https://ufjvirqpzggpmxshkssd.supabase.co/auth/v1/.well-known/jwks.json (1 key, ES256).

type PublicJwk = { alg: string; crv: string; ext: boolean; key_ops: string[]; kid: string; kty: string; use: string; x: string; y: string };

export const PROJECT_JWKS: Readonly<Record<string, { keys: PublicJwk[] }>> = {
  ufjvirqpzggpmxshkssd: {
    keys: [
      {
        alg: "ES256",
        crv: "P-256",
        ext: true,
        key_ops: ["verify"],
        kid: "22ccdc39-8583-4783-ab11-fa29650921eb",
        kty: "EC",
        use: "sig",
        x: "dfqUw5CCZHmmXG9JLy9IXTBzWAF5Cyka4PiVh5PAelE",
        y: "iE5wDTnQ8fDYUbywFOKm4LPJPZ9o-gS_uOfai9YNetM",
      },
    ],
  },
};

/** the project ref of a Supabase URL (https://<ref>.supabase.co), else null. Pure. */
export function projectRefOf(url: string | undefined): string | null {
  try {
    const host = new URL(url ?? "").hostname;
    const m = /^([a-z0-9]{20})\.supabase\.co$/.exec(host);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

/** getClaims' options for this deployment's project: its committed public keys, or {} (the library fetches as before) */
export function claimsOptions(url: string | undefined = process.env.NEXT_PUBLIC_SUPABASE_URL): { jwks?: { keys: PublicJwk[] } } {
  const ref = projectRefOf(url);
  const jwks = ref ? PROJECT_JWKS[ref] : undefined;
  return jwks ? { jwks } : {};
}

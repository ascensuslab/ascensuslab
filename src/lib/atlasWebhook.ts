// Ed25519 signature verification for Atlas Cloud webhooks (docs/en/webhooks).
// Signed message is "<timestamp>.<raw_body>"; public keys come from Atlas's
// JWKS endpoint (no secret on our side). Kept out of the route file so the
// test probe can exercise it with an injected local JWKS/keypair.

import { createPublicKey, verify as cryptoVerify } from "node:crypto";
import { ATLAS_UA } from "@/lib/atlas";

const JWKS_URL = "https://api.atlascloud.ai/api/v1/webhooks/jwks.json";
const REPLAY_WINDOW_S = 300;

/** The webhook_url every Atlas submit carries in prod — carousel slides (Nano
 *  Banana) and Wan 3.0 videos alike; /api/webhooks/atlas tells them apart by
 *  session_id. Unset (or non-https) ATLAS_WEBHOOK_BASE_URL → undefined → no
 *  field sent → polling settles (local dev; Atlas rejects non-public callbacks
 *  at submit time).
 *  ⚠ The base MUST be the FINAL host: https://www.realstagram.ai — the apex
 *  (realstagram.ai) 308-redirects to www and Atlas's delivery does not follow
 *  redirects, so every webhook silently dies. Found the hard way 2026-08-11. */
export function atlasWebhookUrl(): string | undefined {
  const base = process.env.ATLAS_WEBHOOK_BASE_URL;
  if (!base || !/^https:\/\//i.test(base)) return undefined;
  return `${base.replace(/\/+$/, "")}/api/webhooks/atlas`;
}

/** The carousel routes' name for atlasWebhookUrl() — the same URL. */
export function carouselWebhookUrl(): string | undefined {
  return atlasWebhookUrl();
}

export type AtlasJwk = { kty: string; crv?: string; x?: string; kid?: string };
let jwksByKid: Record<string, AtlasJwk> = {};

async function fetchJwks(): Promise<void> {
  const res = await fetch(JWKS_URL, {
    cache: "no-store",
    headers: { "User-Agent": ATLAS_UA }, // every Atlas request (Cloudflare 1010 — see atlas.ts)
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`jwks fetch ${res.status}`);
  const { keys } = (await res.json()) as { keys?: AtlasJwk[] };
  jwksByKid = Object.fromEntries((keys ?? []).filter((k) => k.kid).map((k) => [k.kid as string, k]));
}

export async function verifyAtlasSignature(args: {
  ts: string | null;
  kid: string | null;
  sig: string | null;
  raw: string;
  nowS?: number;
  jwks?: Record<string, AtlasJwk>; // test injection; default = cached network JWKS
}): Promise<boolean> {
  const { ts, kid, sig, raw } = args;
  if (!ts || !kid || !sig) return false;
  const nowS = args.nowS ?? Date.now() / 1000;
  if (Math.abs(nowS - Number(ts)) > REPLAY_WINDOW_S) return false;

  let jwk: AtlasJwk | undefined;
  if (args.jwks) {
    jwk = args.jwks[kid];
  } else {
    if (!jwksByKid[kid]) {
      try { await fetchJwks(); } catch { return false; }
    }
    jwk = jwksByKid[kid]; // one re-fetch on unknown kid, per their docs
  }
  if (!jwk) return false;

  try {
    const pub = createPublicKey({
      key: { kty: jwk.kty, crv: jwk.crv, x: jwk.x },
      format: "jwk",
    });
    const msg = Buffer.from(`${ts}.${raw}`);
    return cryptoVerify(null, msg, pub, Buffer.from(sig, "base64url"));
  } catch {
    return false;
  }
}

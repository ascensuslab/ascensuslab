// The signed-out chrome (slice U7, 2026-10-12; CHANGES §3 "Layout", phone CHANGES §4 "Sign in"): the ambient, the
// splash and the wordmark. Outside the app shell — no strip, no tab bar, no money.
//
// The splash is the production still (`/brand/auth-wall.webp`, black and white), NOT the designer's 24-still mosaic:
// Daniel, 2026-10-12 — "keep the one image that we currently have in production" (u7 BRIEF §1; it also settles the
// spec's open "Mosaic source on the real page": a public page cannot show a user's outputs). The ambient blurs the
// same still: the screen's one picture (Hairline README "Ambient background"); the design's v6.jpg is mock media.

import { AUTH_COPY } from "@/components/auth/authCopy";
import { BrandMark } from "@/components/shell/BrandMark";

export const SPLASH_SRC = "/brand/auth-wall.webp";

/** The ambient + veil (the shell's .hl-amb / .hl-veil from hairline.css — fixed, inset -140, -100 on the phone). */
export function AuthAmbient() {
  return (
    <>
      <div className="hl-amb" aria-hidden style={{ backgroundImage: `url(${SPLASH_SRC})` }} />
      <div className="hl-veil" aria-hidden />
    </>
  );
}

/** The still: desktop = the left side, full height, cover; phone = the band on top, fading into the ambient. */
export function AuthSplash() {
  return (
    <div className="hl-auth-splash" aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element -- a public static still; next/image would re-encode it */}
      <img src={SPLASH_SRC} alt="" />
    </div>
  );
}

/** The wordmark (CHANGES §3 "Wordmark"): the Realstagram mark 24 × 24 (BrandMark; the handoff's phone outline was a placeholder) +
 *  "Realstagram". Not a link. */
export function AuthWordmark() {
  return (
    <div className="hl-auth-mark">
      <BrandMark size={24} />
      <span>{AUTH_COPY.wordmark}</span>
    </div>
  );
}

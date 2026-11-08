// The signed-out chrome. AU1 (2026-11-08 — Daniel: "it needs to look more like the actual app inside" → of Fable's
// directions, C1 with the mono field: "lets do mono"; the logo kept exactly as it is, no pictures): the sign-in screens are
// the inside — the inside's strip on top, the mark large over a slim column, on a mono field. No image anywhere: the field
// is the app's paper with one soft radial of its grey and the chevron ITSELF (MARK_PATH, BrandMark) blurred into it, under
// a thin veil (src/components/auth/auth.css). Before AU1: the agency lockup splash (`/brand/auth-wall.webp`, BM1 — the
// file stays in public/brand/, the pages no longer request it) on the left, a glass panel on the right.
// Outside the app shell — no tabs, no account, no money.

import { AUTH_COPY } from "@/components/auth/authCopy";
import { BrandMark } from "@/components/shell/BrandMark";

/** The field (the shell's .hl-amb / .hl-veil in shape — fixed, inset -140): the paper, one radial of its grey and the
 *  chevron blurred wide behind the stack; the veil over it. Decorative. */
export function AuthAmbient() {
  return (
    <>
      <div className="hl-auth-amb" aria-hidden>
        <BrandMark size={900} />
      </div>
      <div className="hl-auth-veil" aria-hidden />
    </>
  );
}

/** The strip (the inside's bar): the mark 20 + the brand's name (BRAND.name), 16 px in; nothing else. Not a link. */
export function AuthStrip() {
  return (
    <header className="hl-auth-strip">
      <div className="hl-auth-mark">
        <BrandMark size={20} />
        <span>{AUTH_COPY.wordmark}</span>
      </div>
    </header>
  );
}

/** The mark, large, at the top of the stack (76 desktop / 64 phone — auth.css). On sign in it IS the title (the page's
 *  one h1, named by the brand); on the other views it is decoration above their own title. */
export function AuthLogo({ title = false }: { title?: boolean }) {
  return title ? (
    <h1 className="hl-auth-logo">
      <BrandMark size={76} title={AUTH_COPY.wordmark} />
    </h1>
  ) : (
    <div className="hl-auth-logo" aria-hidden>
      <BrandMark size={76} />
    </div>
  );
}

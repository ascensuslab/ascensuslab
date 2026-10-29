import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./rs.css";
import "./stone.css";
// Hairline (slice U0, 2026-10-12): the --m-* tokens, the system font, the ground, the strip — AFTER stone.css so the
// font names it redefines win
import "./hairline.css";
import { ConfirmHost } from "@/components/ui/Dialog";
import { BRAND } from "@/lib/brand";

// Type (docs/HAIRLINE_PLAN.md D4): the system stack, no web fonts — next/font (Figtree, JetBrains Mono) went in U0;
// hairline.css sets --font-ui / --font-num to the system UI and mono stacks.

// Runs before paint: resolves the theme (tri-state, per-device) so nobody
// flashes the wrong one. Mirrors src/lib/theme.ts (getThemePref + resolveTheme) — keep in sync: "dark" is dark,
// "system" follows the OS, and anything else — nothing stored included — is LIGHT, the default (D3; flipped from dark
// together with theme.ts in U0).
const THEME_BOOT = `(function(){var p=null;try{p=localStorage.getItem("rs.theme")}catch(e){}var d=p==="dark"||(p==="system"&&typeof matchMedia==="function"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light"})()`;

// BR1 (2026-10-29, docs/BRAND.md): the name and the storage host are the brand's (Realstagram by default)
export const metadata: Metadata = {
  title: BRAND.name,
  description: `${BRAND.name} — videos and photos of your AI characters, on your own key.`,
};

// the phone layout (2026-09-27): the page may run under the notch / home indicator — stone.css pads
// with env(safe-area-inset-*) where it matters. Next's default was width=device-width, initial-scale=1.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        {/* React hoists this to <head>: media host handshake starts before
            the first thumb request */}
        <link rel="preconnect" href={BRAND.storageUrl} />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
        {/* the (app) layout's strip + panel own all chrome (the Hairline shell, U0) */}
        {children}
        {/* drop 12: the one confirm surface the promise service renders into */}
        <ConfirmHost />
      </body>
    </html>
  );
}

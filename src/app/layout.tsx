import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./rs.css";
import "./stone.css";
// the --m-* tokens, the system font, the ground, the strip — AFTER stone.css so the font names it redefines win
import "./hairline.css";
// MO1: the small movements — last, so its entries win over the pieces' own rules
import "./motion.css";
import { ConfirmHost } from "@/components/ui/Dialog";
import { BRAND } from "@/lib/brand";
import { LIBRARY_EARLY_BOOT } from "@/lib/early/libraryEarly";
import { STUDIO_EARLY_BOOT } from "@/lib/studio/studioEarly";
import { HISTORY_EARLY_BOOT } from "@/lib/early/historyEarly";
import { TRENDING_EARLY_BOOT } from "@/lib/early/trendingEarly";
import { SAVED_EARLY_BOOT } from "@/lib/early/savedEarly";
import { CHARACTER_EARLY_BOOT } from "@/lib/early/characterEarly";
import { CHARACTERS_LIST_EARLY_BOOT } from "@/lib/early/charactersEarly";
import { PROFILES_EARLY_BOOT } from "@/lib/early/profilesEarly";
import { FEED_EARLY_BOOT } from "@/lib/early/feedEarly";
import { PLAYGROUND_EARLY_BOOT } from "@/lib/early/playgroundEarly";

// Type: the system stack, no web fonts — hairline.css sets --font-ui / --font-num to the system UI and mono stacks.

// Runs before paint: resolves the theme (tri-state, per-device) so nobody flashes the wrong one. Mirrors
// src/lib/theme.ts (getThemePref + resolveTheme) — keep in sync: "dark" is dark, "system" follows the OS, and anything
// else — nothing stored included — is LIGHT, the default.
const THEME_BOOT = `(function(){var p=null;try{p=localStorage.getItem("rs.theme")}catch(e){}var d=p==="dark"||(p==="system"&&typeof matchMedia==="function"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light"})()`;

// the name and the storage host are the brand's (docs/BRAND.md)
export const metadata: Metadata = {
  title: BRAND.name,
  description: `${BRAND.name} — videos and photos of your AI characters, on your own key.`,
};

// the phone layout: the page may run under the notch / home indicator — stone.css pads with env(safe-area-inset-*)
// where it matters.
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
        {/* OP9: a document load of /studio starts its open read now, from the kept-session hint (src/lib/studio/studioEarly.ts).
            An async inline MODULE, and FIRST in the body: a plain inline script waits for every stylesheet ahead of it (17 on
            /studio, 200–290 ms on www) and holds the parser there, so anything after it waits too; an async module runs as
            soon as it is parsed. React renders it in place (it has no src, so it is no resource). */}
        <script type="module" async dangerouslySetInnerHTML={{ __html: STUDIO_EARLY_BOOT }} />
        {/* OP11: a document load of /history starts its full read now, not after the page's code (src/lib/early/historyEarly.ts);
            an async module beside the Studio's, for the same reason */}
        <script type="module" async dangerouslySetInnerHTML={{ __html: HISTORY_EARLY_BOOT }} />
        {/* SP-W5 6: a document load of /trending (no query) starts its view read now (src/lib/early/trendingEarly.ts); an
            async module beside the other two, for the same reason */}
        <script type="module" async dangerouslySetInnerHTML={{ __html: TRENDING_EARLY_BOOT }} />
        {/* OP10: a document load of /library starts its list read now, not after the page's code (src/lib/early/libraryEarly.ts);
            SP-W5 7: an async module too, beside the other three (a plain inline script waited for the stylesheets) */}
        <script type="module" async dangerouslySetInnerHTML={{ __html: LIBRARY_EARLY_BOOT }} />
        {/* SP-W5 16: a document load of /saved (no folder) starts its first list page and its folder tree now
            (src/lib/early/savedEarly.ts); an async module beside the others, for the same reason */}
        <script type="module" async dangerouslySetInnerHTML={{ __html: SAVED_EARLY_BOOT }} />
        {/* C1: a document load of one character's page (/characters/<uuid>) starts her Made with page and the character
            list now (src/lib/early/characterEarly.ts); an async module beside the others, for the same reason */}
        <script type="module" async dangerouslySetInnerHTML={{ __html: CHARACTER_EARLY_BOOT }} />
        {/* CH4: a document load of the Characters list (/characters) starts the cards' numbers and the character list now
            (src/lib/early/charactersEarly.ts); an async module beside the others, for the same reason */}
        <script type="module" async dangerouslySetInnerHTML={{ __html: CHARACTERS_LIST_EARLY_BOOT }} />
        {/* P1b: a document load of /trending (no query) or /saved (no folder) starts the followed profiles' read now, for the
            tiles' character names (src/lib/early/profilesEarly.ts); an async module beside the others, for the same reason */}
        <script type="module" async dangerouslySetInnerHTML={{ __html: PROFILES_EARLY_BOOT }} />
        {/* F2: a document load of /feed (no query) starts All generations' first screen (GET /api/feed/first) now,
            and F2b the Saved folder tree (its tags' paths; savedEarly's statement) beside it
            (src/lib/early/feedEarly.ts); an async module beside the others, for the same reason */}
        <script type="module" async dangerouslySetInnerHTML={{ __html: FEED_EARLY_BOOT }} />
        {/* PG-G1: a document load of /playground starts the catalogue's grid read, the library (its "used" counts) and the
            favourites now (src/lib/early/playgroundEarly.ts); an async module beside the others, for the same reason */}
        <script type="module" async dangerouslySetInnerHTML={{ __html: PLAYGROUND_EARLY_BOOT }} />
        {/* React hoists these to <head>: media host handshakes start before the first thumb/video request */}
        <link rel="preconnect" href={BRAND.storageUrl} />
        <link rel="preconnect" href="https://ascensus-storage.adam-mgmt-pro.workers.dev" />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
        {/* the (app) layout's strip + panel own all chrome */}
        {children}
        {/* drop 12: the one confirm surface the promise service renders into */}
        <ConfirmHost />
      </body>
    </html>
  );
}

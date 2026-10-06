import type { Metadata, Viewport } from "next";
import { Figtree, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import "./rs.css";
import "./stone.css";
import { ConfirmHost } from "@/components/ui/Dialog";

// Stone type (REDESIGN_2026-09 §1): Figtree for UI, JetBrains Mono only for ids,
// seeds, sizes, times and money. Self-hosted at build via next/font; stone.css
// consumes the variables (--font-ui / --font-num).
const figtree = Figtree({
  variable: "--font-figtree",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const jbMono = JetBrains_Mono({
  variable: "--font-jbmono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

// Runs before paint: resolves the theme (tri-state, per-device) so nobody
// flashes the wrong one. Mirrors src/lib/theme.ts — keep in sync: an explicit
// choice wins, "system" follows the OS, and dark (the design target) is the
// fallback when nothing is stored and matchMedia is unavailable.
const THEME_BOOT = `(function(){var p=null;try{p=localStorage.getItem("rs.theme")}catch(e){}var d=p==="dark"||(p!=="light"&&(typeof matchMedia!=="function"||matchMedia("(prefers-color-scheme: dark)").matches));document.documentElement.dataset.theme=d?"dark":"light"})()`;

export const metadata: Metadata = {
  title: "Realstagram Studio",
  description: "Realstagram — videos and photos of your AI characters, on your own key.",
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
      className={`${figtree.variable} ${jbMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        {/* React hoists this to <head>: media host handshake starts before
            the first thumb request */}
        <link rel="preconnect" href="https://storage.realstagram.ai" />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
        {/* the (app) layout's dock + panel own all chrome (Stone shell) */}
        {children}
        {/* drop 12: the one confirm surface the promise service renders into */}
        <ConfirmHost />
      </body>
    </html>
  );
}

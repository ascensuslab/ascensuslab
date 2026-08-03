import type { Metadata } from "next";
import { Geist, Geist_Mono, Archivo, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import "./rs.css";
import StudioHeader from "@/components/StudioHeader";
import Pinboard from "@/components/Pinboard";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Design 3a type: Archivo for UI, JetBrains Mono for every number/id/status.
// Self-hosted at build via next/font; rs.css consumes the variables.
const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const jbMono = JetBrains_Mono({
  variable: "--font-jbmono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

// Runs before paint: resolves the rs.css theme (tri-state, per-device) so a
// dark-mode user never flashes light. Mirrors src/lib/theme.ts — keep in sync.
const THEME_BOOT = `try{var p=localStorage.getItem("rs.theme");var d=p==="dark"||(p!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light"}catch(e){}`;

export const metadata: Metadata = {
  title: "Realstagram Studio",
  description: "Krea2 image generation — RunPod serverless + R2",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${archivo.variable} ${jbMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
        {/* Mounted ONCE for the whole app (layouts persist across
            navigations) — no more header/credits remount per page. */}
        <StudioHeader />
        {children}
        {/* Persistent across every page — pins are DB-backed (Phase D). */}
        <Pinboard />
      </body>
    </html>
  );
}

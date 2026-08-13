import type { Metadata } from "next";
import { Geist, Geist_Mono, Archivo, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import "./rs.css";
import { ConfirmHost } from "@/components/ui/Dialog";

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
        {/* React hoists this to <head>: media host handshake starts before
            the first thumb request */}
        <link rel="preconnect" href="https://storage.realstagram.ai" />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
        {/* R4 flip: the rail shell owns all chrome — the legacy StudioHeader
            and floating Pinboard are gone. */}
        {children}
        {/* drop 12: the one confirm surface the promise service renders into */}
        <ConfirmHost />
      </body>
    </html>
  );
}

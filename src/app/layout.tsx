import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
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
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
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

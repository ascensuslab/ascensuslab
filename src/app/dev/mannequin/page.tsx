// MQ1 (2026-12-13): a DEV-ONLY preview of the real References (components/characters/References.tsx, with the Templates
// view) for a made-up character with no picture and no 360° video — to see the mannequin placeholders without an account.
// Production: 404 (and the middleware lets /dev/ through without a session only outside production). No database read
// or write: everything is built here. Query: ?view=templates|candids · ?phone=1 · ?theme=dark · ?fill=1:https://…|8:https://…
// (pictures to put in those slots, to see the mannequins give way to real ones) · ?candids=https://…|https://… (CA1: her
// candid photos).
import { notFound } from "next/navigation";
import "@/components/characters/characters.css";
import "@/components/lightbox/lightbox.css";
import "@/components/saved/saved.css"; // reaches the Studio's Saved source (SVS1: its folder pane) through the Studio's tries
import MannequinPreview from "./MannequinPreview";

export const dynamic = "force-dynamic";

export default async function DevMannequin({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const q = await searchParams;
  const one = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : "");
  const fill = one("fill")
    .split("|")
    .flatMap((x) => {
      const i = x.indexOf(":");
      const n = Number(x.slice(0, i));
      const url = x.slice(i + 1);
      return i > 0 && Number.isInteger(n) && n >= 1 && n <= 18 && /^https:\/\//.test(url) ? [{ n, url }] : [];
    });
  const candids = one("candids").split("|").filter((u) => /^https:\/\//.test(u));
  const view = one("view") === "templates" ? "templates" : one("view") === "candids" ? "candids" : "references";
  return <MannequinPreview view={view} phone={one("phone") === "1"} theme={one("theme") === "dark" ? "dark" : "light"} fill={fill} candids={candids} />;
}

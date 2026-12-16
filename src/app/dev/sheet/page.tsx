// SA1 (2026-12-13): a DEV-ONLY preview of a real character's References sheet (components/characters/References.tsx) —
// to see her filled slots without an account. Production: 404 (and the middleware lets /dev/ through without a session only
// outside production). Reads only (the service client: her row and her pictures); writes nothing, its handlers are no-ops.
// The person's box in each picture (SA1) is measured here and handed in (the route needs a session).
// Query: ?c=<character id> · ?phone=1 · ?theme=dark
import { notFound } from "next/navigation";
import "@/components/characters/characters.css";
import "@/components/lightbox/lightbox.css";
import "@/components/saved/saved.css"; // reaches the Studio's Saved source (SVS1: its folder pane) through the Studio's tries
import { slotAssets, slotPictureUrl } from "@/components/characters/slotsModel";
import { getCharacterForUser, readUuid } from "@/lib/charactersServer";
import type { SubjectBox } from "@/lib/subjectBox";
import { measureSubject } from "@/lib/subjectBoxServer";
import { createAdminClient } from "@/lib/supabase/server";
import SheetPreview from "./SheetPreview";

export const dynamic = "force-dynamic";

export default async function DevSheet({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const q = await searchParams;
  const one = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : "");
  const id = readUuid(one("c"));
  if (!id) notFound();
  const admin = createAdminClient();
  const { data } = await admin.from("characters").select("user_id").eq("id", id).maybeSingle();
  const owner = typeof data?.user_id === "string" ? data.user_id : null;
  const c = owner ? await getCharacterForUser(admin, owner, id) : null;
  if (!c) notFound();
  // the boxes the route would answer (it needs a session): measured here, by the same code, and handed to the page
  const urls = Object.values(slotAssets(c).bySlot).flatMap((a) => (a ? [slotPictureUrl(a)] : []));
  const boxes: Record<string, SubjectBox> = {};
  await Promise.all(urls.map(async (u) => {
    const b = await measureSubject(u);
    if (b) boxes[u] = b;
  }));
  return <SheetPreview c={c} boxes={boxes} phone={one("phone") === "1"} theme={one("theme") === "dark" ? "dark" : "light"} />;
}

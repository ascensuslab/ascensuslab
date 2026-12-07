// /edit — the Edit page was removed by DT1 (2026-12-01, the owner: "remove the old one completely and just make the
// draw … these tools are just intermediate steps"): drawing on a picture is the Image Studio's Draw tool. The address
// goes on: /edit → the Image Studio with Draw picked (?tool=draw); /edit?open=<run> (an old Edit try's link) → the Image
// Studio opening that try (its stamp is the Studio's shape: its model, pictures, prompt and settings).

import { redirect } from "next/navigation";
import { studioHref } from "@/lib/studio/studioHref";

export default async function Edit({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const open = typeof q.open === "string" && /^[0-9a-f-]{36}$/i.test(q.open) ? q.open.toLowerCase() : null;
  redirect(studioHref("image", open ? `open=${open}` : "tool=draw"));
}

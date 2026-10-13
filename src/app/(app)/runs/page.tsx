// `/runs` (retired 2026-10-12, slice U2 — Hairline README §8: "Runs is merged into History"; D10: one redirect each, U8
// removes the route).

import { redirect } from "next/navigation";

export default function RunsPage() {
  redirect("/history");
}

// `/runs` is an old address: Runs was merged into History; kept as a redirect for bookmarks.

import { redirect } from "next/navigation";

export default function RunsPage() {
  redirect("/history");
}

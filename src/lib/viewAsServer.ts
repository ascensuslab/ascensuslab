// VA1 (2026-12-12): "View as a manager", the server half — SERVER ONLY (next/headers). The request's rs_view_as cookie
// (viewAs.ts). Outside a request (a golden, the worker) → off.
import { cookies } from "next/headers";
import { VIEW_AS_COOKIE, viewAsOn } from "@/lib/viewAs";

/** true while this request's browser has the owner's "View as a manager" on — the gates then answer as for a manager */
export async function viewingAsManager(): Promise<boolean> {
  try {
    return viewAsOn((await cookies()).get(VIEW_AS_COOKIE)?.value);
  } catch {
    return false; // no request scope
  }
}

// /signup (slice U7, 2026-10-12): an old address — sign in is /login. EM1 (2026-11-05): U7's invite-code view is gone
// (people join by an emailed invite from a team's Members box), so an old invite link's code is dropped too.

import { redirect } from "next/navigation";

export default function SignupPage() {
  redirect("/login");
}

// /signup: an old address — sign in is /login (people join by an emailed invite from a team's Members box, so an old
// invite link's code is dropped).

import { redirect } from "next/navigation";

export default function SignupPage() {
  redirect("/login");
}

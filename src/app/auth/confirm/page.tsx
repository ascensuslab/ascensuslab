// /auth/confirm (EM1, 2026-11-05 — docs/TEAM.md "Emails (EM1)"): an emailed link whose session rides in the #fragment (the
// invite, the Members box's sign-in link — the implicit flow) lands here through /auth/callback. Public (/auth/* is outside
// the middleware's sign-in gate). The page itself is src/components/auth/AuthConfirm.tsx.

import AuthConfirm from "@/components/auth/AuthConfirm";

export default function ConfirmPage() {
  return <AuthConfirm />;
}

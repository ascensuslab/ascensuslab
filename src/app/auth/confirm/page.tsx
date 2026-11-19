// /auth/confirm (docs/TEAM.md "Emails"): an emailed link whose session rides in the #fragment (the invite, the Members
// box's sign-in link — the implicit flow) lands here through /auth/callback. Public (/auth/* is outside the middleware's
// sign-in gate). The page itself is src/components/auth/AuthConfirm.tsx.

import AuthConfirm from "@/components/auth/AuthConfirm";

export default function ConfirmPage() {
  return <AuthConfirm />;
}

// /login (slice U7, 2026-10-12): Sign in on Hairline — one page, the view in the URL (`/login`; EM1, 2026-11-05:
// `/login?view=forgot`, the recovery email — U7's `?view=invite` is gone; /signup redirects here). The page itself is
// src/components/auth/AuthPage.tsx; useSearchParams needs the Suspense boundary for the static build.

import { Suspense } from "react";
import AuthPage from "@/components/auth/AuthPage";

export default function LoginPage() {
  return (
    <Suspense>
      <AuthPage />
    </Suspense>
  );
}

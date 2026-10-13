// /login (slice U7, 2026-10-12): Sign in / Create account on Hairline — one page for both paths, the view in the URL
// (`/login`, `/login?view=invite`; /signup redirects here). The page itself is src/components/auth/AuthPage.tsx;
// useSearchParams needs the Suspense boundary for the static build.

import { Suspense } from "react";
import AuthPage from "@/components/auth/AuthPage";

export default function LoginPage() {
  return (
    <Suspense>
      <AuthPage />
    </Suspense>
  );
}

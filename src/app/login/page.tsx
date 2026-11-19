// /login: Sign in — one page, the view in the URL (`/login`, `/login?view=forgot` — the recovery email; /signup
// redirects here). The page itself is src/components/auth/AuthPage.tsx; useSearchParams needs the Suspense boundary
// for the static build.

import { Suspense } from "react";
import AuthPage from "@/components/auth/AuthPage";

export default function LoginPage() {
  return (
    <Suspense>
      <AuthPage />
    </Suspense>
  );
}

# Phase D — Deploy to Vercel (make the POC live + testable)

Get the app onto a public URL so real crypto payments (NOWPayments webhook), Google auth, and actual users
work. Everything is feature-complete locally (generation + auth + credits + payments) — this phase just
ships it. Vercel **Hobby (free)** is fine for the POC; move to **Pro ($20/mo)** when it goes commercial
(Hobby is technically non-commercial and this app takes payments).

Legend: **[Fable]** = agent does it in the repo/CLI · **[Daniel]** = you do it in a dashboard/browser.

## 0. GitHub — auth the machine, don't paste credentials
Fable doesn't need your password or a token pasted into a file. It needs your **machine authenticated to
GitHub** once; then `git`/`gh` just work.
- **[Daniel]** Run **`gh auth login`** (GitHub CLI → choose GitHub.com → HTTPS → browser login). This stores
  a token in your OS keychain securely. *(If you don't have `gh`: `brew install gh`. Alternative: add an SSH
  key to GitHub, or create the repo manually on github.com and let git use your existing credential helper.)*
- **[Fable]** Create a **private** repo and push:
  ```bash
  # SAFETY FIRST: confirm secrets are ignored before the first commit
  git init && git add -A && git status         # .env.local MUST NOT appear as staged
  gh repo create realstagram --private --source=. --remote=origin
  git commit -m "Realstagram POC" && git push -u origin main
  ```
  If `.env.local` shows as staged, STOP — fix `.gitignore` first. (It's already ignored, but verify.)

## 1. Vercel project  **[Daniel]**
- Sign in at **vercel.com** with GitHub → **Add New → Project → Import** the `realstagram` repo.
- Framework preset auto-detects **Next.js**. Leave build/output defaults.
- Don't deploy yet — add env vars first (next step), or deploy then add them and redeploy.

## 2. Environment variables  **[Daniel]** (Vercel → Project → Settings → Environment Variables)
Add **all** of these (from `.env.local`), for **Production + Preview**:
```
RUNPOD_API_KEY, RUNPOD_RAW_ENDPOINT, RUNPOD_TURBO_ENDPOINT
CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_R2_ACCESS_KEY_ID, CLOUDFLARE_R2_SECRET_ACCESS_KEY,
CLOUDFLARE_R2_PUBLIC_URL, R2_ENDPOINT, R2_BUCKET
NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
NOWPAYMENTS_API_KEY, NOWPAYMENTS_IPN_SECRET
APP_URL=https://<your-domain>        # prod base URL for payment callbacks (see §4)
```
- `NEXT_PUBLIC_*` are exposed to the browser (fine — the URL + publishable key). Everything else is
  **server-only** — never rename them with a `NEXT_PUBLIC_` prefix.
- Don't add the DB-password comment — it's not an app var.

## 3. Base URL in code  **[Fable]**
Make sure server routes build callback/success/cancel URLs from **`APP_URL`** (fallback to the request
origin in dev). The NOWPayments checkout + the auth `redirectTo` must use the real domain in production, not
`localhost`.

## 4. Domain + point external services at it  **[Daniel]**
- Vercel → Project → **Domains** → add your domain (`realstagram.ai`) or use the free `*.vercel.app` URL to
  start. Follow the DNS instructions if using the custom domain. Set **`APP_URL`** to whichever you use.
- **Supabase → Auth → URL Configuration:** set **Site URL** to your domain and add to **Redirect URLs**:
  `https://<domain>/**` (and the `*.vercel.app` preview URL). Without this, login can't redirect back.
- **NOWPayments → Settings → IPN → Webhook URL:** `https://<domain>/api/webhooks/nowpayments`
  (this is the real test that was only simulated locally).
- **Google** (if using Google sign-in): the Google OAuth client's redirect URI is the **Supabase** callback
  (`https://ufjvirqpzggpmxshkssd.supabase.co/auth/v1/callback`) — that doesn't change with your app domain, so
  nothing to add in Google Cloud. Just make sure the **Google provider is toggled ON** in Supabase with the
  Client ID + secret (the Phase-B leftover).

## 5. R2 (probably nothing)  **[Daniel — only if needed]**
Images load via `<img src>` (no CORS needed). If anything does a client-side `fetch()` of an R2 URL and you
see CORS errors, add a CORS rule on the bucket allowing your domain. Otherwise skip.

## 6. Go-live checklist (test on the deployed URL)
- [ ] Sign in with **email**, and **Google** (if enabled) → lands logged-in.
- [ ] **Generate** → image renders from `storage.realstagram.ai/generations/{user}/{gen}/...`.
- [ ] Credits deduct; **out-of-credits** gate links to /credits.
- [ ] **Buy a pack → pay real crypto → NOWPayments webhook credits the account** (the end-to-end path that
      couldn't be tested locally). Balance updates live via Realtime.
- [ ] History shows past generations + purchases.

## Notes
- **Vercel plan:** Hobby (free) for the POC; Pro when commercial/real users.
- Turbopack quirk Fable hit: editing `globals.css` while `next dev` runs can serve stale CSS — `rm -rf .next`
  + restart. (Doesn't affect prod builds.)
- After this is live, next phase is **RunPod webhooks** (kill polling) — Realtime on `generations` is already
  enabled and waiting.

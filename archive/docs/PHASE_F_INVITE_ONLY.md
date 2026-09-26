# Phase F — Invite-only POC (freeze payments + public auth)

**Goal:** turn the live app into a **closed, invite-only demo** to hand to a few clients.
- **No public signup** — only accounts Daniel creates by hand can log in.
- **No self-serve payments** — the crypto/credit-purchase flow is switched off. Daniel grants credits
  manually in Supabase.
- The generation product itself (studio, credits *spending*, history, webhooks) is unchanged.

**Freeze, don't delete.** Everything that gets turned off (payments, public signup) must be reversible by
a flag flip / dashboard toggle — the NOWPayments code, checkout, and packs all stay in the repo. This is a
POC pause, not a teardown.

Legend: **[Fable]** = code/CLI · **[Daniel]** = dashboard/browser.

---

## 1. Kill public signup — invite-only auth

### [Daniel] Supabase dashboard
- **Authentication → Sign In / Providers → Email:** turn **OFF "Allow new users to sign up"** (existing
  users can still log in; no new self-serve accounts can be created — this covers email *and* OAuth).
- **Authentication → Providers → Google:** **disable** the Google provider. For a manually-provisioned
  POC, accounts are email+password only; Google would let anyone mint a new identity, which is the exact
  thing we're closing. (Reversible — just toggle back on later.)
- **Before you disable Google:** if your own admin login is a Google account, first create yourself an
  **email+password** account (see the runbook in §4) so you don't lock yourself out.

### [Fable] Login UI → sign-in only, username OR email
In `src/app/login/page.tsx`:
- Remove the **"Create account"** tab and the whole `signup` branch of `submit()` — leave a single
  **Sign in** form.
- Remove the **"Sign in with Google"** button, the `google()` handler, and the `or` separator.
- Change the first field from "Email" to **"Username or email"** (see §1a — some accounts are
  username-only). Resolve the input to an email before calling `signInWithPassword`: if it contains `@`
  use it verbatim; otherwise append the internal domain (`<input>@clients.realstagram.ai`). Do this in one
  small helper so the same rule is used everywhere.
- Keep the styling/card. The page offers exactly one action: sign in with username-or-email + password.
- The Google OAuth callback route (`src/app/auth/callback/route.ts`) becomes dead once Google is off —
  leave it in place (harmless) or short-circuit it; your call. Don't spend time on it.

### 1a. Username-only accounts (no email required) — [Fable]
Supabase keys every account on email, so "username only" is done with a **synthetic internal email**: a
username `alice` becomes the auth email `alice@clients.realstagram.ai`. The client only ever sees/enters
`alice` + password; the app appends the domain. Because accounts are **auto-confirmed** at creation, no
email is ever sent and no real inbox exists — password resets are done by Daniel in the dashboard.

- Pick one fixed internal domain — **`clients.realstagram.ai`** (a subdomain you own; no MX/DNS needed
  since nothing is ever emailed to it). Put it in a shared constant, not scattered string literals.
- **Login resolution** (the helper above): input with `@` → treat as a real email; input without `@` →
  `<username>@clients.realstagram.ai`. Both go to `signInWithPassword`.
- **Store a `username`** on `profiles` (nullable text, unique). For synthetic accounts it's the localpart;
  for real-email accounts it can be null. Backfill isn't needed — new accounts set it.
- **Display:** `StudioHeader` currently shows `useCredits().email`. Show **`username` if present, else the
  email** so username-only clients see their name, not `alice@clients.realstagram.ai`.
- **Validation:** a username must be a valid email localpart — restrict to `^[a-z0-9._-]{2,32}$`
  (lowercase) so the synthetic address is always well-formed. Enforce it wherever a username is set.

Both account types coexist on the same login page — this is the "no email" *option* Daniel asked for, per
account, not a global mode.

### [Fable] Defense-in-depth allowlist (recommended, belt-and-suspenders)
Disabling signups already blocks account creation, but add a hard server-side gate so a client can be
**deactivated without deleting them**:
- Add `is_active boolean not null default true` to `profiles`.
- In `middleware.ts` (or at the top of the generate route), after resolving the user, reject if their
  profile row has `is_active = false` — bounce to `/login` with a "contact admin" notice for pages, 403
  JSON for API. Use the admin client for the lookup so RLS can't hide it.
- This gives Daniel an off-switch per client (flip `is_active` in the table editor) that's instant and
  reversible.

---

## 2. Freeze payments behind a flag

Introduce a single server flag: **`PAYMENTS_ENABLED`** (default **`false`**). Read it server-side; expose
a public mirror `NEXT_PUBLIC_PAYMENTS_ENABLED` only if the client UI needs it for conditional rendering.

When payments are **off**:
- **`src/components/BuyPacks.tsx` / `src/app/credits/page.tsx`:** don't render pack cards or the checkout
  button. Repurpose `/credits` into a **read-only balance page**: show the user's current credit balance
  and a short line like *"Credits are managed by your account admin — contact us to top up."* No purchase
  UI.
- **`src/components/StudioHeader.tsx`:** the credits chip stays (it shows the balance) but should **not**
  link to a purchase flow — point it at the read-only `/credits` page and change the `title="buy credits"`
  to something neutral like "your credits".
- **`src/app/page.tsx:1577`** the out-of-credits `buy-link` → change copy from "buy credits" to "you're
  out of credits — contact your admin" and drop the purchase link (or point it at the read-only page).
- **`src/app/api/credits/checkout/route.ts`:** when `PAYMENTS_ENABLED` is false, return **403
  `{ error: "payments disabled" }`** immediately (before touching NOWPayments). Guards against anyone
  hitting the endpoint directly.
- **`src/app/api/webhooks/nowpayments/route.ts`:** leave it — it's inert without checkouts. Optionally
  early-return 200 when the flag is off. Do **not** delete it.

**Do not touch the credits *spending* path** — `deduct_credits` on generation, refunds on failure, the
balance display, and Realtime all stay exactly as they are. We're only removing the ability to *buy*.

---

## 3. Manual credit granting

Daniel needs a clean way to add credits to a client. Provide **both**:

### [Fable] a `grant_credits` RPC (idempotent-safe, admin-only via service role)
```sql
create or replace function grant_credits(p_user uuid, p_amount int)
returns int language plpgsql security definer as $$
declare new_balance int;
begin
  update profiles set credits = credits + p_amount
  where id = p_user
  returning credits into new_balance;
  return new_balance;
end $$;
revoke all on function grant_credits(uuid, int) from public, anon, authenticated;
```
(Match the style/grants of the existing `deduct_credits` / `refund_credits` functions — service-role only,
never callable from the client.) Document it in `PHASE_B_SUPABASE.md`'s function list.

### [Daniel] the dashboard way (no code needed)
Either run in the Supabase **SQL Editor**:
```sql
select grant_credits('<user-uuid>', 100);
```
…or just edit the `credits` number directly in **Table Editor → profiles**. Both work; the RPC is cleaner
for an audit trail if you add logging later.

### Starter credits on account creation
The `profiles` insert trigger currently grants **20** starter credits. Decide: keep 20 (each new client
starts with a small demo balance) or set to 0 and grant manually. Recommend **keep a small default** so a
freshly created client can generate immediately. If you change it, update the trigger and note it in
`PHASE_B_SUPABASE.md`.

---

## 4. [Daniel] Runbook — provisioning a client

1. **Supabase → Authentication → Users → Add user** → check **"Auto Confirm User"** (no confirmation
   email), set a password, and for the email enter either:
   - a **real email** (`alice@gmail.com`) — client logs in with that email, or
   - a **username-only** account → enter `<username>@clients.realstagram.ai` (e.g.
     `alice@clients.realstagram.ai`) — client logs in with just `alice`.
2. The `profiles` trigger auto-creates their row with starter credits. For username accounts, set the
   `username` column (e.g. `alice`) in Table Editor so it displays as their name. *(If Fable adds a
   `create_client` helper/RPC, use that instead — it sets the synthetic email + username in one step.)*
3. Grant more credits if needed: SQL Editor → `select grant_credits('<their-uuid>', 200);` (uuid is on the
   user row in Authentication → Users, or the profiles table).
4. Send the client their **username-or-email + password + the URL** (realstagram.ai). That's the only
   entry point now.
5. To pause a client without deleting: set their `profiles.is_active = false` in Table Editor.

Do this once **for yourself first** (an email+password admin account) *before* disabling Google, so you
keep access.

---

## 5. Env / config (flags — reversible)
Add to `.env.local`, `.env.local.example` (as placeholders), and **[Daniel] to Vercel (Prod + Preview),
then redeploy**:
```
PAYMENTS_ENABLED=false
# NEXT_PUBLIC_PAYMENTS_ENABLED=false   # only if the client UI needs it for conditional render
```
Flipping either back to `true` (plus re-enabling the Supabase toggles) fully restores the current
behavior — that's the reversibility requirement.

Keep `NOWPAYMENTS_*` env vars in place (unused while frozen, needed when it comes back).

---

## Done when
- [ ] The login page offers **only** username-or-email + password sign-in — no signup tab, no Google button.
- [ ] A **username-only** account (created as `<name>@clients.realstagram.ai`) logs in with just the
      username, sees its `username` in the header, and never triggers an email.
- [ ] Supabase public signup is **off** and Google provider is **off**; a random person cannot create an
      account by any route.
- [ ] Daniel can create a user in the Supabase dashboard, that user can log in, and it lands in the studio
      with its starter credits.
- [ ] `grant_credits` works from the SQL editor and the balance updates live (Realtime) in the UI.
- [ ] No purchase UI anywhere; `/credits` is a read-only balance page; `/api/credits/checkout` returns 403
      when the flag is off.
- [ ] Generation, credit *spending*, refunds, history, and webhooks all still work unchanged.
- [ ] `is_active = false` locks a client out (if the allowlist gate is implemented).
- [ ] `PAYMENTS_ENABLED` documented for Daniel to add to Vercel.

## Hard rules
- **Freeze, don't delete.** No removing NOWPayments code, checkout, packs, or the webhook — they must be
  one flag/toggle away from working again.
- Never commit `.env*`. `PAYMENTS_ENABLED` is server-only unless a `NEXT_PUBLIC_` mirror is genuinely
  needed for rendering.
- `grant_credits` and all credit RPCs are **service-role only** — never callable from the browser.
- Don't touch the validated workflow-patching or the Phase E webhook/reconcile logic.

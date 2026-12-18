"use client";

// Settings › Account (#account — the default; docs/SETTINGS.md, docs/TEAM.md "The logins"): EVERY signed-in person, in a
// personal account or a team alike — it is the PERSON's, never the account's. A flush panel of 56 px rows (the label
// column 160 px):
//   Email      the login's address (read only, mute)
//   Username   the name they sign in with (profiles.username); Save (quiet, off while unchanged) → PATCH
//              /api/account/profile { username } → the toast "Username saved" + router.refresh() (the account menu's name
//              is the username — the (app) layout's seed). A refusal sits under the field in --m-red (400 the rule's
//              words, 409 taken — another profile's, or a synthetic login's local part). It takes effect at the next sign-in.
//   Password   "Change password" sends the password-reset email for their own login (POST /api/auth/forgot — the sign-in
//              page's "Forgot your password?" machinery) → the toast "Check your email"
//   Team       "Ascensus Lab · Owner" / "· Manager" — in a team only (team mode)
//   Daily cap  a MANAGER seat with a cap: "$8.20 of $25.00 used today", a 2 px bar (green, amber from 70 %, red at the cap),
//              "Set by the owners. Resets at midnight UTC." (GET's `cap` — memberCap.capToday)
// Then a quiet "Sign out" under the panel (the account menu's — AccountMenu.useSignOut).
// useAccountForm() holds the state (GET once) + the actions; AccountView is pure on it (the team golden renders it).

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { apiCall } from "@/lib/apiCall";
import { toast } from "@/components/ui/feedback";
import { SectionBody, SectionHead } from "@/components/settings/SectionHead";
import { useSignOut } from "@/components/shell/AccountMenu";
import { ACCOUNT_COPY, usernameOf, type CapToday, type ProfileAnswer, type UsernameAnswer } from "@/lib/accountProfile";
import { fmtUsd } from "@/lib/pricing";
import { roleWord } from "@/lib/team";
import { useTeam } from "@/lib/useTeam";

type AccountState = {
  /** null = still reading */
  data: ProfileAnswer | null;
  /** the read's failure (its words) */
  error: string | null;
  /** the Username field as typed */
  value: string;
  busy: boolean;
  /** the save's refusal, under the field */
  formError: string | null;
  /** the password-reset email is being asked for */
  resetting: boolean;
};
type AccountActions = { setValue: (v: string) => void; save: () => void; resetPassword: () => void; signOut: () => void };

/** the state (GET once) + the save, the reset email, the sign-out */
function useAccountForm(): AccountState & AccountActions {
  const router = useRouter();
  const signOut = useSignOut();
  const [data, setData] = useState<ProfileAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [value, setValueState] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  useEffect(() => {
    let on = true;
    apiCall<ProfileAnswer>("GET", "/api/account/profile", undefined, "account")
      .then((a) => {
        if (!on) return;
        setData(a);
        setValueState(a.username ?? "");
      })
      .catch((e: unknown) => on && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      on = false;
    };
  }, []);
  return {
    data,
    error,
    value,
    busy,
    formError,
    resetting,
    signOut,
    setValue: (v) => {
      setValueState(v);
      if (formError) setFormError(null);
    },
    save: () => {
      if (busy || !data) return;
      const read = usernameOf(value);
      if ("error" in read) {
        setFormError(read.error);
        return;
      }
      if (read.ok === data.username) {
        setValueState(read.ok);
        return;
      }
      void (async () => {
        setBusy(true);
        try {
          const a = await apiCall<UsernameAnswer>("PATCH", "/api/account/profile", { username: read.ok }, "account");
          setData({ ...data, username: a.username });
          setValueState(a.username);
          setFormError(null);
          toast({ kind: "ok", title: ACCOUNT_COPY.saved });
          // the account menu's name is the username (the (app) layout reads it on the server)
          router.refresh();
        } catch (e) {
          setFormError(e instanceof Error ? e.message : String(e));
        } finally {
          setBusy(false);
        }
      })();
    },
    resetPassword: () => {
      const email = data?.email;
      if (resetting || !email) return;
      void (async () => {
        setResetting(true);
        try {
          await apiCall<{ ok: true }>("POST", "/api/auth/forgot", { login: email }, "password reset");
          toast({ kind: "ok", title: ACCOUNT_COPY.resetSent });
        } catch (e) {
          toast({ kind: "err", title: ACCOUNT_COPY.couldNotReset, detail: e instanceof Error ? e.message : String(e) });
        } finally {
          setResetting(false);
        }
      })();
    },
  };
}

/** The cap's bar: the share used (0–100) and its colour — green, amber from 70 %, red at the cap (a $0 cap is used up). */
export function capBarOf(cap: CapToday): { pct: number; tone: "green" | "amber" | "red" } {
  const used = cap.usd > 0 ? cap.spentUsd / cap.usd : 1;
  const tone = used >= 1 - 1e-9 ? "red" : used >= 0.7 ? "amber" : "green";
  return { pct: Math.round(Math.min(1, Math.max(0, used)) * 100), tone };
}

function Row({ label, children, data }: { label: string; children: ReactNode; data?: string }) {
  return (
    <div className="se-kv" data-account-row={data}>
      <span className="se-kl">{label}</span>
      <div className="se-kval">{children}</div>
    </div>
  );
}

/** The section's body, pure on the state; `team` = "Ascensus Lab · Owner" in a team, null in a personal account. */
export function AccountView({ s, team }: { s: AccountState & AccountActions; team: string | null }) {
  const C = ACCOUNT_COPY;
  const d = s.data;
  const unchanged = !!d && s.value.trim().toLowerCase() === (d.username ?? "");
  const bar = d?.cap ? capBarOf(d.cap) : null;
  return (
    <>
      {s.error && <p className="se-bad" data-account-error>{s.error}</p>}
      {!d && !s.error && <p className="sx-note" data-account-loading>{C.loading}</p>}
      {d && (
        <>
          <div className="sx-panel se-rows-panel">
            <Row label={C.email} data="email">
              <span className="se-mute" data-account-email>{d.email ?? "—"}</span>
            </Row>
            <Row label={C.username} data="username">
              <form
                className="se-form"
                aria-label={C.username}
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  s.save();
                }}
                data-account-form
              >
                <input
                  className="se-input"
                  type="text"
                  name="username"
                  value={s.value}
                  placeholder={C.usernamePlaceholder}
                  maxLength={32}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  readOnly={s.busy}
                  aria-label={C.username}
                  aria-invalid={s.formError ? true : undefined}
                  onChange={(e) => s.setValue(e.target.value)}
                  data-account-username
                />
                <button type="submit" className="se-btn" disabled={s.busy || unchanged} data-account-save>
                  {C.save}
                </button>
                {s.formError && <span className="se-bad se-under" role="alert" data-account-form-error>{s.formError}</span>}
              </form>
            </Row>
            <Row label={C.password} data="password">
              <button type="button" className="se-btn" disabled={s.resetting || !d.email} onClick={s.resetPassword} data-account-password>
                {C.changePassword}
              </button>
            </Row>
            {team && (
              <Row label={C.team} data="team">
                <span data-account-team>{team}</span>
              </Row>
            )}
            {d.cap && bar && (
              <Row label={C.cap} data="cap">
                <div className="se-cap" data-account-cap>
                  <span className="se-capline">
                    <span>{fmtUsd(d.cap.spentUsd)}</span> <span className="se-mute">{C.capOf(fmtUsd(d.cap.usd))}</span>
                  </span>
                  <span className="se-bar" aria-hidden>
                    <i className={bar.tone} style={{ width: `${bar.pct}%` }} />
                  </span>
                  <span className="se-sub">{C.capNote}</span>
                </div>
              </Row>
            )}
          </div>
          <div>
            <button type="button" className="se-btn" onClick={s.signOut} data-account-sign-out>
              {C.signOut}
            </button>
          </div>
        </>
      )}
    </>
  );
}

/** Settings › Account: the head + the panel + Sign out. */
export function AccountSection() {
  const s = useAccountForm();
  const seed = useTeam();
  const team = seed.mode ? `${seed.account.name} · ${roleWord(seed.role)}` : null;
  return (
    <section className="se-sec" aria-label={ACCOUNT_COPY.title} data-settings-account>
      <SectionHead title={ACCOUNT_COPY.title} />
      <SectionBody>
        <AccountView s={s} team={team} />
      </SectionBody>
    </section>
  );
}

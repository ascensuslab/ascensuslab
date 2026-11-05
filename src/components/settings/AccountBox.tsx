"use client";

// "Your account" (LG1 §6, 2026-11-05 — docs/SETTINGS.md, docs/TEAM.md "The logins"): Settings' FIRST box (#account), for EVERY
// signed-in person — in a personal account or a team alike: it is the PERSON's, never the account's. Daniel: "the name should
// be the username that they assign it to them freely, so username can be changed in settings for your account too".
//   Email      the login's address (read only — the JWT's email)
//   Username   the name they sign in with (profiles.username — EM3's makeLogin set it from their display name), the rule under
//              it in words; Save → PATCH /api/account/profile { username } → the toast "Username saved" + router.refresh() (the
//              account menu's name is the username — the (app) layout's seed). Refusals sit under the field (400 the rule,
//              409 taken — another profile's, or a synthetic login's local part). It takes effect at the next sign-in; the
//              session is untouched.
// No "Display name": profiles has no such column (a team seat's name is account_members.display_name — the owner's to set
// in Members). useAccountBox() holds the state (GET once) + the save; AccountBoxView is pure on it (the team golden renders it).

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { apiCall } from "@/lib/apiCall";
import { toast } from "@/components/ui/feedback";
import { ACCOUNT_ANCHOR, ACCOUNT_COPY, usernameOf, type ProfileAnswer, type UsernameAnswer } from "@/lib/accountProfile";

export type AccountBoxState = {
  /** null = still reading */
  data: ProfileAnswer | null;
  /** the read's failure (its words) */
  error: string | null;
  /** the Username field as typed */
  value: string;
  busy: boolean;
  /** the save's refusal, under the field */
  formError: string | null;
};
export type AccountBoxActions = { setValue: (v: string) => void; save: () => void };

/** the state (GET once) + the save */
export function useAccountBox(): AccountBoxState & AccountBoxActions {
  const router = useRouter();
  const [data, setData] = useState<ProfileAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [value, setValueState] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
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
  };
}

/** The box's contents, pure on the state (desktop and phone alike — the page's CSS sizes them). */
export function AccountBoxView({ s }: { s: AccountBoxState & AccountBoxActions }) {
  const C = ACCOUNT_COPY;
  const d = s.data;
  const unchanged = !!d && s.value.trim().toLowerCase() === (d.username ?? "");
  return (
    <>
      <div className="cn-head">
        <span className="st-ch">{C.title}</span>
      </div>
      <div className="ac-body">
        {s.error && <span className="cn-dim mb-bad" data-account-error>{s.error}</span>}
        {!d && !s.error && <span className="cn-dim" data-account-loading>{C.loading}</span>}
        {d && (
          <form
            className="ac-form"
            aria-label={C.title}
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              s.save();
            }}
            data-account-form
          >
            <div className="mb-field ac-login">
              <span className="l">{C.email}</span>
              <span className="v" data-account-email>{d.email ?? "—"}</span>
            </div>
            <label className="mb-field">
              <span className="l">{C.username}</span>
              <input
                className="rs-input"
                type="text"
                name="username"
                value={s.value}
                placeholder={C.usernamePlaceholder}
                maxLength={32}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                readOnly={s.busy}
                aria-invalid={s.formError ? true : undefined}
                aria-describedby="ac-rule"
                onChange={(e) => s.setValue(e.target.value)}
                data-account-username
              />
            </label>
            <span className="cn-dim ac-rule" id="ac-rule" data-account-rule>{C.rule}</span>
            {s.formError && <span className="cn-dim mb-bad" role="alert" data-account-form-error>{s.formError}</span>}
            <div className="cn-row">
              <button type="submit" className="cn-btn pri" disabled={s.busy || unchanged} data-account-save>
                {C.save}
              </button>
            </div>
          </form>
        )}
      </div>
    </>
  );
}

/** Settings' "Your account" box (everyone): the section (id "account"), brought into view at /settings#account inside the
 *  page's own scroller (as the other boxes do — never the window). */
export function AccountBox({ className = "co-keys co-account" }: { className?: string }) {
  const s = useAccountBox();
  const ref = useRef<HTMLElement | null>(null);
  const ready = s.data !== null;
  useEffect(() => {
    const toBox = () => {
      if (window.location.hash !== `#${ACCOUNT_ANCHOR}`) return;
      const el = ref.current;
      const scroller = el?.closest(".co-page, .cp-page") as HTMLElement | null;
      if (!el || !scroller) return;
      scroller.scrollTop += el.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 8;
    };
    toBox();
    window.addEventListener("hashchange", toBox);
    return () => window.removeEventListener("hashchange", toBox);
  }, [ready]);
  return (
    <section ref={ref} id={ACCOUNT_ANCHOR} className={className} aria-label={ACCOUNT_COPY.title} data-settings-account>
      <AccountBoxView s={s} />
    </section>
  );
}

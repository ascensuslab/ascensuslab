"use client";

// Members (TM1, 2026-11-04 — docs/TEAM.md "The Members page"; opus5-changes/2026-11-04-team-accounts/BRIEF.md §7): a box on
// Costs (/credits) under Trend Hub, on the same .co-keys frame, for the account's OWNER only (CostsNext mounts it when
// useTeam().role is owner — TM1c: an owner SEAT too); /credits#members scrolls to it. Daniel's decisions: one login per person;
// Owner + Member; a per-member daily cap on the team's keys. TM1d (2026-11-04 evening, Daniel: "i still see the add a member thing,
// that shouldnt be a thing, why is there a password too? adding members shoudl only be possible internally for now"): no Add
// form, no password anywhere. EM1 (2026-11-05): add by email. EM2 (2026-11-05): the server made a new login and emailed it.
// EM3 (2026-11-05): "Add to the team" seated a login that already existed only. EM4 (2026-11-09 — Daniel: "even if they dont
// have an account they should be able to just add email and they will recieve an email invitation to the team"): an
// address with no login works too — the SERVER makes the login and emails the invitation. No password field here either;
// the box never sees one (the answer says only which path the add took).
//   the list        each person: name · username · Owner / Member · today's spend · the cap (members) · added on —
//                   removed ones last, dimmed
//   Add to the team "Add someone by email": Email · Name · Role (Owner / Member) · Daily cap (members) → POST
//                   /api/account/members { email, display_name, role, daily_cap_usd? } → the toast by the answer's `added`:
//                   "<name> added — the email is on its way" (a login that exists) or "<name> invited — the email is on
//                   its way" (a login made); refusals in words under the form (a bad field, already on the team, email
//                   not set up / not sent)
//   Set cap         a live MEMBER: an inline amount + Save → PATCH { id, daily_cap_usd }
//   Remove          EM2: every live seat, owner or member, except the account's self row and your own — a confirm, then
//                   DELETE { id } (soft: they fall back to their personal account — the login stays on; what they made in
//                   the team stays, signed)
// phase-by not applied → the words with the file's name, nothing to add.
// ST1 (2026-11-05): the box moved to Settings (`/settings#members` — SettingsPage mounts it, the same owner-in-a-team gate).
//   useMembersBox()   the state (GET once) + the writes — MembersBoxView is pure on it (the golden renders it)
import { useCallback, useEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { apiCall } from "@/lib/apiCall";
import { confirm } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/feedback";
import { fmtUsd } from "@/lib/pricing";
import { useTeam } from "@/lib/useTeam";
import {
  MEMBER_CAP_DEFAULT_USD, MEMBER_NAME_MAX, INVITE_EMAIL_MAX, TEAM_COPY, TEAM_ROLES, readCapValue, readInviteInput, roleWord,
  type MemberView, type MembersAnswer, type TeamRole,
} from "@/lib/team";

/** /settings#members lands on the box (ST1, 2026-11-05: the box moved from Costs to Settings) */
export const MEMBERS_ANCHOR = "members";

/** EM1: the Add form's fields as typed */
export type InviteForm = { email: string; display_name: string; role: TeamRole; daily_cap_usd: string };
export const EMPTY_INVITE: InviteForm = { email: "", display_name: "", role: "member", daily_cap_usd: String(MEMBER_CAP_DEFAULT_USD) };
/** POST's answer (EM2: MemberAddedAnswer — which path the add took; EM4: "new" — a login made — or "existing") */
type InviteAnswer = MembersAnswer & { added?: "new" | "existing" };

/** "4 November 2026" */
const dateOf = (iso: string): string => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "—";
};

export type MembersBoxState = {
  /** null = still reading */
  data: MembersAnswer | null;
  error: string | null;
  busy: boolean;
  /** EM1: the Add form, open (null = closed) */
  form: InviteForm | null;
  formError: string | null;
  /** the member whose cap is being set + the amount typed */
  capEdit: { id: string; value: string } | null;
};

export type MembersBoxActions = {
  openForm: () => void;
  setForm: (f: InviteForm) => void;
  cancelForm: () => void;
  submit: () => void;
  editCap: (id: string, value: string) => void;
  cancelCap: () => void;
  saveCap: () => void;
  remove: (m: MemberView) => void;
};

/** the state (GET once) + the writes */
export function useMembersBox(): MembersBoxState & MembersBoxActions {
  const [data, setData] = useState<MembersAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setFormState] = useState<InviteForm | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [capEdit, setCapEdit] = useState<{ id: string; value: string } | null>(null);
  useEffect(() => {
    let on = true;
    apiCall<MembersAnswer>("GET", "/api/account/members", undefined, "members")
      .then((a) => on && setData(a))
      .catch((e: unknown) => on && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      on = false;
    };
  }, []);
  const write = useCallback(async (method: "POST" | "PATCH" | "DELETE", body: unknown): Promise<InviteAnswer | null> => {
    setBusy(true);
    try {
      const a = await apiCall<InviteAnswer>(method, "/api/account/members", body, "members");
      setData(a);
      return a;
    } catch (e) {
      const words = e instanceof Error ? e.message : String(e);
      // the add's refusal sits under its form (the field, already on the team, email not set up / not sent); the rest toast
      if (method === "POST") setFormError(words);
      else toast({ title: TEAM_COPY.couldNot, detail: words });
      return null;
    } finally {
      setBusy(false);
    }
  }, []);
  return {
    data,
    error,
    busy,
    form,
    formError,
    capEdit,
    openForm: () => {
      setFormError(null);
      setFormState({ ...EMPTY_INVITE, daily_cap_usd: String(data?.defaultCapUsd ?? MEMBER_CAP_DEFAULT_USD) });
    },
    setForm: (f) => setFormState(f),
    cancelForm: () => {
      setFormState(null);
      setFormError(null);
    },
    submit: () => {
      if (!form || busy) return;
      const read = readInviteInput(form);
      if ("error" in read) {
        setFormError(read.error);
        return;
      }
      void (async () => {
        const { email, displayName, role, dailyCapUsd } = read.ok;
        const a = await write("POST", { email, display_name: displayName, role, ...(role === "member" ? { daily_cap_usd: dailyCapUsd } : {}) });
        if (!a) return;
        setFormState(null);
        setFormError(null);
        // EM4: the words by the path the add took — a login made ("new") or one that exists
        toast({ kind: "ok", title: a.added === "new" ? TEAM_COPY.invitedNew1(displayName) : TEAM_COPY.invited1(displayName) });
      })();
    },
    editCap: (id, value) => setCapEdit({ id, value }),
    cancelCap: () => setCapEdit(null),
    saveCap: () => {
      if (!capEdit || busy) return;
      const usd = readCapValue(capEdit.value);
      if (usd === null) {
        toast({ title: TEAM_COPY.couldNot, detail: TEAM_COPY.badCap });
        return;
      }
      void (async () => {
        if (await write("PATCH", { id: capEdit.id, daily_cap_usd: usd })) setCapEdit(null);
      })();
    },
    remove: (m) => {
      void (async () => {
        const ok = await confirm({ title: TEAM_COPY.removeTitle(m.name), body: TEAM_COPY.removeBody, confirmLabel: TEAM_COPY.remove, danger: true });
        if (!ok) return;
        if (await write("DELETE", { id: m.id })) toast({ kind: "ok", title: TEAM_COPY.removed1(m.name) });
      })();
    },
  };
}

/** The box's contents, pure on the state (desktop and phone alike — the page's CSS sizes them). `meId` = the signed-in
 *  person (useTeam().actor), `accountId` = the account (its own self row — never listed in a team, never removable). */
export function MembersBoxView({ s, meId, accountId = "" }: { s: MembersBoxState & MembersBoxActions; meId: string; accountId?: string }) {
  const data = s.data;
  const notSetUp = data?.notSetUp ?? null;
  const form = s.form;
  const field = (k: "email" | "display_name" | "daily_cap_usd", label: string, type: "text" | "email" = "text", extra: InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="mb-field">
      <span className="l">{label}</span>
      <input
        className="rs-input"
        type={type}
        value={form?.[k] ?? ""}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => form && s.setForm({ ...form, [k]: e.target.value })}
        data-member-field={k}
        {...extra}
      />
    </label>
  );
  return (
    <>
      <div className="cn-head">
        <span className="st-ch">{TEAM_COPY.boxTitle}</span>
      </div>
      <div className="mb-body">
        <span className="cn-dim">{TEAM_COPY.intro}</span>
        {s.error && <span className="cn-dim mb-bad" data-members-error>{s.error}</span>}
        {notSetUp && <span className="cn-dim" data-members-not-set-up>{notSetUp}</span>}
        {!data && !s.error && <span className="cn-dim" data-members-loading>{TEAM_COPY.loading}</span>}
        {data && data.members.length > 0 && (
          <div className="mb-list" role="list">
            {data.members.map((m) => {
              const editing = s.capEdit?.id === m.id;
              // a live member's cap; EM2: Remove on every live seat, owner or member — not the account's own row, not yours
              const canCap = m.role === "member" && !m.removedAt;
              const canRemove = !m.removedAt && m.id !== meId && m.id !== accountId;
              return (
                <div key={m.id} className={`mb-row${m.removedAt ? " gone" : ""}`} role="listitem" data-member={m.id} data-role={m.role}>
                  <div className="who">
                    <b>{m.name}</b>
                    {m.id === meId && <span className="me">{`(${TEAM_COPY.you})`}</span>}
                    {m.username && <span className="un">{m.username}</span>}
                  </div>
                  <span className="role" data-member-role>{m.removedAt ? TEAM_COPY.removed : roleWord(m.role)}</span>
                  <span className="spent" data-member-spent>{m.role === "member" && !m.removedAt ? TEAM_COPY.spentToday(fmtUsd(m.spentTodayUsd)) : ""}</span>
                  <span className="cap" data-member-cap>
                    {m.role === "member" && m.dailyCapUsd !== null ? TEAM_COPY.capOf(fmtUsd(m.dailyCapUsd)) : m.role === "owner" ? TEAM_COPY.noCap : ""}
                  </span>
                  <span className="added">{TEAM_COPY.addedOn(dateOf(m.addedAt))}</span>
                  {(canCap || canRemove) && (
                    <span className="acts">
                      {editing ? (
                        <>
                          <input
                            className="rs-input mb-capin"
                            inputMode="decimal"
                            aria-label={TEAM_COPY.cap}
                            value={s.capEdit?.value ?? ""}
                            onChange={(e) => s.editCap(m.id, e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") s.saveCap();
                              if (e.key === "Escape") s.cancelCap();
                            }}
                            data-member-capin
                          />
                          <button type="button" className="cn-btn pri" disabled={s.busy} onClick={s.saveCap} data-member-cap-save>
                            {TEAM_COPY.save}
                          </button>
                          <button type="button" className="cn-btn" onClick={s.cancelCap}>
                            {TEAM_COPY.cancel}
                          </button>
                        </>
                      ) : (
                        <>
                          {canCap && (
                            <button type="button" className="cn-btn" disabled={s.busy} onClick={() => s.editCap(m.id, String(m.dailyCapUsd ?? MEMBER_CAP_DEFAULT_USD))} data-member-set-cap>
                              {TEAM_COPY.setCap}
                            </button>
                          )}
                          {canRemove && (
                            <button type="button" className="cn-btn mb-rm" disabled={s.busy} onClick={() => s.remove(m)} data-member-remove>
                              {TEAM_COPY.remove}
                            </button>
                          )}
                        </>
                      )}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {data && !notSetUp && !form && (
          <div className="cn-row">
            <button type="button" className="cn-btn pri" onClick={s.openForm} data-member-invite>
              {TEAM_COPY.invite}
            </button>
          </div>
        )}
        {form && (
          <form
            className="mb-form"
            aria-label={TEAM_COPY.inviteTitle}
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              s.submit();
            }}
            data-member-form
          >
            <span className="mb-ftitle">{TEAM_COPY.inviteTitle}</span>
            {field("email", TEAM_COPY.email, "email", { maxLength: INVITE_EMAIL_MAX, autoCapitalize: "none", inputMode: "email", autoFocus: true })}
            {field("display_name", TEAM_COPY.displayName, "text", { maxLength: MEMBER_NAME_MAX })}
            <div className="mb-field">
              <span className="l" id="mb-role-l">{TEAM_COPY.role}</span>
              <div className="mb-roles" role="radiogroup" aria-labelledby="mb-role-l" data-member-roles>
                {TEAM_ROLES.map((r) => (
                  <button
                    key={r}
                    type="button"
                    role="radio"
                    aria-checked={form.role === r}
                    className="cn-btn"
                    onClick={() => s.setForm({ ...form, role: r })}
                    data-member-role-pick={r}
                  >
                    {roleWord(r)}
                  </button>
                ))}
              </div>
            </div>
            {form.role === "member" && field("daily_cap_usd", TEAM_COPY.cap, "text", { inputMode: "decimal" })}
            <span className="cn-dim mb-hint" data-member-hint>{TEAM_COPY.inviteHint}</span>
            {s.formError && <span className="cn-dim mb-bad" role="alert" data-member-form-error>{s.formError}</span>}
            <div className="cn-row">
              <button type="submit" className="cn-btn pri" disabled={s.busy} data-member-invite-send>
                {TEAM_COPY.inviteSend}
              </button>
              <button type="button" className="cn-btn" onClick={s.cancelForm}>
                {TEAM_COPY.cancel}
              </button>
            </div>
          </form>
        )}
      </div>
    </>
  );
}

/** Settings' "Members" box (owners only — the page decides: SettingsPage, ST1): the section (id "members"), brought into view
 *  at /settings#members inside the page's own scroller (as the Trend Hub box does). */
export function MembersBox({ meId, className = "co-keys co-members" }: { meId: string; className?: string }) {
  const s = useMembersBox();
  // EM2: the account's own id — its self row is never removable (the server refuses it too)
  const accountId = useTeam().account.id;
  const ref = useRef<HTMLElement | null>(null);
  const ready = s.data !== null;
  useEffect(() => {
    const toBox = () => {
      if (window.location.hash !== `#${MEMBERS_ANCHOR}`) return;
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
    <section ref={ref} id={MEMBERS_ANCHOR} className={className} aria-label={TEAM_COPY.boxTitle} data-members-box>
      <MembersBoxView s={s} meId={meId} accountId={accountId} />
    </section>
  );
}

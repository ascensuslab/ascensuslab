"use client";

// Members (TM1, 2026-11-04 — docs/TEAM.md "The Members page"; opus5-changes/2026-11-04-team-accounts/BRIEF.md §7): a box on
// Costs (/credits) under Trend Hub, on the same .co-keys frame, for the account's OWNER only (CostsNext mounts it when
// useTeam().role is owner); /credits#members scrolls to it. Daniel's decisions: one login per person, made by the owner
// (username + password — no e-mail flow); Owner + Member; a per-member daily cap on the team's keys.
//   the list        each person: name · username · Owner / Member · today's spend · the cap (members) · added on —
//                   removed ones last, dimmed
//   Add a member    Name · Username · Password · Daily cap → POST /api/account/members; the password lives in the form only
//                   (cleared on Add and on Cancel — never stored in the browser, never shown again); after it one line:
//                   "<username> can sign in now. The password is not shown again — hand it over yourself."
//   Set cap         an inline amount + Save → PATCH { id, daily_cap_usd }
//   Remove          a confirm, then DELETE { id } (soft: they can no longer sign in; what they made stays, signed)
// phase-by not applied → the words with the file's name, nothing to add.
//   useMembersBox()   the state (GET once) + the writes — MembersBoxView is pure on it (the golden renders it)
import { useCallback, useEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { apiCall } from "@/lib/apiCall";
import { confirm } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/feedback";
import { fmtUsd } from "@/lib/pricing";
import { MEMBER_CAP_DEFAULT_USD, TEAM_COPY, readCapValue, readMemberInput, roleWord, type MemberView, type MembersAnswer } from "@/lib/team";

/** /credits#members lands on the box */
export const MEMBERS_ANCHOR = "members";

/** "4 November 2026" */
const dateOf = (iso: string): string => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "—";
};

export type MemberForm = { display_name: string; username: string; password: string; daily_cap_usd: string };
export const EMPTY_FORM: MemberForm = { display_name: "", username: "", password: "", daily_cap_usd: String(MEMBER_CAP_DEFAULT_USD) };

export type MembersBoxState = {
  /** null = still reading */
  data: MembersAnswer | null;
  error: string | null;
  busy: boolean;
  /** the Add form, open (null = closed) */
  form: MemberForm | null;
  formError: string | null;
  /** the line after an Add (the username), null = none */
  added: string | null;
  /** the member whose cap is being set + the amount typed */
  capEdit: { id: string; value: string } | null;
};

export type MembersBoxActions = {
  openForm: () => void;
  setForm: (f: MemberForm) => void;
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
  const [form, setFormState] = useState<MemberForm | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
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
  const write = useCallback(async (method: "POST" | "PATCH" | "DELETE", body: unknown): Promise<(MembersAnswer & { id?: string }) | null> => {
    setBusy(true);
    try {
      const a = await apiCall<MembersAnswer & { id?: string }>(method, "/api/account/members", body, "members");
      setData(a);
      return a;
    } catch (e) {
      const words = e instanceof Error ? e.message : String(e);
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
    added,
    capEdit,
    openForm: () => {
      setAdded(null);
      setFormError(null);
      setFormState({ ...EMPTY_FORM, daily_cap_usd: String(data?.defaultCapUsd ?? MEMBER_CAP_DEFAULT_USD) });
    },
    setForm: (f) => setFormState(f),
    cancelForm: () => {
      setFormState(null);
      setFormError(null);
    },
    submit: () => {
      if (!form || busy) return;
      const read = readMemberInput(form);
      if ("error" in read) {
        setFormError(read.error);
        return;
      }
      void (async () => {
        const a = await write("POST", { display_name: read.ok.displayName, username: read.ok.username, password: read.ok.password, daily_cap_usd: read.ok.dailyCapUsd });
        if (!a) return;
        // the password goes with the form — never kept, never shown again
        setFormState(null);
        setFormError(null);
        setAdded(read.ok.username);
        toast({ kind: "ok", title: TEAM_COPY.added1(read.ok.displayName) });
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

/** The box's contents, pure on the state (desktop and phone alike — the page's CSS sizes them). */
export function MembersBoxView({ s, meId }: { s: MembersBoxState & MembersBoxActions; meId: string }) {
  const data = s.data;
  const notSetUp = data?.notSetUp ?? null;
  const field = (k: keyof MemberForm, label: string, type: "text" | "password" = "text", extra: InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="mb-field">
      <span className="l">{label}</span>
      <input
        className="rs-input"
        type={type}
        value={s.form?.[k] ?? ""}
        autoComplete={type === "password" ? "new-password" : "off"}
        spellCheck={false}
        onChange={(e) => s.form && s.setForm({ ...s.form, [k]: e.target.value })}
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
                  {m.role === "member" && !m.removedAt && (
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
                          <button type="button" className="cn-btn" disabled={s.busy} onClick={() => s.editCap(m.id, String(m.dailyCapUsd ?? MEMBER_CAP_DEFAULT_USD))} data-member-set-cap>
                            {TEAM_COPY.setCap}
                          </button>
                          <button type="button" className="cn-btn mb-rm" disabled={s.busy} onClick={() => s.remove(m)} data-member-remove>
                            {TEAM_COPY.remove}
                          </button>
                        </>
                      )}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {s.added && (
          <span className="mb-note" role="status" data-member-added>
            {TEAM_COPY.shownOnce(s.added)}
          </span>
        )}
        {data && !notSetUp && !s.form && (
          <div className="cn-row">
            <button type="button" className="cn-btn pri" onClick={s.openForm} data-member-add>
              {TEAM_COPY.add}
            </button>
          </div>
        )}
        {s.form && (
          <form
            className="mb-form"
            aria-label={TEAM_COPY.addTitle}
            onSubmit={(e) => {
              e.preventDefault();
              s.submit();
            }}
            data-member-form
          >
            {field("display_name", TEAM_COPY.displayName, "text", { maxLength: 40 })}
            {field("username", TEAM_COPY.username, "text", { maxLength: 32, autoCapitalize: "none" })}
            <span className="cn-dim mb-hint" data-member-hint>{TEAM_COPY.loginHint}</span>
            {field("password", TEAM_COPY.password, "password")}
            {field("daily_cap_usd", TEAM_COPY.cap, "text", { inputMode: "decimal" })}
            {s.formError && <span className="cn-dim mb-bad" role="alert" data-member-form-error>{s.formError}</span>}
            <div className="cn-row">
              <button type="submit" className="cn-btn pri" disabled={s.busy} data-member-create>
                {TEAM_COPY.create}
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

/** Costs' "Members" box (owners only — the page decides): the section (id "members"), brought into view at
 *  /credits#members inside the page's own scroller (as the Trend Hub box does). */
export function MembersBox({ meId, className = "co-keys co-members" }: { meId: string; className?: string }) {
  const s = useMembersBox();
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
      <MembersBoxView s={s} meId={meId} />
    </section>
  );
}

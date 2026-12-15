"use client";
// Settings › Team (SR2, 2026-12-15 — the mock-up Bartolic approved; docs/TEAM.md "Invites (SR2, 2026-12-15)"). Owners
// inside a team only — the frame decides (SettingsPage). Styles: team.css (+ settings.css's kit, section.css's head).
//   the head      "Team" · "6 people · 2 waiting to join" · the black Invite
//   Members       Find someone; Person (the 28 px tile) · Role (a menu; your own is text) · Today (a manager's spend of the
//                 cap, a 2 px bar green / amber / red, "Cap reached") · Daily cap (a popover) · Last active · ⋯ (Change
//                 role › Owner / Manager, Set daily cap, Send password reset, Export their activity, Remove from team)
//   Waiting to join  the envelope tile · Role · the state line ("Sent by you · 15 Dec · 7 days left" / Expired) · the cap ·
//                 Resend · ⋯ (Resend invite, Copy invite link, Change role or cap, Cancel invite) — or the one line when the
//                 invites are not set up
//   Removed       closed by default: "Was a manager · $100 a day · removed 12 Nov by Daniel" + Add back
//   the foot      "Daily caps reset at midnight UTC. Owners are never capped."
// The phone (< 700 px): 64 px rows; a person or an invite opens a bottom sheet (44 px controls, 16 px inputs).
// TeamSectionView is PURE (every value and handler a prop — the team golden renders it); TeamSection holds the state and
// talks to /api/account/members(/role, /restore, /reset) and /api/account/invites(/resend, /link).
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { GroupLabel, SectionBody, SectionHead } from "@/components/settings/SectionHead";
import Sheet from "@/components/shell/Sheet";
import AnchoredPop from "@/components/ui/AnchoredPop";
import { confirm } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/feedback";
import {
  INVITE_COPY as I,
  capFirst,
  dayMonth,
  inviteLineOf,
  lastActiveWord,
  type InviteConflict,
  type InvitesAnswer,
  type InviteView,
} from "@/lib/invites";
import { fmtUsdFlat } from "@/lib/pricing";
import { MEMBER_CAP_DEFAULT_USD, TEAM_COPY as T, readCapValue, roleWord, type MembersAnswer, type MemberView, type TeamRole } from "@/lib/team";
import { useIsPhone } from "@/lib/useIsPhone";

// ── the pure pieces ──
/** a cap's figure: whole dollars without cents ("$100"), else the cents ("$12.50") */
export const capUsd = (n: number): string => (Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`);
/** the cap's button: "$100 a day" */
export const capLabel = (n: number): string => T.capOf(capUsd(n));

export type TodayView = { spent: string; of: string | null; pct: number; tone: "green" | "amber" | "red" | null; reached: boolean };
/** Today's cell: an owner's spend alone; a manager's "of $cap", the bar (green < 80 %, amber, red at 100 %) and the tag */
export function todayOf(m: Pick<MemberView, "role" | "dailyCapUsd" | "spentTodayUsd">): TodayView {
  const spent = fmtUsdFlat(m.spentTodayUsd);
  if (m.role !== "manager" || m.dailyCapUsd === null) return { spent, of: null, pct: 0, tone: null, reached: false };
  const cap = m.dailyCapUsd;
  const ratio = cap > 0 ? m.spentTodayUsd / cap : 1;
  const reached = ratio >= 1;
  return { spent, of: T.ofCap(capUsd(cap)), pct: Math.max(0, Math.min(100, Math.round(ratio * 100))), tone: reached ? "red" : ratio >= 0.8 ? "amber" : "green", reached };
}

/** a person's initial for the tile */
const initialOf = (name: string): string => (name.trim().charAt(0) || "?").toUpperCase();
/** the find field: a name, a username or an email holding the text (case-blind) */
export function matches(q: string, ...fields: (string | null | undefined)[]): boolean {
  const t = q.trim().toLowerCase();
  return !t || fields.some((f) => (f ?? "").toLowerCase().includes(t));
}
/** a removed seat's line: "Was a manager · $100 a day · removed 12 Nov by Daniel" (you → "by you") */
export function removedLineOf(m: Pick<MemberView, "role" | "dailyCapUsd" | "removedAt" | "removedBy">, meId: string): string {
  const by = m.removedBy ? (m.removedBy.id === meId ? I.you : capFirst(m.removedBy.name) || null) : null;
  return T.wasLine(m.role, m.role === "manager" && m.dailyCapUsd !== null ? capUsd(m.dailyCapUsd) : null, dayMonth(m.removedAt, true), by);
}

// ── the icons (16 / 14 px, the stroke of the kit) ──
const svg = (d: ReactNode, size = 16) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);
const IC = {
  plus: svg(<path d="M12 5v14M5 12h14" />, 14),
  search: svg(<><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></>, 14),
  down: svg(<path d="M6 9l6 6 6-6" />, 14),
  right: svg(<path d="M9 6l6 6-6 6" />, 14),
  dots: svg(<><circle cx="5" cy="12" r="1.1" fill="currentColor" /><circle cx="12" cy="12" r="1.1" fill="currentColor" /><circle cx="19" cy="12" r="1.1" fill="currentColor" /></>),
  check: svg(<path d="M5 12.5l4.5 4.5L19 7.5" />, 14),
  mail: svg(<><rect x="3.5" y="5.5" width="17" height="13" rx="2" /><path d="M4 7l8 6 8-6" /></>, 14),
  send: svg(<path d="M21 3L10 14M21 3l-7 18-4-7-7-4 18-7z" />, 14),
  people: svg(<><circle cx="9" cy="8" r="3.2" /><path d="M3 19c.6-3.2 3-5 6-5s5.4 1.8 6 5M16 5.5a3 3 0 0 1 0 5.8M18 14.5c1.6.6 2.7 2.1 3 4.5" /></>, 14),
  pencil: svg(<path d="M4 20h4L19 9l-4-4L4 16v4z" />, 14),
  reset: svg(<><path d="M4 12a8 8 0 1 0 2.3-5.7" /><path d="M4 5v4h4" /></>, 14),
  download: svg(<path d="M12 4v11M7 10l5 5 5-5M5 20h14" />, 14),
  userX: svg(<><circle cx="10" cy="8" r="3.2" /><path d="M4 19c.6-3.2 3-5 6-5 1.4 0 2.7.4 3.7 1.1M16 15l5 5M21 15l-5 5" /></>, 14),
  copy: svg(<><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></>, 14),
  x: svg(<path d="M6 6l12 12M18 6L6 18" />, 14),
  chev: svg(<path d="M9 6l6 6-6 6" />, 16),
};

// ── the view ──
export type TeamDialog = { mode: "invite" } | { mode: "edit"; invite: InviteView } | null;
export type TeamSheet = { kind: "member"; id: string } | { kind: "invite"; id: string } | null;

export interface TeamSectionViewProps {
  meId: string;
  phone: boolean;
  members: MemberView[] | null;
  invites: InviteView[] | null;
  /** the team migration missing (the words) */
  notSetUp: string | null;
  /** the invite table missing */
  invitesNotSetUp: boolean;
  error: string | null;
  query: string;
  removedOpen: boolean;
  busy: string | null;
  now: Date;
  onQuery?: (q: string) => void;
  onInvite?: () => void;
  onToggleRemoved?: () => void;
  onRole?: (m: MemberView, role: TeamRole) => void;
  onCap?: (m: MemberView, usd: number) => Promise<boolean>;
  onReset?: (m: MemberView) => void;
  onRemove?: (m: MemberView) => void;
  onRestore?: (m: MemberView) => void;
  onInviteRole?: (inv: InviteView, role: TeamRole) => void;
  onInviteCap?: (inv: InviteView, usd: number) => Promise<boolean>;
  onResend?: (inv: InviteView) => void;
  onCopyLink?: (inv: InviteView) => void;
  onEditInvite?: (inv: InviteView) => void;
  onCancelInvite?: (inv: InviteView) => void;
  onOpenSheet?: (s: TeamSheet) => void;
}

/** the 28 px tile: a letter, or the envelope (an invite) */
function Tile({ name, mail = false }: { name: string; mail?: boolean }) {
  return (
    <span className="tm-tile" aria-hidden>
      {mail ? IC.mail : initialOf(name)}
    </span>
  );
}

/** a row of a menu (role menuitem — the anchored menu's keys step through them) */
function Row({ icon, label, onPick, danger = false, checked, after, disabled = false, data }: {
  icon?: ReactNode; label: string; onPick?: () => void; danger?: boolean; checked?: boolean; after?: ReactNode; disabled?: boolean; data?: string;
}) {
  return (
    <button
      type="button"
      role={checked === undefined ? "menuitem" : "menuitemradio"}
      aria-checked={checked}
      className={`tm-mi${danger ? " danger" : ""}`}
      disabled={disabled}
      onClick={onPick}
      data-team-item={data}
    >
      <span className="ic">{checked !== undefined ? (checked ? IC.check : null) : icon}</span>
      <span className="l">{label}</span>
      {after}
    </button>
  );
}

/** the Role menu button (26 px) + its menu (Owner / Manager, the current one checked) */
function RoleMenu({ role, label, disabled, onPick }: { role: TeamRole; label: string; disabled?: boolean; onPick?: (r: TeamRole) => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, set] = useState(false);
  const close = useCallback(() => set(false), []);
  return (
    <>
      <button ref={btn} type="button" className="se-btn sm tm-role" aria-label={label} aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={() => set(!open)} data-team-role={role}>
        <span>{roleWord(role)}</span>
        {IC.down}
      </button>
      <AnchoredPop anchor={btn} open={open} onClose={close} className="tm-menu" label={label} keys>
        {(["owner", "manager"] as const).map((r) => (
          <Row key={r} label={roleWord(r)} checked={r === role} onPick={() => { close(); if (r !== role) onPick?.(r); }} data={`role-${r}`} />
        ))}
      </AnchoredPop>
    </>
  );
}

/** the cap popover's form (mounted while it is open: a fresh draft each time) */
function CapForm({ usd, label, onSave, close }: { usd: number; label: string; onSave?: (usd: number) => Promise<boolean>; close: () => void }) {
  const [draft, setDraft] = useState(String(usd));
  const [bad, setBad] = useState<string | null>(null);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const v = readCapValue(draft);
    if (v === null) return setBad(T.badCap);
    if (v === usd) return close();
    if (await onSave?.(v)) close();
  };
  return (
    <form className="tm-capform" onSubmit={save}>
      <span className="tm-flabel">{T.dailyCap}</span>
      <span className="se-affix tm-affix">
        <span className="se-mute">$</span>
        <input className="se-input se-num" inputMode="decimal" autoFocus value={draft} aria-label={label} aria-invalid={bad ? true : undefined}
          onChange={(e) => { setDraft(e.target.value); setBad(null); }} />
        <span className="se-mute tm-aday">{I.aDay}</span>
      </span>
      {bad && <p className="se-bad" role="alert">{bad}</p>}
      <div className="tm-capacts">
        <button type="button" className="se-btn sm" onClick={close}>{T.cancel}</button>
        <button type="submit" className="se-btn sm pri">{T.save}</button>
      </div>
    </form>
  );
}

/** the Daily cap button ("$25 a day") + its popover: "$ [25] a day", Save. `openFrom`: the row holds the open state (its
 *  ⋯ › Set daily cap opens the same popover) */
function CapButton({ usd, label, disabled, onSave, openFrom }: { usd: number; label: string; disabled?: boolean; onSave?: (usd: number) => Promise<boolean>; openFrom?: { open: boolean; set: (o: boolean) => void } }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [mine, setMine] = useState(false);
  const open = openFrom ? openFrom.open : mine;
  const setOpen = openFrom ? openFrom.set : setMine;
  const close = useCallback(() => setOpen(false), [setOpen]);
  return (
    <>
      <button ref={btn} type="button" className="se-btn sm tm-cap se-num" aria-label={label} aria-haspopup="dialog" aria-expanded={open} disabled={disabled}
        onClick={() => setOpen(!open)} data-team-cap={usd}>
        {capLabel(usd)}
      </button>
      <AnchoredPop anchor={btn} open={open} onClose={close} role="dialog" label={label} className="tm-cappop">
        <CapForm usd={usd} label={label} onSave={onSave} close={close} />
      </AnchoredPop>
    </>
  );
}

/** the ⋯ button + its menu; `flyout` = the Change role submenu, drawn to the menu's left in the same popup */
function MoreMenu({ label, children, flyout }: { label: string; children: (close: () => void, sub: { open: boolean; toggle: () => void }) => ReactNode; flyout?: (close: () => void) => ReactNode }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [sub, setSub] = useState(false);
  const close = useCallback(() => {
    setOpen(false);
    setSub(false);
  }, []);
  return (
    <>
      <button ref={btn} type="button" className="se-ibtn tm-more" aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} onClick={() => (open ? close() : setOpen(true))} data-team-more>
        {IC.dots}
      </button>
      <AnchoredPop anchor={btn} open={open} onClose={close} align="right" className="tm-pair" label={label} keys>
        {sub && flyout ? <div className="tm-menu hl-pop tm-fly" role="group" aria-label={T.changeRole}>{flyout(close)}</div> : null}
        <div className="tm-menu hl-pop" role="group">
          {children(close, { open: sub, toggle: () => setSub((s) => !s) })}
        </div>
      </AnchoredPop>
    </>
  );
}

function TodayCell({ m }: { m: MemberView }) {
  if (m.removedAt) return <span />;
  const t = todayOf(m);
  return (
    <span className="tm-today" data-team-today={t.reached ? "reached" : t.tone ?? "owner"}>
      <span className="tm-todayline">
        <b className="se-num">{t.spent}</b>
        {t.of && <span className="se-mute se-num">{t.of}</span>}
        {t.reached && <span className="se-tag tm-red">{T.capReached}</span>}
      </span>
      {t.tone && (
        <span className="se-bar tm-bar" aria-hidden>
          <i className={t.tone} style={{ width: `${t.pct}%` }} />
        </span>
      )}
    </span>
  );
}

/** one person (desktop) */
function MemberRow(p: TeamSectionViewProps & { m: MemberView }) {
  const { m, meId } = p;
  const me = m.id === meId;
  const busy = p.busy === m.id;
  const [capOpen, setCapOpen] = useState(false);
  return (
    <div className="tm-tr" role="row" data-member-row={m.id} data-member-role={m.role}>
      <span className="tm-who" role="cell">
        <Tile name={m.name} />
        <span className="tm-id">
          <b>
            {m.name}
            {me && <span className="se-mute"> ({T.you})</span>}
          </b>
          {m.username && <span className="se-mute">{m.username}</span>}
        </span>
      </span>
      <span role="cell">
        {me ? (
          <span className="tm-roletext" title={T.ownRole}>{roleWord(m.role)}</span>
        ) : (
          <RoleMenu role={m.role} label={T.roleFor(m.name)} disabled={busy} onPick={(r) => p.onRole?.(m, r)} />
        )}
      </span>
      <span role="cell"><TodayCell m={m} /></span>
      <span role="cell">
        {m.role === "manager" && m.dailyCapUsd !== null ? (
          <CapButton usd={m.dailyCapUsd} label={T.capFor(m.name)} disabled={busy} onSave={(usd) => p.onCap?.(m, usd) ?? Promise.resolve(false)} openFrom={{ open: capOpen, set: setCapOpen }} />
        ) : (
          <span className="se-mute tm-nocap">{T.noCap}</span>
        )}
      </span>
      <span role="cell" className="se-mute se-num">{lastActiveWord(m.lastActiveAt, p.now)}</span>
      <span role="cell" className="tm-acts">
        {!me && (
          <MoreMenu
            label={T.moreFor(m.name)}
            flyout={(close) =>
              (["owner", "manager"] as const).map((r) => (
                <Row key={r} label={roleWord(r)} checked={r === m.role} onPick={() => { close(); if (r !== m.role) p.onRole?.(m, r); }} data={`fly-${r}`} />
              ))
            }
          >
            {(close, sub) => (
              <>
                <Row icon={IC.people} label={T.changeRole} onPick={sub.toggle} after={<span className="tm-mchev">{IC.right}</span>} data="change-role" />
                {m.role === "manager" && <Row icon={IC.pencil} label={T.setCap} onPick={() => { close(); setCapOpen(true); }} data="set-cap" />}
                <Row icon={IC.reset} label={T.sendReset} onPick={() => { close(); p.onReset?.(m); }} data="reset" />
                <a role="menuitem" className="tm-mi" href={`/settings?person=${encodeURIComponent(m.id)}#activity`} onClick={close} data-team-item="export">
                  <span className="ic">{IC.download}</span>
                  <span className="l">{T.exportActivity}</span>
                </a>
                <span className="tm-hair" role="separator" />
                <Row icon={IC.userX} label={T.removeFromTeam} danger onPick={() => { close(); p.onRemove?.(m); }} data="remove" />
              </>
            )}
          </MoreMenu>
        )}
      </span>
    </div>
  );
}

/** one invite (desktop) */
function InviteRow(p: TeamSectionViewProps & { inv: InviteView }) {
  const { inv } = p;
  const busy = p.busy === inv.id;
  const line = inviteLineOf(inv, p.meId, p.now);
  return (
    <div className="tm-tr" role="row" data-invite-row={inv.id} data-invite-state={inv.state}>
      <span className="tm-who" role="cell">
        <Tile name={inv.name} mail />
        <span className="tm-id">
          <b>{inv.name}</b>
          <span className="se-mute">{inv.email}</span>
        </span>
      </span>
      <span role="cell">
        <RoleMenu role={inv.role} label={T.roleFor(inv.name)} disabled={busy} onPick={(r) => p.onInviteRole?.(inv, r)} />
      </span>
      <span role="cell" className="tm-state">
        {line.expired && <span className="se-tag amber">{I.expiredTag}</span>}
        <span className="se-mute">{line.text}</span>
      </span>
      <span role="cell">
        {inv.role === "manager" && inv.dailyCapUsd !== null ? (
          <CapButton usd={inv.dailyCapUsd} label={T.capFor(inv.name)} disabled={busy} onSave={(usd) => p.onInviteCap?.(inv, usd) ?? Promise.resolve(false)} />
        ) : (
          <span className="se-mute tm-nocap">{T.noCap}</span>
        )}
      </span>
      <span role="cell">
        <button type="button" className="se-btn sm" disabled={busy} onClick={() => p.onResend?.(inv)} data-invite-resend>
          {IC.send}
          <span>{I.resend}</span>
        </button>
      </span>
      <span role="cell" className="tm-acts">
        <MoreMenu label={T.moreFor(inv.name)}>
          {(close) => (
            <>
              <Row icon={IC.send} label={I.resendInvite} onPick={() => { close(); p.onResend?.(inv); }} data="resend" />
              <Row icon={IC.copy} label={I.copyLink} onPick={() => { close(); p.onCopyLink?.(inv); }} data="copy-link" />
              <Row icon={IC.pencil} label={I.changeRoleOrCap} onPick={() => { close(); p.onEditInvite?.(inv); }} data="edit" />
              <span className="tm-hair" role="separator" />
              <Row icon={IC.x} label={I.cancelInvite} danger onPick={() => { close(); p.onCancelInvite?.(inv); }} data="cancel" />
            </>
          )}
        </MoreMenu>
      </span>
    </div>
  );
}

/** one person or invite on the phone: a 64 px row that opens its sheet */
function PhoneRow({ tile, name, sub, bar, onOpen, data }: { tile: ReactNode; name: ReactNode; sub: ReactNode; bar?: TodayView; onOpen?: () => void; data: Record<string, string> }) {
  return (
    <button type="button" className="tm-prow" onClick={onOpen} {...data}>
      {tile}
      <span className="tm-id">
        <b>{name}</b>
        <span className="se-mute">{sub}</span>
        {bar?.tone && (
          <span className="se-bar tm-bar" aria-hidden>
            <i className={bar.tone} style={{ width: `${bar.pct}%` }} />
          </span>
        )}
      </span>
      <span className="tm-pchev">{IC.chev}</span>
    </button>
  );
}

export function TeamSectionView(p: TeamSectionViewProps) {
  const all = p.members ?? [];
  const live = all.filter((m) => !m.removedAt);
  const gone = all.filter((m) => !!m.removedAt);
  const invites = p.invites ?? [];
  const shownLive = live.filter((m) => matches(p.query, m.name, m.username));
  const shownInv = invites.filter((i) => matches(p.query, i.name, i.email));
  const shownGone = gone.filter((m) => matches(p.query, m.name, m.username));
  const loading = p.members === null && !p.error && !p.notSetUp;
  const meta = p.members ? T.peopleMeta(live.length, invites.length) : undefined;
  return (
    <>
      <SectionHead title={T.boxTitle} meta={meta}>
        <button type="button" className="se-btn pri" disabled={!!p.notSetUp || p.invitesNotSetUp || loading} onClick={p.onInvite} data-team-invite>
          {IC.plus}
          <span>{I.inviteButton}</span>
        </button>
      </SectionHead>
      <SectionBody>
        {p.error && <p className="se-bad" role="alert" data-team-error>{p.error}</p>}
        {p.notSetUp && <p className="sx-note" data-team-notsetup>{p.notSetUp}</p>}
        {loading && <p className="sx-note" data-team-loading>{T.loading}</p>}
        {p.members && !p.notSetUp && (
          <>
            <section className="tm-group" data-team-members>
              <GroupLabel title={T.members} count={live.length}>
                <label className="se-affix tm-find">
                  {IC.search}
                  <input className="se-input" type="search" value={p.query} placeholder={T.find} aria-label={T.find} onChange={(e) => p.onQuery?.(e.target.value)} data-team-find />
                </label>
              </GroupLabel>
              {p.phone ? (
                <div className="sx-panel tm-plist" role="list">
                  {shownLive.map((m) => {
                    const t = todayOf(m);
                    const sub = m.role === "manager" ? `${roleWord(m.role)} · ${t.spent} ${t.of ?? ""} ${T.today.toLowerCase()}`.replace(/\s+/g, " ") : roleWord(m.role);
                    return (
                      <PhoneRow key={m.id} tile={<Tile name={m.name} />} name={<>{m.name}{m.id === p.meId && <span className="se-mute"> ({T.you})</span>}</>} sub={sub} bar={t}
                        onOpen={() => p.onOpenSheet?.({ kind: "member", id: m.id })} data={{ "data-member-row": m.id }} />
                    );
                  })}
                </div>
              ) : (
                <div className="sx-panel tm-table" role="table" aria-label={T.members}>
                  <div className="tm-tr tm-th" role="row">
                    <span role="columnheader">{T.person}</span>
                    <span role="columnheader">{T.role}</span>
                    <span role="columnheader">{T.today}</span>
                    <span role="columnheader">{T.dailyCap}</span>
                    <span role="columnheader">{T.lastActive}</span>
                    <span />
                  </div>
                  {shownLive.map((m) => <MemberRow key={m.id} {...p} m={m} />)}
                </div>
              )}
            </section>

            <section className="tm-group" data-team-waiting>
              <GroupLabel title={I.title} count={p.invitesNotSetUp ? undefined : invites.length} />
              {p.invitesNotSetUp ? (
                <p className="sx-note" data-invites-notsetup>{I.notSetUp}</p>
              ) : invites.length === 0 ? null : p.phone ? (
                <div className="sx-panel tm-plist" role="list">
                  {shownInv.map((inv) => {
                    const line = inviteLineOf(inv, p.meId, p.now);
                    return (
                      <PhoneRow key={inv.id} tile={<Tile name={inv.name} mail />} name={inv.name}
                        sub={<>{line.expired && <span className="se-tag amber">{I.expiredTag}</span>} {roleWord(inv.role)} · {line.text}</>}
                        onOpen={() => p.onOpenSheet?.({ kind: "invite", id: inv.id })} data={{ "data-invite-row": inv.id }} />
                    );
                  })}
                </div>
              ) : (
                <div className="sx-panel tm-table" role="table" aria-label={I.title}>
                  <div className="tm-tr tm-th" role="row">
                    <span role="columnheader">{I.invitedCol}</span>
                    <span role="columnheader">{T.role}</span>
                    <span role="columnheader">{I.inviteCol}</span>
                    <span role="columnheader">{T.dailyCap}</span>
                    <span />
                    <span />
                  </div>
                  {shownInv.map((inv) => <InviteRow key={inv.id} {...p} inv={inv} />)}
                </div>
              )}
            </section>

            {gone.length > 0 && (
              <section className="tm-group" data-team-removed>
                <button type="button" className="tm-disc" aria-expanded={p.removedOpen} onClick={p.onToggleRemoved} data-team-removed-toggle>
                  <span className={`tm-dchev${p.removedOpen ? " open" : ""}`}>{IC.right}</span>
                  <span className="sx-gtitle tm-dtitle">{T.removedGroup}</span>
                  <span className="sx-count">{gone.length}</span>
                </button>
                {p.removedOpen && (
                  <div className="sx-panel tm-gone" role="list">
                    {shownGone.map((m) => (
                      <div key={m.id} className="tm-gr" role="listitem" data-removed-row={m.id}>
                        <span className="tm-who">
                          <Tile name={m.name} />
                          <span className="tm-id">
                            <b>{m.name}</b>
                            {m.username && <span className="se-mute">{m.username}</span>}
                          </span>
                        </span>
                        <span className="se-mute tm-was">{removedLineOf(m, p.meId)}</span>
                        <button type="button" className="se-btn sm" disabled={p.busy === m.id} onClick={() => p.onRestore?.(m)} data-team-restore>
                          {IC.plus}
                          <span>{T.addBack}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            <p className="sx-note" data-team-foot>{T.foot}</p>
          </>
        )}
      </SectionBody>
    </>
  );
}

// ── the Invite dialog (and "Change role or cap") ──
export type InviteErrors = Partial<Record<"email" | "name" | "cap" | "form", string>>;
/** a refusal's words → the field they belong under */
export function inviteErrorsOf(error: string): InviteErrors {
  if (error === T.badEmail) return { email: error };
  if (error === T.badName) return { name: error };
  if (error === T.badCap) return { cap: error };
  return { form: error };
}

export interface InviteDialogViewProps {
  mode: "invite" | "edit";
  email: string;
  name: string;
  role: TeamRole;
  cap: string;
  errors: InviteErrors;
  /** POST's 409 for an invite that exists: the quiet "Resend the invite instead" */
  resendId: string | null;
  busy: boolean;
  roleOpen: boolean;
  phone: boolean;
  onEmail?: (v: string) => void;
  onName?: (v: string) => void;
  onRole?: (r: TeamRole) => void;
  onRoleOpen?: (o: boolean) => void;
  onCap?: (v: string) => void;
  onSubmit?: () => void;
  onResendInstead?: () => void;
  onClose?: () => void;
}

export function InviteDialogView(p: InviteDialogViewProps) {
  const roleBtn = useRef<HTMLButtonElement>(null);
  const edit = p.mode === "edit";
  const title = edit ? I.changeRoleOrCap : I.dialogTitle;
  const blocked = p.busy || (!edit && (!!p.errors.email || !p.email.trim() || !p.name.trim()));
  return (
    <div className="rs-modal-ov tm-ov" data-invite-dialog={p.mode} onClick={(e) => { if (e.target === e.currentTarget) p.onClose?.(); }}>
      <div className={`tm-dlg hl-pop${p.phone ? " phone" : ""}`} role="dialog" aria-modal="true" aria-labelledby="tm-dlg-title">
        <div className="tm-dhead">
          <h3 id="tm-dlg-title">{title}</h3>
          <button type="button" className="se-ibtn" aria-label={I.close} title={I.close} onClick={p.onClose}>
            {IC.x}
          </button>
        </div>
        <form className="tm-dbody" noValidate onSubmit={(e) => { e.preventDefault(); if (!blocked) p.onSubmit?.(); }}>
          <label className="tm-field">
            <span className="tm-flabel">{T.email}</span>
            <input className="se-input" type="email" value={p.email} autoComplete="off" spellCheck={false} readOnly={edit} autoFocus={!edit}
              aria-invalid={p.errors.email ? true : undefined} onChange={(e) => p.onEmail?.(e.target.value)} data-invite-email />
            {p.errors.email && <span className="se-bad" role="alert" data-invite-error="email">{p.errors.email}</span>}
            {p.resendId && (
              <button type="button" className="se-btn tm-instead" disabled={p.busy} onClick={p.onResendInstead} data-invite-instead>
                {IC.send}
                <span>{I.resendInstead}</span>
              </button>
            )}
          </label>
          <label className="tm-field">
            <span className="tm-flabel">{I.name}</span>
            <input className="se-input" type="text" value={p.name} maxLength={40} autoComplete="off" aria-invalid={p.errors.name ? true : undefined}
              onChange={(e) => p.onName?.(e.target.value)} data-invite-name />
            {p.errors.name && <span className="se-bad" role="alert">{p.errors.name}</span>}
          </label>
          <div className="tm-field">
            <span className="tm-flabel" id="tm-role-l">{I.role}</span>
            <button ref={roleBtn} type="button" className="se-input tm-select" aria-labelledby="tm-role-l" aria-haspopup="listbox" aria-expanded={p.roleOpen}
              onClick={() => p.onRoleOpen?.(!p.roleOpen)} data-invite-role={p.role}>
              <span>{roleWord(p.role)}</span>
              {IC.down}
            </button>
            <AnchoredPop anchor={roleBtn} open={p.roleOpen} onClose={() => p.onRoleOpen?.(false)} className="tm-menu tm-opts" role="listbox" label={I.role} fit={240} z={95} keys>
              {(["owner", "manager"] as const).map((r) => (
                <button key={r} type="button" role="menuitemradio" aria-checked={r === p.role} className="tm-opt" onClick={() => { p.onRole?.(r); p.onRoleOpen?.(false); }} data-invite-opt={r}>
                  <span className="ic">{r === p.role ? IC.check : null}</span>
                  <span className="tm-optl">
                    <b>{roleWord(r)}</b>
                    <span className="se-mute">{r === "owner" ? I.ownerLine : I.managerLine}</span>
                  </span>
                </button>
              ))}
            </AnchoredPop>
          </div>
          {p.role === "manager" && (
            <label className="tm-field">
              <span className="tm-flabel">{I.cap}</span>
              <span className="se-affix tm-affix">
                <span className="se-mute">$</span>
                <input className="se-input se-num" inputMode="decimal" value={p.cap} aria-label={I.cap} aria-invalid={p.errors.cap ? true : undefined} onChange={(e) => p.onCap?.(e.target.value)} data-invite-cap />
                <span className="se-mute tm-aday">{I.aDay}</span>
              </span>
              {p.errors.cap && <span className="se-bad" role="alert">{p.errors.cap}</span>}
            </label>
          )}
          {!edit && (
            <p className="tm-hint se-mute" data-invite-hint>
              {IC.mail}
              <span>{I.hint(p.name)}</span>
            </p>
          )}
          {p.errors.form && <p className="se-bad" role="alert" data-invite-error="form">{p.errors.form}</p>}
          <div className="tm-dacts">
            <button type="button" className="se-btn" onClick={p.onClose}>{I.cancel}</button>
            <button type="submit" className="se-btn pri" disabled={blocked} data-invite-send>
              {!edit && IC.send}
              <span>{edit ? T.save : I.send}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── the state ──
type Json = Record<string, unknown>;
async function call(url: string, method: string, body?: Json): Promise<{ ok: boolean; status: number; data: Json }> {
  try {
    const res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
    const data = (await res.json().catch(() => ({}))) as Json;
    return { ok: res.ok, status: res.status, data };
  } catch (e) {
    return { ok: false, status: 0, data: { error: e instanceof Error ? e.message : String(e) } };
  }
}
const errorOf = (r: { status: number; data: Json }): string => (typeof r.data.error === "string" && r.data.error ? r.data.error : `HTTP ${r.status}`);
const isMembers = (d: Json): d is MembersAnswer & Json => Array.isArray(d.members);
const isInvites = (d: Json): d is InvitesAnswer & Json => Array.isArray(d.invites);

function InviteDialog({ start, phone, onClose, onInvites }: { start: Exclude<TeamDialog, null>; phone: boolean; onClose: () => void; onInvites: (a: InvitesAnswer) => void }) {
  const inv = start.mode === "edit" ? start.invite : null;
  const [email, setEmail] = useState(inv?.email ?? "");
  const [name, setName] = useState(inv?.name ?? "");
  const [role, setRole] = useState<TeamRole>(inv?.role ?? "manager");
  const [cap, setCap] = useState(String(inv?.dailyCapUsd ?? MEMBER_CAP_DEFAULT_USD));
  const [errors, setErrors] = useState<InviteErrors>({});
  const [resendId, setResendId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [roleOpen, setRoleOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = async () => {
    const usd = role === "manager" ? readCapValue(cap) : null;
    if (role === "manager" && usd === null) return setErrors({ cap: T.badCap });
    setBusy(true);
    setErrors({});
    if (inv) {
      const r = await call("/api/account/invites", "PATCH", { id: inv.id, role, display_name: name, ...(usd !== null ? { daily_cap_usd: usd } : {}) });
      setBusy(false);
      if (!r.ok) return setErrors(inviteErrorsOf(errorOf(r)));
      if (isInvites(r.data)) onInvites(r.data);
      return onClose();
    }
    const r = await call("/api/account/invites", "POST", { email, display_name: name, role, ...(usd !== null ? { daily_cap_usd: usd } : {}) });
    setBusy(false);
    if (r.ok) {
      if (isInvites(r.data)) onInvites(r.data);
      toast({ kind: "ok", title: I.sentTo(email.trim().toLowerCase()) });
      return onClose();
    }
    const c = r.data as Partial<InviteConflict>;
    if (r.status === 409 && (c.code === "member" || c.code === "invited")) {
      setErrors({ email: errorOf(r) });
      setResendId(c.code === "invited" && typeof c.id === "string" ? c.id : null);
      return;
    }
    setErrors(inviteErrorsOf(errorOf(r)));
  };
  const resendInstead = async () => {
    if (!resendId) return;
    setBusy(true);
    const r = await call("/api/account/invites/resend", "POST", { id: resendId });
    setBusy(false);
    if (!r.ok) return setErrors({ form: errorOf(r) });
    if (isInvites(r.data)) onInvites(r.data);
    toast({ kind: "ok", title: I.resent(email.trim().toLowerCase()) });
    onClose();
  };
  // on <body>: no glass panel of the shell becomes its frame (a fixed box inside a backdrop-filter is placed in it)
  return createPortal(
    <InviteDialogView
      mode={start.mode}
      email={email}
      name={name}
      role={role}
      cap={cap}
      errors={errors}
      resendId={resendId}
      busy={busy}
      roleOpen={roleOpen}
      phone={phone}
      onEmail={(v) => {
        setEmail(v);
        setErrors((e) => ({ ...e, email: undefined }));
        setResendId(null);
      }}
      onName={(v) => {
        setName(v);
        setErrors((e) => ({ ...e, name: undefined }));
      }}
      onRole={setRole}
      onRoleOpen={setRoleOpen}
      onCap={(v) => {
        setCap(v);
        setErrors((e) => ({ ...e, cap: undefined }));
      }}
      onSubmit={() => void submit()}
      onResendInstead={() => void resendInstead()}
      onClose={onClose}
    />,
    document.body,
  );
}

/** the phone's sheet for a person: the role, the cap, today, the reset, Export, Remove */
function MemberSheet({ m, meId, busy, now, onClose, onRole, onCap, onReset, onRemove }: {
  m: MemberView; meId: string; busy: boolean; now: Date; onClose: () => void;
  onRole: (r: TeamRole) => void; onCap: (usd: number) => Promise<boolean>; onReset: () => void; onRemove: () => void;
}) {
  const me = m.id === meId;
  const t = todayOf(m);
  const [cap, setCap] = useState(String(m.dailyCapUsd ?? MEMBER_CAP_DEFAULT_USD));
  const [bad, setBad] = useState<string | null>(null);
  const saveCap = async (e?: FormEvent) => {
    e?.preventDefault();
    const v = readCapValue(cap);
    if (v === null) return setBad(T.badCap);
    if (v !== m.dailyCapUsd) await onCap(v);
  };
  const active = lastActiveWord(m.lastActiveAt, now);
  return (
    <Sheet title={m.name} onClose={onClose}>
      <div className="tm-sheet" data-member-sheet={m.id}>
        <p className="se-mute tm-ssub">{[m.username, active !== "—" ? `active ${active}` : null].filter(Boolean).join(" · ")}</p>
        <label className="tm-field">
          <span className="tm-flabel">{T.role}</span>
          <select className="se-input tm-nselect" value={m.role} disabled={me || busy} title={me ? T.ownRole : undefined} onChange={(e) => onRole(e.target.value === "owner" ? "owner" : "manager")}>
            <option value="owner">{T.owner}</option>
            <option value="manager">{T.manager}</option>
          </select>
        </label>
        {m.role === "manager" && (
          <form className="tm-field" onSubmit={saveCap}>
            <span className="tm-flabel">{T.dailyCap}</span>
            <span className="se-affix tm-affix">
              <span className="se-mute">$</span>
              <input className="se-input se-num" inputMode="decimal" value={cap} aria-label={T.capFor(m.name)} disabled={busy} onChange={(e) => { setCap(e.target.value); setBad(null); }} onBlur={() => void saveCap()} />
              <span className="se-mute tm-aday">{I.aDay}</span>
            </span>
            {bad && <span className="se-bad" role="alert">{bad}</span>}
          </form>
        )}
        <div className="tm-stoday">
          <span className="tm-todayline">
            <b>{T.today}</b>
            <span className="se-num">{t.spent}</span>
            {t.of && <span className="se-mute se-num">{t.of}</span>}
            {t.reached && <span className="se-tag tm-red">{T.capReached}</span>}
          </span>
          {t.tone && (
            <span className="se-bar tm-bar wide" aria-hidden>
              <i className={t.tone} style={{ width: `${t.pct}%` }} />
            </span>
          )}
        </div>
        <button type="button" className="se-btn" disabled={busy} onClick={onReset}>
          {IC.reset}
          <span>{T.sendReset}</span>
        </button>
        <a className="se-btn" href={`/settings?person=${encodeURIComponent(m.id)}#activity`}>
          {IC.download}
          <span>{T.exportActivity}</span>
        </a>
        {!me && (
          <button type="button" className="se-btn danger" disabled={busy} onClick={onRemove}>
            {IC.userX}
            <span>{T.removeFromTeam}</span>
          </button>
        )}
      </div>
    </Sheet>
  );
}

/** the phone's sheet for an invite: the role, the cap, the state line, Resend, Copy link, Cancel */
function InviteSheet({ inv, meId, busy, now, onClose, onRole, onCap, onResend, onCopy, onCancel }: {
  inv: InviteView; meId: string; busy: boolean; now: Date; onClose: () => void;
  onRole: (r: TeamRole) => void; onCap: (usd: number) => Promise<boolean>; onResend: () => void; onCopy: () => void; onCancel: () => void;
}) {
  const line = inviteLineOf(inv, meId, now);
  const [cap, setCap] = useState(String(inv.dailyCapUsd ?? MEMBER_CAP_DEFAULT_USD));
  const [bad, setBad] = useState<string | null>(null);
  const saveCap = async (e?: FormEvent) => {
    e?.preventDefault();
    const v = readCapValue(cap);
    if (v === null) return setBad(T.badCap);
    if (v !== inv.dailyCapUsd) await onCap(v);
  };
  return (
    <Sheet title={inv.name} onClose={onClose}>
      <div className="tm-sheet" data-invite-sheet={inv.id}>
        <p className="se-mute tm-ssub">{inv.email}</p>
        <p className="tm-state">
          {line.expired && <span className="se-tag amber">{I.expiredTag}</span>}
          <span className="se-mute">{line.text}</span>
        </p>
        <label className="tm-field">
          <span className="tm-flabel">{T.role}</span>
          <select className="se-input tm-nselect" value={inv.role} disabled={busy} onChange={(e) => onRole(e.target.value === "owner" ? "owner" : "manager")}>
            <option value="owner">{T.owner}</option>
            <option value="manager">{T.manager}</option>
          </select>
        </label>
        {inv.role === "manager" && (
          <form className="tm-field" onSubmit={saveCap}>
            <span className="tm-flabel">{T.dailyCap}</span>
            <span className="se-affix tm-affix">
              <span className="se-mute">$</span>
              <input className="se-input se-num" inputMode="decimal" value={cap} aria-label={T.capFor(inv.name)} disabled={busy} onChange={(e) => { setCap(e.target.value); setBad(null); }} onBlur={() => void saveCap()} />
              <span className="se-mute tm-aday">{I.aDay}</span>
            </span>
            {bad && <span className="se-bad" role="alert">{bad}</span>}
          </form>
        )}
        <button type="button" className="se-btn" disabled={busy} onClick={onResend}>
          {IC.send}
          <span>{I.resendInvite}</span>
        </button>
        <button type="button" className="se-btn" disabled={busy} onClick={onCopy}>
          {IC.copy}
          <span>{I.copyLink}</span>
        </button>
        <button type="button" className="se-btn danger" disabled={busy} onClick={onCancel}>
          {IC.x}
          <span>{I.cancelInvite}</span>
        </button>
      </div>
    </Sheet>
  );
}

export function TeamSection({ meId }: { meId: string }) {
  const phone = useIsPhone();
  const [members, setMembers] = useState<MemberView[] | null>(null);
  const [invites, setInvites] = useState<InviteView[] | null>(null);
  const [notSetUp, setNotSetUp] = useState<string | null>(null);
  const [invitesNotSetUp, setInvitesNotSetUp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [removedOpen, setRemovedOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [dialog, setDialog] = useState<TeamDialog>(null);
  const [sheet, setSheet] = useState<TeamSheet>(null);
  const [now, setNow] = useState(() => new Date());

  const takeMembers = useCallback((d: Json) => {
    if (!isMembers(d)) return;
    setMembers(d.members);
    setNotSetUp(typeof d.notSetUp === "string" ? d.notSetUp : null);
    setNow(new Date());
  }, []);
  const takeInvites = useCallback((d: InvitesAnswer) => {
    setInvites(d.invites);
    setInvitesNotSetUp(!!d.notSetUp);
  }, []);

  useEffect(() => {
    let live = true;
    void (async () => {
      const [m, i] = await Promise.all([call("/api/account/members", "GET"), call("/api/account/invites", "GET")]);
      if (!live) return;
      if (m.ok) takeMembers(m.data);
      else setError(errorOf(m));
      if (i.ok && isInvites(i.data)) takeInvites(i.data);
      else if (!i.ok) setInvitesNotSetUp(i.status === 503 && i.data.setup === true);
    })();
    return () => {
      live = false;
    };
  }, [takeMembers, takeInvites]);

  /** one write; its answer (the list) taken; a refusal → the toast. → ok */
  const write = async (id: string, url: string, method: string, body: Json, failTitle: string): Promise<{ ok: boolean; data: Json }> => {
    if (busy) return { ok: false, data: {} };
    setBusy(id);
    const r = await call(url, method, body);
    setBusy(null);
    if (!r.ok) {
      toast({ kind: "err", title: failTitle, detail: errorOf(r) });
      return { ok: false, data: r.data };
    }
    if (isMembers(r.data)) takeMembers(r.data);
    if (isInvites(r.data)) takeInvites(r.data);
    return { ok: true, data: r.data };
  };

  const onRole = async (m: MemberView, role: TeamRole) => {
    if ((await write(m.id, "/api/account/members/role", "PATCH", { id: m.id, role }, T.couldNot)).ok) toast({ kind: "ok", title: T.roleChanged(m.name, role) });
  };
  const onCap = async (m: MemberView, usd: number) => {
    const ok = (await write(m.id, "/api/account/members", "PATCH", { id: m.id, daily_cap_usd: usd }, T.couldNot)).ok;
    if (ok) toast({ kind: "ok", title: T.capSaved(m.name, capUsd(usd)) });
    return ok;
  };
  const onReset = async (m: MemberView) => {
    if ((await write(m.id, "/api/account/members/reset", "POST", { id: m.id }, T.resetFailed)).ok) toast({ kind: "ok", title: T.resetSent(m.name) });
  };
  const onRemove = async (m: MemberView) => {
    const yes = await confirm({ title: T.removeTitle(m.name), body: T.removeBody(m.name), confirmLabel: T.remove, danger: true });
    if (!yes) return;
    if ((await write(m.id, "/api/account/members", "DELETE", { id: m.id }, T.couldNot)).ok) {
      setSheet(null);
      toast({ kind: "ok", title: T.removed1(m.name) });
    }
  };
  const onRestore = async (m: MemberView) => {
    if ((await write(m.id, "/api/account/members/restore", "POST", { id: m.id }, T.couldNot)).ok) toast({ kind: "ok", title: T.restored1(m.name) });
  };
  const onInviteRole = (inv: InviteView, role: TeamRole) => void write(inv.id, "/api/account/invites", "PATCH", { id: inv.id, role }, I.couldNot);
  const onInviteCap = async (inv: InviteView, usd: number) => (await write(inv.id, "/api/account/invites", "PATCH", { id: inv.id, daily_cap_usd: usd }, I.couldNot)).ok;
  const onResend = async (inv: InviteView) => {
    if ((await write(inv.id, "/api/account/invites/resend", "POST", { id: inv.id }, I.couldNot)).ok) toast({ kind: "ok", title: I.resent(inv.email) });
  };
  const onCopyLink = async (inv: InviteView) => {
    const r = await write(inv.id, "/api/account/invites/link", "POST", { id: inv.id }, I.couldNot);
    const url = typeof r.data.url === "string" ? r.data.url : "";
    if (!r.ok || !url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast({ kind: "ok", title: I.linkCopied });
    } catch {
      toast({ kind: "err", title: I.linkNotCopied, detail: url });
    }
    // the list again: the new link's 7 days
    const again = await call("/api/account/invites", "GET");
    if (again.ok && isInvites(again.data)) takeInvites(again.data);
  };
  const onCancelInvite = async (inv: InviteView) => {
    const yes = await confirm({ title: I.cancelTitle(inv.name), body: I.cancelBody, confirmLabel: I.cancelInvite, cancelLabel: I.keep, danger: true });
    if (!yes) return;
    if ((await write(inv.id, "/api/account/invites", "DELETE", { id: inv.id }, I.couldNot)).ok) {
      setSheet(null);
      toast({ kind: "ok", title: I.cancelled(inv.name) });
    }
  };

  const sheetMember = useMemo(() => (sheet?.kind === "member" ? (members ?? []).find((m) => m.id === sheet.id && !m.removedAt) ?? null : null), [sheet, members]);
  const sheetInvite = useMemo(() => (sheet?.kind === "invite" ? (invites ?? []).find((i) => i.id === sheet.id) ?? null : null), [sheet, invites]);
  const closeDialog = useCallback(() => setDialog(null), []);
  const closeSheet = useCallback(() => setSheet(null), []);

  return (
    <>
      <TeamSectionView
        meId={meId}
        phone={phone}
        members={members}
        invites={invites}
        notSetUp={notSetUp}
        invitesNotSetUp={invitesNotSetUp}
        error={error}
        query={query}
        removedOpen={removedOpen}
        busy={busy}
        now={now}
        onQuery={setQuery}
        onInvite={() => setDialog({ mode: "invite" })}
        onToggleRemoved={() => setRemovedOpen((o) => !o)}
        onRole={(m, r) => void onRole(m, r)}
        onCap={onCap}
        onReset={(m) => void onReset(m)}
        onRemove={(m) => void onRemove(m)}
        onRestore={(m) => void onRestore(m)}
        onInviteRole={onInviteRole}
        onInviteCap={onInviteCap}
        onResend={(inv) => void onResend(inv)}
        onCopyLink={(inv) => void onCopyLink(inv)}
        onEditInvite={(inv) => setDialog({ mode: "edit", invite: inv })}
        onCancelInvite={(inv) => void onCancelInvite(inv)}
        onOpenSheet={setSheet}
      />
      {dialog && <InviteDialog start={dialog} phone={phone} onClose={closeDialog} onInvites={takeInvites} />}
      {sheetMember && (
        <MemberSheet m={sheetMember} meId={meId} busy={busy === sheetMember.id} now={now} onClose={closeSheet}
          onRole={(r) => void onRole(sheetMember, r)} onCap={(usd) => onCap(sheetMember, usd)} onReset={() => void onReset(sheetMember)} onRemove={() => void onRemove(sheetMember)} />
      )}
      {sheetInvite && (
        <InviteSheet inv={sheetInvite} meId={meId} busy={busy === sheetInvite.id} now={now} onClose={closeSheet}
          onRole={(r) => onInviteRole(sheetInvite, r)} onCap={(usd) => onInviteCap(sheetInvite, usd)} onResend={() => void onResend(sheetInvite)}
          onCopy={() => void onCopyLink(sheetInvite)} onCancel={() => void onCancelInvite(sheetInvite)} />
      )}
    </>
  );
}

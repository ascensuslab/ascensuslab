-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply". DO NOT RUN without that word.
-- SM1 (2026-12-12, Bartolic): a Studio session now keeps who made it (workflow_presets.values.by = the PERSON's id, written
-- by POST /api/studio/sessions from this release on). The sessions made before it have no maker, so "Only my sessions"
-- leaves them out for everyone and only an owner may delete them. This fills the maker in from the account's event log:
-- every POST /api/studio/sessions is one account_events row (the account, the PERSON, the time — lib/accountEvents.ts),
-- written a few ms after the row it made. Each session gets the person of the nearest such POST within 3 s of its
-- created_at. Measured 2026-12-12 15:4xZ (read-only): all 15 sessions of the team account match, 14 within 0.3 s, one at
-- 1.45 s; 11 → daniel (9834611f…), 2 → adam (c6523127…), 1 → Simon (73163dcf…), 0 unmatched.
-- Idempotent (only rows still without `by` are touched; a second run changes 0); no other key of values is changed, no
-- row deleted, no run or media touched. A session made by the Studio's first visit (GET, no POST) stays without a maker.
-- To take it back: update public.workflow_presets set values = values - 'by' where workflow_slug = 'studio:session'
--   and id in (<the ids the check listed>);

-- check (read-only): the maker each session would get
select s.id, s.name, s.created_at, m.actor_id, m.dt
from public.workflow_presets s
cross join lateral (
  select e.actor_id, abs(extract(epoch from e.at - s.created_at)) as dt
  from public.account_events e
  where e.account_id = s.user_id and e.action = 'POST /api/studio/sessions'
    and e.at between s.created_at - interval '3 seconds' and s.created_at + interval '3 seconds'
  order by abs(extract(epoch from e.at - s.created_at)) limit 1
) m
where s.workflow_slug = 'studio:session' and not (s.values ? 'by')
order by s.created_at;

-- the fill
update public.workflow_presets s
set values = s.values || jsonb_build_object('by', m.actor_id::text)
from (
  select s2.id, (
    select e.actor_id
    from public.account_events e
    where e.account_id = s2.user_id and e.action = 'POST /api/studio/sessions'
      and e.at between s2.created_at - interval '3 seconds' and s2.created_at + interval '3 seconds'
    order by abs(extract(epoch from e.at - s2.created_at)) limit 1
  ) as actor_id
  from public.workflow_presets s2
  where s2.workflow_slug = 'studio:session' and not (s2.values ? 'by')
) m
where s.id = m.id and m.actor_id is not null and s.workflow_slug = 'studio:session' and not (s.values ? 'by');

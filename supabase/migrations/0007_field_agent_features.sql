-- UtpadonIndex — Field Agent Console Upgrade (Migration 0007)
-- Adds:
-- 1. Agent profile field preferences & payout destination (bKash/Nagad/Bank)
-- 2. Configurable BDT Live Inspection Bonus on platform_settings
-- 3. Payout typing (factory_visit vs live_inspection) with partial unique indexes
-- 4. Factory revision tracking (revision_count, last_resubmitted_at)
-- 5. Live inspection GPS check-in & structured report fields + agent RLS UPDATE policy
-- 6. PostGIS RPC find_nearby_factories_for_agent (service_role only)

-- 1. Profiles: agent preferences & payout account
alter table public.profiles
  add column if not exists primary_cluster text,
  add column if not exists payout_method text
    check (payout_method is null or payout_method in ('bkash', 'nagad', 'bank')),
  add column if not exists payout_account text,
  add column if not exists payout_account_name text,
  add column if not exists daily_visit_target integer not null default 5
    check (daily_visit_target between 1 and 50);

-- 2. Platform Settings: BDT Live Inspection Bonus
alter table public.platform_settings
  add column if not exists inspection_payout_bdt integer not null default 1500
    check (inspection_payout_bdt >= 0 and inspection_payout_bdt <= 100000);

-- 3. Agent Payouts: support factory_visit + live_inspection without factory_id collision
alter table public.agent_payouts
  add column if not exists payout_type text not null default 'factory_visit'
    check (payout_type in ('factory_visit', 'live_inspection')),
  add column if not exists inspection_id uuid references public.inspection_requests(id) on delete set null;

drop index if exists public.idx_agent_payouts_factory_unique;

create unique index if not exists idx_agent_payouts_factory_visit_unique
  on public.agent_payouts (factory_id)
  where payout_type = 'factory_visit';

create unique index if not exists idx_agent_payouts_inspection_unique
  on public.agent_payouts (inspection_id)
  where payout_type = 'live_inspection' and inspection_id is not null;

create index if not exists idx_agent_payouts_inspection_id
  on public.agent_payouts (inspection_id)
  where inspection_id is not null;

-- 4. Factories: revision tracking for fix-and-resubmit & on-site re-verification
alter table public.factories
  add column if not exists revision_count integer not null default 0,
  add column if not exists last_resubmitted_at timestamptz;

-- 5. Inspection Requests: on-site GPS check-in & structured report data
alter table public.inspection_requests
  add column if not exists checkin_lat double precision,
  add column if not exists checkin_lng double precision,
  add column if not exists checkin_accuracy_m integer,
  add column if not exists checkin_distance_m integer,
  add column if not exists checked_in_at timestamptz,
  add column if not exists report_summary text,
  add column if not exists report_checklist jsonb not null default '[]'::jsonb,
  add column if not exists report_photos jsonb not null default '[]'::jsonb,
  add column if not exists completed_at timestamptz;

drop policy if exists "Assigned agents can update own inspections" on public.inspection_requests;
create policy "Assigned agents can update own inspections"
on public.inspection_requests for update
using (
  assigned_agent_id = auth.uid()
  and public.is_agent_or_admin()
)
with check (
  assigned_agent_id = auth.uid()
  and public.is_agent_or_admin()
);

-- 6. PostGIS RPC for Nearby Factory & Re-Verification Radar (service_role only)
create or replace function public.find_nearby_factories_for_agent(
  p_lat double precision,
  p_lng double precision,
  p_radius_m double precision default 2000,
  p_limit integer default 30
)
returns table (
  id uuid,
  factory_code text,
  registered_name text,
  primary_sector text,
  industrial_cluster text,
  physical_address text,
  status public.verification_status,
  gps_lat double precision,
  gps_lng double precision,
  last_verified_at timestamptz,
  next_refresh_due_at timestamptz,
  distance_m integer
)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select
    f.id,
    f.factory_code,
    f.registered_name,
    f.primary_sector,
    f.industrial_cluster,
    f.physical_address,
    f.status,
    f.gps_lat,
    f.gps_lng,
    f.last_verified_at,
    f.next_refresh_due_at,
    round(
      ST_Distance(
        f.location,
        ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography
      )
    )::integer as distance_m
  from public.factories f
  where f.location is not null
    and ST_DWithin(
      f.location,
      ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography,
      greatest(50, least(p_radius_m, 25000))
    )
  order by distance_m asc
  limit greatest(1, least(p_limit, 100));
$$;

revoke all on function public.find_nearby_factories_for_agent(double precision, double precision, double precision, integer) from public, anon, authenticated;
grant execute on function public.find_nearby_factories_for_agent(double precision, double precision, double precision, integer) to service_role;

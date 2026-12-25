-- UtpadonIndex — Live Production RLS, Privilege Escalation & Idempotency Fixes
-- Fixes:
-- 1. Infinite recursion (42P17) in public.profiles SELECT policy by using SECURITY DEFINER helpers.
-- 2. Role self-escalation in public.profiles UPDATE policy.
-- 3. Replaces inline subqueries against public.profiles across all table policies.
-- 4. Guarantees at most one agent_payouts row per factory_id.

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

create or replace function public.is_agent_or_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('agent', 'admin')
  );
$$;

create or replace function public.current_user_role()
returns public.user_role
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

-- Profiles
drop policy if exists "Users can view own profile or admin sees all" on public.profiles;
create policy "Users can view own profile or admin sees all"
on public.profiles for select
using (
  id = auth.uid()
  or public.is_admin()
);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
on public.profiles for update
using (
  id = auth.uid()
  or public.is_admin()
)
with check (
  (id = auth.uid() and role = public.current_user_role())
  or public.is_admin()
);

-- Factories
drop policy if exists "Approved factories readable by buyers and vendors" on public.factories;
create policy "Approved factories readable by buyers and vendors"
on public.factories for select
using (
  status = 'approved'
  or auth.uid() = submitted_by
  or public.is_admin()
);

drop policy if exists "Agents and admins can insert factories" on public.factories;
create policy "Agents and admins can insert factories"
on public.factories for insert
with check (
  public.is_agent_or_admin()
);

drop policy if exists "Admins can update factories" on public.factories;
create policy "Admins can update factories"
on public.factories for update
using (
  public.is_admin()
);

-- Contacts
drop policy if exists "Contacts readable only if unlocked or admin" on public.factory_contacts;
create policy "Contacts readable only if unlocked or admin"
on public.factory_contacts for select
using (
  public.is_admin()
  or exists (
    select 1 from public.contact_unlocks
    where contact_unlocks.contact_id = factory_contacts.id
      and contact_unlocks.user_id = auth.uid()
  )
);

-- Evidence
drop policy if exists "Evidence readable by submitter or admin" on public.factory_evidence;
create policy "Evidence readable by submitter or admin"
on public.factory_evidence for select
using (
  exists (
    select 1 from public.factories f
    where f.id = factory_evidence.factory_id
      and (f.submitted_by = auth.uid() or f.status = 'approved')
  )
  or public.is_admin()
);

-- Agent payouts
drop policy if exists "Agents view own payouts or admin views all" on public.agent_payouts;
create policy "Agents view own payouts or admin views all"
on public.agent_payouts for select
using (
  agent_id = auth.uid()
  or public.is_admin()
);

-- Credit wallets & transactions
drop policy if exists "Users view own wallet" on public.credit_wallets;
create policy "Users view own wallet"
on public.credit_wallets for select
using (
  user_id = auth.uid()
  or public.is_admin()
);

drop policy if exists "Users view own credit transactions" on public.credit_transactions;
create policy "Users view own credit transactions"
on public.credit_transactions for select
using (
  user_id = auth.uid()
  or public.is_admin()
);

-- Contact unlocks
drop policy if exists "Users view own unlocks" on public.contact_unlocks;
create policy "Users view own unlocks"
on public.contact_unlocks for select
using (
  user_id = auth.uid()
  or public.is_admin()
);

-- WhatsApp logs (admin only)
drop policy if exists "Admins view WhatsApp refresh logs" on public.whatsapp_refresh_logs;
create policy "Admins view WhatsApp refresh logs"
on public.whatsapp_refresh_logs for select
using (
  public.is_admin()
);

-- Inspections
drop policy if exists "Buyers view own inspections, agents assigned, admins all" on public.inspection_requests;
create policy "Buyers view own inspections, agents assigned, admins all"
on public.inspection_requests for select
using (
  buyer_id = auth.uid()
  or assigned_agent_id = auth.uid()
  or public.is_admin()
);

-- Taxonomy options (only if 0004_taxonomy_governance.sql has been applied)
do $$
begin
  if to_regclass('public.taxonomy_options') is not null then
    drop policy if exists "Approved taxonomies readable globally, proposals by owner or admin" on public.taxonomy_options;
    create policy "Approved taxonomies readable globally, proposals by owner or admin"
    on public.taxonomy_options for select
    using (
      status = 'approved'
      or proposed_by = auth.uid()
      or public.is_admin()
    );

    drop policy if exists "Agents propose pending taxonomies, admins create any" on public.taxonomy_options;
    create policy "Agents propose pending taxonomies, admins create any"
    on public.taxonomy_options for insert
    with check (
      public.is_admin()
      or (
        status = 'pending'
        and proposed_by = auth.uid()
        and public.current_user_role() = 'agent'
      )
    );

    drop policy if exists "Admins manage taxonomies" on public.taxonomy_options;
    create policy "Admins manage taxonomies"
    on public.taxonomy_options for update
    using (
      public.is_admin()
    );

    drop policy if exists "Admins delete taxonomies" on public.taxonomy_options;
    create policy "Admins delete taxonomies"
    on public.taxonomy_options for delete
    using (
      public.is_admin()
    );
  end if;
end $$;

-- Idempotency guard: at most one payout record per approved factory
create unique index if not exists idx_agent_payouts_factory_unique
  on public.agent_payouts (factory_id);

-- Pin search_path on functions from 0001 and 0002
alter function public.sync_factory_location() set search_path = public, extensions;
alter function public.generate_factory_code() set search_path = public, extensions;
alter function public.check_nearby_factories(double precision, double precision, double precision) set search_path = public, extensions;
alter function public.unlock_factory_contact(uuid, uuid, public.contact_purpose, boolean) set search_path = public, extensions;
alter function public.match_factories_by_rfq(extensions.vector, text, text[], integer) set search_path = public, extensions;
alter function public.credit_user_wallet(uuid, integer, text, timestamptz, text, text, numeric, text, text) set search_path = public, extensions;

-- Restrict server-only SECURITY DEFINER RPCs to service_role
revoke all on function public.credit_user_wallet(uuid, integer, text, timestamptz, text, text, numeric, text, text) from public, anon, authenticated;
grant execute on function public.credit_user_wallet(uuid, integer, text, timestamptz, text, text, numeric, text, text) to service_role;

revoke all on function public.unlock_factory_contact(uuid, uuid, public.contact_purpose, boolean) from public, anon, authenticated;
grant execute on function public.unlock_factory_contact(uuid, uuid, public.contact_purpose, boolean) to service_role;

revoke all on function public.generate_factory_code() from public, anon, authenticated;
grant execute on function public.generate_factory_code() to service_role;

revoke all on function public.check_nearby_factories(double precision, double precision, double precision) from public, anon, authenticated;
grant execute on function public.check_nearby_factories(double precision, double precision, double precision) to service_role;

revoke all on function public.match_factories_by_rfq(extensions.vector, text, text[], integer) from public, anon, authenticated;
grant execute on function public.match_factories_by_rfq(extensions.vector, text, text[], integer) to service_role;

-- Ensure required Storage buckets exist
insert into storage.buckets (id, name, public)
values
  ('uix-evidence-raw', 'uix-evidence-raw', false),
  ('uix-profiles-public', 'uix-profiles-public', true)
on conflict (id) do nothing;

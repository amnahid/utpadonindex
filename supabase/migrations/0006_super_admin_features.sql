-- UtpadonIndex — Phase 1 Super Admin Features & Discord-Style RBAC Authorization
-- Adds:
-- 1. public.rbac_roles (ordered role hierarchy with granular permission arrays)
-- 2. public.user_rbac_roles (many-to-many member -> role assignments)
-- 3. public.platform_settings (singleton operational guardrails configuration)
-- 4. public.admin_audit_logs (immutable staff/admin action log)
-- 5. public.has_permission(text) & updated is_admin() / is_agent_or_admin() enforcing is_active
-- 6. Missing admin UPDATE/DELETE RLS policies on existing operational tables
-- 7. Server-only RPC public.admin_adjust_user_wallet(...)

-- =============================================================================
-- 1. DISCORD-STYLE RBAC ROLES & ASSIGNMENTS
-- =============================================================================
create table if not exists public.rbac_roles (
  id uuid primary key default uuid_generate_v4(),
  slug text unique not null,
  name text not null,
  description text,
  color text not null default '#047857' check (color ~ '^#[0-9a-fA-F]{6}$'),
  position integer not null default 100 check (position >= 0 and position <= 1000),
  permissions text[] not null default '{}',
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_rbac_roles (
  user_id uuid not null references public.profiles(id) on delete cascade,
  role_id uuid not null references public.rbac_roles(id) on delete cascade,
  assigned_by uuid references public.profiles(id) on delete set null,
  assigned_at timestamptz not null default now(),
  primary key (user_id, role_id)
);

-- =============================================================================
-- 2. PLATFORM SETTINGS (SINGLETON)
-- =============================================================================
create table if not exists public.platform_settings (
  id integer primary key default 1 check (id = 1),
  agent_payout_bdt integer not null default 250 check (agent_payout_bdt >= 0),
  vendor_spam_cap_30d integer not null default 8 check (vendor_spam_cap_30d >= 1),
  max_gps_accuracy_m integer not null default 150 check (max_gps_accuracy_m >= 10),
  duplicate_radius_m integer not null default 50 check (duplicate_radius_m >= 5),
  phone_audit_sample_pct integer not null default 10 check (phone_audit_sample_pct >= 0 and phone_audit_sample_pct <= 100),
  whatsapp_refresh_days integer not null default 60 check (whatsapp_refresh_days >= 7),
  inspection_fee_usd integer not null default 199 check (inspection_fee_usd >= 0),
  broker_risk_alert_threshold numeric(3,2) not null default 0.50 check (broker_risk_alert_threshold >= 0 and broker_risk_alert_threshold <= 1),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- =============================================================================
-- 3. IMMUTABLE ADMIN AUDIT LOGS
-- =============================================================================
create table if not exists public.admin_audit_logs (
  id uuid primary key default uuid_generate_v4(),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text not null,
  action text not null,
  target_type text not null,
  target_id text,
  target_label text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- =============================================================================
-- 4. INDEXES
-- =============================================================================
create index if not exists idx_rbac_roles_position
  on public.rbac_roles (position desc);

create index if not exists idx_user_rbac_roles_role_id
  on public.user_rbac_roles (role_id);

create index if not exists idx_admin_audit_logs_created_at
  on public.admin_audit_logs (created_at desc);

create index if not exists idx_admin_audit_logs_target
  on public.admin_audit_logs (target_type, target_id);

create index if not exists idx_admin_audit_logs_actor
  on public.admin_audit_logs (actor_id, created_at desc);

create index if not exists idx_inspection_requests_status_created
  on public.inspection_requests (status, created_at desc);

create index if not exists idx_credit_transactions_created_at
  on public.credit_transactions (created_at desc);

-- =============================================================================
-- 5. SECURITY DEFINER PERMISSION HELPERS (ENFORCING is_active = true)
-- =============================================================================
create or replace function public.has_permission(p_perm text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role public.user_role;
  v_active boolean;
  v_has_assignments boolean;
begin
  if v_uid is null then
    return false;
  end if;

  select p.role, p.is_active
    into v_role, v_active
  from public.profiles p
  where p.id = v_uid;

  if not found or coalesce(v_active, false) = false then
    return false;
  end if;

  -- Check assigned Discord-style RBAC roles
  if exists (
    select 1
    from public.user_rbac_roles ur
    join public.rbac_roles r on r.id = ur.role_id
    where ur.user_id = v_uid
      and ('administrator' = any(r.permissions) or p_perm = any(r.permissions))
  ) then
    return true;
  end if;

  -- Bootstrap safety: legacy base 'admin' with zero explicit assignments
  select exists (
    select 1 from public.user_rbac_roles ur where ur.user_id = v_uid
  ) into v_has_assignments;

  if not v_has_assignments and v_role = 'admin' then
    return true;
  end if;

  return false;
end;
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_permission('admin.access') or public.has_permission('administrator');
$$;

create or replace function public.is_agent_or_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.is_active = true
      and p.role = 'agent'
  )
  or public.is_admin();
$$;

-- =============================================================================
-- 6. ROW-LEVEL SECURITY ON NEW TABLES
-- =============================================================================
alter table public.rbac_roles enable row level security;
alter table public.user_rbac_roles enable row level security;
alter table public.platform_settings enable row level security;
alter table public.admin_audit_logs enable row level security;

-- rbac_roles
drop policy if exists "Authenticated users read rbac roles" on public.rbac_roles;
create policy "Authenticated users read rbac roles"
on public.rbac_roles for select
to authenticated
using (true);

drop policy if exists "Roles managers create rbac roles" on public.rbac_roles;
create policy "Roles managers create rbac roles"
on public.rbac_roles for insert
to authenticated
with check (public.has_permission('roles.manage'));

drop policy if exists "Roles managers update rbac roles" on public.rbac_roles;
create policy "Roles managers update rbac roles"
on public.rbac_roles for update
to authenticated
using (public.has_permission('roles.manage'))
with check (public.has_permission('roles.manage'));

drop policy if exists "Roles managers delete non-system rbac roles" on public.rbac_roles;
create policy "Roles managers delete non-system rbac roles"
on public.rbac_roles for delete
to authenticated
using (public.has_permission('roles.manage') and is_system = false);

-- user_rbac_roles
drop policy if exists "Users read own role assignments or admin reads all" on public.user_rbac_roles;
create policy "Users read own role assignments or admin reads all"
on public.user_rbac_roles for select
to authenticated
using (
  user_id = (select auth.uid())
  or public.is_admin()
);

drop policy if exists "Role or user managers insert assignments" on public.user_rbac_roles;
create policy "Role or user managers insert assignments"
on public.user_rbac_roles for insert
to authenticated
with check (
  public.has_permission('roles.manage')
  or public.has_permission('users.manage')
);

drop policy if exists "Role or user managers delete assignments" on public.user_rbac_roles;
create policy "Role or user managers delete assignments"
on public.user_rbac_roles for delete
to authenticated
using (
  public.has_permission('roles.manage')
  or public.has_permission('users.manage')
);

-- platform_settings
drop policy if exists "Authenticated users read platform settings" on public.platform_settings;
create policy "Authenticated users read platform settings"
on public.platform_settings for select
to authenticated
using (true);

drop policy if exists "Settings managers update platform settings" on public.platform_settings;
create policy "Settings managers update platform settings"
on public.platform_settings for update
to authenticated
using (public.has_permission('settings.manage'))
with check (public.has_permission('settings.manage'));

-- admin_audit_logs (immutable: SELECT and INSERT only, no UPDATE or DELETE)
drop policy if exists "Audit log viewers read admin audit logs" on public.admin_audit_logs;
create policy "Audit log viewers read admin audit logs"
on public.admin_audit_logs for select
to authenticated
using (
  public.has_permission('audit_logs.view')
  or public.is_admin()
);

drop policy if exists "Admins insert admin audit logs" on public.admin_audit_logs;
create policy "Admins insert admin audit logs"
on public.admin_audit_logs for insert
to authenticated
with check (public.is_admin());

-- =============================================================================
-- 7. MISSING ADMIN RLS POLICIES ON EXISTING OPERATIONAL TABLES
-- =============================================================================
drop policy if exists "Inspection managers update inspections" on public.inspection_requests;
create policy "Inspection managers update inspections"
on public.inspection_requests for update
to authenticated
using (public.has_permission('inspections.manage'))
with check (public.has_permission('inspections.manage'));

drop policy if exists "Factory editors update contacts" on public.factory_contacts;
create policy "Factory editors update contacts"
on public.factory_contacts for update
to authenticated
using (public.has_permission('factories.edit'))
with check (public.has_permission('factories.edit'));

drop policy if exists "Payout staff insert payouts" on public.agent_payouts;
create policy "Payout staff insert payouts"
on public.agent_payouts for insert
to authenticated
with check (
  public.has_permission('payouts.audit_phone')
  or public.has_permission('payouts.release')
);

drop policy if exists "Payout staff update payouts" on public.agent_payouts;
create policy "Payout staff update payouts"
on public.agent_payouts for update
to authenticated
using (
  public.has_permission('payouts.audit_phone')
  or public.has_permission('payouts.release')
)
with check (
  public.has_permission('payouts.audit_phone')
  or public.has_permission('payouts.release')
);

drop policy if exists "Factory deleters delete factories" on public.factories;
create policy "Factory deleters delete factories"
on public.factories for delete
to authenticated
using (public.has_permission('factories.delete'));

-- =============================================================================
-- 8. SERVER-ONLY RPC: ATOMIC ADMIN WALLET ADJUSTMENT
-- =============================================================================
create or replace function public.admin_adjust_user_wallet(
  p_user_id uuid,
  p_credits_delta integer,
  p_description text,
  p_reference text default null,
  p_tier text default null,
  p_expires_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_wallet public.credit_wallets%rowtype;
  v_next_balance integer;
  v_ref text;
begin
  if p_reference is not null and exists (
    select 1 from public.credit_transactions where reference_id = p_reference
  ) then
    select * into v_wallet from public.credit_wallets where user_id = p_user_id;
    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'balance', coalesce(v_wallet.balance, 0),
      'subscription_tier', coalesce(v_wallet.subscription_tier, 'free')
    );
  end if;

  insert into public.credit_wallets (user_id, balance, subscription_tier)
  values (p_user_id, 0, 'free')
  on conflict (user_id) do nothing;

  select * into v_wallet
  from public.credit_wallets
  where user_id = p_user_id
  for update;

  v_next_balance := v_wallet.balance + p_credits_delta;
  if v_next_balance < 0 then
    return jsonb_build_object(
      'ok', false,
      'error', 'NEGATIVE_BALANCE',
      'message', 'Adjustment would result in a negative credit balance.'
    );
  end if;

  update public.credit_wallets
  set
    balance = v_next_balance,
    subscription_tier = coalesce(p_tier, credit_wallets.subscription_tier),
    subscription_expires_at = coalesce(p_expires_at, credit_wallets.subscription_expires_at),
    updated_at = now()
  where user_id = p_user_id
  returning * into v_wallet;

  v_ref := coalesce(p_reference, 'admin-adj-' || p_user_id::text || '-' || extract(epoch from now())::bigint::text);

  insert into public.credit_transactions (
    user_id, gateway, reference_id, currency, amount, credits_delta, description
  ) values (
    p_user_id,
    'system_grant',
    v_ref,
    'CREDITS',
    0,
    p_credits_delta,
    p_description
  );

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'balance', v_wallet.balance,
    'subscription_tier', v_wallet.subscription_tier,
    'subscription_expires_at', v_wallet.subscription_expires_at
  );
end;
$$;

revoke all on function public.admin_adjust_user_wallet(uuid, integer, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.admin_adjust_user_wallet(uuid, integer, text, text, text, timestamptz) to service_role;

-- =============================================================================
-- 9. SEED DEFAULT ROLES, PLATFORM SETTINGS & BACKFILL SUPER ADMINS
-- =============================================================================
insert into public.rbac_roles (id, slug, name, description, color, position, permissions, is_system)
values
  (
    '00000000-0000-4000-8000-000000000001',
    'super_admin',
    'Super Admin',
    'Full server ownership with unrestricted access to all modules, billing, settings, and role hierarchy.',
    '#047857',
    1000,
    array['administrator'],
    true
  ),
  (
    '00000000-0000-4000-8000-000000000002',
    'ops_manager',
    'Operations Manager',
    'Runs daily factory audits, registry updates, taxonomy governance, WhatsApp refreshes, and inspection dispatch.',
    '#7c3aed',
    800,
    array[
      'admin.access', 'portal.preview', 'audits.view', 'audits.decide',
      'factories.view', 'factories.edit', 'whatsapp.refresh', 'taxonomies.manage',
      'inspections.view', 'inspections.manage', 'users.view',
      'payouts.view', 'payouts.audit_phone', 'audit_logs.view'
    ],
    false
  ),
  (
    '00000000-0000-4000-8000-000000000003',
    'factory_auditor',
    'Factory Auditor',
    'Reviews watermarked gate/floor evidence against Gemini OCR and manages taxonomy proposals.',
    '#0284c7',
    500,
    array['admin.access', 'audits.view', 'audits.decide', 'factories.view', 'taxonomies.manage'],
    false
  ),
  (
    '00000000-0000-4000-8000-000000000004',
    'finance_payouts',
    'Finance & Payouts',
    'Completes 10% phone audits, releases agent bKash/bank payout batches, and oversees billing/credits.',
    '#d97706',
    500,
    array['admin.access', 'payouts.view', 'payouts.audit_phone', 'payouts.release', 'billing.view', 'billing.adjust', 'audit_logs.view'],
    false
  ),
  (
    '00000000-0000-4000-8000-000000000005',
    'inspection_dispatcher',
    'Inspection Dispatcher',
    'Coordinates $199 on-demand live factory inspections and assigns active field agents.',
    '#0f766e',
    400,
    array['admin.access', 'factories.view', 'inspections.view', 'inspections.manage', 'users.view'],
    false
  ),
  (
    '00000000-0000-4000-8000-000000000006',
    'support_analyst',
    'Support & Read-Only',
    'Read-only visibility across queues, factories, users, payouts, and billing for customer support.',
    '#475569',
    200,
    array['admin.access', 'audits.view', 'factories.view', 'inspections.view', 'users.view', 'payouts.view', 'billing.view'],
    false
  )
on conflict (slug) do nothing;

insert into public.platform_settings (id)
values (1)
on conflict (id) do nothing;

insert into public.user_rbac_roles (user_id, role_id)
select p.id, r.id
from public.profiles p
join public.rbac_roles r on r.slug = 'super_admin'
where p.role = 'admin'
on conflict (user_id, role_id) do nothing;

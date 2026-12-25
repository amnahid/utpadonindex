-- UtpadonIndex — Initial Database Schema (PostgreSQL 15+ / Supabase)
-- Includes PostGIS geospatial locks, pgvector RFQ matching, RLS, and dual-currency billing ledger.

create extension if not exists "uuid-ossp" with schema extensions;
create extension if not exists "postgis" with schema extensions;
create extension if not exists "vector" with schema extensions;

-- =============================================================================
-- ENUMS
-- =============================================================================
create type public.user_role as enum ('agent', 'admin', 'vendor', 'buyer');
create type public.verification_status as enum (
  'pending_audit',
  'approved',
  'rejected',
  'flagged_broker',
  'needs_refresh'
);
create type public.contact_purpose as enum ('commercial_export', 'procurement_vendor');
create type public.inspection_status as enum ('requested', 'assigned', 'in_progress', 'completed', 'cancelled');

-- =============================================================================
-- 1. USER PROFILES & RBAC
-- =============================================================================
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role public.user_role not null default 'vendor',
  full_name text not null,
  company_name text,
  phone text,
  agent_code text unique, -- e.g., 'UIX-AGT-04'
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- =============================================================================
-- 2. FACTORIES (MASTER VERIFIED ENTITY)
-- =============================================================================
create table public.factories (
  id uuid primary key default uuid_generate_v4(),
  factory_code text unique not null, -- e.g., 'UIX-000142'
  registered_name text not null,
  entity_classification text not null, -- 'Direct Manufacturer', 'Export-Oriented Factory', etc.
  primary_sector text not null,
  industrial_cluster text not null,
  physical_address text,
  workforce_size text,
  website_or_fb text,

  -- Geospatial Anti-Fraud Lock
  location geography(Point, 4326),
  gps_lat double precision,
  gps_lng double precision,
  gps_accuracy_m integer,

  -- Buyer-Side Sourcing Intel
  core_products text not null,
  export_status text,
  export_markets text[] not null default '{}',
  moq_lead_time text,
  monthly_capacity text,
  certifications text[] not null default '{}',

  -- Vendor-Side Buying Signals
  machinery_observed text,
  raw_materials text,
  vendor_needs text[] not null default '{}',
  power_roof_profile text,

  -- AI & Freshness Metadata
  broker_risk_score numeric(3,2) not null default 0.00,
  ai_extracted_json jsonb not null default '{}'::jsonb,
  embedding vector(768),
  whatsapp_opt_in text not null default 'No',
  last_verified_at timestamptz not null default now(),
  next_refresh_due_at timestamptz not null default (now() + interval '60 days'),

  -- Audit & Tracking
  status public.verification_status not null default 'pending_audit',
  submitted_by uuid references public.profiles(id),
  audited_by uuid references public.profiles(id),
  audit_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Auto-populate PostGIS geography point from lat/lng
create or replace function public.sync_factory_location()
returns trigger
language plpgsql
as $$
begin
  if new.gps_lat is not null and new.gps_lng is not null then
    new.location := ST_SetSRID(ST_MakePoint(new.gps_lng, new.gps_lat), 4326)::geography;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger trg_factories_sync_location
before insert or update on public.factories
for each row execute function public.sync_factory_location();

-- =============================================================================
-- 3. SEPARATED CONTACTS (ANTI-SPAM ISOLATION)
-- =============================================================================
create table public.factory_contacts (
  id uuid primary key default uuid_generate_v4(),
  factory_id uuid not null references public.factories(id) on delete cascade,
  purpose public.contact_purpose not null,
  full_name text not null,
  designation text,
  phone_e164 text not null,
  email text,
  is_whatsapp_active boolean not null default true,
  unlock_count_30d integer not null default 0,
  created_at timestamptz not null default now()
);

-- =============================================================================
-- 4. EVIDENCE MEDIA (WATERMARKED PHOTOS & DOCS)
-- =============================================================================
create table public.factory_evidence (
  id uuid primary key default uuid_generate_v4(),
  factory_id uuid not null references public.factories(id) on delete cascade,
  evidence_type text not null, -- 'gate_photo', 'floor_photo', 'visiting_card', 'certificate'
  storage_path text not null,  -- e.g., 'uix-evidence-raw/UIX-000142/gate.jpg'
  ocr_raw_text text,
  captured_at timestamptz not null default now()
);

-- =============================================================================
-- 5. AGENT PAYOUT LEDGER
-- =============================================================================
create table public.agent_payouts (
  id uuid primary key default uuid_generate_v4(),
  agent_id uuid not null references public.profiles(id),
  factory_id uuid not null references public.factories(id),
  amount_bdt integer not null default 250,
  status text not null default 'pending', -- 'pending', 'batched', 'paid', 'held'
  phone_audit_required boolean not null default false,
  phone_audit_status text not null default 'not_required', -- 'not_required', 'pending', 'passed', 'failed'
  phone_audit_notes text,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

-- =============================================================================
-- 6. CREDIT LEDGER & CONTACT UNLOCKS (MONETIZATION)
-- =============================================================================
create table public.credit_wallets (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  balance integer not null default 0 check (balance >= 0),
  subscription_tier text not null default 'free', -- 'free', 'vendor_pro_bdt', 'buyer_pro_usd'
  subscription_expires_at timestamptz,
  updated_at timestamptz not null default now()
);

create table public.credit_transactions (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  gateway text not null, -- 'sslcommerz', 'paddle', 'system_unlock', 'system_grant'
  reference_id text unique,
  currency text not null, -- 'BDT', 'USD', 'CREDITS'
  amount numeric(10,2) not null default 0,
  credits_delta integer not null,
  description text not null,
  created_at timestamptz not null default now()
);

create table public.contact_unlocks (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id),
  factory_id uuid not null references public.factories(id),
  contact_id uuid not null references public.factory_contacts(id),
  credits_spent integer not null default 1,
  unlocked_at timestamptz not null default now(),
  unique(user_id, contact_id)
);

-- =============================================================================
-- 7. WHATSAPP 60-DAY REFRESH LOGS
-- =============================================================================
create table public.whatsapp_refresh_logs (
  id uuid primary key default uuid_generate_v4(),
  factory_id uuid not null references public.factories(id) on delete cascade,
  contact_phone text not null,
  wa_message_id text,
  direction text not null, -- 'outbound', 'inbound'
  message_type text,       -- 'template', 'text', 'audio'
  raw_content text,
  ai_parsed_update jsonb,
  created_at timestamptz not null default now()
);

-- =============================================================================
-- 8. ON-DEMAND $199 LIVE FACTORY INSPECTIONS (GLOBAL BUYER UPSELL)
-- =============================================================================
create table public.inspection_requests (
  id uuid primary key default uuid_generate_v4(),
  buyer_id uuid not null references public.profiles(id),
  factory_id uuid not null references public.factories(id),
  assigned_agent_id uuid references public.profiles(id),
  amount_usd integer not null default 199,
  payment_reference text,
  preferred_window text not null,
  checklist_notes text,
  status public.inspection_status not null default 'requested',
  report_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- =============================================================================
-- INDEXES
-- =============================================================================
create index idx_factories_location on public.factories using gist(location);
create index idx_factories_embedding on public.factories using ivfflat (embedding vector_cosine_ops) with (lists = 100);
create index idx_factories_sector_status on public.factories(primary_sector, status);
create index idx_factories_vendor_needs on public.factories using gin(vendor_needs);
create index idx_factories_certs on public.factories using gin(certifications);
create index idx_factories_refresh_due on public.factories(status, whatsapp_opt_in, next_refresh_due_at);
create index idx_contacts_factory_purpose on public.factory_contacts(factory_id, purpose);
create index idx_payouts_agent_status on public.agent_payouts(agent_id, status);
create index idx_unlocks_user on public.contact_unlocks(user_id, unlocked_at desc);

-- =============================================================================
-- ROW-LEVEL SECURITY (RLS)
-- =============================================================================
alter table public.profiles enable row level security;
alter table public.factories enable row level security;
alter table public.factory_contacts enable row level security;
alter table public.factory_evidence enable row level security;
alter table public.agent_payouts enable row level security;
alter table public.credit_wallets enable row level security;
alter table public.credit_transactions enable row level security;
alter table public.contact_unlocks enable row level security;
alter table public.whatsapp_refresh_logs enable row level security;
alter table public.inspection_requests enable row level security;

-- Helper functions to avoid recursive RLS lookups on public.profiles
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
create policy "Users can view own profile or admin sees all"
on public.profiles for select
using (
  id = auth.uid()
  or public.is_admin()
);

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
create policy "Approved factories readable by buyers and vendors"
on public.factories for select
using (
  status = 'approved'
  or auth.uid() = submitted_by
  or exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
);

create policy "Agents and admins can insert factories"
on public.factories for insert
with check (
  exists (select 1 from public.profiles where id = auth.uid() and role in ('agent', 'admin'))
);

create policy "Admins can update factories"
on public.factories for update
using (
  exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
);

-- Contacts
create policy "Contacts readable only if unlocked or admin"
on public.factory_contacts for select
using (
  exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
  or exists (
    select 1 from public.contact_unlocks
    where contact_unlocks.contact_id = factory_contacts.id
      and contact_unlocks.user_id = auth.uid()
  )
);

-- Evidence
create policy "Evidence readable by submitter or admin"
on public.factory_evidence for select
using (
  exists (
    select 1 from public.factories f
    where f.id = factory_evidence.factory_id
      and (f.submitted_by = auth.uid() or f.status = 'approved')
  )
  or exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
);

-- Agent payouts
create policy "Agents view own payouts or admin views all"
on public.agent_payouts for select
using (
  agent_id = auth.uid()
  or exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
);

-- Credit wallets & transactions
create policy "Users view own wallet"
on public.credit_wallets for select
using (
  user_id = auth.uid()
  or exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
);

create policy "Users view own credit transactions"
on public.credit_transactions for select
using (
  user_id = auth.uid()
  or exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
);

-- Contact unlocks
create policy "Users view own unlocks"
on public.contact_unlocks for select
using (
  user_id = auth.uid()
  or exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
);

-- WhatsApp logs (admin only)
create policy "Admins view WhatsApp refresh logs"
on public.whatsapp_refresh_logs for select
using (
  exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
);

-- Inspections
create policy "Buyers view own inspections, agents assigned, admins all"
on public.inspection_requests for select
using (
  buyer_id = auth.uid()
  or assigned_agent_id = auth.uid()
  or exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
);

create policy "Buyers create inspections"
on public.inspection_requests for insert
with check (buyer_id = auth.uid());

-- Storage Buckets (run in Supabase Dashboard / Storage API)
-- insert into storage.buckets (id, name, public) values ('uix-evidence-raw', 'uix-evidence-raw', false) on conflict do nothing;
-- insert into storage.buckets (id, name, public) values ('uix-profiles-public', 'uix-profiles-public', true) on conflict do nothing;

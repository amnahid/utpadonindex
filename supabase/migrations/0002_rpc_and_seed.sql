-- UtpadonIndex — Transactional RPC Functions & Sequence Helpers

create sequence if not exists public.factory_code_seq start with 1;

-- =============================================================================
-- 1. SEQUENTIAL UIX-00001 FACTORY CODE GENERATOR
-- =============================================================================
create or replace function public.generate_factory_code()
returns text
language plpgsql
security definer
as $$
declare
  v_seq bigint;
begin
  v_seq := nextval('public.factory_code_seq');
  return 'UIX-' || lpad(v_seq::text, 5, '0');
end;
$$;

-- =============================================================================
-- 2. GEOSPATIAL 50m DUPLICATE CHECK (POSTGIS ST_DWithin)
-- =============================================================================
create or replace function public.check_nearby_factories(
  p_lat double precision,
  p_lng double precision,
  p_radius_m double precision default 50
)
returns table (
  id uuid,
  factory_code text,
  registered_name text,
  industrial_cluster text,
  distance_m double precision,
  status public.verification_status
)
language sql
stable
security definer
as $$
  select
    f.id,
    f.factory_code,
    f.registered_name,
    f.industrial_cluster,
    round(ST_Distance(f.location, ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography)::numeric, 1)::double precision as distance_m,
    f.status
  from public.factories f
  where f.location is not null
    and ST_DWithin(
      f.location,
      ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography,
      p_radius_m
    )
  order by distance_m asc
  limit 5;
$$;

-- =============================================================================
-- 3. ATOMIC CONTACT UNLOCK (SINGLE TRANSACTION)
-- Enforces purpose isolation, 8-unlock/30d vendor spam cap, and credit balance.
-- =============================================================================
create or replace function public.unlock_factory_contact(
  p_user_id uuid,
  p_contact_id uuid,
  p_require_purpose public.contact_purpose,
  p_enforce_spam_cap boolean default true
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_contact public.factory_contacts%rowtype;
  v_existing public.contact_unlocks%rowtype;
  v_wallet public.credit_wallets%rowtype;
begin
  -- Lock contact row
  select * into v_contact
  from public.factory_contacts
  where id = p_contact_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'CONTACT_NOT_FOUND', 'message', 'Contact record not found.');
  end if;

  -- Enforce purpose isolation (vendor -> procurement_vendor, buyer -> commercial_export)
  if v_contact.purpose <> p_require_purpose then
    return jsonb_build_object(
      'ok', false,
      'error', 'PURPOSE_ISOLATION_VIOLATION',
      'message', 'Your account track cannot unlock this contact category.'
    );
  end if;

  -- Check if already unlocked (free re-read)
  select * into v_existing
  from public.contact_unlocks
  where user_id = p_user_id and contact_id = p_contact_id;

  if found then
    return jsonb_build_object(
      'ok', true,
      'already_unlocked', true,
      'credits_spent', 0,
      'contact', jsonb_build_object(
        'id', v_contact.id,
        'factory_id', v_contact.factory_id,
        'purpose', v_contact.purpose,
        'full_name', v_contact.full_name,
        'designation', v_contact.designation,
        'phone_e164', v_contact.phone_e164,
        'email', v_contact.email,
        'is_whatsapp_active', v_contact.is_whatsapp_active,
        'unlock_count_30d', v_contact.unlock_count_30d
      )
    );
  end if;

  -- Anti-spam cooldown for vendor track (max 8 unlocks / 30 days)
  if p_enforce_spam_cap and v_contact.unlock_count_30d >= 8 then
    return jsonb_build_object(
      'ok', false,
      'error', 'CONTACT_COOLDOWN',
      'message', 'This procurement contact has reached the 8-unlock / 30-day anti-spam cap and is in temporary cooldown.'
    );
  end if;

  -- Lock wallet row
  select * into v_wallet
  from public.credit_wallets
  where user_id = p_user_id
  for update;

  if not found or v_wallet.balance < 1 then
    return jsonb_build_object(
      'ok', false,
      'error', 'INSUFFICIENT_CREDITS',
      'message', 'Insufficient credits. Top up your wallet to unlock this verified contact.'
    );
  end if;

  -- Atomic debit + unlock insert + counter increment + transaction log
  update public.credit_wallets
  set balance = balance - 1, updated_at = now()
  where user_id = p_user_id;

  insert into public.contact_unlocks (user_id, factory_id, contact_id, credits_spent)
  values (p_user_id, v_contact.factory_id, v_contact.id, 1);

  update public.factory_contacts
  set unlock_count_30d = unlock_count_30d + 1
  where id = v_contact.id
  returning * into v_contact;

  insert into public.credit_transactions (user_id, gateway, reference_id, currency, amount, credits_delta, description)
  values (
    p_user_id,
    'system_unlock',
    'unlock-' || p_user_id::text || '-' || v_contact.id::text,
    'CREDITS',
    0,
    -1,
    'Unlocked ' || v_contact.purpose::text || ' contact (' || v_contact.full_name || ')'
  );

  return jsonb_build_object(
    'ok', true,
    'already_unlocked', false,
    'credits_spent', 1,
    'new_balance', v_wallet.balance - 1,
    'contact', jsonb_build_object(
      'id', v_contact.id,
      'factory_id', v_contact.factory_id,
      'purpose', v_contact.purpose,
      'full_name', v_contact.full_name,
      'designation', v_contact.designation,
      'phone_e164', v_contact.phone_e164,
      'email', v_contact.email,
      'is_whatsapp_active', v_contact.is_whatsapp_active,
      'unlock_count_30d', v_contact.unlock_count_30d
    )
  );
end;
$$;

-- =============================================================================
-- 4. HYBRID SQL + pgvector RFQ MATCHER
-- =============================================================================
create or replace function public.match_factories_by_rfq(
  p_embedding vector(768),
  p_sector text default null,
  p_certifications text[] default '{}',
  p_match_count integer default 10
)
returns table (
  id uuid,
  factory_code text,
  registered_name text,
  primary_sector text,
  industrial_cluster text,
  core_products text,
  moq_lead_time text,
  monthly_capacity text,
  certifications text[],
  export_markets text[],
  broker_risk_score numeric,
  last_verified_at timestamptz,
  similarity double precision
)
language sql
stable
security definer
as $$
  select
    f.id,
    f.factory_code,
    f.registered_name,
    f.primary_sector,
    f.industrial_cluster,
    f.core_products,
    f.moq_lead_time,
    f.monthly_capacity,
    f.certifications,
    f.export_markets,
    f.broker_risk_score,
    f.last_verified_at,
    1 - (f.embedding <=> p_embedding) as similarity
  from public.factories f
  where f.status = 'approved'
    and f.embedding is not null
    and (p_sector is null or p_sector = '' or f.primary_sector = p_sector)
    and (
      p_certifications is null
      or array_length(p_certifications, 1) is null
      or f.certifications && p_certifications
    )
  order by f.embedding <=> p_embedding
  limit p_match_count;
$$;

-- =============================================================================
-- 5. ATOMIC CREDIT WALLET TOP-UP / SUBSCRIPTION GRANT
-- =============================================================================
create or replace function public.credit_user_wallet(
  p_user_id uuid,
  p_credits integer,
  p_tier text default null,
  p_expires_at timestamptz default null,
  p_gateway text default 'system_grant',
  p_reference text default null,
  p_amount numeric default 0,
  p_currency text default 'CREDITS',
  p_description text default 'Credit pack purchase'
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_wallet public.credit_wallets%rowtype;
begin
  -- Idempotency check on payment reference
  if p_reference is not null and exists (
    select 1 from public.credit_transactions where reference_id = p_reference
  ) then
    select * into v_wallet from public.credit_wallets where user_id = p_user_id;
    return jsonb_build_object('ok', true, 'duplicate', true, 'balance', coalesce(v_wallet.balance, 0));
  end if;

  insert into public.credit_wallets (user_id, balance, subscription_tier, subscription_expires_at)
  values (p_user_id, greatest(p_credits, 0), coalesce(p_tier, 'free'), p_expires_at)
  on conflict (user_id) do update
  set
    balance = credit_wallets.balance + p_credits,
    subscription_tier = coalesce(p_tier, credit_wallets.subscription_tier),
    subscription_expires_at = coalesce(p_expires_at, credit_wallets.subscription_expires_at),
    updated_at = now()
  returning * into v_wallet;

  insert into public.credit_transactions (user_id, gateway, reference_id, currency, amount, credits_delta, description)
  values (p_user_id, p_gateway, p_reference, p_currency, p_amount, p_credits, p_description);

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'balance', v_wallet.balance,
    'subscription_tier', v_wallet.subscription_tier
  );
end;
$$;

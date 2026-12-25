-- UtpadonIndex — Automatic Profile & Credit Wallet Provisioning on Auth Signup
-- Ensures every newly registered auth.users record receives a matching public.profiles
-- and public.credit_wallets row while preventing public self-assignment of 'admin'.

create sequence if not exists public.agent_code_seq start with 1;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_raw_role text;
  v_role public.user_role;
  v_agent_code text;
begin
  v_raw_role := lower(coalesce(new.raw_user_meta_data ->> 'role', 'vendor'));

  -- Never permit self-assigned admin from public signup metadata
  if v_raw_role in ('agent', 'vendor', 'buyer') then
    v_role := v_raw_role::public.user_role;
  else
    v_role := 'vendor'::public.user_role;
  end if;

  if v_role = 'agent' then
    v_agent_code := 'UIX-AGT-' || lpad(nextval('public.agent_code_seq')::text, 4, '0');
  else
    v_agent_code := null;
  end if;

  insert into public.profiles (id, role, full_name, company_name, phone, agent_code, is_active)
  values (
    new.id,
    v_role,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    nullif(trim(new.raw_user_meta_data ->> 'company_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'phone'), ''),
    v_agent_code,
    true
  )
  on conflict (id) do nothing;

  insert into public.credit_wallets (user_id, balance, subscription_tier)
  values (new.id, 0, 'free')
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_auth_user();

-- Allow authenticated users to insert their own profile only if missing (non-admin role)
drop policy if exists "Users can insert own non-admin profile" on public.profiles;
create policy "Users can insert own non-admin profile"
on public.profiles for insert
with check (
  id = auth.uid()
  and role in ('agent', 'vendor', 'buyer')
);

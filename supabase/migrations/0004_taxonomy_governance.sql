-- UtpadonIndex — Admin-Governed Taxonomies & Agent Proposal Workflow
-- Controls Entity Classifications, Primary Sectors, Industrial Clusters,
-- Compliance Certifications, and Vendor Needs.

create table if not exists public.taxonomy_options (
  id uuid primary key default uuid_generate_v4(),
  category text not null check (
    category in (
      'entity_classification',
      'sector',
      'industrial_cluster',
      'certification',
      'vendor_need'
    )
  ),
  label text not null,
  description text,
  is_broker_risk boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  proposed_by uuid references public.profiles(id) on delete set null,
  reviewed_by uuid references public.profiles(id) on delete set null,
  review_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_taxonomy_category_label_unique
  on public.taxonomy_options (category, lower(trim(label)));

create index if not exists idx_taxonomy_category_status
  on public.taxonomy_options (category, status);

alter table public.taxonomy_options enable row level security;

-- Everyone (including public SEO directory) can read APPROVED options.
-- Agents can also view their own pending/rejected proposals. Admins see all.
create policy "Approved taxonomies readable globally, proposals by owner or admin"
on public.taxonomy_options for select
using (
  status = 'approved'
  or proposed_by = auth.uid()
  or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
);

-- Agents can submit pending proposals; Admins can create approved options directly.
create policy "Agents propose pending taxonomies, admins create any"
on public.taxonomy_options for insert
with check (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
  or (
    status = 'pending'
    and proposed_by = auth.uid()
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'agent')
  )
);

-- Only admins can approve, reject, edit, or delete taxonomies.
create policy "Admins manage taxonomies"
on public.taxonomy_options for update
using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
);

create policy "Admins delete taxonomies"
on public.taxonomy_options for delete
using (
  exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
);

-- Seed default approved options
insert into public.taxonomy_options (category, label, is_broker_risk, status)
values
  ('entity_classification', 'Direct Manufacturer (Own Factory)', false, 'approved'),
  ('entity_classification', 'Export-Oriented Vertical Mill', false, 'approved'),
  ('entity_classification', 'OEM / Contract Manufacturer', false, 'approved'),
  ('entity_classification', 'Sub-Contracting Workshop', false, 'approved'),
  ('entity_classification', 'Trading / Buying House (Broker Risk)', true, 'approved'),

  ('sector', 'Knitwear & RMG', false, 'approved'),
  ('sector', 'Woven Denim & Trousers', false, 'approved'),
  ('sector', 'Plastics & Packaging', false, 'approved'),
  ('sector', 'Leather & Footwear', false, 'approved'),
  ('sector', 'Home Textiles', false, 'approved'),
  ('sector', 'Pharmaceuticals & API', false, 'approved'),
  ('sector', 'Light Engineering', false, 'approved'),
  ('sector', 'Jute & Eco-Bags', false, 'approved'),
  ('sector', 'Ceramics & Glass', false, 'approved'),
  ('sector', 'Agro-Processing', false, 'approved'),

  ('industrial_cluster', 'Gazipur (Konabari / Sreepur)', false, 'approved'),
  ('industrial_cluster', 'Savar / Ashulia', false, 'approved'),
  ('industrial_cluster', 'Narayanganj (Fatullah / BSCIC)', false, 'approved'),
  ('industrial_cluster', 'BSCIC Tongi', false, 'approved'),
  ('industrial_cluster', 'Hemayetpur Tannery Estate', false, 'approved'),
  ('industrial_cluster', 'Chattogram EPZ', false, 'approved'),
  ('industrial_cluster', 'Narsingdi (Madhabdi)', false, 'approved'),
  ('industrial_cluster', 'Comilla EPZ', false, 'approved'),
  ('industrial_cluster', 'Dhaka EPZ (DEPZ)', false, 'approved'),
  ('industrial_cluster', 'Bhaluka Industrial Belt', false, 'approved'),

  ('certification', 'OEKO-TEX Standard 100', false, 'approved'),
  ('certification', 'BSCI / amfori', false, 'approved'),
  ('certification', 'WRAP', false, 'approved'),
  ('certification', 'GOTS Organic', false, 'approved'),
  ('certification', 'GRS Recycled', false, 'approved'),
  ('certification', 'SEDEX SMETA', false, 'approved'),
  ('certification', 'ISO 9001:2015', false, 'approved'),
  ('certification', 'ISO 14001', false, 'approved'),
  ('certification', 'LWG Gold Rated', false, 'approved'),
  ('certification', 'FSC Mix', false, 'approved'),
  ('certification', 'BRCGS Packaging', false, 'approved'),
  ('certification', 'LEED Gold/Platinum', false, 'approved'),

  ('vendor_need', 'Rooftop Solar EPC', false, 'approved'),
  ('vendor_need', 'ERP / Production Software', false, 'approved'),
  ('vendor_need', 'Industrial Machinery Upgrade', false, 'approved'),
  ('vendor_need', 'Dyes & Specialty Chemicals', false, 'approved'),
  ('vendor_need', 'Corrugated & Poly Packaging', false, 'approved'),
  ('vendor_need', 'ETP / Water Treatment Plant', false, 'approved'),
  ('vendor_need', 'Boiler & Steam Efficiency', false, 'approved'),
  ('vendor_need', 'Forklift & Warehouse Racking', false, 'approved'),
  ('vendor_need', 'Raw Yarn / Fabric Sourcing', false, 'approved'),
  ('vendor_need', 'CCTV & Fire Safety Compliance', false, 'approved')
on conflict do nothing;

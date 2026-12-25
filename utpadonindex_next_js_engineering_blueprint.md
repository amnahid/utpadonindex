# UtpadonIndex — Full-Stack Next.js Engineering Blueprint

> **Document Version:** 1.2 (UtpadonIndex Branded · Vercel-Optimized)
>
> **Brand & Domain:** `utpadonindex.com` (`app.utpadonindex.com` · `field.utpadonindex.com` · `utpadonindex.com.bd`)
>
> **Architecture:** Next.js 15+ (App Router, TypeScript) hosted on **Vercel** + Supabase (PostgreSQL, PostGIS, `pgvector`, Auth, Storage) + Gemini API + Meta WhatsApp Cloud API
>
> **Scope:** All-in-One 5-Module Platform (Field Agent PWA, Admin Audit & Payouts, B2B Vendor Portal, Global Buyer Portal, AI & WhatsApp Freshness Engine)

---

## 1. Executive Summary & System Architecture

**UtpadonIndex** solves the **"dark data & broker pollution"** problem in Bangladesh's manufacturing ecosystem by combining **human ground-truth verification** with **AI-driven enrichment and automated WhatsApp freshness loops**.

One physical factory visit populates a unified, geo-verified entity graph (`UIX-00001`, `UIX-00002`, ...) that monetizes two distinct markets:

1. **Local/Regional B2B Industrial Vendors (BDT):** Machinery importers, chemical/dye suppliers, packaging vendors, rooftop solar EPCs, and ERP providers searching for high-intent factory buying signals.
2. **Global Sourcing Buyers (USD):** Mid-market brands, DTC private-label sellers, and sourcing agencies searching for direct, asset-owning Bangladeshi exporters with verified MOQs, capacities, and compliance certificates.

### High-Level Architecture (Vercel-Native)

```text
┌───────────────────────────────────────────────────────────────────────────┐
│                  VERCEL (UtpadonIndex Next.js App Router)                 │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐ ┌──────────────────┐ │
│  │ /agent (PWA) │ │ /admin       │ │ /vendor      │ │ /buyer           │ │
│  │ Offline + GPS│ │ Audit/Payout │ │ B2B Search   │ │ AI RFQ Matcher   │ │
│  └──────┬───────┘ └──────┬───────┘ └──────┬───────┘ └────────┬─────────┘ │
│         └────────────────┴────────────────┴──────────────────┘           │
│          Next.js Route Handlers • Server Actions • Vercel Cron           │
└───────────────────┬──────────────────────────┬───────────────────────────┘
                    │                          │
        ┌───────────▼───────────┐  ┌───────────▼───────────────────────────┐
        │   SUPABASE PLATFORM   │  │     EXTERNAL AI, COMMS & BILLING      │
        │ • PostgreSQL 15+      │  │ • Gemini 2.5 Flash (Vision/OCR/LLM)   │
        │ • PostGIS (Geo-lock)  │  │ • Gemini text-embedding-004           │
        │ • pgvector (AI Match) │  │ • Meta WhatsApp Cloud API (Direct)    │
        │ • Auth + RLS (RBAC)   │  │ • SSLCommerz (BDT Local Payments)     │
        │ • uix-evidence-raw    │  │ • Paddle / Lemon Squeezy (USD MoR)    │
        └───────────────────────┘  └───────────────────────────────────────┘
```

---

## 2. Recommended Tech Stack

| Layer | Technology | Rationale |
| :--- | :--- | :--- |
| **Hosting & Compute** | **Vercel (Hobby → Pro)** | Zero-config Next.js App Router, Edge Middleware, Fluid Compute for AI routes, and native Cron Jobs. |
| **Framework** | Next.js 15+ (App Router, TypeScript) | Server Components for SEO/speed, Route Handlers for webhooks, unified `utpadonindex` monolith repo. |
| **Styling & UI** | Tailwind CSS + shadcn/ui + Lucide Icons | Rapid, accessible, mobile-first UI for both field agents and enterprise portals. |
| **Database & Auth** | Supabase (PostgreSQL + PostGIS + `pgvector` + Auth) | Single managed backend for relational data, geospatial queries, vector RFQ matching, and Row-Level Security (RLS). |
| **Media Storage** | Supabase Storage (`uix-evidence-raw` & `uix-profiles-public`) | Direct browser-to-storage uploads bypass Vercel's 4.5 MB serverless payload limit. |
| **Offline PWA** | `@serwist/next` + `Dexie.js` (IndexedDB) | Reliable offline queueing of watermarked photo blobs in low-signal industrial zones (Gazipur, Savar, BSCIC). |
| **AI Engine** | Google Gemini API (`gemini-2.5-flash` + `text-embedding-004`) | Lowest cost-per-token for multimodal OCR (visiting cards, certificates, machinery photos) and Bangla/Banglish audio parsing. |
| **WhatsApp Engine** | Official Meta WhatsApp Cloud API (`UtpadonIndex Verified`) | Zero BSP markup, high deliverability, native voice-note downloads, compliant 60-day opt-in templates. |
| **Background Jobs** | Vercel Cron + `after()` (or QStash / Inngest for scale) | Keeps everything Vercel-native at launch without managing separate worker servers. |
| **Billing (BDT)** | SSLCommerz (bKash, Nagad, Local Cards) | Industry standard for Bangladeshi B2B local payments. |
| **Billing (USD)** | Paddle or Lemon Squeezy (Merchant of Record) | Stripe is not natively supported in Bangladesh; an MoR handles global cards, VAT/tax, and USD payouts to BD banks/Payoneer. |

---

## 3. Next.js Project Structure (`utpadonindex`)

```text
src/
├── app/
│   ├── (public)/                  # Marketing landing pages, pricing, public SEO directory preview
│   │   ├── page.tsx
│   │   └── pricing/page.tsx
│   ├── (auth)/                    # Login, signup, role onboarding
│   │   ├── login/page.tsx
│   │   └── register/page.tsx
│   ├── (agent)/agent/             # MODULE 1: Field Agent Mobile PWA
│   │   ├── layout.tsx             # Mobile shell, offline status banner, GPS indicator
│   │   ├── intake/page.tsx        # 5-step intake wizard
│   │   ├── queue/page.tsx         # IndexedDB offline queue & sync manager
│   │   └── earnings/page.tsx      # Approved visits & payout ledger
│   ├── (admin)/admin/             # MODULE 2: Admin Audit & Payout Dashboard
│   │   ├── layout.tsx
│   │   ├── audits/page.tsx        # Side-by-side photo/GPS/AI review queue
│   │   ├── factories/page.tsx     # Master UIX entity management & deduplication
│   │   └── payouts/page.tsx       # Agent payout batching & fraud flags
│   ├── (vendor)/vendor/           # MODULE 3: B2B Vendor Lead Portal (BDT)
│   │   ├── layout.tsx
│   │   ├── search/page.tsx        # Machinery, raw material, solar & cluster filters
│   │   ├── unlocks/page.tsx       # Unlocked procurement contacts & CSV export
│   │   └── billing/page.tsx       # BDT credits & SSLCommerz checkout
│   ├── (buyer)/buyer/             # MODULE 4: Global Buyer Sourcing Portal (USD)
│   │   ├── layout.tsx
│   │   ├── discover/page.tsx      # Verified exporters, MOQ, compliance filters
│   │   ├── rfq-match/page.tsx     # AI Tech-Pack / RFQ upload & semantic ranking
│   │   ├── inspections/page.tsx   # On-demand $199 live factory audit requests
│   │   └── billing/page.tsx       # USD subscriptions & Paddle portal
│   └── api/
│       ├── agent/upload-url/route.ts      # Generates Supabase Signed Upload URLs
│       ├── agent/submit/route.ts          # Saves metadata + triggers async AI enrichment
│       ├── ai/enrich/route.ts             # Gemini OCR + Broker Risk + Embeddings
│       ├── ai/rfq-match/route.ts          # Hybrid SQL + pgvector RFQ matcher
│       ├── contacts/unlock/route.ts       # Atomic credit deduction + contact reveal
│       ├── cron/whatsapp-refresh/route.ts # Vercel Cron daily 60-day refresh trigger
│       ├── webhooks/whatsapp/route.ts     # Meta Cloud API inbound text/voice handler
│       ├── webhooks/sslcommerz/route.ts   # BDT IPN payment confirmation
│       └── webhooks/paddle/route.ts       # USD subscription & credit webhook
├── lib/
│   ├── supabase/                  # client.ts, server.ts, admin.ts (service role)
│   ├── ai/                        # gemini.ts, prompts.ts, embeddings.ts
│   ├── whatsapp/                  # cloud-api.ts, templates.ts
│   ├── billing/                   # credits.ts, sslcommerz.ts, paddle.ts
│   └── pwa/                       # db.ts (Dexie IndexedDB), watermark.ts
├── middleware.ts                  # Edge RBAC route protection (/agent, /admin, /vendor, /buyer)
└── components/
    ├── ui/                        # shadcn/ui primitives
    ├── intake/                    # CameraCapture, GPSLock, Stepper
    └── shared/                    # CreditBadge, VerificationBadge, ContactReveal
```

---

## 4. Supabase Database Schema (SQL)

Enable required extensions first in the Supabase SQL Editor:

```sql
create extension if not exists "uuid-ossp";
create extension if not exists "postgis";
create extension if not exists "vector";
```

### 4.1 Core Tables

```sql
-- 1. USER PROFILES & RBAC
create type user_role as enum ('agent', 'admin', 'vendor', 'buyer');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role user_role not null default 'vendor',
  full_name text not null,
  company_name text,
  phone text,
  agent_code text unique, -- e.g., 'UIX-AGT-04'
  is_active boolean default true,
  created_at timestamptz default now()
);

-- 2. FACTORIES (MASTER VERIFIED ENTITY)
create type verification_status as enum ('pending_audit', 'approved', 'rejected', 'flagged_broker', 'needs_refresh');

create table public.factories (
  id uuid primary key default uuid_generate_v4(),
  factory_code text unique not null, -- e.g., 'UIX-000142'
  registered_name text not null,
  entity_classification text not null,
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
  export_markets text[] default '{}',
  moq_lead_time text,
  monthly_capacity text,
  certifications text[] default '{}',

  -- Vendor-Side Buying Signals
  machinery_observed text,
  raw_materials text,
  vendor_needs text[] default '{}',
  power_roof_profile text,

  -- AI & Freshness Metadata
  broker_risk_score numeric(3,2) default 0.00,
  ai_extracted_json jsonb default '{}'::jsonb,
  embedding vector(768),
  whatsapp_opt_in text default 'No',
  last_verified_at timestamptz default now(),
  next_refresh_due_at timestamptz default (now() + interval '60 days'),

  -- Audit & Tracking
  status verification_status default 'pending_audit',
  submitted_by uuid references public.profiles(id),
  audited_by uuid references public.profiles(id),
  audit_notes text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 3. SEPARATED CONTACTS (ANTI-SPAM ISOLATION)
create type contact_purpose as enum ('commercial_export', 'procurement_vendor');

create table public.factory_contacts (
  id uuid primary key default uuid_generate_v4(),
  factory_id uuid not null references public.factories(id) on delete cascade,
  purpose contact_purpose not null,
  full_name text not null,
  designation text,
  phone_e164 text not null,
  email text,
  is_whatsapp_active boolean default true,
  unlock_count_30d integer default 0,
  created_at timestamptz default now()
);

-- 4. EVIDENCE MEDIA (WATERMARKED PHOTOS & DOCS)
create table public.factory_evidence (
  id uuid primary key default uuid_generate_v4(),
  factory_id uuid not null references public.factories(id) on delete cascade,
  evidence_type text not null, -- 'gate_photo', 'floor_photo', 'visiting_card', 'certificate'
  storage_path text not null,  -- e.g., 'uix-evidence-raw/UIX-000142/gate.jpg'
  ocr_raw_text text,
  captured_at timestamptz default now()
);

-- 5. AGENT PAYOUT LEDGER
create table public.agent_payouts (
  id uuid primary key default uuid_generate_v4(),
  agent_id uuid not null references public.profiles(id),
  factory_id uuid not null references public.factories(id),
  amount_bdt integer not null default 250,
  status text not null default 'pending',
  paid_at timestamptz,
  created_at timestamptz default now()
);

-- 6. CREDIT LEDGER & CONTACT UNLOCKS (MONETIZATION)
create table public.credit_wallets (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  balance integer not null default 0,
  subscription_tier text default 'free',
  subscription_expires_at timestamptz,
  updated_at timestamptz default now()
);

create table public.contact_unlocks (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id),
  factory_id uuid not null references public.factories(id),
  contact_id uuid not null references public.factory_contacts(id),
  credits_spent integer not null default 1,
  unlocked_at timestamptz default now(),
  unique(user_id, contact_id)
);

-- 7. WHATSAPP 60-DAY REFRESH LOGS
create table public.whatsapp_refresh_logs (
  id uuid primary key default uuid_generate_v4(),
  factory_id uuid not null references public.factories(id) on delete cascade,
  contact_phone text not null,
  wa_message_id text,
  direction text not null,
  message_type text,
  raw_content text,
  ai_parsed_update jsonb,
  created_at timestamptz default now()
);
```

### 4.2 Indexes & Row-Level Security (RLS)

```sql
create index idx_factories_location on public.factories using gist(location);
create index idx_factories_embedding on public.factories using ivfflat (embedding vector_cosine_ops) with (lists = 100);
create index idx_factories_sector_status on public.factories(primary_sector, status);
create index idx_factories_vendor_needs on public.factories using gin(vendor_needs);
create index idx_factories_certs on public.factories using gin(certifications);

alter table public.factories enable row level security;
alter table public.factory_contacts enable row level security;
alter table public.credit_wallets enable row level security;

create policy "Approved factories readable by buyers and vendors"
on public.factories for select
using (
  status = 'approved'
  or auth.uid() = submitted_by
  or exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
);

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
```

---

## 5. Module-by-Module Functional Specifications

### Module 1: Field Agent Mobile PWA (`/agent`)
* **Offline-First Storage:** Uses `Dexie.js` (IndexedDB) to store draft visits and compressed watermarked photo blobs when cellular signal drops inside concrete factory buildings.
* **Forced Live Capture & Watermarking:** Uses `<input type="file" accept="image/*" capture="environment">`. A client-side HTML5 Canvas resizes the image (max 1200px, JPEG 0.72) and burns in `UTPADONINDEX VERIFIED | Factory Name | GPS Lat/Lng (±Accuracy) | Agent ID | Asia/Dhaka Timestamp`.
* **Anti-Fraud Guardrails:** Blocks submission if GPS accuracy > `150m`, and checks PostGIS (`ST_DWithin`) for duplicate factories within `50m`.

### Module 2: Admin Audit & Payout Dashboard (`/admin`)
* **Split-Screen Audit Queue:** Left pane shows watermarked photos + map pin; right pane shows Agent-entered fields alongside **Gemini Vision OCR extracted fields** (highlighting mismatches).
* **One-Click Actions:** `Approve & Publish` (triggers embedding + credits `agent_payouts`), `Flag as Broker`, or `Reject (Re-visit Required)`.
* **Random 10% Phone Audit Queue:** Flags 1 in 10 approved factories for a 30-second verification call before monthly bKash/bank payout release.

### Module 3: B2B Vendor Lead Portal (`/vendor` — Local BDT Market)
* **High-Intent Industrial Filters:** Filter by `Primary Sector`, `Industrial Cluster`, `Machinery Brand/Type`, `Raw Materials`, `Immediate Vendor Needs`, and `Power/Roof Profile`.
* **Contact Isolation & Spam Cap:** Vendors can **only** unlock `procurement_vendor` contacts. If `unlock_count_30d >= 8`, the contact enters a cooldown to prevent spam.

### Module 4: Global Buyer Sourcing Portal (`/buyer` — Global USD Market)
* **AI Tech-Pack / RFQ Matcher (`/buyer/rfq-match`):** Buyer uploads a PDF/image spec sheet or pastes an RFQ. Gemini 2.5 Flash extracts structured requirements, generates a 768-dim embedding, and runs a hybrid **SQL filter + `pgvector` cosine similarity search** to rank the top 10 direct factories.
* **On-Demand Live Inspection Upsell:** Buyers can pay **$199** to dispatch an UtpadonIndex ground agent within 48 hours for a live video walkthrough and capacity check.

### Module 5: AI Enrichment & WhatsApp 60-Day Freshness Engine
* **Post-Submission AI Pipeline:** Gemini 2.5 Flash runs OCR on visiting cards/certificates, scores `broker_risk_score`, and stores the `text-embedding-004` vector.
* **Automated 60-Day WhatsApp Refresh Loop:** Daily Vercel Cron selects opted-in factories due for refresh, sends a polite Bangla/Banglish Meta Utility Template from `UtpadonIndex Verified`, and parses text or `.ogg` voice-note replies natively with Gemini 2.5 Flash.

---

## 6. Recommended Dual-Currency Billing Architecture

Because local Bangladeshi B2B sales teams pay in **BDT** while international sourcing buyers pay in **USD**, use a **Unified Credit Ledger** backed by two specialized payment gateways:

| Customer Track | Gateway | Pricing Model | Why This Gateway |
| :--- | :--- | :--- | :--- |
| **Local B2B Vendors (BDT)** | **SSLCommerz** | **৳15,000/mo** (50 contact unlocks + CSV export) or **৳5,000** top-up packs (15 unlocks) | Native support for bKash, Nagad, Rocket, and local Visa/Mastercard with instant IPN webhooks. |
| **Global Buyers (USD)** | **Paddle** (or Lemon Squeezy) | **$99/mo** (30 direct factory unlocks + AI RFQ Matcher) + **$199** one-off live factory audit | Acts as Merchant of Record (handles global VAT/sales tax) and settles USD cleanly to Bangladeshi bank accounts / Payoneer. |

### Atomic Contact Unlock Flow (`/api/contacts/unlock`)
1. Client clicks **Unlock Direct Contact (1 Credit)**.
2. Next.js Route Handler calls a PostgreSQL RPC function `unlock_factory_contact(p_user_id, p_contact_id)` wrapped in a single transaction:
   * Verifies contact isn't already unlocked (if already unlocked, returns contact for 0 credits).
   * Checks `credit_wallets.balance >= 1` and `unlock_count_30d < 8` (for vendor track).
   * Deducts 1 credit, inserts into `contact_unlocks`, increments `unlock_count_30d`, and returns the decrypted `phone_e164` and `email`.

---

## 7. Vercel Hosting & Production Deployment Architecture

To run **UtpadonIndex** smoothly on **Vercel** without hitting serverless limits, follow these five mandatory engineering patterns:

### 7.1 Bypassing Vercel's 4.5 MB Payload Limit (Direct-to-Storage Uploads)
Vercel Serverless Functions enforce a strict **4.5 MB** request body limit. **Never** send Base64 photo strings through `/api/agent/submit`.
1. Agent PWA calls `POST /api/agent/upload-url` with `{ factoryCode: "UIX-000142", fileType: "gate" }`.
2. Next.js uses the Supabase Service Role key to return a short-lived **Signed Upload URL** (`createSignedUploadUrl`) targeting the `uix-evidence-raw` bucket.
3. The browser uploads the watermarked JPEG blobs **directly to Supabase Storage** via `PUT`.
4. Finally, the PWA sends a tiny `< 5 KB` JSON payload (metadata + storage paths) to `POST /api/agent/submit`.

### 7.2 Serverless Timeouts & Non-Blocking AI (`after()`)
Gemini Vision OCR + embedding generation takes 3–8 seconds.
* Set `export const maxDuration = 60;` in `/api/ai/enrich/route.ts`, `/api/ai/rfq-match/route.ts`, and `/api/webhooks/whatsapp/route.ts` (supported on Vercel Hobby up to 60s with Fluid Compute, and up to 300s on Pro).
* In `/api/agent/submit/route.ts` and `/api/webhooks/whatsapp/route.ts`, use Next.js 15's `after()` API so the HTTP response returns `200 OK` immediately (preventing Meta WhatsApp webhook timeouts) while Gemini finishes processing in the background.

### 7.3 Scheduled 60-Day WhatsApp Refresh via `vercel.json`
Add a `vercel.json` at the project root to trigger the daily refresh wave automatically:

```json
{
  "crons": [
    {
      "path": "/api/cron/whatsapp-refresh",
      "schedule": "0 4 * * *"
    }
  ]
}
```

*Note: `0 4 * * *` UTC runs at **10:00 AM Asia/Dhaka time**—ideal for factory managers. Protect the route by verifying `request.headers.get('authorization') === 'Bearer ' + process.env.CRON_SECRET`.*

### 7.4 Runtime Split (Edge vs. Node.js)
* **Edge Runtime:** `src/middleware.ts` only (fast JWT session check and role-based redirects for `/agent`, `/admin`, `/vendor`, `/buyer`).
* **Node.js Runtime (Default):** All `/api/*` routes (required for Gemini SDK, SSLCommerz crypto/hash validation, and Supabase Admin client).

### 7.5 Vercel Environment Variables Checklist
Configure these in **Vercel Project Settings → Environment Variables**:

```env
# App Branding
NEXT_PUBLIC_APP_NAME="UtpadonIndex"
NEXT_PUBLIC_APP_URL="https://utpadonindex.com"

# Supabase
NEXT_PUBLIC_SUPABASE_URL="https://xxxx.supabase.co"
NEXT_PUBLIC_SUPABASE_ANON_KEY="eyJ..."
SUPABASE_SERVICE_ROLE_KEY="eyJ..." # Server-only

# AI (Gemini)
GEMINI_API_KEY="AIza..."

# Meta WhatsApp Cloud API
WHATSAPP_ACCESS_TOKEN="EAAG..."
WHATSAPP_PHONE_NUMBER_ID="1234567890"
WHATSAPP_WEBHOOK_VERIFY_TOKEN="utpadonindex-wa-verify-2026"

# Billing (BDT & USD)
SSLCOMMERZ_STORE_ID="your_store_id"
SSLCOMMERZ_STORE_PASSWD="your_store_passwd"
SSLCOMMERZ_IS_LIVE="false"
PADDLE_API_KEY="pdl_..."
PADDLE_WEBHOOK_SECRET="pdl_ntfset_..."

# Security
CRON_SECRET="generate-a-32-char-random-string"
```

---

## 8. Phased 90-Day Build & Launch Roadmap

* **Weeks 1–2 (Foundation + Agent PWA):** Initialize `utpadonindex` Next.js repo on Vercel + Supabase schema/RLS. Deploy `/agent` PWA with direct-to-Supabase watermarked uploads (`UIX-` IDs) and `/admin/audits` review queue. Deploy 1–2 field agents into your first industrial cluster (e.g., Plastics/Packaging or Leather).
* **Weeks 3–4 (AI Enrichment + First 200 Factories):** Wire Gemini 2.5 Flash OCR + `pgvector` embeddings on approval. Reach 200+ audited, geo-verified factories.
* **Weeks 5–6 (Vendor Portal + BDT Revenue):** Launch `/vendor` search + SSLCommerz credit checkout. Sell to 10–15 Dhaka B2B industrial vendors to cover field payroll.
* **Weeks 7–10 (Buyer Portal + WhatsApp Freshness):** Launch `/buyer` English portal on `utpadonindex.com`, AI RFQ Matcher, Paddle USD billing, and the daily Vercel Cron 60-day WhatsApp refresh loop.
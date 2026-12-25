import Link from "next/link";
import {
  ShieldCheck,
  MapPin,
  Cpu,
  MessageCircle,
  ArrowRight,
  CheckCircle2,
  Building2,
  Globe2,
  Smartphone,
  ClipboardCheck,
  Lock,
} from "lucide-react";
import { BrandLogo } from "@/components/shared/CreditBadge";
import { VerificationBadge } from "@/components/shared/VerificationBadge";
import { getPublicStats, listFactories } from "@/lib/data/repository";
import { DemoRoleLauncher } from "@/components/shared/DemoRoleLauncher";
import { isDemoModeEnabled } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const demoMode = isDemoModeEnabled();
  const [stats, previewFactories] = await Promise.all([
    getPublicStats(),
    listFactories({ status: "approved" }, { userId: null, role: "public" }),
  ]);

  const topSix = previewFactories.slice(0, 6);

  return (
    <div className="min-h-screen flex flex-col bg-[#f6f8f7]">
      {/* Public Header */}
      <header className="sticky top-0 z-30 border-b border-[#dde5e1] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <BrandLogo href="/" subtitle="Bangladesh Manufacturing Graph" />
          <nav aria-label="Primary" className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-700">
            <Link href="#modules" className="hover:text-emerald-800 transition-colors">Platform Modules</Link>
            <Link href="#directory" className="hover:text-emerald-800 transition-colors">Verified Directory</Link>
            <Link href="/pricing" className="hover:text-emerald-800 transition-colors">Pricing (BDT & USD)</Link>
          </nav>
          <div className="flex items-center gap-2.5">
            <Link
              href="/login"
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="rounded-lg bg-emerald-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-800 shadow-xs"
            >
              Get Started
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="uix-hero-grid border-b border-[#dde5e1] bg-gradient-to-b from-white via-[#f3f9f6] to-[#f6f8f7]">
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20">
            <div className="max-w-3xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1 text-xs font-bold text-emerald-900 mb-5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                Zero Broker Pollution • GPS-Locked Ground Truth
              </div>
              <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-950 leading-[1.12]">
                Verified factory intelligence for Bangladesh&apos;s manufacturing ecosystem.
              </h1>
              <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-2xl">
                One physical factory visit creates a geo-locked <code className="font-mono text-sm font-semibold bg-emerald-100/70 text-emerald-900 px-1.5 py-0.5 rounded">UIX-00001</code> entity graph — powering <strong>local B2B vendors (BDT)</strong> and <strong>global sourcing buyers (USD)</strong> with Gemini AI enrichment and automated 60-day WhatsApp freshness loops.
              </p>

              <div className="mt-8">
                {demoMode ? (
                  <>
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                      Launch Interactive Demo Portal (ENABLE_DEMO_MODE=true)
                    </p>
                    <DemoRoleLauncher />
                  </>
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    <Link
                      href="/register"
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-800 shadow-sm"
                    >
                      Create Account
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                    <Link
                      href="/login"
                      className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-900 hover:bg-slate-50"
                    >
                      Sign In to Portal
                    </Link>
                    <Link
                      href="/pricing"
                      className="inline-flex items-center gap-1.5 px-3 py-3 text-sm font-semibold text-emerald-800 hover:underline"
                    >
                      View BDT & USD Pricing
                    </Link>
                  </div>
                )}
              </div>
            </div>

            {/* Stats Strip */}
            <div className="mt-12 grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[
                { label: "Verified Direct Factories", value: stats.verifiedFactories, sub: "Approved UIX- entities" },
                { label: "Industrial Clusters", value: stats.clustersCovered, sub: "Gazipur, Savar, EPZs & more" },
                { label: "Pending Admin Audit", value: stats.pendingAudit, sub: "Split-screen OCR queue" },
                { label: "Brokers Blocked", value: stats.brokersBlocked, sub: "Flagged by Gemini risk score" },
              ].map((stat) => (
                <div key={stat.label} className="rounded-2xl border border-[#dde5e1] bg-white p-4 shadow-xs">
                  <div className="text-2xl sm:text-3xl font-extrabold text-emerald-900 tabular-nums">
                    {stat.value}
                  </div>
                  <div className="mt-1 text-xs font-bold text-slate-800">{stat.label}</div>
                  <div className="text-[11px] text-slate-500">{stat.sub}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 5-Module Architecture */}
        <section id="modules" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <div className="max-w-2xl mb-10">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
              All-in-One 5-Module Platform
            </span>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-950">
              From factory gate watermark to global buyer RFQ match.
            </h2>
          </div>

          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {[
              {
                icon: Smartphone,
                tag: "Module 1 • /agent",
                title: "Field Agent Mobile PWA",
                desc: "Offline-first Dexie.js IndexedDB queue, forced live camera capture, HTML5 Canvas watermark stamp, GPS accuracy <=150m lock, and 50m duplicate blocking.",
              },
              {
                icon: ClipboardCheck,
                tag: "Module 2 • /admin",
                title: "Admin Audit & Payout Desk",
                desc: "Split-screen photo + GPS verification alongside Gemini Vision OCR field diffs, broker risk scoring, random 10% phone audit queue, and ৳250 payout batching.",
              },
              {
                icon: Building2,
                tag: "Module 3 • /vendor (BDT)",
                title: "B2B Vendor Lead Portal",
                desc: "Filter by machinery brand, raw materials, rooftop solar readiness, and sector. Isolated procurement contacts with an 8-unlock / 30-day anti-spam cap & SSLCommerz billing.",
              },
              {
                icon: Globe2,
                tag: "Module 4 • /buyer (USD)",
                title: "Global Buyer Sourcing Portal",
                desc: "Upload PDF tech-packs or paste RFQs. Hybrid SQL + pgvector semantic ranking surfaces top 10 direct exporters, plus on-demand $199 live video factory inspections.",
              },
              {
                icon: Cpu,
                tag: "Module 5 • Gemini 2.5 Flash",
                title: "AI OCR & Broker Risk Engine",
                desc: "Non-blocking Next.js after() enrichment parses visiting cards & certificates, flags buying-house keywords/office addresses, and stores 768-dim embeddings.",
              },
              {
                icon: MessageCircle,
                tag: "Freshness Loop • Vercel Cron",
                title: "60-Day WhatsApp Engine",
                desc: "Daily 10:00 AM BST cron dispatches Bangla/Banglish Meta Utility templates to opted-in factories and parses inbound text or .ogg voice notes automatically.",
              },
            ].map((mod) => (
              <div
                key={mod.title}
                className="rounded-2xl border border-[#dde5e1] bg-white p-6 shadow-xs hover:border-emerald-300 transition-colors"
              >
                <div className="flex items-center justify-between mb-4">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <mod.icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-slate-500">
                    {mod.tag}
                  </span>
                </div>
                <h3 className="text-lg font-bold text-slate-900">{mod.title}</h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{mod.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Public SEO Directory Preview */}
        <section id="directory" className="border-t border-[#dde5e1] bg-white">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
            <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  Public SEO Directory Preview
                </span>
                <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-950">
                  Recently verified Bangladesh factories
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Contacts are masked for anti-spam isolation. Sign in as a Vendor (BDT) or Buyer (USD) to unlock direct lines.
                </p>
              </div>
              <Link
                href="/pricing"
                className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-700 hover:text-emerald-900"
              >
                View BDT & USD Pricing
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            {topSix.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#cfd9d4] bg-[#f8fbfa] px-6 py-12 text-center">
                <h3 className="text-base font-bold text-slate-900">
                  No verified factories published yet
                </h3>
                <p className="mt-1.5 text-sm text-slate-600 max-w-md mx-auto">
                  Connect your Supabase database, submit a factory visit from the Field Agent PWA, and approve it in Admin Audit to publish live <code className="font-mono text-xs">UIX-</code> entities here.
                </p>
                <div className="mt-5 flex justify-center gap-3">
                  <Link
                    href="/login"
                    className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
                  >
                    Sign in to get started
                  </Link>
                </div>
              </div>
            ) : (
              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {topSix.map((factory) => (
                  <article
                    key={factory.id}
                    className="flex flex-col rounded-2xl border border-[#dde5e1] bg-[#fcfefd] p-5 hover:border-emerald-300 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                        {factory.factory_code}
                      </span>
                      <VerificationBadge status={factory.status} />
                    </div>
                    <h3 className="mt-3 text-base font-bold text-slate-900">
                      {factory.registered_name}
                    </h3>
                    <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                      <MapPin className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                      <span>{factory.industrial_cluster}</span>
                    </div>
                    <p className="mt-2.5 text-xs text-slate-600 line-clamp-2 leading-relaxed">
                      {factory.core_products}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                        {factory.primary_sector}
                      </span>
                      {factory.certifications.slice(0, 2).map((cert) => (
                        <span
                          key={cert}
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800"
                        >
                          <CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />
                          {cert}
                        </span>
                      ))}
                    </div>
                    <div className="mt-auto pt-4 flex items-center justify-between border-t border-[#edf2ef] text-xs">
                      <span className="inline-flex items-center gap-1 font-mono text-slate-500">
                        <Lock className="h-3 w-3" aria-hidden="true" />
                        {factory.contacts[0]?.phone_display || "+880 1••• ••••••"}
                      </span>
                      <Link
                        href="/login"
                        className="font-semibold text-emerald-700 hover:underline"
                      >
                        Unlock contact →
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>

      <footer className="border-t border-[#dde5e1] bg-slate-950 text-slate-300">
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-4 px-4 py-8 text-xs sm:px-6">
          <div>
            <strong className="text-white">UtpadonIndex</strong> • utpadonindex.com • Dhaka, Bangladesh
          </div>
          <div className="flex flex-wrap gap-5">
            <Link href="/pricing" className="hover:text-white">Pricing</Link>
            <Link href="/agent/intake" className="hover:text-white">Field Agent PWA</Link>
            <Link href="/admin/audits" className="hover:text-white">Admin Audit</Link>
            <Link href="/vendor/search" className="hover:text-white">Vendor Portal</Link>
            <Link href="/buyer/rfq-match" className="hover:text-white">AI RFQ Matcher</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

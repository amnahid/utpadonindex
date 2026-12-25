import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { DemoBanner } from "@/components/shared/DemoBanner";
import { PortalNavbar } from "@/components/shared/Navbar";

export const dynamic = "force-dynamic";

export default async function VendorLayout({ children }: { children: React.ReactNode }) {
  const session = await getCurrentSession();
  if (!session) redirect("/login?next=/vendor/search");

  return (
    <div className="min-h-screen bg-[#f6f8f7]">
      <DemoBanner currentRole={session.user.role} isDemoMode={session.isDemoMode} />
      <PortalNavbar
        subtitle="B2B Vendor Portal (BDT)"
        homeHref="/vendor/search"
        user={session.user}
        creditBalance={session.wallet?.balance ?? 0}
        billingHref="/vendor/billing"
        links={[
          { href: "/vendor/search", label: "Buying Signal Search" },
          { href: "/vendor/unlocks", label: "Unlocked Leads & CSV" },
          { href: "/vendor/billing", label: "BDT Credits & SSLCommerz" },
        ]}
      />
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}

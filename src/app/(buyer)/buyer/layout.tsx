import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { DemoBanner } from "@/components/shared/DemoBanner";
import { PortalNavbar } from "@/components/shared/Navbar";

export const dynamic = "force-dynamic";

export default async function BuyerLayout({ children }: { children: React.ReactNode }) {
  const session = await getCurrentSession();
  if (!session) redirect("/login?next=/buyer/discover");

  return (
    <div className="min-h-screen bg-[#f6f8f7]">
      <DemoBanner currentRole={session.user.role} isDemoMode={session.isDemoMode} />
      <PortalNavbar
        subtitle="Global Buyer Portal (USD)"
        homeHref="/buyer/discover"
        user={session.user}
        creditBalance={session.wallet?.balance ?? 0}
        billingHref="/buyer/billing"
        links={[
          { href: "/buyer/discover", label: "Discover Exporters" },
          { href: "/buyer/rfq-match", label: "AI RFQ Matcher" },
          { href: "/buyer/inspections", label: "$199 Live Inspections" },
          { href: "/buyer/billing", label: "USD Billing" },
        ]}
      />
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}

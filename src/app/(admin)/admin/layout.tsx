import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { DemoBanner } from "@/components/shared/DemoBanner";
import { PortalNavbar } from "@/components/shared/Navbar";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getCurrentSession();
  if (!session) redirect("/login?next=/admin/audits");

  return (
    <div className="min-h-screen bg-[#f6f8f7]">
      <DemoBanner currentRole={session.user.role} isDemoMode={session.isDemoMode} />
      <PortalNavbar
        subtitle="Admin Audit Desk"
        homeHref="/admin/audits"
        user={session.user}
        links={[
          { href: "/admin/audits", label: "Split-Screen Audits" },
          { href: "/admin/factories", label: "Master UIX Entities" },
          { href: "/admin/payouts", label: "Payouts & 10% Phone Audit" },
        ]}
      />
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}

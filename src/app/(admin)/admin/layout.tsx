import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { getAdminNavCounts } from "@/lib/data/repository";
import { DemoBanner } from "@/components/shared/DemoBanner";
import { AdminShellClient } from "@/components/admin/AdminShellClient";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getCurrentSession();
  if (!session) redirect("/login?next=/admin");
  if (!session.authz.canAccessAdmin) redirect("/login?error=unauthorized&next=/admin");

  const navCounts = await getAdminNavCounts();

  return (
    <div className="min-h-screen bg-[#f6f8f7]">
      <DemoBanner currentRole={session.user.role} isDemoMode={session.isDemoMode} />
      <AdminShellClient user={session.user} authz={session.authz} navCounts={navCounts}>
        {children}
      </AdminShellClient>
    </div>
  );
}

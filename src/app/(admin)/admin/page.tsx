import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { getAdminOverviewStats } from "@/lib/data/repository";
import { OverviewClient } from "@/components/admin/OverviewClient";

export default async function AdminOverviewPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login?next=/admin");

  const stats = await getAdminOverviewStats();

  return (
    <OverviewClient
      stats={stats}
      userName={session.user.full_name}
      authz={session.authz}
    />
  );
}

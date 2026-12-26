import { getCurrentSession } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { listPayouts } from "@/lib/data/repository";
import { PayoutsClient } from "@/components/admin/PayoutsClient";
import { PermissionDeniedCard } from "@/components/admin/PermissionDeniedCard";

export default async function AdminPayoutsPage() {
  const session = await getCurrentSession();
  if (!session || !hasPermission(session.authz, "payouts.view")) {
    return <PermissionDeniedCard requiredPermission="payouts.view" />;
  }

  const payouts = await listPayouts();
  return <PayoutsClient initialPayouts={payouts} authz={session.authz} />;
}

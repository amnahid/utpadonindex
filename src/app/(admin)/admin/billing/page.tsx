import { getCurrentSession } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { getAdminBillingOverview } from "@/lib/data/repository";
import { BillingAdminClient } from "@/components/admin/BillingAdminClient";
import { PermissionDeniedCard } from "@/components/admin/PermissionDeniedCard";

export default async function AdminBillingPage() {
  const session = await getCurrentSession();
  if (!session || !hasPermission(session.authz, "billing.view")) {
    return <PermissionDeniedCard requiredPermission="billing.view" />;
  }

  const billing = await getAdminBillingOverview();
  return <BillingAdminClient initialBilling={billing} authz={session.authz} />;
}

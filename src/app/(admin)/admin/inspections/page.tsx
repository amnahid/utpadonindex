import { getCurrentSession } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { listActiveAgents, listInspections } from "@/lib/data/repository";
import { InspectionsAdminClient } from "@/components/admin/InspectionsAdminClient";
import { PermissionDeniedCard } from "@/components/admin/PermissionDeniedCard";

export default async function AdminInspectionsPage() {
  const session = await getCurrentSession();
  if (!session || !hasPermission(session.authz, "inspections.view")) {
    return <PermissionDeniedCard requiredPermission="inspections.view" />;
  }

  const [inspections, activeAgents] = await Promise.all([
    listInspections(),
    listActiveAgents(),
  ]);

  return (
    <InspectionsAdminClient
      initialInspections={inspections}
      activeAgents={activeAgents}
      authz={session.authz}
    />
  );
}

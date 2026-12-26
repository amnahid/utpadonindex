import { listFactories } from "@/lib/data/repository";
import { getCurrentSession } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { AuditQueueClient } from "@/components/admin/AuditQueueClient";
import { PermissionDeniedCard } from "@/components/admin/PermissionDeniedCard";

export default async function AdminAuditsPage() {
  const session = await getCurrentSession();
  if (!session || !hasPermission(session.authz, "audits.view")) {
    return <PermissionDeniedCard requiredPermission="audits.view" />;
  }

  const allFactories = await listFactories(
    { status: "all", includeEvidence: true },
    { userId: session.user.id, role: "admin" }
  );

  return <AuditQueueClient initialFactories={allFactories} authz={session.authz} />;
}

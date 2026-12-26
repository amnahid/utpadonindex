import { getGroupedTaxonomies, listFactories, listWhatsAppLogs } from "@/lib/data/repository";
import { getCurrentSession } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { FactoriesClient } from "@/components/admin/FactoriesClient";
import { PermissionDeniedCard } from "@/components/admin/PermissionDeniedCard";

export default async function AdminFactoriesPage() {
  const session = await getCurrentSession();
  if (!session || !hasPermission(session.authz, "factories.view")) {
    return <PermissionDeniedCard requiredPermission="factories.view" />;
  }

  const [factories, logs, taxonomies] = await Promise.all([
    listFactories({ status: "all" }, { userId: session.user.id, role: "admin" }),
    listWhatsAppLogs(),
    getGroupedTaxonomies({ viewerRole: "admin" }),
  ]);

  return (
    <FactoriesClient
      factories={factories}
      initialLogs={logs}
      taxonomies={taxonomies}
      authz={session.authz}
    />
  );
}

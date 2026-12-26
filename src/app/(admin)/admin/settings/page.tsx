import { getCurrentSession } from "@/lib/auth";
import { hasAnyPermission } from "@/lib/rbac";
import {
  getIntegrationReadiness,
  getPlatformSettings,
  listAdminAuditLogs,
} from "@/lib/data/repository";
import { SettingsAdminClient } from "@/components/admin/SettingsAdminClient";
import { PermissionDeniedCard } from "@/components/admin/PermissionDeniedCard";

export default async function AdminSettingsPage() {
  const session = await getCurrentSession();
  if (!session || !hasAnyPermission(session.authz, ["settings.manage", "audit_logs.view"])) {
    return <PermissionDeniedCard requiredPermission="settings.manage" />;
  }

  const [settings, logs] = await Promise.all([
    getPlatformSettings(),
    listAdminAuditLogs({ limit: 100 }),
  ]);
  const readiness = getIntegrationReadiness();

  return (
    <SettingsAdminClient
      initialSettings={settings}
      readiness={readiness}
      initialLogs={logs}
      authz={session.authz}
    />
  );
}

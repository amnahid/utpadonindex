import { getCurrentSession } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { listTaxonomyOptions } from "@/lib/data/repository";
import { TaxonomiesClient } from "@/components/admin/TaxonomiesClient";
import { PermissionDeniedCard } from "@/components/admin/PermissionDeniedCard";

export default async function AdminTaxonomiesPage() {
  const session = await getCurrentSession();
  if (!session || !hasPermission(session.authz, "taxonomies.manage")) {
    return <PermissionDeniedCard requiredPermission="taxonomies.manage" />;
  }

  const options = await listTaxonomyOptions({ viewerRole: "admin" });
  return <TaxonomiesClient initialOptions={options} />;
}

import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { listRbacRolesWithMembers } from "@/lib/data/repository";
import { RolesClient } from "@/components/admin/RolesClient";

export default async function AdminRolesPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login?next=/admin/roles");

  const data = await listRbacRolesWithMembers();

  return (
    <RolesClient
      initialRoles={data.roles}
      initialUsers={data.users}
      authz={session.authz}
      currentUserId={session.user.id}
      migrationPending={Boolean(data.migrationPending)}
    />
  );
}

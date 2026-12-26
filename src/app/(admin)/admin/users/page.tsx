import { getCurrentSession } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { listAdminUsers, listRbacRolesWithMembers } from "@/lib/data/repository";
import { UsersClient } from "@/components/admin/UsersClient";
import { PermissionDeniedCard } from "@/components/admin/PermissionDeniedCard";

export default async function AdminUsersPage() {
  const session = await getCurrentSession();
  if (!session || !hasPermission(session.authz, "users.view")) {
    return <PermissionDeniedCard requiredPermission="users.view" />;
  }

  const [users, rbacData] = await Promise.all([
    listAdminUsers(),
    listRbacRolesWithMembers(),
  ]);

  const roles = rbacData.roles.map(({ members: _members, ...r }) => {
    void _members;
    return r;
  });

  return (
    <UsersClient
      initialUsers={users}
      roles={roles}
      authz={session.authz}
      currentUserId={session.user.id}
    />
  );
}

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { SUPER_ADMIN_SLUG } from "@/lib/rbac";
import {
  listRbacRolesWithMembers,
  recordAdminAuditLog,
  reorderRbacRoles,
} from "@/lib/data/repository";

const ReorderSchema = z.object({
  orderedRoleIds: z.array(z.string().min(1)).min(1),
});

export async function PUT(request: NextRequest) {
  const auth = await requirePermission("roles.manage");
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }

  const body = await request.json().catch(() => null);
  const parsed = ReorderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, message: "Invalid role ordering payload." }, { status: 400 });
  }

  if (!auth.session.authz.isSuperAdmin) {
    const { roles } = await listRbacRolesWithMembers();
    const roleMap = new Map(roles.map((r) => [r.id, r]));
    // Non-super-admins cannot reorder roles ranked equal to or higher than their highest role
    const lockedIds = roles
      .filter((r) => r.slug !== SUPER_ADMIN_SLUG && r.position >= auth.session.authz.highestRolePosition)
      .map((r) => r.id);
    const currentLockedOrder = roles
      .filter((r) => lockedIds.includes(r.id))
      .sort((a, b) => b.position - a.position)
      .map((r) => r.id);
    const incomingLockedOrder = parsed.data.orderedRoleIds.filter((id) => lockedIds.includes(id));

    if (
      currentLockedOrder.length !== incomingLockedOrder.length ||
      currentLockedOrder.some((id, idx) => incomingLockedOrder[idx] !== id)
    ) {
      return NextResponse.json(
        { ok: false, message: "You cannot reorder roles ranked equal to or above your highest role." },
        { status: 403 }
      );
    }

    // Also ensure no lower-ranked role was promoted above a locked role
    const lastLockedIndex = parsed.data.orderedRoleIds.reduce(
      (maxIdx, id, idx) => (lockedIds.includes(id) ? idx : maxIdx),
      -1
    );
    for (let i = 0; i < lastLockedIndex; i++) {
      const r = roleMap.get(parsed.data.orderedRoleIds[i]);
      if (r && r.slug !== SUPER_ADMIN_SLUG && r.position < auth.session.authz.highestRolePosition) {
        return NextResponse.json(
          { ok: false, message: "Cannot move a lower role above a role ranked equal to or higher than yours." },
          { status: 403 }
        );
      }
    }
  }

  const result = await reorderRbacRoles(parsed.data.orderedRoleIds);
  if (!result.ok) {
    return NextResponse.json({ ok: false, message: result.message }, { status: result.status });
  }

  await recordAdminAuditLog({
    actorId: auth.session.user.id,
    actorName: auth.session.user.full_name,
    action: "role.reordered",
    targetType: "role",
    targetLabel: `${result.roles.length} roles reordered`,
    metadata: { ordered_slugs: result.roles.map((r) => r.slug) },
  });

  return NextResponse.json({ ok: true, roles: result.roles });
}

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { canAssignRoleToMember } from "@/lib/rbac";
import {
  listAdminUsers,
  listRbacRolesWithMembers,
  recordAdminAuditLog,
  updateAdminManagedUser,
} from "@/lib/data/repository";

const PatchUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  companyName: z.string().trim().max(160).nullable().optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  role: z.enum(["admin", "agent", "vendor", "buyer"]).optional(),
  agentCode: z.string().trim().max(32).nullable().optional(),
  isActive: z.boolean().optional(),
  rbacRoleIds: z.array(z.string().min(1)).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission("users.manage");
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = PatchUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: parsed.error.issues[0]?.message || "Invalid user update." },
      { status: 400 }
    );
  }

  const [allUsers, rbacData] = await Promise.all([listAdminUsers(), listRbacRolesWithMembers()]);
  const targetUser = allUsers.find((u) => u.id === id);
  if (!targetUser) {
    return NextResponse.json({ ok: false, message: "User not found." }, { status: 404 });
  }

  // Self-suspension guard
  if (auth.session.user.id === id && parsed.data.isActive === false) {
    return NextResponse.json(
      { ok: false, message: "You cannot suspend your own account." },
      { status: 409 }
    );
  }

  // Hierarchy guard for non-Super-Admins
  if (!auth.session.authz.isSuperAdmin) {
    if (targetUser.highest_role_position >= auth.session.authz.highestRolePosition) {
      return NextResponse.json(
        { ok: false, message: "You cannot modify a member ranked equal to or higher than you." },
        { status: 403 }
      );
    }
    if (parsed.data.role === "admin") {
      return NextResponse.json(
        { ok: false, message: "Only a Super Admin can promote a member to base admin." },
        { status: 403 }
      );
    }
  }

  const roleMap = new Map(rbacData.roles.map((r) => [r.id, r]));
  const adminRoleIds = new Set(
    rbacData.roles.filter((r) => r.permissions.includes("administrator")).map((r) => r.id)
  );

  // Validate RBAC role changes
  if (parsed.data.rbacRoleIds !== undefined) {
    const nextIds = Array.from(new Set(parsed.data.rbacRoleIds));
    const currentIds = new Set(targetUser.rbac_roles.map((r) => r.id));

    for (const rid of nextIds) {
      if (!roleMap.has(rid)) {
        return NextResponse.json({ ok: false, message: `Unknown role ID: ${rid}` }, { status: 400 });
      }
    }

    const added = nextIds.filter((rid) => !currentIds.has(rid));
    const removed = Array.from(currentIds).filter((rid) => !nextIds.includes(rid));

    for (const rid of [...added, ...removed]) {
      const r = roleMap.get(rid)!;
      const check = canAssignRoleToMember(auth.session.authz, r, targetUser.highest_role_position);
      if (!check.ok) {
        return NextResponse.json(
          { ok: false, message: check.reason || "Insufficient hierarchy rank for role change." },
          { status: 403 }
        );
      }
    }

    // Self-demotion guard on administrator role
    if (
      auth.session.user.id === id &&
      removed.some((rid) => adminRoleIds.has(rid)) &&
      !nextIds.some((rid) => adminRoleIds.has(rid))
    ) {
      return NextResponse.json(
        { ok: false, message: "You cannot remove the Super Admin role from your own account." },
        { status: 409 }
      );
    }

    // Last-active-Super-Admin protection on role change
    const remainingAdmins = allUsers.filter((u) => {
      const effectiveActive = u.id === id ? (parsed.data.isActive ?? u.is_active) : u.is_active;
      if (!effectiveActive) return false;
      const effectiveRoleIds =
        u.id === id ? nextIds : u.rbac_roles.map((r) => r.id);
      return effectiveRoleIds.some((rid) => adminRoleIds.has(rid));
    });
    if (adminRoleIds.size > 0 && remainingAdmins.length === 0) {
      return NextResponse.json(
        { ok: false, message: "Cannot leave zero active Super Admins." },
        { status: 409 }
      );
    }
  } else if (parsed.data.isActive === false) {
    // Last-active-Super-Admin protection on suspension
    const targetIsAdmin = targetUser.rbac_roles.some((r) => adminRoleIds.has(r.id));
    if (targetIsAdmin) {
      const otherActiveAdmins = allUsers.filter(
        (u) => u.id !== id && u.is_active && u.rbac_roles.some((r) => adminRoleIds.has(r.id))
      );
      if (otherActiveAdmins.length === 0) {
        return NextResponse.json(
          { ok: false, message: "Cannot suspend the last active Super Admin." },
          { status: 409 }
        );
      }
    }
  }

  const result = await updateAdminManagedUser({
    id,
    fullName: parsed.data.fullName,
    companyName: parsed.data.companyName,
    phone: parsed.data.phone,
    role: parsed.data.role,
    agentCode: parsed.data.agentCode,
    isActive: parsed.data.isActive,
    rbacRoleIds: parsed.data.rbacRoleIds,
    actorId: auth.session.user.id,
  });

  if (!result.ok) {
    return NextResponse.json({ ok: false, message: result.message }, { status: result.status });
  }

  const action =
    parsed.data.isActive === false && targetUser.is_active
      ? "user.suspended"
      : parsed.data.isActive === true && !targetUser.is_active
      ? "user.reactivated"
      : "user.updated";

  await recordAdminAuditLog({
    actorId: auth.session.user.id,
    actorName: auth.session.user.full_name,
    action,
    targetType: "user",
    targetId: result.user.id,
    targetLabel: `${result.user.full_name} (${result.user.role})`,
    metadata: {
      is_active: result.user.is_active,
      rbac_role_ids: parsed.data.rbacRoleIds,
    },
  });

  return NextResponse.json({ ok: true, user: result.user });
}

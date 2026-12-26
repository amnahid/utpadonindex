import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth";
import { canAssignRoleToMember, hasAnyPermission } from "@/lib/rbac";
import {
  assignUserRbacRole,
  listRbacRolesWithMembers,
  recordAdminAuditLog,
  removeUserRbacRole,
} from "@/lib/data/repository";

const MemberSchema = z.object({
  userId: z.string().min(2),
});

async function authorizeMemberChange(roleId: string, userId: string, mode: "assign" | "remove") {
  const session = await getCurrentSession();
  if (!session) {
    return { ok: false as const, status: 401, message: "Authentication required." };
  }
  if (!hasAnyPermission(session.authz, ["roles.manage", "users.manage"])) {
    return { ok: false as const, status: 403, message: "Missing roles.manage or users.manage permission." };
  }

  const { roles, users } = await listRbacRolesWithMembers();
  const targetRole = roles.find((r) => r.id === roleId);
  if (!targetRole) {
    return { ok: false as const, status: 404, message: "Role not found." };
  }
  const targetUser = users.find((u) => u.id === userId);
  if (!targetUser) {
    return { ok: false as const, status: 404, message: "User not found." };
  }

  // Self-demotion guard on administrator role
  if (
    mode === "remove" &&
    session.user.id === targetUser.id &&
    targetRole.permissions.includes("administrator")
  ) {
    return {
      ok: false as const,
      status: 409,
      message: "You cannot remove the Super Admin role from your own account.",
    };
  }

  const hierarchyCheck = canAssignRoleToMember(
    session.authz,
    targetRole,
    targetUser.highest_role_position
  );
  if (!hierarchyCheck.ok) {
    return {
      ok: false as const,
      status: 403,
      message: hierarchyCheck.reason || "Insufficient role hierarchy rank.",
    };
  }

  return { ok: true as const, session, targetRole, targetUser };
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = MemberSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, message: "Invalid userId." }, { status: 400 });
  }

  const check = await authorizeMemberChange(id, parsed.data.userId, "assign");
  if (!check.ok) {
    return NextResponse.json({ ok: false, message: check.message }, { status: check.status });
  }

  const res = await assignUserRbacRole({
    userId: parsed.data.userId,
    roleId: id,
    assignedBy: check.session.user.id,
  });
  if (!res.ok) {
    return NextResponse.json({ ok: false, message: res.message }, { status: res.status });
  }

  await recordAdminAuditLog({
    actorId: check.session.user.id,
    actorName: check.session.user.full_name,
    action: "role.member_assigned",
    targetType: "user",
    targetId: check.targetUser.id,
    targetLabel: `${check.targetUser.full_name} → ${check.targetRole.name}`,
    metadata: { role_id: check.targetRole.id, role_slug: check.targetRole.slug },
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = MemberSchema.safeParse(body);
  const queryUserId = request.nextUrl.searchParams.get("userId");
  const userId = parsed.success ? parsed.data.userId : queryUserId;

  if (!userId) {
    return NextResponse.json({ ok: false, message: "userId is required." }, { status: 400 });
  }

  const check = await authorizeMemberChange(id, userId, "remove");
  if (!check.ok) {
    return NextResponse.json({ ok: false, message: check.message }, { status: check.status });
  }

  const res = await removeUserRbacRole({ userId, roleId: id });
  if (!res.ok) {
    return NextResponse.json({ ok: false, message: res.message }, { status: res.status });
  }

  await recordAdminAuditLog({
    actorId: check.session.user.id,
    actorName: check.session.user.full_name,
    action: "role.member_removed",
    targetType: "user",
    targetId: check.targetUser.id,
    targetLabel: `${check.targetUser.full_name} removed from ${check.targetRole.name}`,
    metadata: { role_id: check.targetRole.id, role_slug: check.targetRole.slug },
  });

  return NextResponse.json({ ok: true });
}

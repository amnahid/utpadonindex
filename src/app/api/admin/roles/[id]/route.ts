import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import {
  ALL_PERMISSIONS,
  SUPER_ADMIN_SLUG,
  canGrantPermissions,
  canManageRole,
} from "@/lib/rbac";
import {
  deleteRbacRole,
  getRbacRoleById,
  recordAdminAuditLog,
  updateRbacRole,
} from "@/lib/data/repository";
import type { PermissionKey } from "@/types/domain";

const PermissionEnum = z.enum(ALL_PERMISSIONS as [PermissionKey, ...PermissionKey[]]);

const PatchRoleSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  description: z.string().trim().max(240).optional().or(z.literal("")),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  position: z.number().int().min(10).max(999).optional(),
  permissions: z.array(PermissionEnum).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission("roles.manage");
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }

  const { id } = await context.params;
  const existing = await getRbacRoleById(id);
  if (!existing) {
    return NextResponse.json({ ok: false, message: "Role not found." }, { status: 404 });
  }

  if (existing.slug === SUPER_ADMIN_SLUG) {
    return NextResponse.json(
      { ok: false, message: "The system Super Admin role is locked and cannot be modified." },
      { status: 403 }
    );
  }

  if (!canManageRole(auth.session.authz, existing)) {
    return NextResponse.json(
      { ok: false, message: "You can only edit roles ranked strictly below your highest role." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = PatchRoleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: parsed.error.issues[0]?.message || "Invalid role update." },
      { status: 400 }
    );
  }

  if (
    parsed.data.position !== undefined &&
    !auth.session.authz.isSuperAdmin &&
    parsed.data.position >= auth.session.authz.highestRolePosition
  ) {
    return NextResponse.json(
      { ok: false, message: "Role position must stay strictly below your highest role." },
      { status: 403 }
    );
  }

  if (parsed.data.permissions !== undefined) {
    const permCheck = canGrantPermissions(auth.session.authz, parsed.data.permissions);
    if (!permCheck.ok) {
      return NextResponse.json(
        {
          ok: false,
          message: `Cannot grant permissions you do not hold: ${permCheck.denied.join(", ")}`,
        },
        { status: 403 }
      );
    }
  }

  const result = await updateRbacRole({
    id,
    name: parsed.data.name,
    description: parsed.data.description,
    color: parsed.data.color,
    position: parsed.data.position,
    permissions: parsed.data.permissions,
  });

  if (!result.ok) {
    return NextResponse.json({ ok: false, message: result.message }, { status: result.status });
  }

  await recordAdminAuditLog({
    actorId: auth.session.user.id,
    actorName: auth.session.user.full_name,
    action: "role.updated",
    targetType: "role",
    targetId: result.role.id,
    targetLabel: result.role.name,
    metadata: {
      permissions_count: result.role.permissions.length,
      color: result.role.color,
      position: result.role.position,
    },
  });

  return NextResponse.json({ ok: true, role: result.role });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission("roles.manage");
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }

  const { id } = await context.params;
  const existing = await getRbacRoleById(id);
  if (!existing) {
    return NextResponse.json({ ok: false, message: "Role not found." }, { status: 404 });
  }

  if (existing.is_system || existing.slug === SUPER_ADMIN_SLUG) {
    return NextResponse.json(
      { ok: false, message: "System roles cannot be deleted." },
      { status: 400 }
    );
  }

  if (!canManageRole(auth.session.authz, existing)) {
    return NextResponse.json(
      { ok: false, message: "You can only delete roles ranked strictly below your highest role." },
      { status: 403 }
    );
  }

  const result = await deleteRbacRole(id);
  if (!result.ok) {
    return NextResponse.json({ ok: false, message: result.message }, { status: result.status });
  }

  await recordAdminAuditLog({
    actorId: auth.session.user.id,
    actorName: auth.session.user.full_name,
    action: "role.deleted",
    targetType: "role",
    targetId: id,
    targetLabel: result.deletedName,
  });

  return NextResponse.json({ ok: true });
}

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { ALL_PERMISSIONS, canGrantPermissions } from "@/lib/rbac";
import {
  createRbacRole,
  listRbacRolesWithMembers,
  recordAdminAuditLog,
} from "@/lib/data/repository";
import type { PermissionKey } from "@/types/domain";

const PermissionEnum = z.enum(ALL_PERMISSIONS as [PermissionKey, ...PermissionKey[]]);

const CreateRoleSchema = z.object({
  name: z.string().trim().min(2, "Role name must be at least 2 characters.").max(60),
  description: z.string().trim().max(240).optional().or(z.literal("")),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color must be a 6-digit hex code.").default("#475569"),
  position: z.number().int().min(10).max(999).default(300),
  permissions: z.array(PermissionEnum).default(["admin.access"]),
});

export async function GET() {
  const auth = await requirePermission("admin.access");
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }

  const data = await listRbacRolesWithMembers();
  return NextResponse.json({ ok: true, ...data });
}

export async function POST(request: NextRequest) {
  const auth = await requirePermission("roles.manage");
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }

  const body = await request.json().catch(() => null);
  const parsed = CreateRoleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: parsed.error.issues[0]?.message || "Invalid role payload." },
      { status: 400 }
    );
  }

  // Enforce hierarchy rank
  if (!auth.session.authz.isSuperAdmin && parsed.data.position >= auth.session.authz.highestRolePosition) {
    return NextResponse.json(
      {
        ok: false,
        message: "New role position must be ranked strictly below your highest role.",
      },
      { status: 403 }
    );
  }

  // Enforce permission delegation rule (cannot grant perms you do not hold)
  const permCheck = canGrantPermissions(auth.session.authz, parsed.data.permissions);
  if (!permCheck.ok) {
    return NextResponse.json(
      {
        ok: false,
        message: `You cannot grant permissions you do not hold: ${permCheck.denied.join(", ")}`,
      },
      { status: 403 }
    );
  }

  const result = await createRbacRole({
    name: parsed.data.name,
    description: parsed.data.description || null,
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
    action: "role.created",
    targetType: "role",
    targetId: result.role.id,
    targetLabel: result.role.name,
    metadata: { color: result.role.color, position: result.role.position, permissions: result.role.permissions },
  });

  return NextResponse.json({ ok: true, role: result.role }, { status: 201 });
}

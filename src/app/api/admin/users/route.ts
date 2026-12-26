import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { canAssignRoleToMember } from "@/lib/rbac";
import {
  createAdminManagedUser,
  listAdminUsers,
  listRbacRolesWithMembers,
  recordAdminAuditLog,
} from "@/lib/data/repository";
import type { UserRole } from "@/types/domain";

const CreateUserSchema = z.object({
  fullName: z.string().trim().min(2, "Full name must be at least 2 characters.").max(120),
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters.").optional().or(z.literal("")),
  companyName: z.string().trim().max(160).optional().or(z.literal("")),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  role: z.enum(["admin", "agent", "vendor", "buyer"]),
  rbacRoleIds: z.array(z.string().min(1)).optional().default([]),
});

export async function GET(request: NextRequest) {
  const auth = await requirePermission("users.view");
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }

  const sp = request.nextUrl.searchParams;
  const rawRole = sp.get("role");
  const role: UserRole | "all" =
    rawRole === "admin" || rawRole === "agent" || rawRole === "vendor" || rawRole === "buyer"
      ? rawRole
      : "all";
  const rawStatus = sp.get("status");
  const status: "all" | "active" | "suspended" =
    rawStatus === "active" || rawStatus === "suspended" ? rawStatus : "all";

  const [users, rbacData] = await Promise.all([
    listAdminUsers({ q: sp.get("q") || undefined, role, status }),
    listRbacRolesWithMembers(),
  ]);

  const roles = rbacData.roles.map(({ members: _members, ...r }) => {
    void _members;
    return r;
  });

  return NextResponse.json({ ok: true, users, roles });
}

export async function POST(request: NextRequest) {
  const auth = await requirePermission("users.manage");
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }

  const body = await request.json().catch(() => null);
  const parsed = CreateUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: parsed.error.issues[0]?.message || "Invalid user payload." },
      { status: 400 }
    );
  }

  // Non-Super-Admin cannot create base admin accounts
  if (parsed.data.role === "admin" && !auth.session.authz.isSuperAdmin) {
    return NextResponse.json(
      { ok: false, message: "Only a Super Admin can create base admin accounts." },
      { status: 403 }
    );
  }

  // Validate requested Discord-style RBAC role assignments
  const uniqueRoleIds = Array.from(new Set(parsed.data.rbacRoleIds));
  if (uniqueRoleIds.length > 0) {
    const { roles } = await listRbacRolesWithMembers();
    const roleMap = new Map(roles.map((r) => [r.id, r]));
    for (const rid of uniqueRoleIds) {
      const targetRole = roleMap.get(rid);
      if (!targetRole) {
        return NextResponse.json({ ok: false, message: `Unknown role ID: ${rid}` }, { status: 400 });
      }
      const check = canAssignRoleToMember(auth.session.authz, targetRole, 0);
      if (!check.ok) {
        return NextResponse.json(
          { ok: false, message: check.reason || "Cannot assign this role." },
          { status: 403 }
        );
      }
    }
  }

  const result = await createAdminManagedUser({
    fullName: parsed.data.fullName,
    email: parsed.data.email,
    password: parsed.data.password || undefined,
    companyName: parsed.data.companyName || null,
    phone: parsed.data.phone || null,
    role: parsed.data.role,
    rbacRoleIds: uniqueRoleIds,
    actorId: auth.session.user.id,
  });

  if (!result.ok) {
    return NextResponse.json({ ok: false, message: result.message }, { status: result.status });
  }

  await recordAdminAuditLog({
    actorId: auth.session.user.id,
    actorName: auth.session.user.full_name,
    action: "user.created",
    targetType: "user",
    targetId: result.user.id,
    targetLabel: `${result.user.full_name} (${result.user.role})`,
    metadata: {
      email: result.user.email ?? parsed.data.email,
      agent_code: result.user.agent_code,
      rbac_role_ids: uniqueRoleIds,
    },
  });

  return NextResponse.json({ ok: true, user: result.user }, { status: 201 });
}

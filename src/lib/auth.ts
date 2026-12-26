import { cookies } from "next/headers";
import {
  isDemoModeEnabled,
  isSupabaseAdminConfigured,
  isSupabaseConfigured,
} from "@/lib/supabase/config";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getDemoStore } from "@/lib/demo/store";
import { resolveUserAuthz, hasPermission } from "@/lib/rbac";
import {
  DEMO_ACCOUNTS,
  type PermissionKey,
  type Profile,
  type RbacRole,
  type SessionInfo,
  type UserRole,
} from "@/types/domain";

export const DEMO_ROLE_COOKIE = "uix_demo_role";

const VALID_ROLES = new Set<UserRole>(["agent", "admin", "vendor", "buyer"]);

export function isValidRole(value: string | undefined | null): value is UserRole {
  return Boolean(value && VALID_ROLES.has(value as UserRole));
}

export async function getCurrentSession(): Promise<SessionInfo | null> {
  if (isSupabaseConfigured()) {
    try {
      const supabase = await createSupabaseServerClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return null;

      let { data: profileData } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle();

      let { data: walletData } = await supabase
        .from("credit_wallets")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if ((!profileData || !walletData) && isSupabaseAdminConfigured()) {
        const admin = createSupabaseAdminClient();
        if (!profileData) {
          const { data: adminProfile } = await admin
            .from("profiles")
            .select("*")
            .eq("id", user.id)
            .maybeSingle();
          profileData = adminProfile;
        }
        if (!walletData) {
          const { data: adminWallet } = await admin
            .from("credit_wallets")
            .select("*")
            .eq("user_id", user.id)
            .maybeSingle();
          walletData = adminWallet;
        }
      }

      const metaRole = user.user_metadata?.role;
      const safeRole: UserRole =
        metaRole === "agent" || metaRole === "vendor" || metaRole === "buyer" ? metaRole : "vendor";

      const profile: Profile = profileData
        ? { ...(profileData as Profile), email: user.email }
        : {
            id: user.id,
            role: safeRole,
            full_name: user.user_metadata?.full_name || user.email || "UtpadonIndex User",
            company_name: user.user_metadata?.company_name || null,
            phone: user.user_metadata?.phone || null,
            email: user.email,
            is_active: true,
            created_at: new Date().toISOString(),
          };

      // Enforce account suspension
      if (profile.is_active === false) {
        return null;
      }

      // Fetch assigned Discord-style RBAC roles (graceful fallback if migration 0006 not yet run)
      let assignedRoles: RbacRole[] = [];
      try {
        const client = isSupabaseAdminConfigured() ? createSupabaseAdminClient() : supabase;
        const { data: roleRows, error: roleErr } = await client
          .from("user_rbac_roles")
          .select("role_id, rbac_roles(*)")
          .eq("user_id", user.id);

        if (!roleErr && Array.isArray(roleRows)) {
          assignedRoles = roleRows
            .map((row) => (row as { rbac_roles?: unknown }).rbac_roles)
            .flatMap((r) => (Array.isArray(r) ? r : r ? [r] : []))
            .filter((r): r is RbacRole => Boolean(r && typeof r === "object" && "slug" in r));
        }
      } catch {
        assignedRoles = [];
      }

      const authz = resolveUserAuthz(profile, assignedRoles);

      return {
        user: profile,
        wallet: walletData ?? null,
        isDemoMode: false,
        authz,
      };
    } catch {
      return null;
    }
  }

  // Strictly opt-in Demo Mode fallback via cookie
  if (!isDemoModeEnabled()) return null;

  const cookieStore = await cookies();
  const roleCookie = cookieStore.get(DEMO_ROLE_COOKIE)?.value;
  if (!isValidRole(roleCookie)) return null;

  const store = getDemoStore();
  const demo = DEMO_ACCOUNTS[roleCookie];
  const profile =
    store.profiles.find((p) => p.id === demo.id) ?? {
      ...demo,
      role: roleCookie,
      is_active: true,
      created_at: new Date().toISOString(),
    };

  if (profile.is_active === false) return null;

  const wallet = store.wallets.find((w) => w.user_id === profile.id) ?? null;
  const assignedRoleIds = store.userRoleAssignments
    .filter((a) => a.user_id === profile.id)
    .map((a) => a.role_id);
  const assignedRoles = store.rbacRoles.filter((r) => assignedRoleIds.includes(r.id));
  const authz = resolveUserAuthz(profile, assignedRoles, {
    allowAdminBootstrap: assignedRoleIds.length === 0,
  });

  return {
    user: profile,
    wallet,
    isDemoMode: true,
    authz,
  };
}

export async function requirePermission(
  perm: PermissionKey
): Promise<
  | { ok: true; session: SessionInfo }
  | { ok: false; status: 401 | 403; message: string }
> {
  const session = await getCurrentSession();
  if (!session) {
    return { ok: false, status: 401, message: "Authentication required." };
  }
  if (!hasPermission(session.authz, perm)) {
    return {
      ok: false,
      status: 403,
      message: `Missing required permission: ${perm}`,
    };
  }
  return { ok: true, session };
}

export function getHomePathForRole(role: UserRole): string {
  switch (role) {
    case "agent":
      return "/agent/intake";
    case "admin":
      return "/admin";
    case "vendor":
      return "/vendor/search";
    case "buyer":
      return "/buyer/discover";
  }
}

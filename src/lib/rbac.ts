import type {
  PermissionKey,
  Profile,
  RbacRole,
  SessionAuthz,
} from "@/types/domain";

export interface PermissionDefinition {
  key: PermissionKey;
  label: string;
  description: string;
  dangerous?: boolean;
}

export interface PermissionGroup {
  id: string;
  title: string;
  description: string;
  permissions: PermissionDefinition[];
}

export const PERMISSION_CATALOG: PermissionGroup[] = [
  {
    id: "general",
    title: "General Console Access",
    description: "Server-wide privileges and portal entry permissions.",
    permissions: [
      {
        key: "administrator",
        label: "Administrator (All Permissions)",
        description:
          "Grants full Super Admin control and bypasses all individual permission checks. Assign with extreme caution.",
        dangerous: true,
      },
      {
        key: "admin.access",
        label: "Access Admin Console",
        description:
          "Allows opening the /admin command center and viewing the Executive Overview dashboard.",
      },
      {
        key: "portal.preview",
        label: "Preview Other Portals",
        description:
          "Allows switching into /agent, /vendor, and /buyer portals from the sidebar for QA and support.",
      },
    ],
  },
  {
    id: "factories",
    title: "Factory Registry & Audits",
    description: "Split-screen OCR verification, entity registry management, and WhatsApp freshness.",
    permissions: [
      {
        key: "audits.view",
        label: "View Audit Queue",
        description: "Inspect watermarked gate/floor photos, GPS pins, and Gemini Vision OCR diffs.",
      },
      {
        key: "audits.decide",
        label: "Decide Audit Outcomes",
        description: "Approve, reject, flag broker risk, and re-run AI OCR enrichment on submitted factories.",
      },
      {
        key: "factories.view",
        label: "View Master Registry",
        description: "Browse all factories across statuses including broker flags and WhatsApp logs.",
      },
      {
        key: "factories.edit",
        label: "Edit Factory Entities",
        description: "Update factory records, contact entries, status overrides, and cooldown resets.",
      },
      {
        key: "factories.delete",
        label: "Delete Factory Entities",
        description: "Permanently remove duplicate or fraudulent factory records from the registry.",
        dangerous: true,
      },
      {
        key: "whatsapp.refresh",
        label: "Trigger WhatsApp Refresh Wave",
        description: "Manually dispatch 60-day Bangla/Banglish capacity refresh templates to opted-in factories.",
      },
    ],
  },
  {
    id: "operations",
    title: "Taxonomies & Inspections",
    description: "Controlled vocabulary governance and on-demand $199 live inspections.",
    permissions: [
      {
        key: "taxonomies.manage",
        label: "Manage Taxonomies",
        description: "Create, edit, approve, reject, and delete sectors, clusters, certifications, and vendor needs.",
      },
      {
        key: "inspections.view",
        label: "View Live Inspections",
        description: "View buyer-booked $199 live factory inspection requests and SLAs.",
      },
      {
        key: "inspections.manage",
        label: "Dispatch & Manage Inspections",
        description: "Assign field agents, update inspection status, and attach completed report links.",
      },
    ],
  },
  {
    id: "people",
    title: "Members & Role Hierarchy",
    description: "User account lifecycle and Discord-style role & permission management.",
    permissions: [
      {
        key: "users.view",
        label: "View Users & Agents",
        description: "View member directory, agent codes, account states, and performance metrics.",
      },
      {
        key: "users.manage",
        label: "Manage Users & Agents",
        description: "Invite accounts, update profiles, suspend/reactivate users, and assign lower-ranked roles.",
        dangerous: true,
      },
      {
        key: "roles.manage",
        label: "Manage Roles & Permissions",
        description: "Create, edit, reorder, and delete roles ranked strictly below your highest role.",
        dangerous: true,
      },
    ],
  },
  {
    id: "finance",
    title: "Payouts, Billing & Credits",
    description: "Field agent payouts, 10% phone audits, dual-currency revenue, and wallet adjustments.",
    permissions: [
      {
        key: "payouts.view",
        label: "View Agent Payouts",
        description: "Inspect agent payout ledger entries and export bKash/bank CSV reports.",
      },
      {
        key: "payouts.audit_phone",
        label: "Record 10% Phone Audits",
        description: "Mark sampled 30-second verification calls as Passed or Held.",
      },
      {
        key: "payouts.release",
        label: "Release Payout Batches",
        description: "Release approved pending payouts to paid status.",
        dangerous: true,
      },
      {
        key: "billing.view",
        label: "View Billing & Unlocks",
        description: "View BDT/USD revenue summaries, credit wallets, transactions, and contact unlock logs.",
      },
      {
        key: "billing.adjust",
        label: "Adjust Credits & Plans",
        description: "Grant/refund wallet credits and override user subscription tiers.",
        dangerous: true,
      },
    ],
  },
  {
    id: "system",
    title: "System & Governance",
    description: "Operational thresholds and immutable admin activity trails.",
    permissions: [
      {
        key: "settings.manage",
        label: "Manage Platform Settings",
        description: "Modify operational guardrails such as payout rates, GPS limits, and spam caps.",
        dangerous: true,
      },
      {
        key: "audit_logs.view",
        label: "View Admin Audit Logs",
        description: "Inspect the immutable chronological record of staff and Super Admin actions.",
      },
    ],
  },
];

export const ALL_PERMISSIONS: PermissionKey[] = PERMISSION_CATALOG.flatMap((g) =>
  g.permissions.map((p) => p.key)
);

export const PERMISSION_SET = new Set<PermissionKey>(ALL_PERMISSIONS);

export const ROLE_COLOR_SWATCHES = [
  "#047857", // Emerald (Super Admin)
  "#7c3aed", // Violet (Ops Manager)
  "#0284c7", // Sky (Auditor)
  "#d97706", // Amber (Finance)
  "#0f766e", // Teal (Dispatch)
  "#475569", // Slate (Support)
  "#dc2626", // Crimson
  "#db2777", // Pink
  "#2563eb", // Royal Blue
  "#4f46e5", // Indigo
] as const;

export const SUPER_ADMIN_SLUG = "super_admin";

export const DEFAULT_SEED_ROLES: Omit<RbacRole, "created_at" | "updated_at">[] = [
  {
    id: "00000000-0000-4000-8000-000000000001",
    slug: "super_admin",
    name: "Super Admin",
    description: "Full server ownership with unrestricted access to all modules, billing, settings, and role hierarchy.",
    color: "#047857",
    position: 1000,
    permissions: ["administrator"],
    is_system: true,
  },
  {
    id: "00000000-0000-4000-8000-000000000002",
    slug: "ops_manager",
    name: "Operations Manager",
    description: "Runs daily factory audits, registry updates, taxonomy governance, WhatsApp refreshes, and inspection dispatch.",
    color: "#7c3aed",
    position: 800,
    permissions: [
      "admin.access",
      "portal.preview",
      "audits.view",
      "audits.decide",
      "factories.view",
      "factories.edit",
      "whatsapp.refresh",
      "taxonomies.manage",
      "inspections.view",
      "inspections.manage",
      "users.view",
      "payouts.view",
      "payouts.audit_phone",
      "audit_logs.view",
    ],
    is_system: false,
  },
  {
    id: "00000000-0000-4000-8000-000000000003",
    slug: "factory_auditor",
    name: "Factory Auditor",
    description: "Reviews watermarked gate/floor evidence against Gemini OCR and manages taxonomy proposals.",
    color: "#0284c7",
    position: 500,
    permissions: [
      "admin.access",
      "audits.view",
      "audits.decide",
      "factories.view",
      "taxonomies.manage",
    ],
    is_system: false,
  },
  {
    id: "00000000-0000-4000-8000-000000000004",
    slug: "finance_payouts",
    name: "Finance & Payouts",
    description: "Completes 10% phone audits, releases agent bKash/bank payout batches, and oversees billing/credits.",
    color: "#d97706",
    position: 500,
    permissions: [
      "admin.access",
      "payouts.view",
      "payouts.audit_phone",
      "payouts.release",
      "billing.view",
      "billing.adjust",
      "audit_logs.view",
    ],
    is_system: false,
  },
  {
    id: "00000000-0000-4000-8000-000000000005",
    slug: "inspection_dispatcher",
    name: "Inspection Dispatcher",
    description: "Coordinates $199 on-demand live factory inspections and assigns active field agents.",
    color: "#0f766e",
    position: 400,
    permissions: [
      "admin.access",
      "factories.view",
      "inspections.view",
      "inspections.manage",
      "users.view",
    ],
    is_system: false,
  },
  {
    id: "00000000-0000-4000-8000-000000000006",
    slug: "support_analyst",
    name: "Support & Read-Only",
    description: "Read-only visibility across queues, factories, users, payouts, and billing for customer support.",
    color: "#475569",
    position: 200,
    permissions: [
      "admin.access",
      "audits.view",
      "factories.view",
      "inspections.view",
      "users.view",
      "payouts.view",
      "billing.view",
    ],
    is_system: false,
  },
];

export function emptyAuthz(): SessionAuthz {
  return {
    roles: [],
    permissions: [],
    highestRolePosition: -1,
    isSuperAdmin: false,
    canAccessAdmin: false,
  };
}

export function buildSyntheticSuperAdminRole(): RbacRole {
  const now = new Date().toISOString();
  const seed = DEFAULT_SEED_ROLES[0];
  return {
    ...seed,
    created_at: now,
    updated_at: now,
  };
}

/**
 * Pure Discord-style authorization resolver.
 * - Inactive profiles receive zero permissions.
 * - Bootstrap safety: legacy profiles with base role 'admin' and zero assigned
 *   rbac_roles synthesize Super Admin access so admins are never locked out
 *   before migration 0006 is applied.
 */
export function resolveUserAuthz(
  profile: Pick<Profile, "role" | "is_active">,
  assignedRoles: RbacRole[],
  options?: { allowAdminBootstrap?: boolean }
): SessionAuthz {
  if (!profile.is_active) {
    return emptyAuthz();
  }

  let effectiveRoles = [...assignedRoles].sort((a, b) => b.position - a.position);

  const allowBootstrap = options?.allowAdminBootstrap ?? true;
  if (effectiveRoles.length === 0 && profile.role === "admin" && allowBootstrap) {
    effectiveRoles = [buildSyntheticSuperAdminRole()];
  }

  if (effectiveRoles.length === 0) {
    return {
      roles: [],
      permissions: [],
      highestRolePosition: 0,
      isSuperAdmin: false,
      canAccessAdmin: false,
    };
  }

  const permSet = new Set<PermissionKey>();
  let highestRolePosition = 0;

  for (const r of effectiveRoles) {
    if (r.position > highestRolePosition) highestRolePosition = r.position;
    for (const p of r.permissions) {
      if (PERMISSION_SET.has(p)) {
        permSet.add(p);
      }
    }
  }

  const isSuperAdmin = permSet.has("administrator");
  const permissions = isSuperAdmin ? [...ALL_PERMISSIONS] : Array.from(permSet);
  const canAccessAdmin = isSuperAdmin || permSet.has("admin.access");

  return {
    roles: effectiveRoles,
    permissions,
    highestRolePosition,
    isSuperAdmin,
    canAccessAdmin,
  };
}

export function hasPermission(authz: SessionAuthz | undefined | null, perm: PermissionKey): boolean {
  if (!authz) return false;
  if (authz.isSuperAdmin) return true;
  return authz.permissions.includes(perm);
}

export function hasAnyPermission(
  authz: SessionAuthz | undefined | null,
  perms: PermissionKey[]
): boolean {
  if (!authz) return false;
  if (authz.isSuperAdmin) return true;
  return perms.some((p) => authz.permissions.includes(p));
}

export function canManageRole(
  actor: SessionAuthz,
  targetRole: Pick<RbacRole, "slug" | "position" | "is_system">
): boolean {
  if (!hasPermission(actor, "roles.manage")) return false;
  if (targetRole.slug === SUPER_ADMIN_SLUG) return false;
  if (actor.isSuperAdmin) return true;
  return actor.highestRolePosition > targetRole.position;
}

export function canGrantPermissions(
  actor: SessionAuthz,
  requested: PermissionKey[]
): { ok: boolean; denied: PermissionKey[] } {
  if (actor.isSuperAdmin) {
    return { ok: true, denied: [] };
  }
  const denied = requested.filter(
    (p) => p === "administrator" || !actor.permissions.includes(p)
  );
  return { ok: denied.length === 0, denied };
}

export function canAssignRoleToMember(
  actor: SessionAuthz,
  targetRole: Pick<RbacRole, "slug" | "position" | "is_system">,
  targetMemberHighestPos: number
): { ok: boolean; reason?: string } {
  if (!hasAnyPermission(actor, ["roles.manage", "users.manage"])) {
    return { ok: false, reason: "Missing roles.manage or users.manage permission." };
  }
  if (actor.isSuperAdmin) {
    return { ok: true };
  }
  if (targetRole.slug === SUPER_ADMIN_SLUG) {
    return { ok: false, reason: "Only a Super Admin can assign or remove the Super Admin role." };
  }
  if (targetRole.position >= actor.highestRolePosition) {
    return { ok: false, reason: "You cannot assign a role ranked equal to or higher than your highest role." };
  }
  if (targetMemberHighestPos >= actor.highestRolePosition) {
    return { ok: false, reason: "You cannot modify roles of a member ranked equal to or higher than you." };
  }
  return { ok: true };
}

export function slugifyRoleName(name: string): string {
  const cleaned = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned.slice(0, 48) || "custom_role";
}

export function isHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

export function getPermissionLabel(key: PermissionKey): string {
  for (const group of PERMISSION_CATALOG) {
    const found = group.permissions.find((p) => p.key === key);
    if (found) return found.label;
  }
  return key;
}

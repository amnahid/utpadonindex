"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Shield,
  Plus,
  ArrowUp,
  ArrowDown,
  Trash2,
  UserPlus,
  UserMinus,
  Search,
  AlertTriangle,
  Lock,
  CheckCircle2,
  Users,
  RotateCcw,
  Save,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { ModalDialog } from "@/components/ui/ModalDialog";
import {
  PERMISSION_CATALOG,
  ROLE_COLOR_SWATCHES,
  SUPER_ADMIN_SLUG,
  canAssignRoleToMember,
  canManageRole,
  hasPermission,
} from "@/lib/rbac";
import type {
  PermissionKey,
  RbacRoleWithMembers,
  SessionAuthz,
  UserRole,
} from "@/types/domain";

export interface DirectoryUserItem {
  id: string;
  full_name: string;
  email?: string;
  role: UserRole;
  company_name?: string | null;
  agent_code?: string | null;
  is_active: boolean;
  role_ids: string[];
  highest_role_position: number;
}

type EditorTab = "display" | "permissions" | "members";

export function RolesClient({
  initialRoles,
  initialUsers,
  authz,
  currentUserId,
  migrationPending = false,
}: {
  initialRoles: RbacRoleWithMembers[];
  initialUsers: DirectoryUserItem[];
  authz: SessionAuthz;
  currentUserId: string;
  migrationPending?: boolean;
}) {
  const router = useRouter();
  const [roles, setRoles] = React.useState<RbacRoleWithMembers[]>(initialRoles);
  const [users, setUsers] = React.useState<DirectoryUserItem[]>(initialUsers);
  const [selectedId, setSelectedId] = React.useState<string>(initialRoles[0]?.id ?? "");
  const [activeTab, setActiveTab] = React.useState<EditorTab>("display");
  const [permQuery, setPermQuery] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [toast, setToast] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);

  // Draft editor state for selected role
  const selectedRole = roles.find((r) => r.id === selectedId) ?? roles[0];
  const [draftName, setDraftName] = React.useState(selectedRole?.name ?? "");
  const [draftDesc, setDraftDesc] = React.useState(selectedRole?.description ?? "");
  const [draftColor, setDraftColor] = React.useState(selectedRole?.color ?? "#475569");
  const [draftPerms, setDraftPerms] = React.useState<PermissionKey[]>(selectedRole?.permissions ?? []);

  // Create Role Modal
  const [createOpen, setCreateOpen] = React.useState(false);
  const [newName, setNewName] = React.useState("");
  const [newDesc, setNewDesc] = React.useState("");
  const [newColor, setNewColor] = React.useState<string>(ROLE_COLOR_SWATCHES[2]);
  const [newPosition, setNewPosition] = React.useState(350);

  // Delete Role Modal
  const [deleteOpen, setDeleteOpen] = React.useState(false);

  // Assign member state
  const [assignUserId, setAssignUserId] = React.useState("");

  React.useEffect(() => {
    if (!selectedRole) return;
    setDraftName(selectedRole.name);
    setDraftDesc(selectedRole.description ?? "");
    setDraftColor(selectedRole.color);
    setDraftPerms([...selectedRole.permissions]);
  }, [selectedRole?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const canManageRolesPerm = hasPermission(authz, "roles.manage");
  const canEditSelected = selectedRole ? canManageRole(authz, selectedRole) : false;

  const isDirty = React.useMemo(() => {
    if (!selectedRole) return false;
    if (draftName.trim() !== selectedRole.name) return true;
    if ((draftDesc.trim() || "") !== (selectedRole.description || "")) return true;
    if (draftColor.toLowerCase() !== selectedRole.color.toLowerCase()) return true;
    const a = [...draftPerms].sort().join(",");
    const b = [...selectedRole.permissions].sort().join(",");
    return a !== b;
  }, [selectedRole, draftName, draftDesc, draftColor, draftPerms]);

  async function reloadRoles(keepSelectedId?: string) {
    const res = await fetch("/api/admin/roles");
    const json = (await res.json()) as {
      ok?: boolean;
      roles?: RbacRoleWithMembers[];
      users?: DirectoryUserItem[];
    };
    if (res.ok && json.ok && json.roles && json.users) {
      setRoles(json.roles);
      setUsers(json.users);
      const nextId = keepSelectedId || selectedId;
      if (json.roles.some((r) => r.id === nextId)) {
        setSelectedId(nextId);
      } else {
        setSelectedId(json.roles[0]?.id ?? "");
      }
      router.refresh();
    }
  }

  function resetDraft() {
    if (!selectedRole) return;
    setDraftName(selectedRole.name);
    setDraftDesc(selectedRole.description ?? "");
    setDraftColor(selectedRole.color);
    setDraftPerms([...selectedRole.permissions]);
  }

  function togglePerm(key: PermissionKey) {
    if (!canEditSelected) return;
    setDraftPerms((prev) =>
      prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]
    );
  }

  function toggleGroupAll(groupKeys: PermissionKey[]) {
    if (!canEditSelected) return;
    const grantable = groupKeys.filter(
      (k) => authz.isSuperAdmin || (k !== "administrator" && authz.permissions.includes(k))
    );
    const allEnabled = grantable.every((k) => draftPerms.includes(k));
    setDraftPerms((prev) => {
      if (allEnabled) return prev.filter((k) => !grantable.includes(k));
      return Array.from(new Set([...prev, ...grantable]));
    });
  }

  async function handleSaveChanges() {
    if (!selectedRole || !canEditSelected) return;
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch(`/api/admin/roles/${selectedRole.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: draftName.trim(),
          description: draftDesc.trim(),
          color: draftColor,
          permissions: draftPerms,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; message?: string };
      if (!res.ok || !json.ok) {
        setToast({ tone: "err", text: json.message || "Could not save role changes." });
        return;
      }
      await reloadRoles(selectedRole.id);
      setToast({ tone: "ok", text: `Saved changes to "${draftName.trim()}".` });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateRole(e: React.FormEvent) {
    e.preventDefault();
    if (newName.trim().length < 2) return;
    setBusy(true);
    setToast(null);
    try {
      const maxPos = authz.isSuperAdmin ? 999 : Math.max(10, authz.highestRolePosition - 1);
      const res = await fetch("/api/admin/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName.trim(),
          description: newDesc.trim(),
          color: newColor,
          position: Math.min(newPosition, maxPos),
          permissions: ["admin.access"],
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        role?: { id: string; name: string };
        message?: string;
      };
      if (!res.ok || !json.ok || !json.role) {
        setToast({ tone: "err", text: json.message || "Could not create role." });
        return;
      }
      setCreateOpen(false);
      setNewName("");
      setNewDesc("");
      setActiveTab("permissions");
      await reloadRoles(json.role.id);
      setToast({ tone: "ok", text: `Created role "${json.role.name}". Configure its permissions below.` });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteRole() {
    if (!selectedRole) return;
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch(`/api/admin/roles/${selectedRole.id}`, { method: "DELETE" });
      const json = (await res.json()) as { ok?: boolean; message?: string };
      if (!res.ok || !json.ok) {
        setToast({ tone: "err", text: json.message || "Could not delete role." });
        return;
      }
      const deletedName = selectedRole.name;
      setDeleteOpen(false);
      await reloadRoles();
      setToast({ tone: "ok", text: `Deleted role "${deletedName}".` });
    } finally {
      setBusy(false);
    }
  }

  async function handleReorder(index: number, direction: "up" | "down") {
    const swapIdx = direction === "up" ? index - 1 : index + 1;
    if (swapIdx < 0 || swapIdx >= roles.length) return;
    const current = roles[index];
    const other = roles[swapIdx];
    if (current.slug === SUPER_ADMIN_SLUG || other.slug === SUPER_ADMIN_SLUG) return;

    const nextList = [...roles];
    nextList[index] = other;
    nextList[swapIdx] = current;

    setBusy(true);
    setToast(null);
    try {
      const res = await fetch("/api/admin/roles/reorder", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderedRoleIds: nextList.map((r) => r.id) }),
      });
      const json = (await res.json()) as { ok?: boolean; message?: string };
      if (!res.ok || !json.ok) {
        setToast({ tone: "err", text: json.message || "Could not reorder roles." });
        return;
      }
      await reloadRoles(selectedRole?.id);
      setToast({ tone: "ok", text: `Updated hierarchy order for "${current.name}".` });
    } finally {
      setBusy(false);
    }
  }

  async function handleAssignMember(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedRole || !assignUserId) return;
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch(`/api/admin/roles/${selectedRole.id}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: assignUserId }),
      });
      const json = (await res.json()) as { ok?: boolean; message?: string };
      if (!res.ok || !json.ok) {
        setToast({ tone: "err", text: json.message || "Could not assign member." });
        return;
      }
      setAssignUserId("");
      await reloadRoles(selectedRole.id);
      setToast({ tone: "ok", text: `Member assigned to "${selectedRole.name}".` });
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveMember(userId: string, fullName: string) {
    if (!selectedRole) return;
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch(`/api/admin/roles/${selectedRole.id}/members`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      const json = (await res.json()) as { ok?: boolean; message?: string };
      if (!res.ok || !json.ok) {
        setToast({ tone: "err", text: json.message || "Could not remove member." });
        return;
      }
      await reloadRoles(selectedRole.id);
      setToast({ tone: "ok", text: `Removed ${fullName} from "${selectedRole.name}".` });
    } finally {
      setBusy(false);
    }
  }

  const assignedMemberIds = new Set((selectedRole?.members ?? []).map((m) => m.id));
  const eligibleUsersToAdd = users.filter((u) => !assignedMemberIds.has(u.id));

  const filteredGroups = PERMISSION_CATALOG.map((g) => ({
    ...g,
    permissions: g.permissions.filter((p) => {
      if (!permQuery.trim()) return true;
      const q = permQuery.toLowerCase();
      return (
        p.label.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.key.toLowerCase().includes(q)
      );
    }),
  })).filter((g) => g.permissions.length > 0);

  return (
    <div className="space-y-5 pb-20">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-950 flex items-center gap-2.5">
            <Shield className="h-6 w-6 text-emerald-700" aria-hidden="true" />
            Roles &amp; Permissions Hierarchy
          </h1>
          <p className="text-sm text-slate-600">
            Discord-style server authorization: members inherit the union of assigned role permissions, and staff can only manage roles ranked strictly below their highest role.
          </p>
        </div>
        {canManageRolesPerm && (
          <Button onClick={() => setCreateOpen(true)} disabled={busy}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create Role
          </Button>
        )}
      </div>

      {migrationPending && (
        <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <strong>Database migration pending:</strong> Apply{" "}
          <code className="font-mono font-semibold">supabase/migrations/0006_super_admin_features.sql</code>{" "}
          in Supabase SQL Editor to persist custom roles and assignments in live mode.
        </div>
      )}

      {!canManageRolesPerm && (
        <div className="rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 text-xs text-slate-700 flex items-center gap-2">
          <Lock className="h-4 w-4 text-slate-500 shrink-0" aria-hidden="true" />
          Read-only view — your roles do not include <code className="font-mono">roles.manage</code>.
        </div>
      )}

      {toast && (
        <div
          role={toast.tone === "err" ? "alert" : "status"}
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            toast.tone === "ok"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : "border-rose-300 bg-rose-50 text-rose-900"
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* 2-Column Discord-Style Layout */}
      <div className="grid gap-5 lg:grid-cols-12 items-start">
        {/* Left Column: Ordered Role Hierarchy */}
        <Card className="lg:col-span-4">
          <CardHeader>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Server Roles ({roles.length})</h2>
              <span className="text-[11px] text-slate-500">Highest rank first</span>
            </div>
          </CardHeader>
          <CardContent className="p-2.5 space-y-1">
            {roles.map((role, idx) => {
              const active = role.id === selectedRole?.id;
              const isSuper = role.slug === SUPER_ADMIN_SLUG;
              const canMoveUp =
                canManageRolesPerm &&
                !isSuper &&
                idx > 0 &&
                roles[idx - 1].slug !== SUPER_ADMIN_SLUG &&
                (authz.isSuperAdmin ||
                  (role.position < authz.highestRolePosition &&
                    roles[idx - 1].position < authz.highestRolePosition));
              const canMoveDown =
                canManageRolesPerm &&
                !isSuper &&
                idx < roles.length - 1 &&
                (authz.isSuperAdmin ||
                  (role.position < authz.highestRolePosition &&
                    roles[idx + 1].position < authz.highestRolePosition));

              return (
                <div
                  key={role.id}
                  className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 transition-colors ${
                    active
                      ? "border-emerald-700 bg-emerald-50/70"
                      : "border-transparent hover:bg-slate-50"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedId(role.id)}
                    className="flex flex-1 items-center gap-2.5 text-left min-w-0 cursor-pointer"
                  >
                    <span
                      className="h-3 w-3 rounded-full shrink-0 border border-black/10"
                      style={{ backgroundColor: role.color }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {role.name}
                        </span>
                        {role.is_system && (
                          <Lock className="h-3 w-3 text-emerald-700 shrink-0" aria-label="System role" />
                        )}
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono">
                        Rank #{role.position} • {role.permissions.includes("administrator") ? "All perms" : `${role.permissions.length} perms`}
                      </div>
                    </div>
                    <span className="rounded-full bg-slate-100 border border-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 tabular-nums">
                      {role.member_count ?? role.members.length}
                    </span>
                  </button>

                  {canManageRolesPerm && !isSuper && (
                    <div className="flex flex-col gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={!canMoveUp || busy}
                        onClick={() => handleReorder(idx, "up")}
                        aria-label={`Move ${role.name} up`}
                        className="rounded p-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900 disabled:opacity-25 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ArrowUp className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={!canMoveDown || busy}
                        onClick={() => handleReorder(idx, "down")}
                        aria-label={`Move ${role.name} down`}
                        className="rounded p-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900 disabled:opacity-25 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ArrowDown className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* Right Column: Selected Role Editor */}
        {selectedRole && (
          <Card className="lg:col-span-8">
            <CardHeader className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="h-4 w-4 rounded-full shrink-0 border border-black/10"
                    style={{ backgroundColor: draftColor }}
                    aria-hidden="true"
                  />
                  <h2 className="text-lg font-extrabold text-slate-950 truncate">
                    Edit Role — {selectedRole.name}
                  </h2>
                  {selectedRole.is_system && (
                    <Badge tone="emerald">
                      <Lock className="h-3 w-3" aria-hidden="true" /> System Locked
                    </Badge>
                  )}
                </div>
                <span className="font-mono text-xs font-bold text-slate-500">
                  Position #{selectedRole.position}
                </span>
              </div>

              {/* Accessible Tabs */}
              <div role="tablist" aria-label="Role editor sections" className="flex gap-1 border-b border-[#edf2ef] -mb-4">
                {(
                  [
                    { id: "display", label: "Display" },
                    { id: "permissions", label: `Permissions (${draftPerms.includes("administrator") ? "All" : draftPerms.length})` },
                    { id: "members", label: `Members (${selectedRole.members.length})` },
                  ] as Array<{ id: EditorTab; label: string }>
                ).map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-3.5 py-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                        active
                          ? "border-emerald-700 text-emerald-800"
                          : "border-transparent text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </CardHeader>

            <CardContent className="space-y-5">
              {/* DISPLAY TAB */}
              {activeTab === "display" && (
                <div className="space-y-5">
                  {/* Live Badge Preview */}
                  <div className="rounded-xl border border-[#dde5e1] bg-[#f8fbfa] p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                        Role Badge Preview
                      </div>
                      <span
                        className="inline-flex items-center gap-2 rounded-full border bg-white px-3 py-1 text-xs font-bold shadow-xs"
                        style={{ borderColor: draftColor, color: draftColor }}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: draftColor }}
                          aria-hidden="true"
                        />
                        {draftName || "Role Name"}
                      </span>
                    </div>
                    <div className="text-right text-xs text-slate-500">
                      <div>Slug: <code className="font-mono text-slate-800">{selectedRole.slug}</code></div>
                      <div>Rank: <strong className="text-slate-800">#{selectedRole.position}</strong></div>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="role-name" className="block text-xs font-bold text-slate-700 mb-1">
                      Role Name
                    </label>
                    <input
                      id="role-name"
                      disabled={!canEditSelected}
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm disabled:bg-slate-50 disabled:text-slate-500"
                    />
                  </div>

                  <div>
                    <label htmlFor="role-desc" className="block text-xs font-bold text-slate-700 mb-1">
                      Description
                    </label>
                    <textarea
                      id="role-desc"
                      rows={2}
                      disabled={!canEditSelected}
                      value={draftDesc}
                      onChange={(e) => setDraftDesc(e.target.value)}
                      placeholder="Describe what responsibilities this role owns..."
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-500"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-bold text-slate-700">Role Color</div>
                    <div className="flex flex-wrap items-center gap-2">
                      {ROLE_COLOR_SWATCHES.map((hex) => {
                        const selected = draftColor.toLowerCase() === hex.toLowerCase();
                        return (
                          <button
                            key={hex}
                            type="button"
                            disabled={!canEditSelected}
                            onClick={() => setDraftColor(hex)}
                            aria-label={`Select color ${hex}`}
                            className={`h-8 w-8 rounded-full border-2 transition-transform cursor-pointer disabled:opacity-50 ${
                              selected ? "border-slate-950 scale-110" : "border-white shadow-xs"
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        );
                      })}
                      <input
                        type="text"
                        aria-label="Custom hex color"
                        disabled={!canEditSelected}
                        value={draftColor}
                        onChange={(e) => setDraftColor(e.target.value)}
                        className="w-28 min-h-[36px] rounded-lg border border-slate-300 px-2.5 font-mono text-xs disabled:bg-slate-50"
                      />
                    </div>
                  </div>

                  {!selectedRole.is_system && canEditSelected && (
                    <div className="border-t border-[#edf2ef] pt-4 flex items-center justify-between gap-3">
                      <div className="text-xs text-slate-500">
                        Deleting a role immediately removes it from all assigned members.
                      </div>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => setDeleteOpen(true)}
                        disabled={busy}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Delete Role
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {/* PERMISSIONS TAB */}
              {activeTab === "permissions" && (
                <div className="space-y-5">
                  {selectedRole.slug === SUPER_ADMIN_SLUG && (
                    <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 text-xs text-emerald-950 flex items-start gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>
                        <strong>Super Admin</strong> holds the <code>administrator</code> permission and is locked to guarantee permanent server ownership.
                      </span>
                    </div>
                  )}

                  {draftPerms.includes("administrator") && selectedRole.slug !== SUPER_ADMIN_SLUG && (
                    <div className="rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-xs text-rose-900 flex items-start gap-2">
                      <AlertTriangle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>
                        <strong>Caution:</strong> This role has <strong>Administrator</strong> enabled, which bypasses all individual permission toggles below.
                      </span>
                    </div>
                  )}

                  <div className="relative">
                    <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                    <input
                      type="search"
                      value={permQuery}
                      onChange={(e) => setPermQuery(e.target.value)}
                      placeholder="Filter permissions (e.g., payouts, factory, roles)..."
                      aria-label="Filter permissions"
                      className="w-full min-h-[42px] rounded-xl border border-slate-300 pl-9 pr-3 text-sm"
                    />
                  </div>

                  <div className="space-y-5">
                    {filteredGroups.map((group) => {
                      const groupKeys = group.permissions.map((p) => p.key);
                      const allOn = groupKeys.every((k) => draftPerms.includes(k));
                      return (
                        <div key={group.id} className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-[#edf2ef]">
                            <div>
                              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                                {group.title}
                              </h3>
                              <p className="text-[11px] text-slate-500">{group.description}</p>
                            </div>
                            {canEditSelected && (
                              <button
                                type="button"
                                onClick={() => toggleGroupAll(groupKeys)}
                                className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                              >
                                {allOn ? "Clear category" : "Enable all"}
                              </button>
                            )}
                          </div>

                          <div className="divide-y divide-[#f1f5f3]">
                            {group.permissions.map((perm) => {
                              const checked =
                                draftPerms.includes(perm.key) ||
                                (perm.key !== "administrator" && draftPerms.includes("administrator"));
                              const actorCanGrant =
                                authz.isSuperAdmin ||
                                (perm.key !== "administrator" && authz.permissions.includes(perm.key));
                              const disabled =
                                !canEditSelected ||
                                !actorCanGrant ||
                                (perm.key !== "administrator" && draftPerms.includes("administrator"));

                              return (
                                <div
                                  key={perm.key}
                                  className="flex items-start justify-between gap-4 py-3"
                                >
                                  <div className="space-y-0.5 min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="text-sm font-semibold text-slate-900">
                                        {perm.label}
                                      </span>
                                      {perm.dangerous && (
                                        <Badge tone="rose">Elevated</Badge>
                                      )}
                                      <code className="font-mono text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                                        {perm.key}
                                      </code>
                                    </div>
                                    <p className="text-xs text-slate-600">{perm.description}</p>
                                  </div>

                                  <button
                                    type="button"
                                    role="switch"
                                    aria-checked={checked}
                                    aria-label={perm.label}
                                    disabled={disabled}
                                    onClick={() => togglePerm(perm.key)}
                                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                                      checked
                                        ? perm.dangerous
                                          ? "bg-rose-600 border-rose-600"
                                          : "bg-emerald-700 border-emerald-700"
                                        : "bg-slate-200 border-slate-300"
                                    }`}
                                  >
                                    <span
                                      className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                                        checked ? "translate-x-6" : "translate-x-1"
                                      }`}
                                    />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* MEMBERS TAB */}
              {activeTab === "members" && (
                <div className="space-y-5">
                  <form onSubmit={handleAssignMember} className="flex flex-col sm:flex-row gap-2">
                    <select
                      aria-label="Select member to assign"
                      value={assignUserId}
                      onChange={(e) => setAssignUserId(e.target.value)}
                      className="flex-1 min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                    >
                      <option value="">Select a user to assign to {selectedRole.name}…</option>
                      {eligibleUsersToAdd.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.full_name} ({u.role}{u.agent_code ? ` • ${u.agent_code}` : ""})
                        </option>
                      ))}
                    </select>
                    <Button
                      type="submit"
                      disabled={busy || !assignUserId || !canAssignRoleToMember(authz, selectedRole, 0).ok}
                    >
                      <UserPlus className="h-4 w-4" aria-hidden="true" />
                      Add Member
                    </Button>
                  </form>

                  <div className="space-y-2">
                    {selectedRole.members.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center space-y-1">
                        <Users className="h-7 w-7 text-slate-400 mx-auto" aria-hidden="true" />
                        <p className="text-sm font-semibold text-slate-700">No members in this role yet</p>
                        <p className="text-xs text-slate-500">Assign any active user above to grant them these permissions.</p>
                      </div>
                    ) : (
                      selectedRole.members.map((m) => {
                        const isSelfSuper =
                          m.id === currentUserId &&
                          selectedRole.permissions.includes("administrator");
                        const removeAllowed =
                          !isSelfSuper &&
                          canAssignRoleToMember(authz, selectedRole, m.highest_role_position).ok;
                        return (
                          <div
                            key={m.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dde5e1] bg-[#f9fbfa] px-4 py-3"
                          >
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-bold text-slate-900">{m.full_name}</span>
                                <Badge tone={m.is_active ? "emerald" : "rose"}>
                                  {m.is_active ? "Active" : "Suspended"}
                                </Badge>
                                <Badge tone="slate">{m.role}</Badge>
                              </div>
                              <div className="text-xs text-slate-500">
                                {m.email || m.agent_code || m.id}
                              </div>
                            </div>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={!removeAllowed || busy}
                              onClick={() => handleRemoveMember(m.id, m.full_name)}
                              title={isSelfSuper ? "Cannot remove Super Admin from yourself" : "Remove from role"}
                            >
                              <UserMinus className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                              Remove
                            </Button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Discord-style Floating Save Bar */}
      {isDirty && canEditSelected && (
        <div
          role="region"
          aria-label="Unsaved role changes"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[min(92vw,40rem)] rounded-2xl border border-slate-700 bg-slate-950 text-white px-5 py-3 shadow-2xl flex flex-wrap items-center justify-between gap-3"
        >
          <span className="text-xs font-semibold text-slate-200">
            Careful — you have unsaved changes for <strong>{selectedRole?.name}</strong>!
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              className="text-slate-200 hover:bg-slate-800 hover:text-white"
              onClick={resetDraft}
              disabled={busy}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset
            </Button>
            <Button size="sm" onClick={handleSaveChanges} disabled={busy}>
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              {busy ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </div>
      )}

      {/* Create Role Modal */}
      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Custom Server Role"
        description="New roles start with Admin Console access. Customize granular permissions right after creation."
      >
        <form onSubmit={handleCreateRole} className="space-y-4">
          <div>
            <label htmlFor="new-role-name" className="block text-xs font-bold text-slate-700 mb-1">
              Role Name <span className="text-rose-600">*</span>
            </label>
            <input
              id="new-role-name"
              required
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g., Regional QA Lead"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="new-role-desc" className="block text-xs font-bold text-slate-700 mb-1">
              Description
            </label>
            <textarea
              id="new-role-desc"
              rows={2}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="What scope does this role manage?"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="new-role-pos" className="block text-xs font-bold text-slate-700 mb-1">
                Hierarchy Rank (10–999)
              </label>
              <input
                id="new-role-pos"
                type="number"
                min={10}
                max={authz.isSuperAdmin ? 999 : Math.max(10, authz.highestRolePosition - 1)}
                value={newPosition}
                onChange={(e) => setNewPosition(Number(e.target.value) || 100)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="new-role-color" className="block text-xs font-bold text-slate-700 mb-1">
                Badge Color
              </label>
              <input
                id="new-role-color"
                type="text"
                value={newColor}
                onChange={(e) => setNewColor(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono"
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {ROLE_COLOR_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => setNewColor(hex)}
                aria-label={`Pick color ${hex}`}
                className={`h-7 w-7 rounded-full border-2 cursor-pointer ${
                  newColor.toLowerCase() === hex.toLowerCase() ? "border-slate-950 scale-110" : "border-white shadow-xs"
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Creating..." : "Create Role"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Delete Confirmation Modal */}
      <ModalDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={`Delete "${selectedRole?.name}"?`}
        description="This permanently removes the role and revokes its permissions from all assigned members."
      >
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setDeleteOpen(false)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={handleDeleteRole} disabled={busy}>
            {busy ? "Deleting..." : "Confirm Delete"}
          </Button>
        </div>
      </ModalDialog>
    </div>
  );
}

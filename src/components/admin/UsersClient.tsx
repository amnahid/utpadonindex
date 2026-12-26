"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Users,
  UserPlus,
  Search,
  Edit3,
  Ban,
  CheckCircle2,
  Shield,
  BadgeCheck,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { canAssignRoleToMember, hasPermission } from "@/lib/rbac";
import { formatBDT, formatDhakaDate } from "@/lib/utils";
import type {
  AdminUserRecord,
  RbacRole,
  SessionAuthz,
  UserRole,
} from "@/types/domain";

type ViewTab = "all" | "agents";

export function UsersClient({
  initialUsers,
  roles,
  authz,
  currentUserId,
}: {
  initialUsers: AdminUserRecord[];
  roles: RbacRole[];
  authz: SessionAuthz;
  currentUserId: string;
}) {
  const router = useRouter();
  const [users, setUsers] = React.useState<AdminUserRecord[]>(initialUsers);
  const [viewTab, setViewTab] = React.useState<ViewTab>("all");
  const [query, setQuery] = React.useState("");
  const [roleFilter, setRoleFilter] = React.useState<UserRole | "all">("all");
  const [statusFilter, setStatusFilter] = React.useState<"all" | "active" | "suspended">("all");
  const [busy, setBusy] = React.useState(false);
  const [toast, setToast] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);

  // Create Modal
  const [createOpen, setCreateOpen] = React.useState(false);
  const [newName, setNewName] = React.useState("");
  const [newEmail, setNewEmail] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [newCompany, setNewCompany] = React.useState("");
  const [newPhone, setNewPhone] = React.useState("");
  const [newRole, setNewRole] = React.useState<UserRole>("agent");
  const [newRbacIds, setNewRbacIds] = React.useState<string[]>([]);

  // Edit Modal
  const [editing, setEditing] = React.useState<AdminUserRecord | null>(null);
  const [editName, setEditName] = React.useState("");
  const [editCompany, setEditCompany] = React.useState("");
  const [editPhone, setEditPhone] = React.useState("");
  const [editRole, setEditRole] = React.useState<UserRole>("vendor");
  const [editAgentCode, setEditAgentCode] = React.useState("");
  const [editActive, setEditActive] = React.useState(true);
  const [editRbacIds, setEditRbacIds] = React.useState<string[]>([]);

  const canManageUsers = hasPermission(authz, "users.manage");

  const summary = React.useMemo(() => {
    return {
      total: users.length,
      activeAgents: users.filter((u) => u.role === "agent" && u.is_active).length,
      admins: users.filter((u) => u.role === "admin").length,
      customers: users.filter((u) => u.role === "vendor" || u.role === "buyer").length,
      suspended: users.filter((u) => !u.is_active).length,
    };
  }, [users]);

  const filteredUsers = React.useMemo(() => {
    return users.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (statusFilter === "active" && !u.is_active) return false;
      if (statusFilter === "suspended" && u.is_active) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        const hay = [
          u.full_name,
          u.email ?? "",
          u.company_name ?? "",
          u.agent_code ?? "",
          u.phone ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, roleFilter, statusFilter, query]);

  const agentUsers = React.useMemo(
    () => users.filter((u) => u.role === "agent" || Boolean(u.agent_stats)),
    [users]
  );

  async function reloadUsers() {
    const res = await fetch("/api/admin/users");
    const json = (await res.json()) as { ok?: boolean; users?: AdminUserRecord[] };
    if (res.ok && json.ok && json.users) {
      setUsers(json.users);
      router.refresh();
    }
  }

  function openEdit(u: AdminUserRecord) {
    setEditing(u);
    setEditName(u.full_name);
    setEditCompany(u.company_name ?? "");
    setEditPhone(u.phone ?? "");
    setEditRole(u.role);
    setEditAgentCode(u.agent_code ?? "");
    setEditActive(u.is_active);
    setEditRbacIds(u.rbac_roles.map((r) => r.id));
  }

  function toggleId(list: string[], id: string, setter: (v: string[]) => void) {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  }

  function canEditUser(u: AdminUserRecord): boolean {
    if (!canManageUsers) return false;
    if (authz.isSuperAdmin) return true;
    return u.highest_role_position < authz.highestRolePosition;
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: newName.trim(),
          email: newEmail.trim(),
          password: newPassword.trim() || undefined,
          companyName: newCompany.trim(),
          phone: newPhone.trim(),
          role: newRole,
          rbacRoleIds: newRbacIds,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        user?: AdminUserRecord;
        message?: string;
      };
      if (!res.ok || !json.ok || !json.user) {
        setToast({ tone: "err", text: json.message || "Could not create user." });
        return;
      }
      setCreateOpen(false);
      setNewName("");
      setNewEmail("");
      setNewPassword("");
      setNewCompany("");
      setNewPhone("");
      setNewRole("agent");
      setNewRbacIds([]);
      await reloadUsers();
      setToast({
        tone: "ok",
        text: `Created account for "${json.user.full_name}"${json.user.agent_code ? ` (${json.user.agent_code})` : ""}.`,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setToast(null);
    try {
      const res = await fetch(`/api/admin/users/${editing.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: editName.trim(),
          companyName: editCompany.trim() || null,
          phone: editPhone.trim() || null,
          role: editRole,
          agentCode: editAgentCode.trim() || null,
          isActive: editActive,
          rbacRoleIds: editRbacIds,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; message?: string };
      if (!res.ok || !json.ok) {
        setToast({ tone: "err", text: json.message || "Could not update user." });
        return;
      }
      const savedName = editName.trim();
      setEditing(null);
      await reloadUsers();
      setToast({ tone: "ok", text: `Updated profile and roles for "${savedName}".` });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleSuspend(u: AdminUserRecord) {
    setBusy(true);
    setToast(null);
    try {
      const nextActive = !u.is_active;
      const res = await fetch(`/api/admin/users/${u.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: nextActive }),
      });
      const json = (await res.json()) as { ok?: boolean; message?: string };
      if (!res.ok || !json.ok) {
        setToast({ tone: "err", text: json.message || "Could not change account status." });
        return;
      }
      await reloadUsers();
      setToast({
        tone: "ok",
        text: nextActive
          ? `Reactivated "${u.full_name}".`
          : `Suspended "${u.full_name}" — portal access revoked immediately.`,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-950 flex items-center gap-2.5">
            <Users className="h-6 w-6 text-emerald-700" aria-hidden="true" />
            Users &amp; Field Agent Directory
          </h1>
          <p className="text-sm text-slate-600">
            Manage platform accounts, invite staff or field agents, enforce suspensions, and track agent approval scorecards.
          </p>
        </div>
        {canManageUsers && (
          <Button onClick={() => setCreateOpen(true)} disabled={busy}>
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            Create / Invite User
          </Button>
        )}
      </div>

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

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { label: "Total Accounts", value: summary.total, tone: "text-slate-950" },
          { label: "Active Agents", value: summary.activeAgents, tone: "text-emerald-800" },
          { label: "Staff / Admins", value: summary.admins, tone: "text-violet-800" },
          { label: "Vendors & Buyers", value: summary.customers, tone: "text-sky-800" },
          { label: "Suspended", value: summary.suspended, tone: summary.suspended > 0 ? "text-rose-700" : "text-slate-600" },
        ].map((kpi) => (
          <Card key={kpi.label}>
            <CardContent className="p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {kpi.label}
              </div>
              <div className={`mt-1 text-2xl font-extrabold tabular-nums ${kpi.tone}`}>
                {kpi.value}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* View Tabs */}
      <div role="tablist" aria-label="Directory views" className="flex gap-1 border-b border-[#dde5e1]">
        <button
          type="button"
          role="tab"
          aria-selected={viewTab === "all"}
          onClick={() => setViewTab("all")}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-colors cursor-pointer ${
            viewTab === "all"
              ? "border-emerald-700 text-emerald-800"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          All Accounts ({users.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={viewTab === "agents"}
          onClick={() => setViewTab("agents")}
          className={`px-4 py-2.5 text-sm font-bold border-b-2 transition-colors cursor-pointer ${
            viewTab === "agents"
              ? "border-emerald-700 text-emerald-800"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          Field Agent Scorecards ({agentUsers.length})
        </button>
      </div>

      {viewTab === "all" ? (
        <>
          {/* Filters */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name, email, company, or agent code..."
                aria-label="Search users"
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(["all", "admin", "agent", "vendor", "buyer"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRoleFilter(r)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold capitalize cursor-pointer ${
                    roleFilter === r
                      ? "border-emerald-700 bg-emerald-700 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            <select
              aria-label="Filter by account status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "all" | "active" | "suspended")}
              className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="suspended">Suspended Only</option>
            </select>
          </div>

          {/* All Accounts Table */}
          <Card>
            <div tabIndex={0} role="region" aria-labelledby="admin-users-caption" className="uix-table-region">
              <table className="uix-table-stack text-left text-sm">
                <caption id="admin-users-caption" className="visually-hidden">
                  All platform accounts and assigned Discord-style RBAC roles
                </caption>
                <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3 border-b border-[#dde5e1]">Account</th>
                    <th className="px-4 py-3 border-b border-[#dde5e1]">Track / Code</th>
                    <th className="px-4 py-3 border-b border-[#dde5e1]">Server Roles</th>
                    <th className="px-4 py-3 border-b border-[#dde5e1]">Wallet</th>
                    <th className="px-4 py-3 border-b border-[#dde5e1]">Status</th>
                    <th className="px-4 py-3 border-b border-[#dde5e1]">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf2ef]">
                  {filteredUsers.map((u) => {
                    const editable = canEditUser(u);
                    const isSelf = u.id === currentUserId;
                    return (
                      <tr key={u.id} className="hover:bg-slate-50/70">
                        <th className="px-4 py-3 font-semibold text-slate-900">
                          <div className="flex items-center gap-1.5">
                            <span>{u.full_name}</span>
                            {isSelf && <Badge tone="emerald">You</Badge>}
                          </div>
                          <div className="text-xs font-normal text-slate-500">
                            {u.email || u.phone || "No email"}
                            {u.company_name ? ` • ${u.company_name}` : ""}
                          </div>
                        </th>
                        <td data-label="Track / Code" className="px-4 py-3 text-xs">
                          <Badge tone={u.role === "admin" ? "violet" : u.role === "agent" ? "emerald" : u.role === "buyer" ? "blue" : "slate"}>
                            {u.role}
                          </Badge>
                          {u.agent_code && (
                            <span className="mt-1 block font-mono text-[11px] font-bold text-emerald-800">
                              {u.agent_code}
                            </span>
                          )}
                        </td>
                        <td data-label="Server Roles" className="px-4 py-3">
                          {u.rbac_roles.length === 0 ? (
                            <span className="text-xs text-slate-400">Base portal only</span>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {u.rbac_roles.map((r) => (
                                <span
                                  key={r.id}
                                  className="inline-flex items-center gap-1 rounded-full border bg-white px-2 py-0.5 text-[11px] font-bold"
                                  style={{ borderColor: r.color, color: r.color }}
                                >
                                  <span
                                    className="h-2 w-2 rounded-full"
                                    style={{ backgroundColor: r.color }}
                                    aria-hidden="true"
                                  />
                                  {r.name}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td data-label="Wallet" className="px-4 py-3 text-xs">
                          <div className="font-bold text-slate-900 tabular-nums">{u.wallet_balance} credits</div>
                          <div className="text-slate-500">{u.subscription_tier}</div>
                        </td>
                        <td data-label="Status" className="px-4 py-3">
                          <Badge tone={u.is_active ? "emerald" : "rose"}>
                            {u.is_active ? "Active" : "Suspended"}
                          </Badge>
                          <div className="mt-0.5 text-[10px] text-slate-400">
                            Joined {formatDhakaDate(u.created_at)}
                          </div>
                        </td>
                        <td data-label="Actions" className="px-4 py-3">
                          {canManageUsers ? (
                            <div className="flex flex-wrap gap-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={!editable || busy}
                                onClick={() => openEdit(u)}
                              >
                                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                                Edit
                              </Button>
                              <Button
                                size="sm"
                                variant={u.is_active ? "danger" : "secondary"}
                                disabled={!editable || isSelf || busy}
                                onClick={() => handleToggleSuspend(u)}
                                title={isSelf ? "Cannot suspend your own account" : undefined}
                              >
                                {u.is_active ? (
                                  <>
                                    <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                                    Suspend
                                  </>
                                ) : (
                                  <>
                                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    Reactivate
                                  </>
                                )}
                              </Button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Read-only</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      ) : (
        /* Field Agent Scorecards Tab */
        <Card>
          <div tabIndex={0} role="region" aria-labelledby="agent-scorecard-caption" className="uix-table-region">
            <table className="uix-table-stack text-left text-sm">
              <caption id="agent-scorecard-caption" className="visually-hidden">
                Field agent verification performance scorecards
              </caption>
              <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3 border-b border-[#dde5e1]">Agent</th>
                  <th className="px-4 py-3 border-b border-[#dde5e1]">Submitted</th>
                  <th className="px-4 py-3 border-b border-[#dde5e1]">Approved</th>
                  <th className="px-4 py-3 border-b border-[#dde5e1]">Approval Rate</th>
                  <th className="px-4 py-3 border-b border-[#dde5e1]">Broker Flags</th>
                  <th className="px-4 py-3 border-b border-[#dde5e1]">Paid / Pending</th>
                  <th className="px-4 py-3 border-b border-[#dde5e1]">Inspections</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf2ef]">
                {agentUsers.map((u) => {
                  const s = u.agent_stats ?? {
                    submitted: 0,
                    approved: 0,
                    flagged_broker: 0,
                    rejected: 0,
                    approval_rate_pct: 0,
                    paid_bdt: 0,
                    pending_bdt: 0,
                    inspections_assigned: 0,
                    inspections_completed: 0,
                  };
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <th className="px-4 py-3 font-semibold text-slate-900">
                        <div className="flex items-center gap-1.5">
                          <BadgeCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                          <span>{u.full_name}</span>
                        </div>
                        <div className="font-mono text-xs text-emerald-800">
                          {u.agent_code || "No code"} • {u.is_active ? "Active" : "Suspended"}
                        </div>
                      </th>
                      <td data-label="Submitted" className="px-4 py-3 font-bold tabular-nums">{s.submitted}</td>
                      <td data-label="Approved" className="px-4 py-3 font-bold text-emerald-800 tabular-nums">{s.approved}</td>
                      <td data-label="Approval Rate" className="px-4 py-3">
                        <Badge tone={s.approval_rate_pct >= 80 ? "emerald" : s.approval_rate_pct >= 50 ? "amber" : "slate"}>
                          {s.approval_rate_pct}%
                        </Badge>
                      </td>
                      <td data-label="Broker Flags" className="px-4 py-3 font-semibold text-rose-700 tabular-nums">
                        {s.flagged_broker}
                      </td>
                      <td data-label="Paid / Pending" className="px-4 py-3 text-xs tabular-nums">
                        <div className="font-bold text-emerald-800">{formatBDT(s.paid_bdt)} paid</div>
                        <div className="text-amber-700">{formatBDT(s.pending_bdt)} pending</div>
                      </td>
                      <td data-label="Inspections" className="px-4 py-3 text-xs tabular-nums">
                        <strong>{s.inspections_completed}</strong> / {s.inspections_assigned} done
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Create User Modal */}
      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create / Invite Platform User"
        description="Assign a base portal track and optional Discord-style staff roles. Field Agents receive an auto-generated UIX-AGT code."
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="cu-name" className="block text-xs font-bold text-slate-700 mb-1">
                Full Name <span className="text-rose-600">*</span>
              </label>
              <input
                id="cu-name"
                required
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="cu-email" className="block text-xs font-bold text-slate-700 mb-1">
                Email <span className="text-rose-600">*</span>
              </label>
              <input
                id="cu-email"
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="cu-company" className="block text-xs font-bold text-slate-700 mb-1">
                Company / Team
              </label>
              <input
                id="cu-company"
                value={newCompany}
                onChange={(e) => setNewCompany(e.target.value)}
                placeholder="e.g., UtpadonIndex Field Ops"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="cu-phone" className="block text-xs font-bold text-slate-700 mb-1">
                Phone
              </label>
              <input
                id="cu-phone"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="+88017..."
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="cu-role" className="block text-xs font-bold text-slate-700 mb-1">
                Base Account Track
              </label>
              <select
                id="cu-role"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as UserRole)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="agent">Field Agent</option>
                <option value="vendor">B2B Vendor (BDT)</option>
                <option value="buyer">Global Buyer (USD)</option>
                {authz.isSuperAdmin && <option value="admin">Admin / Staff</option>}
              </select>
            </div>
            <div>
              <label htmlFor="cu-pass" className="block text-xs font-bold text-slate-700 mb-1">
                Initial Password (optional)
              </label>
              <input
                id="cu-pass"
                type="password"
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Auto-generated if empty"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <Shield className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              Assign Discord-Style Server Roles (optional)
            </legend>
            <div className="grid sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto rounded-xl border border-slate-200 p-2.5 bg-slate-50">
              {roles.map((r) => {
                const allowed = canAssignRoleToMember(authz, r, 0).ok;
                const checked = newRbacIds.includes(r.id);
                return (
                  <label
                    key={r.id}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                      allowed ? "bg-white border-slate-200 cursor-pointer" : "bg-slate-100 border-slate-200 opacity-50 cursor-not-allowed"
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={!allowed}
                      checked={checked}
                      onChange={() => toggleId(newRbacIds, r.id, setNewRbacIds)}
                      className="accent-emerald-700"
                    />
                    <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: r.color }} aria-hidden="true" />
                    <span className="truncate">{r.name}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Creating..." : "Create Account"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Edit User Modal */}
      <ModalDialog
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={`Edit User — ${editing?.full_name ?? ""}`}
        description="Update profile details, account status, base track, and assigned server roles."
      >
        {editing && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="eu-name" className="block text-xs font-bold text-slate-700 mb-1">
                  Full Name
                </label>
                <input
                  id="eu-name"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="eu-company" className="block text-xs font-bold text-slate-700 mb-1">
                  Company / Team
                </label>
                <input
                  id="eu-company"
                  value={editCompany}
                  onChange={(e) => setEditCompany(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="eu-phone" className="block text-xs font-bold text-slate-700 mb-1">
                  Phone
                </label>
                <input
                  id="eu-phone"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="eu-role" className="block text-xs font-bold text-slate-700 mb-1">
                  Base Track
                </label>
                <select
                  id="eu-role"
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value as UserRole)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="agent">Field Agent</option>
                  <option value="vendor">B2B Vendor</option>
                  <option value="buyer">Global Buyer</option>
                  {(authz.isSuperAdmin || editing.role === "admin") && (
                    <option value="admin">Admin / Staff</option>
                  )}
                </select>
              </div>
              <div>
                <label htmlFor="eu-code" className="block text-xs font-bold text-slate-700 mb-1">
                  Agent Code
                </label>
                <input
                  id="eu-code"
                  value={editAgentCode}
                  onChange={(e) => setEditAgentCode(e.target.value)}
                  placeholder="UIX-AGT-XX"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm font-mono"
                />
              </div>
            </div>

            <fieldset className="space-y-2">
              <legend className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Shield className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                Server Roles
              </legend>
              <div className="grid sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto rounded-xl border border-slate-200 p-2.5 bg-slate-50">
                {roles.map((r) => {
                  const allowed = canAssignRoleToMember(authz, r, editing.highest_role_position).ok;
                  const isSelfAdminLock =
                    editing.id === currentUserId && r.permissions.includes("administrator");
                  const checked = editRbacIds.includes(r.id);
                  return (
                    <label
                      key={r.id}
                      className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                        allowed && !isSelfAdminLock
                          ? "bg-white border-slate-200 cursor-pointer"
                          : "bg-slate-100 border-slate-200 opacity-50 cursor-not-allowed"
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={!allowed || isSelfAdminLock}
                        checked={checked}
                        onChange={() => toggleId(editRbacIds, r.id, setEditRbacIds)}
                        className="accent-emerald-700"
                      />
                      <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: r.color }} aria-hidden="true" />
                      <span className="truncate">{r.name}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={editActive}
                disabled={editing.id === currentUserId}
                onChange={(e) => setEditActive(e.target.checked)}
                className="accent-emerald-700"
              />
              Account active (unchecking suspends login &amp; portal access immediately)
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Saving..." : "Save User"}
              </Button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}

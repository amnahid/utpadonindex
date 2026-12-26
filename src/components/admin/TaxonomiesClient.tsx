"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  XCircle,
  Plus,
  Trash2,
  ShieldAlert,
  Clock,
  Tag,
  Edit3,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { ModalDialog } from "@/components/ui/ModalDialog";
import {
  TAXONOMY_CATEGORY_LABELS,
  type TaxonomyCategory,
  type TaxonomyOption,
} from "@/types/domain";
import { formatDhakaDate } from "@/lib/utils";

const CATEGORIES: TaxonomyCategory[] = [
  "entity_classification",
  "sector",
  "industrial_cluster",
  "certification",
  "vendor_need",
];

export function TaxonomiesClient({ initialOptions }: { initialOptions: TaxonomyOption[] }) {
  const router = useRouter();
  const [options, setOptions] = React.useState(initialOptions);
  const [activeCategory, setActiveCategory] = React.useState<TaxonomyCategory>("entity_classification");
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [toast, setToast] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);

  // Create modal state
  const [createOpen, setCreateOpen] = React.useState(false);
  const [newCategory, setNewCategory] = React.useState<TaxonomyCategory>("sector");
  const [newLabel, setNewLabel] = React.useState("");
  const [newDesc, setNewDesc] = React.useState("");
  const [newBrokerRisk, setNewBrokerRisk] = React.useState(false);
  const [creating, setCreating] = React.useState(false);

  // Edit modal state
  const [editingOpt, setEditingOpt] = React.useState<TaxonomyOption | null>(null);
  const [editLabel, setEditLabel] = React.useState("");
  const [editDesc, setEditDesc] = React.useState("");
  const [editBrokerRisk, setEditBrokerRisk] = React.useState(false);
  const [savingEdit, setSavingEdit] = React.useState(false);

  const pendingProposals = options.filter((o) => o.status === "pending");
  const categoryItems = options.filter((o) => o.category === activeCategory);

  async function handleReview(
    opt: TaxonomyOption,
    action: "approve" | "reject",
    brokerRiskOverride?: boolean
  ) {
    setBusyId(opt.id);
    setToast(null);
    const res = await fetch(`/api/taxonomies/${opt.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        is_broker_risk: brokerRiskOverride ?? opt.is_broker_risk,
        reviewNotes:
          action === "approve"
            ? "Approved by Admin — now visible across all portals."
            : "Rejected by Admin — remains hidden from portals.",
      }),
    });
    const json = (await res.json()) as { ok?: boolean; option?: TaxonomyOption; message?: string };
    if (!res.ok || !json.ok || !json.option) {
      setToast({ tone: "err", text: json.message || "Could not update option." });
    } else {
      setOptions((prev) => prev.map((item) => (item.id === opt.id ? { ...item, ...json.option! } : item)));
      setToast({
        tone: "ok",
        text:
          action === "approve"
            ? `Approved "${opt.label}" — now live in Agent, Vendor & Buyer portals.`
            : `Rejected "${opt.label}".`,
      });
      router.refresh();
    }
    setBusyId(null);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingOpt || editLabel.trim().length < 2) return;
    setSavingEdit(true);
    setToast(null);
    const res = await fetch(`/api/taxonomies/${editingOpt.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update",
        label: editLabel.trim(),
        description: editDesc.trim() || null,
        is_broker_risk: editingOpt.category === "entity_classification" ? editBrokerRisk : false,
      }),
    });
    const json = (await res.json()) as { ok?: boolean; option?: TaxonomyOption; message?: string };
    if (!res.ok || !json.ok || !json.option) {
      setToast({ tone: "err", text: json.message || "Could not update option." });
    } else {
      setOptions((prev) => prev.map((item) => (item.id === editingOpt.id ? { ...item, ...json.option! } : item)));
      setEditingOpt(null);
      setToast({ tone: "ok", text: `Updated "${json.option.label}".` });
      router.refresh();
    }
    setSavingEdit(false);
  }

  async function handleDelete(opt: TaxonomyOption) {
    setBusyId(opt.id);
    setToast(null);
    const res = await fetch(`/api/taxonomies/${opt.id}`, { method: "DELETE" });
    if (res.ok) {
      setOptions((prev) => prev.filter((item) => item.id !== opt.id));
      setToast({ tone: "ok", text: `Deleted "${opt.label}".` });
      router.refresh();
    } else {
      setToast({ tone: "err", text: "Failed to delete option." });
    }
    setBusyId(null);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (newLabel.trim().length < 2) return;
    setCreating(true);
    setToast(null);
    const res = await fetch("/api/taxonomies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        category: newCategory,
        label: newLabel.trim(),
        description: newDesc.trim(),
        is_broker_risk: newCategory === "entity_classification" ? newBrokerRisk : false,
      }),
    });
    const json = (await res.json()) as { ok?: boolean; option?: TaxonomyOption; message?: string };
    if (!res.ok || !json.ok || !json.option) {
      setToast({ tone: "err", text: json.message || "Could not create option." });
      setCreating(false);
      return;
    }
    setOptions((prev) => [json.option!, ...prev]);
    setActiveCategory(newCategory);
    setNewLabel("");
    setNewDesc("");
    setNewBrokerRisk(false);
    setCreateOpen(false);
    setToast({
      tone: "ok",
      text: `Published "${json.option.label}" to ${TAXONOMY_CATEGORY_LABELS[newCategory].title}.`,
    });
    setCreating(false);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-950">Taxonomy & Classification Governance</h1>
          <p className="text-sm text-slate-600">
            Create master options directly or review Field Agent proposals. Unapproved proposals stay hidden from Vendor and Buyer portals.
          </p>
        </div>
        <Button
          onClick={() => {
            setNewCategory(activeCategory);
            setCreateOpen(true);
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add New Option
        </Button>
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

      {/* Pending Agent Proposals Queue */}
      <Card className={pendingProposals.length > 0 ? "border-amber-300" : ""}>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Clock className="h-4.5 w-4.5 text-amber-600" aria-hidden="true" />
              Pending Agent Proposals
            </h2>
            <Badge tone={pendingProposals.length > 0 ? "amber" : "emerald"}>
              {pendingProposals.length} pending review
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {pendingProposals.length === 0 ? (
            <p className="text-sm text-slate-500 py-2">
              All agent proposals have been reviewed. Agents can propose new options directly from <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">/agent/intake</code>.
            </p>
          ) : (
            pendingProposals.map((prop) => (
              <div
                key={prop.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="blue">{TAXONOMY_CATEGORY_LABELS[prop.category].singular}</Badge>
                    <span className="text-xs text-slate-600 font-mono">
                      Proposed by {prop.proposed_by_code || "AGENT"} ({prop.proposed_by_name || "Field Agent"})
                    </span>
                    {prop.is_broker_risk && (
                      <Badge tone="rose">
                        <ShieldAlert className="h-3 w-3" /> Broker Risk Flag
                      </Badge>
                    )}
                  </div>
                  <div className="text-base font-extrabold text-slate-900">{prop.label}</div>
                  {prop.description && (
                    <p className="text-xs text-slate-700">{prop.description}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    onClick={() => handleReview(prop, "approve")}
                    disabled={busyId !== null}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Approve & Publish
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleReview(prop, "reject")}
                    disabled={busyId !== null}
                  >
                    <XCircle className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                    Reject
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Category Tabs */}
      <div className="flex flex-wrap gap-2">
        {CATEGORIES.map((cat) => {
          const count = options.filter((o) => o.category === cat && o.status === "approved").length;
          const pendingCat = options.filter((o) => o.category === cat && o.status === "pending").length;
          const active = activeCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
                active
                  ? "border-emerald-700 bg-emerald-700 text-white"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Tag className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{TAXONOMY_CATEGORY_LABELS[cat].title}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                  active ? "bg-emerald-900 text-emerald-100" : "bg-slate-100 text-slate-600"
                }`}
              >
                {count}
              </span>
              {pendingCat > 0 && (
                <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-950">
                  +{pendingCat}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Category List Table */}
      <Card>
        <div tabIndex={0} role="region" aria-labelledby="taxonomy-table-caption" className="uix-table-region">
          <table className="uix-table-stack text-left text-sm">
            <caption id="taxonomy-table-caption" className="visually-hidden">
              {TAXONOMY_CATEGORY_LABELS[activeCategory].title}
            </caption>
            <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Option Label</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Status</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Source</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Updated</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf2ef]">
              {categoryItems.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/70">
                  <th className="px-4 py-3 font-semibold text-slate-900">
                    <div className="flex flex-wrap items-center gap-2">
                      <span>{item.label}</span>
                      {item.is_broker_risk && (
                        <Badge tone="rose">
                          <ShieldAlert className="h-3 w-3" /> Broker Risk
                        </Badge>
                      )}
                    </div>
                    {item.description && (
                      <div className="mt-0.5 text-xs font-normal text-slate-500">{item.description}</div>
                    )}
                  </th>
                  <td data-label="Status" className="px-4 py-3">
                    <Badge
                      tone={
                        item.status === "approved"
                          ? "emerald"
                          : item.status === "pending"
                          ? "amber"
                          : "rose"
                      }
                    >
                      {item.status}
                    </Badge>
                  </td>
                  <td data-label="Source" className="px-4 py-3 text-xs text-slate-600">
                    {item.proposed_by_code || "ADMIN"}
                  </td>
                  <td data-label="Updated" className="px-4 py-3 text-xs text-slate-500">
                    {formatDhakaDate(item.updated_at)}
                  </td>
                  <td data-label="Actions" className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      {item.status !== "approved" && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => handleReview(item, "approve")}
                          disabled={busyId !== null}
                        >
                          Approve
                        </Button>
                      )}
                      {item.status === "pending" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleReview(item, "reject")}
                          disabled={busyId !== null}
                        >
                          Reject
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingOpt(item);
                          setEditLabel(item.label);
                          setEditDesc(item.description ?? "");
                          setEditBrokerRisk(item.is_broker_risk);
                        }}
                        disabled={busyId !== null}
                        aria-label={`Edit ${item.label}`}
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDelete(item)}
                        disabled={busyId !== null}
                        aria-label={`Delete ${item.label}`}
                      >
                        <Trash2 className="h-4 w-4 text-rose-600" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Admin Create Option Modal */}
      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add Approved Taxonomy Option"
        description="Options created by Admin are immediately published across Agent, Vendor, and Buyer portals."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label htmlFor="tax-cat" className="block text-xs font-bold text-slate-700 mb-1">
              Category
            </label>
            <select
              id="tax-cat"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as TaxonomyCategory)}
              className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {TAXONOMY_CATEGORY_LABELS[c].title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="tax-label" className="block text-xs font-bold text-slate-700 mb-1">
              Option Name <span className="text-rose-600">*</span>
            </label>
            <input
              id="tax-label"
              required
              autoFocus
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder={TAXONOMY_CATEGORY_LABELS[newCategory].placeholder}
              className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="tax-desc" className="block text-xs font-bold text-slate-700 mb-1">
              Notes / Description <span className="font-normal text-slate-500">(optional)</span>
            </label>
            <textarea
              id="tax-desc"
              rows={2}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>
          {newCategory === "entity_classification" && (
            <label className="flex items-center gap-2 text-xs font-semibold text-rose-800 cursor-pointer">
              <input
                type="checkbox"
                checked={newBrokerRisk}
                onChange={(e) => setNewBrokerRisk(e.target.checked)}
                className="accent-rose-600"
              />
              Flag this classification as Broker / Trading Risk for Admin review
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={creating}>
              {creating ? "Publishing..." : "Create & Publish"}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Admin Edit Option Modal */}
      <ModalDialog
        open={Boolean(editingOpt)}
        onClose={() => setEditingOpt(null)}
        title={`Edit ${editingOpt ? TAXONOMY_CATEGORY_LABELS[editingOpt.category].singular : "Option"}`}
        description="Update label, description, or broker-risk flag while preserving approval status."
      >
        {editingOpt && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div>
              <label htmlFor="edit-tax-label" className="block text-xs font-bold text-slate-700 mb-1">
                Option Name <span className="text-rose-600">*</span>
              </label>
              <input
                id="edit-tax-label"
                required
                value={editLabel}
                onChange={(e) => setEditLabel(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-tax-desc" className="block text-xs font-bold text-slate-700 mb-1">
                Notes / Description
              </label>
              <textarea
                id="edit-tax-desc"
                rows={2}
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
            {editingOpt.category === "entity_classification" && (
              <label className="flex items-center gap-2 text-xs font-semibold text-rose-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editBrokerRisk}
                  onChange={(e) => setEditBrokerRisk(e.target.checked)}
                  className="accent-rose-600"
                />
                Flag this classification as Broker / Trading Risk
              </label>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setEditingOpt(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={savingEdit}>
                {savingEdit ? "Saving..." : "Save Option"}
              </Button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}

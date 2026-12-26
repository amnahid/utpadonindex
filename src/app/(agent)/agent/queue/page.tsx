"use client";

import * as React from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import {
  RefreshCw,
  Trash2,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Edit3,
  HardDrive,
  Sparkles,
} from "lucide-react";
import { getFieldDB, type DraftVisit } from "@/lib/pwa/db";
import {
  isAutoSyncEnabled,
  setAutoSyncEnabled,
  syncDraftVisit,
  validateDraftForSync,
} from "@/lib/pwa/sync";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent } from "@/components/ui/Card";

function PhotoThumb({ blob, alt }: { blob: Blob; alt: string }) {
  const [url, setUrl] = React.useState<string | null>(null);
  React.useEffect(() => {
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);

  if (!url) return <div className="h-12 w-16 rounded-lg bg-slate-200 animate-pulse" />;
  return (
    <img
      src={url}
      alt={alt}
      className="h-12 w-16 rounded-lg object-cover border border-slate-200 bg-slate-900"
    />
  );
}

export default function AgentQueuePage() {
  const [syncingAll, setSyncingAll] = React.useState(false);
  const [autoSync, setAutoSync] = React.useState(true);
  const [toast, setToast] = React.useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [quotaInfo, setQuotaInfo] = React.useState<{ usedMb: string; quotaMb: string } | null>(null);

  React.useEffect(() => {
    setAutoSync(isAutoSyncEnabled());
    if (navigator.storage?.estimate) {
      void navigator.storage.estimate().then((est) => {
        if (est.usage !== undefined && est.quota !== undefined) {
          setQuotaInfo({
            usedMb: (est.usage / (1024 * 1024)).toFixed(2),
            quotaMb: (est.quota / (1024 * 1024)).toFixed(0),
          });
        }
      });
    }
  }, []);

  const items =
    useLiveQuery(async () => {
      try {
        return await getFieldDB().draftVisits.orderBy("createdAt").reverse().toArray();
      } catch {
        return [] as DraftVisit[];
      }
    }, []) ?? [];

  const totalBlobKb = React.useMemo(() => {
    const bytes = items.reduce(
      (sum, item) => sum + item.photos.reduce((ps, p) => ps + (p.sizeBytes || p.blob.size), 0),
      0
    );
    return Math.round(bytes / 1024);
  }, [items]);

  async function handleSyncOne(item: DraftVisit) {
    setToast(null);
    const res = await syncDraftVisit(item);
    if (res.ok) {
      setToast({ tone: "ok", text: `Synced ${item.registered_name} → ${res.factoryCode}` });
    } else {
      setToast({ tone: "err", text: res.message });
    }
  }

  async function handleSyncAll() {
    setSyncingAll(true);
    setToast(null);
    const pending = items.filter((i) => i.status !== "synced");
    let okCount = 0;
    let blockedCount = 0;
    for (const item of pending) {
      const res = await syncDraftVisit(item);
      if (res.ok) okCount++;
      else blockedCount++;
    }
    setSyncingAll(false);
    setToast({
      tone: blockedCount > 0 && okCount === 0 ? "err" : "ok",
      text: `Sync complete: ${okCount} uploaded${blockedCount > 0 ? `, ${blockedCount} need attention` : ""}.`,
    });
  }

  async function handleDelete(id?: number) {
    if (!id) return;
    await getFieldDB().draftVisits.delete(id);
  }

  async function handleClearSynced() {
    const syncedIds = items
      .filter((i) => i.status === "synced" && i.id !== undefined)
      .map((i) => i.id!);
    if (syncedIds.length === 0) return;
    await getFieldDB().draftVisits.bulkDelete(syncedIds);
    setToast({ tone: "ok", text: `Cleared ${syncedIds.length} synced draft(s) from device.` });
  }

  function handleToggleAutoSync() {
    const next = !autoSync;
    setAutoSync(next);
    setAutoSyncEnabled(next);
  }

  const hasSynced = items.some((i) => i.status === "synced");
  const hasPending = items.some((i) => i.status !== "synced");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-950">Offline Sync Queue (IndexedDB)</h1>
          <p className="text-xs text-slate-600">
            Drafts and watermarked JPEG blobs stored locally via Dexie.js — resume anytime without losing photos.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {hasSynced && (
            <Button size="sm" variant="outline" onClick={handleClearSynced}>
              Clear Synced
            </Button>
          )}
          <Button size="sm" onClick={handleSyncAll} disabled={syncingAll || !hasPending}>
            <RefreshCw className={`h-3.5 w-3.5 ${syncingAll ? "animate-spin" : ""}`} aria-hidden="true" />
            Sync All Pending
          </Button>
        </div>
      </div>

      {/* Auto-sync & Storage Bar */}
      <Card>
        <CardContent className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-slate-700">
            <HardDrive className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
            <span>
              <strong>{totalBlobKb >= 1024 ? `${(totalBlobKb / 1024).toFixed(2)} MB` : `${totalBlobKb} KB`}</strong>{" "}
              queued photo blobs
              {quotaInfo && (
                <span className="text-slate-500">
                  {" "}
                  • Browser storage {quotaInfo.usedMb} / {quotaInfo.quotaMb} MB
                </span>
              )}
            </span>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={autoSync}
            onClick={handleToggleAutoSync}
            className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-700"
          >
            <Sparkles className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            <span>Auto-sync on reconnect</span>
            <span
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                autoSync ? "bg-emerald-600" : "bg-slate-300"
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                  autoSync ? "translate-x-4.5" : "translate-x-1"
                }`}
              />
            </span>
          </button>
        </CardContent>
      </Card>

      {toast && (
        <div
          role={toast.tone === "err" ? "alert" : "status"}
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            toast.tone === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {toast.text}
        </div>
      )}

      {items.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-800">Offline queue is empty.</p>
            <p className="text-xs text-slate-500">
              Save a draft from the Intake wizard to keep visits &amp; watermarked photos safely on this device.
            </p>
            <div className="pt-2">
              <Link
                href="/agent/intake"
                className="inline-flex items-center rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800"
              >
                Start New Visit
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const validation = validateDraftForSync(item);
            return (
              <Card key={item.id}>
                <CardContent className="p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-500">
                          {item.syncedFactoryCode || item.reviseFactoryCode || item.factoryCodeDraft}
                        </span>
                        {item.status === "synced" ? (
                          <Badge tone="emerald">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> Synced
                          </Badge>
                        ) : !validation.valid ? (
                          <Badge tone="amber">
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" /> Incomplete — Resume to Finish
                          </Badge>
                        ) : item.status === "failed" ? (
                          <Badge tone="rose">
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" /> Retry Needed
                          </Badge>
                        ) : (
                          <Badge tone="blue">
                            <Clock className="h-3 w-3" aria-hidden="true" /> {item.status}
                          </Badge>
                        )}
                        {item.reviseFactoryId && <Badge tone="slate">Revision Draft</Badge>}
                      </div>
                      <div className="text-sm font-bold text-slate-900 truncate">
                        {item.registered_name}
                      </div>
                      <div className="text-xs text-slate-500">
                        {item.industrial_cluster} • {item.photos.length} watermarked photo(s)
                      </div>
                      {!validation.valid && item.status !== "synced" && (
                        <div className="text-xs text-amber-800 font-medium">
                          Missing: {validation.missing.join(", ")}
                        </div>
                      )}
                      {item.errorMessage && (
                        <div className="text-xs text-rose-700 font-medium">{item.errorMessage}</div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {item.status !== "synced" && item.id !== undefined && (
                        <Link
                          href={`/agent/intake?draftId=${item.id}`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                          Resume &amp; Edit
                        </Link>
                      )}
                      {item.status !== "synced" && validation.valid && (
                        <Button size="sm" onClick={() => handleSyncOne(item)}>
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                          Sync
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDelete(item.id)}
                        aria-label="Delete draft"
                      >
                        <Trash2 className="h-4 w-4 text-rose-600" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>

                  {item.photos.length > 0 && (
                    <div className="flex flex-wrap gap-2 border-t border-[#edf2ef] pt-2.5">
                      {item.photos.map((p, idx) => (
                        <PhotoThumb
                          key={`${item.id}-${p.evidence_type}-${idx}`}
                          blob={p.blob}
                          alt={`${p.evidence_type} thumbnail`}
                        />
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

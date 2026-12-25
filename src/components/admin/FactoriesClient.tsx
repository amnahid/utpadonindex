"use client";

import * as React from "react";
import { MessageCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { ModalDialog } from "@/components/ui/ModalDialog";
import { BrokerRiskBadge, VerificationBadge } from "@/components/shared/VerificationBadge";
import type { FactoryWithContacts, WhatsAppRefreshLog } from "@/types/domain";
import { daysUntil, formatDhakaDateTime } from "@/lib/utils";

export function FactoriesClient({
  factories,
  initialLogs,
}: {
  factories: FactoryWithContacts[];
  initialLogs: WhatsAppRefreshLog[];
}) {
  const [filterStatus, setFilterStatus] = React.useState("all");
  const [logs, setLogs] = React.useState(initialLogs);
  const [logsOpen, setLogsOpen] = React.useState(false);
  const [triggering, setTriggering] = React.useState(false);
  const [banner, setBanner] = React.useState<string | null>(null);

  const visible =
    filterStatus === "all" ? factories : factories.filter((f) => f.status === filterStatus);

  async function triggerRefreshWave() {
    setTriggering(true);
    setBanner(null);
    const res = await fetch("/api/cron/whatsapp-refresh", { method: "POST" });
    const json = (await res.json()) as {
      ok?: boolean;
      count?: number;
      sent?: Array<{ factory_code: string; phone: string }>;
    };
    if (res.ok && json.ok) {
      setBanner(
        `Dispatched ${json.count ?? 0} Bangla/Banglish 60-day WhatsApp refresh template(s).`
      );
      if ((json.count ?? 0) > 0) {
        const now = new Date().toISOString();
        setLogs((prev) => [
          ...(json.sent ?? []).map((s, idx) => ({
            id: `wa-new-${Date.now()}-${idx}`,
            factory_id: "",
            factory_code: s.factory_code,
            factory_name: s.factory_code,
            contact_phone: s.phone,
            wa_message_id: `wamid.sim.${idx}`,
            direction: "outbound" as const,
            message_type: "template" as const,
            raw_content: "UtpadonIndex Verified 60-day capacity refresh template sent.",
            ai_parsed_update: null,
            created_at: now,
          })),
          ...prev,
        ]);
      }
    }
    setTriggering(false);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-950">Master UIX Factory Registry</h1>
          <p className="text-sm text-slate-600">
            Deduplicated ground-truth entity graph & 60-day WhatsApp freshness tracker.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setLogsOpen(true)}>
            <MessageCircle className="h-4 w-4 text-emerald-700" />
            WhatsApp Logs ({logs.length})
          </Button>
          <Button size="sm" onClick={triggerRefreshWave} disabled={triggering}>
            <RefreshCw className={`h-4 w-4 ${triggering ? "animate-spin" : ""}`} />
            {triggering ? "Sending Wave..." : "Run 60-Day Refresh Wave"}
          </Button>
        </div>
      </div>

      {banner && (
        <div role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
          {banner}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {["all", "approved", "pending_audit", "flagged_broker", "rejected"].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setFilterStatus(st)}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold capitalize cursor-pointer ${
              filterStatus === st
                ? "border-emerald-700 bg-emerald-700 text-white"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {st.replace("_", " ")}
          </button>
        ))}
      </div>

      <Card>
        <div tabIndex={0} role="region" aria-labelledby="master-uix-caption" className="uix-table-region">
          <table className="uix-table-stack text-left text-sm">
            <caption id="master-uix-caption" className="visually-hidden">
              Master UtpadonIndex factory entities
            </caption>
            <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Factory</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Sector & Cluster</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Status</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Broker Risk</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">60d Refresh</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf2ef]">
              {visible.map((f) => {
                const dueIn = daysUntil(f.next_refresh_due_at);
                return (
                  <tr key={f.id} className="hover:bg-slate-50/70">
                    <th className="px-4 py-3 font-semibold text-slate-900">
                      <span className="font-mono text-xs text-emerald-800 block">
                        {f.factory_code}
                      </span>
                      <span>{f.registered_name}</span>
                    </th>
                    <td data-label="Sector & Cluster" className="px-4 py-3 text-xs text-slate-600">
                      <div className="font-semibold text-slate-800">{f.primary_sector}</div>
                      <div>{f.industrial_cluster}</div>
                    </td>
                    <td data-label="Status" className="px-4 py-3">
                      <VerificationBadge status={f.status} />
                    </td>
                    <td data-label="Broker Risk" className="px-4 py-3">
                      <BrokerRiskBadge score={f.broker_risk_score} />
                    </td>
                    <td data-label="60d Refresh" className="px-4 py-3 text-xs">
                      {f.whatsapp_opt_in !== "Yes" ? (
                        <Badge tone="slate">Opted Out</Badge>
                      ) : dueIn <= 0 ? (
                        <Badge tone="amber">Due now ({dueIn}d)</Badge>
                      ) : (
                        <span className="text-slate-600 font-medium">In {dueIn} days</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <ModalDialog
        open={logsOpen}
        onClose={() => setLogsOpen(false)}
        title="WhatsApp 60-Day Refresh Logs"
        description="Outbound Bangla/Banglish Meta templates and Gemini-parsed inbound text/voice-note updates"
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
          {logs.map((log) => (
            <div
              key={log.id}
              className={`rounded-xl border p-3.5 text-xs ${
                log.direction === "inbound"
                  ? "border-emerald-200 bg-emerald-50/70"
                  : "border-slate-200 bg-slate-50"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2">
                  <Badge tone={log.direction === "inbound" ? "emerald" : "blue"}>
                    {log.direction} • {log.message_type}
                  </Badge>
                  <span className="font-mono font-bold text-slate-800">{log.factory_code}</span>
                </div>
                <span className="text-slate-500">{formatDhakaDateTime(log.created_at)}</span>
              </div>
              <p className="text-slate-800 leading-relaxed">{log.raw_content}</p>
              {log.ai_parsed_update && (
                <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-2.5 text-[11px] font-mono text-emerald-300">
                  {JSON.stringify(log.ai_parsed_update, null, 2)}
                </pre>
              )}
            </div>
          ))}
        </div>
      </ModalDialog>
    </div>
  );
}

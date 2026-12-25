"use client";

import { Download, Phone, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { ContactUnlockRecord } from "@/types/domain";
import { downloadCsv, formatDhakaDate } from "@/lib/utils";

export function UnlocksTableClient({ unlocks }: { unlocks: ContactUnlockRecord[] }) {
  function handleExport() {
    downloadCsv(
      `utpadonindex-unlocked-contacts-${new Date().toISOString().slice(0, 10)}.csv`,
      ["UIX Code", "Factory Name", "Sector", "Cluster", "Contact Name", "Designation", "Phone", "Email", "Unlocked At"],
      unlocks.map((u) => [
        u.factory_code,
        u.factory_name,
        u.primary_sector,
        u.industrial_cluster,
        u.full_name,
        u.designation,
        u.phone_e164,
        u.email,
        formatDhakaDate(u.unlocked_at),
      ])
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-950">Unlocked Procurement Contacts</h1>
          <p className="text-sm text-slate-600">
            Re-viewing or exporting already unlocked contacts costs 0 credits.
          </p>
        </div>
        <Button size="sm" onClick={handleExport} disabled={unlocks.length === 0}>
          <Download className="h-4 w-4" />
          Export CSV ({unlocks.length})
        </Button>
      </div>

      <Card>
        {unlocks.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-600">
            No contacts unlocked yet. Search factories to unlock verified procurement lines.
          </div>
        ) : (
          <div tabIndex={0} role="region" aria-labelledby="unlocks-caption" className="uix-table-region">
            <table className="uix-table-stack text-left text-sm">
              <caption id="unlocks-caption" className="visually-hidden">
                Unlocked verified procurement contacts
              </caption>
              <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3 border-b border-[#dde5e1]">Factory</th>
                  <th className="px-4 py-3 border-b border-[#dde5e1]">Contact</th>
                  <th className="px-4 py-3 border-b border-[#dde5e1]">Direct Phone / Email</th>
                  <th className="px-4 py-3 border-b border-[#dde5e1]">Unlocked</th>
                  <th className="px-4 py-3 border-b border-[#dde5e1]">Reach Out</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf2ef]">
                {unlocks.map((u) => {
                  const wa = u.phone_e164.replace(/[^\d]/g, "");
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <th className="px-4 py-3 font-semibold text-slate-900">
                        <span className="font-mono text-xs text-emerald-800 block">
                          {u.factory_code}
                        </span>
                        <span>{u.factory_name}</span>
                        <span className="block text-[11px] font-normal text-slate-500">
                          {u.industrial_cluster}
                        </span>
                      </th>
                      <td data-label="Contact" className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{u.full_name}</div>
                        <div className="text-xs text-slate-500">{u.designation}</div>
                      </td>
                      <td data-label="Phone / Email" className="px-4 py-3 font-mono text-xs">
                        <div>{u.phone_e164}</div>
                        <div className="text-slate-500">{u.email || "—"}</div>
                      </td>
                      <td data-label="Unlocked" className="px-4 py-3 text-xs text-slate-600">
                        {formatDhakaDate(u.unlocked_at)}
                      </td>
                      <td data-label="Reach Out" className="px-4 py-3">
                        <div className="flex gap-2">
                          <a
                            href={`tel:${u.phone_e164}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white"
                          >
                            <Phone className="h-3 w-3" /> Call
                          </a>
                          <a
                            href={`https://wa.me/${wa}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-900"
                          >
                            <MessageCircle className="h-3 w-3" /> WA
                          </a>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

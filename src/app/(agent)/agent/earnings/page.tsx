import { getCurrentSession } from "@/lib/auth";
import { listPayouts } from "@/lib/data/repository";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { formatBDT, formatDhakaDate } from "@/lib/utils";

export default async function AgentEarningsPage() {
  const session = await getCurrentSession();
  const payouts = await listPayouts(session?.user.id);

  const totalPaid = payouts
    .filter((p) => p.status === "paid")
    .reduce((sum, p) => sum + p.amount_bdt, 0);
  const totalPending = payouts
    .filter((p) => p.status === "pending" || p.status === "batched")
    .reduce((sum, p) => sum + p.amount_bdt, 0);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-extrabold text-slate-950">Agent Earnings & Payout Ledger</h1>
        <p className="text-xs text-slate-600">
          ৳250 per Admin-approved factory visit • Monthly bKash / bank release
        </p>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-500 font-medium">Approved Visits</div>
            <div className="mt-1 text-2xl font-extrabold text-slate-950 tabular-nums">
              {payouts.length}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-500 font-medium">Pending Payout</div>
            <div className="mt-1 text-2xl font-extrabold text-amber-700 tabular-nums">
              {formatBDT(totalPending)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-slate-500 font-medium">Total Paid</div>
            <div className="mt-1 text-2xl font-extrabold text-emerald-700 tabular-nums">
              {formatBDT(totalPaid)}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="earnings-table-caption"
          className="uix-table-region"
        >
          <table className="uix-table-stack text-left text-sm">
            <caption id="earnings-table-caption" className="visually-hidden">
              Agent payout ledger per approved factory visit
            </caption>
            <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Factory</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Amount</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Phone Audit</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Status</th>
                <th className="px-4 py-3 border-b border-[#dde5e1]">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf2ef]">
              {payouts.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/70">
                  <th className="px-4 py-3 font-semibold text-slate-900">
                    <span className="font-mono text-xs text-emerald-800 mr-1.5">
                      {p.factory_code}
                    </span>
                    {p.factory_name}
                  </th>
                  <td data-label="Amount" className="px-4 py-3 font-bold tabular-nums">
                    {formatBDT(p.amount_bdt)}
                  </td>
                  <td data-label="Phone Audit" className="px-4 py-3">
                    {p.phone_audit_required ? (
                      <Badge
                        tone={
                          p.phone_audit_status === "passed"
                            ? "emerald"
                            : p.phone_audit_status === "failed"
                            ? "rose"
                            : "amber"
                        }
                      >
                        10% Sample: {p.phone_audit_status}
                      </Badge>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                  <td data-label="Status" className="px-4 py-3">
                    <Badge
                      tone={
                        p.status === "paid"
                          ? "emerald"
                          : p.status === "held"
                          ? "rose"
                          : "amber"
                      }
                    >
                      {p.status}
                    </Badge>
                  </td>
                  <td data-label="Date" className="px-4 py-3 text-xs text-slate-600">
                    {formatDhakaDate(p.paid_at || p.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

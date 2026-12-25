import { CheckCircle2, Clock, AlertTriangle, ShieldAlert, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import type { VerificationStatus } from "@/types/domain";

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  switch (status) {
    case "approved":
      return (
        <Badge tone="emerald">
          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
          Verified Direct
        </Badge>
      );
    case "pending_audit":
      return (
        <Badge tone="amber">
          <Clock className="h-3 w-3" aria-hidden="true" />
          Pending Audit
        </Badge>
      );
    case "flagged_broker":
      return (
        <Badge tone="rose">
          <ShieldAlert className="h-3 w-3" aria-hidden="true" />
          Flagged Broker
        </Badge>
      );
    case "rejected":
      return (
        <Badge tone="rose">
          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
          Re-visit Required
        </Badge>
      );
    case "needs_refresh":
      return (
        <Badge tone="blue">
          <RefreshCw className="h-3 w-3" aria-hidden="true" />
          Needs Refresh
        </Badge>
      );
  }
}

export function BrokerRiskBadge({ score }: { score: number }) {
  const pct = Math.round(score * 100);
  if (score >= 0.5) {
    return (
      <Badge tone="rose">
        <ShieldAlert className="h-3 w-3" aria-hidden="true" />
        High Broker Risk ({score.toFixed(2)})
      </Badge>
    );
  }
  if (score >= 0.25) {
    return (
      <Badge tone="amber">
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
        Medium Risk ({score.toFixed(2)})
      </Badge>
    );
  }
  return (
    <Badge tone="emerald">
      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
      Direct Plant ({pct}% risk)
    </Badge>
  );
}

import Link from "next/link";
import { ShieldOff, ArrowLeft } from "lucide-react";
import { Card, CardContent } from "@/components/ui/Card";
import { getPermissionLabel } from "@/lib/rbac";
import type { PermissionKey } from "@/types/domain";

export function PermissionDeniedCard({
  requiredPermission,
  title = "Permission Required",
}: {
  requiredPermission: PermissionKey;
  title?: string;
}) {
  return (
    <Card className="border-amber-300 bg-amber-50/40 max-w-2xl mx-auto mt-8">
      <CardContent className="p-8 text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-800 border border-amber-200">
          <ShieldOff className="h-6 w-6" aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-extrabold text-slate-950">{title}</h1>
          <p className="text-sm text-slate-600">
            Your assigned server roles do not include{" "}
            <strong className="text-slate-900">{getPermissionLabel(requiredPermission)}</strong>{" "}
            (<code className="font-mono text-xs bg-white px-1.5 py-0.5 rounded border border-amber-200">{requiredPermission}</code>).
          </p>
          <p className="text-xs text-slate-500">
            Ask a Super Admin to grant this permission to one of your roles under Roles &amp; Permissions.
          </p>
        </div>
        <Link
          href="/admin"
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Executive Overview
        </Link>
      </CardContent>
    </Card>
  );
}

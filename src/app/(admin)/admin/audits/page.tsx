import { listFactories } from "@/lib/data/repository";
import { getCurrentSession } from "@/lib/auth";
import { AuditQueueClient } from "@/components/admin/AuditQueueClient";

export default async function AdminAuditsPage() {
  const session = await getCurrentSession();
  const pending = await listFactories(
    { status: "pending_audit", includeEvidence: true },
    { userId: session?.user.id ?? null, role: "admin" }
  );

  return <AuditQueueClient initialFactories={pending} />;
}

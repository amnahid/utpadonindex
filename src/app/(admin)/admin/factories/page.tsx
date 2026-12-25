import { listFactories, listWhatsAppLogs } from "@/lib/data/repository";
import { getCurrentSession } from "@/lib/auth";
import { FactoriesClient } from "@/components/admin/FactoriesClient";

export default async function AdminFactoriesPage() {
  const session = await getCurrentSession();
  const [factories, logs] = await Promise.all([
    listFactories({ status: "all" }, { userId: session?.user.id ?? null, role: "admin" }),
    listWhatsAppLogs(),
  ]);

  return <FactoriesClient factories={factories} initialLogs={logs} />;
}

import { getCurrentSession } from "@/lib/auth";
import { listFactories, listInspections } from "@/lib/data/repository";
import { InspectionsClient } from "@/components/buyer/InspectionsClient";

export default async function BuyerInspectionsPage({
  searchParams,
}: {
  searchParams: Promise<{ factoryId?: string }>;
}) {
  const sp = await searchParams;
  const session = await getCurrentSession();
  const [factories, inspections] = await Promise.all([
    listFactories({ status: "approved" }, { userId: session?.user.id ?? null, role: "buyer" }),
    listInspections(session?.user.role === "admin" ? undefined : session?.user.id),
  ]);

  return (
    <InspectionsClient
      factories={factories}
      initialInspections={inspections}
      preselectedFactoryId={sp.factoryId}
    />
  );
}

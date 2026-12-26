import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { findNearbyFactoriesForAgent, getGroupedTaxonomies } from "@/lib/data/repository";
import { RadarClient } from "@/components/agent/RadarClient";

export const dynamic = "force-dynamic";

export default async function AgentRadarPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login?next=/agent/radar");

  const [taxonomies, initialFactories] = await Promise.all([
    getGroupedTaxonomies({
      viewerRole: session.user.role,
      viewerUserId: session.user.id,
    }),
    findNearbyFactoriesForAgent({ limit: 30 }),
  ]);

  return (
    <RadarClient
      clusters={taxonomies.industrial_clusters.map((c) => c.label)}
      initialFactories={initialFactories}
      taxonomies={taxonomies}
      defaultCluster={session.user.primary_cluster ?? ""}
    />
  );
}

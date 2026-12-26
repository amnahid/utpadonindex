import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import {
  getAgentDashboardData,
  getAgentProfile,
  getGroupedTaxonomies,
} from "@/lib/data/repository";
import { AgentProfileClient } from "@/components/agent/AgentProfileClient";

export const dynamic = "force-dynamic";

export default async function AgentProfilePage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login?next=/agent/profile");

  const [profile, taxonomies, dashboard] = await Promise.all([
    getAgentProfile(session.user.id),
    getGroupedTaxonomies({
      viewerRole: session.user.role,
      viewerUserId: session.user.id,
    }),
    getAgentDashboardData(session.user.id),
  ]);

  return (
    <AgentProfileClient
      initialProfile={profile ?? session.user}
      clusters={taxonomies.industrial_clusters.map((c) => c.label)}
      approvedVisits={dashboard.earnings.approvedVisits}
      completedInspections={dashboard.earnings.completedInspections}
    />
  );
}

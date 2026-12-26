import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { getPlatformSettings, listAgentInspections } from "@/lib/data/repository";
import { AgentInspectionsClient } from "@/components/agent/AgentInspectionsClient";

export const dynamic = "force-dynamic";

export default async function AgentInspectionsPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login?next=/agent/inspections");

  const [inspections, settings] = await Promise.all([
    listAgentInspections(session.user.id),
    getPlatformSettings(),
  ]);

  return (
    <AgentInspectionsClient
      initialInspections={inspections}
      agentCode={session.user.agent_code ?? "UIX-AGT-04"}
      bonusBdt={settings.inspection_payout_bdt}
    />
  );
}

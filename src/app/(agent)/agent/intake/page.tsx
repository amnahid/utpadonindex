import { getCurrentSession } from "@/lib/auth";
import { getGroupedTaxonomies } from "@/lib/data/repository";
import { IntakeWizard } from "@/components/intake/IntakeWizard";

export default async function AgentIntakePage() {
  const session = await getCurrentSession();
  const taxonomies = await getGroupedTaxonomies({
    viewerRole: session?.user.role ?? "agent",
    viewerUserId: session?.user.id ?? null,
  });

  return (
    <IntakeWizard
      agentCode={session?.user.agent_code || "UIX-AGT-04"}
      initialTaxonomies={taxonomies}
    />
  );
}

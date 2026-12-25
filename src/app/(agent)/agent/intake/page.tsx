import { getCurrentSession } from "@/lib/auth";
import { IntakeWizard } from "@/components/intake/IntakeWizard";

export default async function AgentIntakePage() {
  const session = await getCurrentSession();
  return <IntakeWizard agentCode={session?.user.agent_code || "UIX-AGT-04"} />;
}

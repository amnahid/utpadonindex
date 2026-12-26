import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { getAgentDashboardData } from "@/lib/data/repository";
import { AgentDashboardClient } from "@/components/agent/AgentDashboardClient";

export const dynamic = "force-dynamic";

export default async function AgentDashboardPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login?next=/agent");

  const data = await getAgentDashboardData(session.user.id);
  return <AgentDashboardClient data={data} />;
}

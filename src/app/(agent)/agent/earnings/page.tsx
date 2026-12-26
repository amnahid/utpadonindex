import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { getAgentProfile, getPlatformSettings, listPayouts } from "@/lib/data/repository";
import { AgentEarningsClient } from "@/components/agent/AgentEarningsClient";

export const dynamic = "force-dynamic";

export default async function AgentEarningsPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login?next=/agent/earnings");

  const [payouts, settings, profile] = await Promise.all([
    listPayouts(session.user.id),
    getPlatformSettings(),
    getAgentProfile(session.user.id),
  ]);

  return <AgentEarningsClient payouts={payouts} settings={settings} profile={profile} />;
}

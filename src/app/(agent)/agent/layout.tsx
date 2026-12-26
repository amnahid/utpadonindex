import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { getAgentNavCounts } from "@/lib/data/repository";
import { DemoBanner } from "@/components/shared/DemoBanner";
import { AgentShellClient } from "@/components/intake/AgentShellClient";

export const dynamic = "force-dynamic";

export default async function AgentLayout({ children }: { children: React.ReactNode }) {
  const session = await getCurrentSession();
  if (!session) redirect("/login?next=/agent");

  const navCounts = await getAgentNavCounts(session.user.id);

  return (
    <>
      <DemoBanner currentRole={session.user.role} isDemoMode={session.isDemoMode} />
      <AgentShellClient user={session.user} navCounts={navCounts}>
        {children}
      </AgentShellClient>
    </>
  );
}

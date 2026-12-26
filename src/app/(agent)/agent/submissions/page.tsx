import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { listAgentSubmissions } from "@/lib/data/repository";
import { SubmissionsClient } from "@/components/agent/SubmissionsClient";

export const dynamic = "force-dynamic";

export default async function AgentSubmissionsPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login?next=/agent/submissions");

  const { factories, proposals } = await listAgentSubmissions(session.user.id);
  return <SubmissionsClient initialFactories={factories} initialProposals={proposals} />;
}

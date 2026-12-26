import { getCurrentSession } from "@/lib/auth";
import {
  getAgentFactoryForRevision,
  getGroupedTaxonomies,
  getPlatformSettings,
} from "@/lib/data/repository";
import { IntakeWizard } from "@/components/intake/IntakeWizard";

export const dynamic = "force-dynamic";

export default async function AgentIntakePage({
  searchParams,
}: {
  searchParams: Promise<{ draftId?: string; reviseId?: string; mode?: string }>;
}) {
  const session = await getCurrentSession();
  const params = await searchParams;

  const [taxonomies, settings, revisionFactory] = await Promise.all([
    getGroupedTaxonomies({
      viewerRole: session?.user.role ?? "agent",
      viewerUserId: session?.user.id ?? null,
    }),
    getPlatformSettings(),
    params.reviseId && session
      ? getAgentFactoryForRevision(
          params.reviseId,
          session.user.id,
          session.user.role === "admin"
        )
      : Promise.resolve(null),
  ]);

  const parsedDraftId = params.draftId ? Number(params.draftId) : undefined;
  const draftId =
    typeof parsedDraftId === "number" && Number.isFinite(parsedDraftId) && parsedDraftId > 0
      ? parsedDraftId
      : undefined;

  return (
    <IntakeWizard
      agentCode={session?.user.agent_code || "UIX-AGT-04"}
      initialTaxonomies={taxonomies}
      settings={settings}
      draftId={draftId}
      initialRevisionFactory={revisionFactory}
      revisionMode={params.mode === "refresh" ? "refresh" : "fix"}
    />
  );
}

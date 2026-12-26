import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import {
  listActiveAgents,
  recordAdminAuditLog,
  updateInspectionRequest,
} from "@/lib/data/repository";

const PatchInspectionSchema = z.object({
  assignedAgentId: z.string().min(2).nullable().optional(),
  status: z.enum(["requested", "assigned", "in_progress", "completed", "cancelled"]).optional(),
  reportUrl: z
    .string()
    .trim()
    .nullable()
    .optional()
    .refine(
      (val) => {
        if (!val) return true;
        try {
          const parsed = new URL(val);
          return parsed.protocol === "http:" || parsed.protocol === "https:";
        } catch {
          return false;
        }
      },
      { message: "Report URL must be a valid http:// or https:// link." }
    ),
  checklistNotes: z.string().max(1500).nullable().optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission("inspections.manage");
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = PatchInspectionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: parsed.error.issues[0]?.message || "Invalid inspection update." },
      { status: 400 }
    );
  }

  if (parsed.data.assignedAgentId) {
    const activeAgents = await listActiveAgents();
    if (!activeAgents.some((a) => a.id === parsed.data.assignedAgentId)) {
      return NextResponse.json(
        { ok: false, message: "Selected field agent does not exist or is suspended." },
        { status: 400 }
      );
    }
  }

  const result = await updateInspectionRequest({
    id,
    assignedAgentId: parsed.data.assignedAgentId,
    status: parsed.data.status,
    reportUrl: parsed.data.reportUrl,
    checklistNotes: parsed.data.checklistNotes,
  });

  if (!result.ok) {
    return NextResponse.json({ ok: false, message: result.message }, { status: result.status });
  }

  await recordAdminAuditLog({
    actorId: auth.session.user.id,
    actorName: auth.session.user.full_name,
    action: "inspection.updated",
    targetType: "inspection",
    targetId: result.inspection.id,
    targetLabel: `${result.inspection.factory_code || result.inspection.factory_id} → ${result.inspection.status}`,
    metadata: {
      assigned_agent_code: result.inspection.assigned_agent_code,
      status: result.inspection.status,
      has_report_url: Boolean(result.inspection.report_url),
    },
  });

  return NextResponse.json({ ok: true, inspection: result.inspection });
}

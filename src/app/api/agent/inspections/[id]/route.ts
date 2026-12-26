import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth";
import { updateAgentInspection } from "@/lib/data/repository";

const ChecklistItemSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  result: z.enum(["pass", "flag", "na"]),
  note: z.string().max(400).optional(),
});

const PhotoItemSchema = z.object({
  storage_path: z.string().min(3),
  preview_url: z.string().optional(),
  caption: z.string().max(200).optional(),
  captured_at: z.string().min(1),
});

const PatchSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("check_in"),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    accuracyM: z.number().positive(),
  }),
  z.object({
    action: z.literal("complete"),
    reportSummary: z.string().min(10).max(4000),
    reportChecklist: z.array(ChecklistItemSchema).default([]),
    reportPhotos: z.array(PhotoItemSchema).default([]),
    reportUrl: z.string().url().optional().or(z.literal("")),
  }),
]);

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getCurrentSession();
  if (!session || (session.user.role !== "agent" && session.user.role !== "admin")) {
    return NextResponse.json({ ok: false, message: "Agent authorization required." }, { status: 401 });
  }

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = PatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: parsed.error.issues[0]?.message || "Invalid inspection update." },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const result = await updateAgentInspection({
    inspectionId: id,
    agent: session.user,
    action: data.action,
    ...(data.action === "check_in"
      ? { lat: data.lat, lng: data.lng, accuracyM: data.accuracyM }
      : {
          reportSummary: data.reportSummary,
          reportChecklist: data.reportChecklist,
          reportPhotos: data.reportPhotos,
          reportUrl: data.reportUrl || null,
        }),
  });

  if (!result.ok) {
    return NextResponse.json({ ok: false, message: result.message }, { status: result.status });
  }

  return NextResponse.json({
    ok: true,
    inspection: result.inspection,
    bonusCreditedBdt: result.bonusCreditedBdt ?? 0,
  });
}

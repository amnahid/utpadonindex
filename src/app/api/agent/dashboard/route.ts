import { NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth";
import { getAgentDashboardData } from "@/lib/data/repository";

export async function GET() {
  const session = await getCurrentSession();
  if (!session || (session.user.role !== "agent" && session.user.role !== "admin")) {
    return NextResponse.json({ ok: false, message: "Agent authorization required." }, { status: 401 });
  }

  const data = await getAgentDashboardData(session.user.id);
  return NextResponse.json({ ok: true, dashboard: data });
}

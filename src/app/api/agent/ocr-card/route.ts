import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth";
import { extractCardOrSignboardOcr } from "@/lib/ai/gemini";

const Schema = z.object({
  imageBase64: z.string().min(20).max(5_000_000),
  mimeType: z.string().default("image/jpeg"),
  photoType: z.enum(["visiting_card", "gate_photo"]),
  factoryNameHint: z.string().max(160).optional(),
});

export async function POST(request: NextRequest) {
  const session = await getCurrentSession();
  if (!session || (session.user.role !== "agent" && session.user.role !== "admin")) {
    return NextResponse.json({ ok: false, message: "Agent authorization required." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = Schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: "Invalid image payload for OCR extraction." },
      { status: 400 }
    );
  }

  const suggestion = await extractCardOrSignboardOcr(parsed.data);
  return NextResponse.json({ ok: true, suggestion });
}

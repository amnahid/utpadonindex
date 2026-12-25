import { NextResponse, type NextRequest } from "next/server";
import { getCurrentSession } from "@/lib/auth";
import { parseRfqRequirements } from "@/lib/ai/gemini";
import { matchFactoriesByRfq } from "@/lib/data/repository";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const session = await getCurrentSession();
  const viewer = {
    userId: session?.user.id ?? null,
    role: session?.user.role ?? ("buyer" as const),
  };

  let rfqText = "";
  let attachment: { base64: string; mimeType: string } | undefined;

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    rfqText = String(form.get("rfqText") ?? "");
    const file = form.get("file");
    if (file instanceof File && file.size > 0 && file.size <= 4 * 1024 * 1024) {
      const buf = Buffer.from(await file.arrayBuffer());
      attachment = { base64: buf.toString("base64"), mimeType: file.type || "application/pdf" };
      if (!rfqText.trim()) rfqText = `Uploaded tech-pack file: ${file.name}`;
    }
  } else {
    const json = (await request.json().catch(() => ({}))) as { rfqText?: string };
    rfqText = json.rfqText ?? "";
  }

  if (!rfqText.trim() && !attachment) {
    return NextResponse.json(
      { ok: false, message: "Please paste an RFQ description or upload a tech-pack file." },
      { status: 400 }
    );
  }

  const requirements = await parseRfqRequirements(rfqText, attachment);
  const matches = await matchFactoriesByRfq(requirements, rfqText, viewer);

  return NextResponse.json({
    ok: true,
    requirements,
    matches,
  });
}

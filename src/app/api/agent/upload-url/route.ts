import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentSession } from "@/lib/auth";
import { isSupabaseAdminConfigured } from "@/lib/supabase/config";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const Schema = z.object({
  factoryCode: z.string().min(3).max(40),
  fileType: z.enum(["gate_photo", "floor_photo", "visiting_card", "certificate", "inspection_photo"]),
});

/**
 * Generates a short-lived Supabase Signed Upload URL so the Field Agent PWA uploads
 * watermarked JPEGs directly to Supabase Storage, bypassing Vercel's 4.5 MB limit.
 */
export async function POST(request: NextRequest) {
  const session = await getCurrentSession();
  if (!session || (session.user.role !== "agent" && session.user.role !== "admin")) {
    return NextResponse.json({ ok: false, message: "Agent authorization required." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = Schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, message: "Invalid upload request." }, { status: 400 });
  }

  const safeCode = parsed.data.factoryCode.replace(/[^a-zA-Z0-9_-]/g, "");
  const storagePath = `${safeCode}/${parsed.data.fileType}-${Date.now()}.jpg`;

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase.storage
      .from("uix-evidence-raw")
      .createSignedUploadUrl(storagePath);

    if (error || !data) {
      return NextResponse.json(
        { ok: false, message: error?.message || "Failed to generate signed upload URL." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      mode: "supabase_signed_url",
      storagePath,
      signedUrl: data.signedUrl,
      token: data.token,
    });
  }

  return NextResponse.json({
    ok: true,
    mode: "demo",
    storagePath,
    signedUrl: null,
  });
}

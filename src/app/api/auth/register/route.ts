import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getHomePathForRole } from "@/lib/auth";
import { isSupabaseAdminConfigured, isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const RegisterSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required.").max(120),
  companyName: z.string().trim().min(2, "Company name is required.").max(160),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters."),
  // Never allow self-assigning 'admin' from public signup
  role: z.enum(["buyer", "vendor", "agent"]),
});

function resolvePublicOrigin(request: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  const isReqLocal =
    request.nextUrl.hostname === "localhost" || request.nextUrl.hostname === "127.0.0.1";

  if (configured && (isReqLocal || !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(configured))) {
    return configured;
  }

  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  if (forwardedHost) {
    const isForwardedLocal = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(forwardedHost);
    const forwardedProto =
      request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
      (isForwardedLocal ? "http" : "https");
    return `${forwardedProto}://${forwardedHost}`;
  }

  return request.nextUrl.origin;
}

export async function POST(request: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        error: "SUPABASE_NOT_CONFIGURED",
        message:
          "Supabase Auth is not connected yet. Add NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY to .env.local (or Vercel Environment Variables).",
      },
      { status: 503 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = RegisterSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: parsed.error.issues[0]?.message || "Invalid registration details." },
      { status: 400 }
    );
  }

  const dataInput = parsed.data;
  const origin = resolvePublicOrigin(request);
  const emailRedirectTo = `${origin}/api/auth/callback`;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email: dataInput.email.toLowerCase(),
    password: dataInput.password,
    options: {
      emailRedirectTo,
      data: {
        full_name: dataInput.fullName,
        company_name: dataInput.companyName,
        phone: dataInput.phone || null,
        role: dataInput.role,
      },
    },
  });

  if (error || !data.user) {
    return NextResponse.json(
      { ok: false, message: error?.message || "Could not create account." },
      { status: 400 }
    );
  }

  // Ensure profile + credit_wallet exist even if trigger migration wasn't run yet
  if (isSupabaseAdminConfigured()) {
    const admin = createSupabaseAdminClient();
    const agentCode =
      dataInput.role === "agent"
        ? `UIX-AGT-${String(Date.now()).slice(-4)}`
        : null;

    await admin.from("profiles").upsert(
      {
        id: data.user.id,
        role: dataInput.role,
        full_name: dataInput.fullName,
        company_name: dataInput.companyName,
        phone: dataInput.phone || null,
        agent_code: agentCode,
        is_active: true,
      },
      { onConflict: "id", ignoreDuplicates: true }
    );

    await admin.from("credit_wallets").upsert(
      {
        user_id: data.user.id,
        balance: 0,
        subscription_tier: "free",
      },
      { onConflict: "user_id", ignoreDuplicates: true }
    );
  }

  return NextResponse.json({
    ok: true,
    needsEmailConfirmation: !data.session,
    role: dataInput.role,
    redirectTo: getHomePathForRole(dataInput.role),
  });
}

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getHomePathForRole, isValidRole } from "@/lib/auth";
import { isSupabaseAdminConfigured, isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { UserRole } from "@/types/domain";

const LoginSchema = z.object({
  email: z.string().email("Enter a valid email address."),
  password: z.string().min(6, "Password must be at least 6 characters."),
});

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
  const parsed = LoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: parsed.error.issues[0]?.message || "Invalid credentials." },
      { status: 400 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email.trim().toLowerCase(),
    password: parsed.data.password,
  });

  if (error || !data.user) {
    return NextResponse.json(
      { ok: false, message: error?.message || "Invalid email or password." },
      { status: 401 }
    );
  }

  // Fetch user role & active status from public.profiles (never trust user_metadata for admin)
  let role: UserRole = "vendor";
  let isActive = true;
  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_active")
    .eq("id", data.user.id)
    .maybeSingle();

  if (profile) {
    if (isValidRole(profile.role)) role = profile.role;
    if (profile.is_active === false) isActive = false;
  } else if (isSupabaseAdminConfigured()) {
    const admin = createSupabaseAdminClient();
    const { data: adminProfile } = await admin
      .from("profiles")
      .select("role, is_active")
      .eq("id", data.user.id)
      .maybeSingle();
    if (adminProfile) {
      if (isValidRole(adminProfile.role)) role = adminProfile.role;
      if (adminProfile.is_active === false) isActive = false;
    }
  } else {
    const metaRole = data.user.user_metadata?.role;
    if (metaRole === "agent" || metaRole === "vendor" || metaRole === "buyer") {
      role = metaRole;
    }
  }

  if (!isActive) {
    await supabase.auth.signOut();
    return NextResponse.json(
      {
        ok: false,
        error: "ACCOUNT_SUSPENDED",
        message:
          "Your account has been suspended by an administrator. Contact UtpadonIndex operations for assistance.",
      },
      { status: 403 }
    );
  }

  return NextResponse.json({
    ok: true,
    role,
    redirectTo: getHomePathForRole(role),
  });
}

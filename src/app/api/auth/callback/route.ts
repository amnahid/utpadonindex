import { NextResponse, type NextRequest } from "next/server";
import { getHomePathForRole, isValidRole } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const next = request.nextUrl.searchParams.get("next");

  if (!isSupabaseConfigured() || !code) {
    return NextResponse.redirect(new URL("/login?error=callback_failed", request.url));
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.user) {
    return NextResponse.redirect(new URL("/login?error=callback_failed", request.url));
  }

  if (next && next.startsWith("/")) {
    return NextResponse.redirect(new URL(next, request.url));
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", data.user.id)
    .maybeSingle();

  const role = isValidRole(profile?.role)
    ? profile.role
    : isValidRole(data.user.user_metadata?.role)
    ? data.user.user_metadata.role
    : "vendor";

  return NextResponse.redirect(new URL(getHomePathForRole(role), request.url));
}

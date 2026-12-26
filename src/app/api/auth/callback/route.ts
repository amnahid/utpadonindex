import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { getHomePathForRole, isValidRole } from "@/lib/auth";
import { isSupabaseAdminConfigured, isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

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

export async function GET(request: NextRequest) {
  const origin = resolvePublicOrigin(request);
  const code = request.nextUrl.searchParams.get("code");
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const type = request.nextUrl.searchParams.get("type") as EmailOtpType | null;
  const next = request.nextUrl.searchParams.get("next");

  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(`${origin}/login?error=callback_failed`);
  }

  const supabase = await createSupabaseServerClient();
  let user = null;

  if (tokenHash && type) {
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    });
    if (error || !data.user) {
      return NextResponse.redirect(`${origin}/login?error=callback_failed`);
    }
    user = data.user;
  } else if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data.user) {
      return NextResponse.redirect(`${origin}/login?error=callback_failed`);
    }
    user = data.user;
  } else {
    return NextResponse.redirect(`${origin}/login?error=callback_failed`);
  }

  if (next && next.startsWith("/") && !next.startsWith("//")) {
    return NextResponse.redirect(`${origin}${next}`);
  }

  let { data: profile } = await supabase
    .from("profiles")
    .select("role, is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile && isSupabaseAdminConfigured()) {
    const admin = createSupabaseAdminClient();
    const { data: adminProfile } = await admin
      .from("profiles")
      .select("role, is_active")
      .eq("id", user.id)
      .maybeSingle();
    profile = adminProfile;
  }

  if (profile && profile.is_active === false) {
    await supabase.auth.signOut();
    return NextResponse.redirect(`${origin}/login?error=suspended`);
  }

  const metaRole = user.user_metadata?.role;
  const safeMetaRole =
    metaRole === "agent" || metaRole === "vendor" || metaRole === "buyer" ? metaRole : "vendor";
  const role = isValidRole(profile?.role) ? profile.role : safeMetaRole;

  return NextResponse.redirect(`${origin}${getHomePathForRole(role)}`);
}

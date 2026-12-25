import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { DEMO_ROLE_COOKIE, getHomePathForRole, isValidRole } from "@/lib/auth";
import { isDemoModeEnabled } from "@/lib/supabase/config";

const Schema = z.object({
  role: z.enum(["agent", "admin", "vendor", "buyer"]),
});

export async function POST(request: NextRequest) {
  if (!isDemoModeEnabled()) {
    return NextResponse.json(
      { ok: false, message: "Demo login is disabled. Please sign in with your email and password." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = Schema.safeParse(body);
  if (!parsed.success || !isValidRole(parsed.data.role)) {
    return NextResponse.json({ ok: false, message: "Invalid role." }, { status: 400 });
  }

  const res = NextResponse.json({
    ok: true,
    role: parsed.data.role,
    redirectTo: getHomePathForRole(parsed.data.role),
  });
  res.cookies.set(DEMO_ROLE_COOKIE, parsed.data.role, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}

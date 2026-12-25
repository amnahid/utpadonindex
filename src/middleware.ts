import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

const ROLE_ROUTE_MAP: Array<{ prefix: string; allowed: string[] }> = [
  { prefix: "/agent", allowed: ["agent", "admin"] },
  { prefix: "/admin", allowed: ["admin"] },
  { prefix: "/vendor", allowed: ["vendor", "admin"] },
  { prefix: "/buyer", allowed: ["buyer", "admin"] },
];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const matched = ROLE_ROUTE_MAP.find((r) => pathname.startsWith(r.prefix));

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const hasSupabase = Boolean(
    supabaseUrl &&
      supabaseAnonKey &&
      supabaseUrl.startsWith("https://") &&
      !supabaseUrl.includes("xxxx.supabase.co") &&
      supabaseAnonKey.length > 20
  );

  if (hasSupabase) {
    let response = NextResponse.next({ request });
    const supabase = createServerClient(supabaseUrl!, supabaseAnonKey!, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    });

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (matched) {
      if (!user) {
        const loginUrl = new URL("/login", request.url);
        loginUrl.searchParams.set("next", pathname);
        return NextResponse.redirect(loginUrl);
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle();

      const role = profile?.role ?? (user.user_metadata?.role as string | undefined) ?? "vendor";
      if (!matched.allowed.includes(role)) {
        const loginUrl = new URL("/login", request.url);
        loginUrl.searchParams.set("error", "unauthorized");
        loginUrl.searchParams.set("next", pathname);
        return NextResponse.redirect(loginUrl);
      }
    }

    return response;
  }

  // Strictly opt-in Demo Mode fallback (only when ENABLE_DEMO_MODE === "true")
  const demoEnabled = process.env.ENABLE_DEMO_MODE === "true";
  if (matched) {
    if (!demoEnabled) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }

    const demoRole = request.cookies.get("uix_demo_role")?.value;
    if (!demoRole) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
    if (!matched.allowed.includes(demoRole)) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      loginUrl.searchParams.set("switch", matched.allowed[0]);
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/agent/:path*", "/admin/:path*", "/vendor/:path*", "/buyer/:path*"],
};

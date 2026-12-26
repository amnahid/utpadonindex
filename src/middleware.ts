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
        .select("role, is_active")
        .eq("id", user.id)
        .maybeSingle();

      if (profile && profile.is_active === false) {
        const loginUrl = new URL("/login", request.url);
        loginUrl.searchParams.set("error", "suspended");
        return NextResponse.redirect(loginUrl);
      }

      // Never fall back to user-editable user_metadata.role === "admin"
      const metaRole = user.user_metadata?.role as string | undefined;
      const safeMetaRole =
        metaRole === "agent" || metaRole === "vendor" || metaRole === "buyer" ? metaRole : "vendor";
      const role = profile?.role ?? safeMetaRole;

      let allowedByAuthz = false;
      let hasExplicitRoles = false;

      // Check Discord-style RBAC roles if table exists
      try {
        const { data: roleRows, error: roleErr } = await supabase
          .from("user_rbac_roles")
          .select("role_id, rbac_roles(permissions)")
          .eq("user_id", user.id);

        if (!roleErr && Array.isArray(roleRows) && roleRows.length > 0) {
          hasExplicitRoles = true;
          const perms = new Set<string>();
          for (const row of roleRows) {
            const nested = (row as { rbac_roles?: unknown }).rbac_roles;
            const list = Array.isArray(nested) ? nested : nested ? [nested] : [];
            for (const r of list) {
              const rPerms = (r as { permissions?: string[] }).permissions;
              if (Array.isArray(rPerms)) {
                for (const p of rPerms) perms.add(p);
              }
            }
          }
          const isSuper = perms.has("administrator");
          if (matched.prefix === "/admin") {
            allowedByAuthz = isSuper || perms.has("admin.access");
          } else {
            allowedByAuthz =
              isSuper || perms.has("portal.preview") || matched.allowed.includes(role);
          }
        }
      } catch {
        hasExplicitRoles = false;
      }

      const isAllowed = hasExplicitRoles ? allowedByAuthz : matched.allowed.includes(role);
      if (!isAllowed) {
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

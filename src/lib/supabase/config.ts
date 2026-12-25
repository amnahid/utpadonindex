export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return Boolean(
    url &&
      anonKey &&
      url.startsWith("https://") &&
      !url.includes("xxxx.supabase.co") &&
      anonKey.length > 20
  );
}

export function isSupabaseAdminConfigured(): boolean {
  return (
    isSupabaseConfigured() &&
    Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY.length > 20)
  );
}

/**
 * Demo Mode is strictly opt-in via ENABLE_DEMO_MODE="true" and only active
 * when Supabase is not configured.
 */
export function isDemoModeEnabled(): boolean {
  return !isSupabaseConfigured() && process.env.ENABLE_DEMO_MODE === "true";
}

import * as React from "react";
import { isDemoModeEnabled, isSupabaseConfigured } from "@/lib/supabase/config";
import { LoginClient } from "@/components/auth/LoginClient";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  return (
    <React.Suspense fallback={<div className="min-h-screen bg-[#f6f8f7]" />}>
      <LoginClient
        supabaseConfigured={isSupabaseConfigured()}
        demoModeEnabled={isDemoModeEnabled()}
      />
    </React.Suspense>
  );
}

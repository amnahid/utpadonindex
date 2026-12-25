import { isSupabaseConfigured } from "@/lib/supabase/config";
import { RegisterClient } from "@/components/auth/RegisterClient";

export const dynamic = "force-dynamic";

export default function RegisterPage() {
  return <RegisterClient supabaseConfigured={isSupabaseConfigured()} />;
}

import { NextResponse, type NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth";
import { getPlatformSettings, recordAdminAuditLog } from "@/lib/data/repository";
import { isDemoModeEnabled, isSupabaseAdminConfigured } from "@/lib/supabase/config";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getDemoStore } from "@/lib/demo/store";
import { sendWhatsAppRefreshTemplate } from "@/lib/whatsapp/cloud-api";

export const maxDuration = 60;

async function runRefreshWave() {
  const settings = await getPlatformSettings();
  const nextRefreshMs = settings.whatsapp_refresh_days * 86400 * 1000;
  const sent: Array<{ factory_code: string; phone: string; waMessageId: string; simulated: boolean }> = [];
  const nowIso = new Date().toISOString();

  if (isSupabaseAdminConfigured()) {
    const supabase = createSupabaseAdminClient();
    const { data: dueFactories } = await supabase
      .from("factories")
      .select("id, factory_code, registered_name")
      .eq("status", "approved")
      .eq("whatsapp_opt_in", "Yes")
      .lte("next_refresh_due_at", nowIso)
      .limit(25);

    for (const f of dueFactories ?? []) {
      const { data: contact } = await supabase
        .from("factory_contacts")
        .select("full_name, phone_e164")
        .eq("factory_id", f.id)
        .eq("purpose", "commercial_export")
        .limit(1)
        .maybeSingle();

      if (!contact?.phone_e164) continue;
      const result = await sendWhatsAppRefreshTemplate({
        toPhoneE164: contact.phone_e164,
        factoryCode: f.factory_code,
        factoryName: f.registered_name,
        contactName: contact.full_name,
      });

      await supabase.from("whatsapp_refresh_logs").insert({
        factory_id: f.id,
        contact_phone: contact.phone_e164,
        wa_message_id: result.waMessageId,
        direction: "outbound",
        message_type: "template",
        raw_content: result.renderedPreview,
      });

      await supabase
        .from("factories")
        .update({ next_refresh_due_at: new Date(Date.now() + nextRefreshMs).toISOString() })
        .eq("id", f.id);

      sent.push({
        factory_code: f.factory_code,
        phone: contact.phone_e164,
        waMessageId: result.waMessageId,
        simulated: result.simulated,
      });
    }
    return sent;
  }

  if (!isDemoModeEnabled()) return sent;

  // Demo Mode
  const store = getDemoStore();
  const due = store.factories.filter(
    (f) =>
      f.status === "approved" &&
      f.whatsapp_opt_in === "Yes" &&
      new Date(f.next_refresh_due_at).getTime() <= Date.now()
  );

  for (const f of due) {
    const contact = store.contacts.find(
      (c) => c.factory_id === f.id && c.purpose === "commercial_export"
    );
    if (!contact) continue;
    const result = await sendWhatsAppRefreshTemplate({
      toPhoneE164: contact.phone_e164,
      factoryCode: f.factory_code,
      factoryName: f.registered_name,
      contactName: contact.full_name,
    });

    store.whatsappLogs.unshift({
      id: `wa-log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      factory_id: f.id,
      factory_code: f.factory_code,
      factory_name: f.registered_name,
      contact_phone: contact.phone_e164,
      wa_message_id: result.waMessageId,
      direction: "outbound",
      message_type: "template",
      raw_content: result.renderedPreview,
      ai_parsed_update: null,
      created_at: nowIso,
    });

    // Advance next refresh due date by configured interval after outreach
    f.next_refresh_due_at = new Date(Date.now() + nextRefreshMs).toISOString();

    sent.push({
      factory_code: f.factory_code,
      phone: contact.phone_e164,
      waMessageId: result.waMessageId,
      simulated: result.simulated,
    });
  }
  return sent;
}

export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (!cronSecret) {
    if (!isDemoModeEnabled()) {
      return NextResponse.json({ ok: false, message: "CRON_SECRET is not configured." }, { status: 401 });
    }
  } else if (authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ ok: false, message: "Unauthorized cron trigger." }, { status: 401 });
  }
  const sent = await runRefreshWave();
  return NextResponse.json({ ok: true, count: sent.length, sent });
}

// Allow Admin UI (with whatsapp.refresh permission) to trigger a manual refresh wave
export async function POST() {
  const auth = await requirePermission("whatsapp.refresh");
  if (!auth.ok) {
    return NextResponse.json({ ok: false, message: auth.message }, { status: auth.status });
  }
  const sent = await runRefreshWave();
  await recordAdminAuditLog({
    actorId: auth.session.user.id,
    actorName: auth.session.user.full_name,
    action: "whatsapp.refresh_wave",
    targetType: "whatsapp",
    targetLabel: `Dispatched ${sent.length} refresh template(s)`,
    metadata: { count: sent.length },
  });
  return NextResponse.json({ ok: true, count: sent.length, sent });
}

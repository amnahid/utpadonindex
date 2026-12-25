import { NextResponse, after, type NextRequest } from "next/server";
import { parseWhatsAppRefreshReply } from "@/lib/ai/gemini";
import { downloadWhatsAppMedia } from "@/lib/whatsapp/cloud-api";
import { getDemoStore } from "@/lib/demo/store";
import { isDemoModeEnabled, isSupabaseAdminConfigured } from "@/lib/supabase/config";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 60;

/** Meta WhatsApp Cloud API webhook verification challenge */
export async function GET(request: NextRequest) {
  const mode = request.nextUrl.searchParams.get("hub.mode");
  const token = request.nextUrl.searchParams.get("hub.verify_token");
  const challenge = request.nextUrl.searchParams.get("hub.challenge");
  const expected =
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN ||
    (isDemoModeEnabled() ? "utpadonindex-wa-verify-2026" : "");

  if (expected && mode === "subscribe" && token === expected && challenge) {
    return new NextResponse(challenge, { status: 200 });
  }
  return NextResponse.json({ ok: false, message: "Verification failed." }, { status: 403 });
}

/**
 * Inbound WhatsApp text / .ogg voice note webhook handler.
 * Responds 200 OK immediately while Gemini 2.5 Flash parses the update inside after().
 */
export async function POST(request: NextRequest) {
  const payload = (await request.json().catch(() => null)) as {
    entry?: Array<{
      changes?: Array<{
        value?: {
          messages?: Array<{
            id?: string;
            from?: string;
            type?: "text" | "audio";
            text?: { body?: string };
            audio?: { id?: string; mime_type?: string };
          }>;
        };
      }>;
    }>;
  } | null;

  const messages =
    payload?.entry?.flatMap((e) =>
      (e.changes ?? []).flatMap((c) => c.value?.messages ?? [])
    ) ?? [];

  if (messages.length > 0) {
    after(async () => {
      for (const msg of messages) {
        try {
          const fromPhone = msg.from ? (msg.from.startsWith("+") ? msg.from : `+${msg.from}`) : "";
          const rawText = msg.text?.body ?? "";
          let audioData: { base64: string; mimeType: string } | undefined;

          if (msg.type === "audio" && msg.audio?.id) {
            const downloaded = await downloadWhatsAppMedia(msg.audio.id);
            if (downloaded) audioData = downloaded;
          }

          const parsed = await parseWhatsAppRefreshReply(rawText, audioData);
          const nowIso = new Date().toISOString();
          const nextDue = new Date(Date.now() + 60 * 86400 * 1000).toISOString();

          if (isSupabaseAdminConfigured()) {
            const supabase = createSupabaseAdminClient();
            const { data: contact } = await supabase
              .from("factory_contacts")
              .select("factory_id")
              .eq("phone_e164", fromPhone)
              .limit(1)
              .maybeSingle();

            if (contact?.factory_id) {
              await supabase.from("whatsapp_refresh_logs").insert({
                factory_id: contact.factory_id,
                contact_phone: fromPhone,
                wa_message_id: msg.id ?? null,
                direction: "inbound",
                message_type: msg.type ?? "text",
                raw_content: rawText || "[Voice Note .ogg]",
                ai_parsed_update: parsed,
              });
              await supabase
                .from("factories")
                .update({ last_verified_at: nowIso, next_refresh_due_at: nextDue })
                .eq("id", contact.factory_id);
            }
          } else if (isDemoModeEnabled()) {
            const store = getDemoStore();
            const contact = store.contacts.find((c) => c.phone_e164 === fromPhone);
            const factory = contact
              ? store.factories.find((f) => f.id === contact.factory_id)
              : store.factories[0];
            if (factory) {
              factory.last_verified_at = nowIso;
              factory.next_refresh_due_at = nextDue;
              if (parsed.vendor_needs_added.length > 0) {
                factory.vendor_needs = Array.from(
                  new Set([...factory.vendor_needs, ...parsed.vendor_needs_added])
                );
              }
              store.whatsappLogs.unshift({
                id: `wa-in-${Date.now()}`,
                factory_id: factory.id,
                factory_code: factory.factory_code,
                factory_name: factory.registered_name,
                contact_phone: fromPhone || "+8801711882201",
                wa_message_id: msg.id ?? `wamid.in.${Date.now()}`,
                direction: "inbound",
                message_type: msg.type ?? "text",
                raw_content: rawText || "[Voice Note .ogg]",
                ai_parsed_update: parsed,
                created_at: nowIso,
              });
            }
          }
        } catch (err) {
          console.error("[webhooks/whatsapp] failed processing message:", err);
        }
      }
    });
  }

  return NextResponse.json({ ok: true, received: messages.length });
}

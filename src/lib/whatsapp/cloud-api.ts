import { buildSixtyDayRefreshMessage } from "./templates";

const GRAPH_VERSION = "v21.0";

export function isWhatsAppConfigured(): boolean {
  return Boolean(
    process.env.WHATSAPP_ACCESS_TOKEN &&
      process.env.WHATSAPP_PHONE_NUMBER_ID &&
      process.env.WHATSAPP_ACCESS_TOKEN.length > 20
  );
}

export async function sendWhatsAppRefreshTemplate(params: {
  toPhoneE164: string;
  factoryCode: string;
  factoryName: string;
  contactName: string;
}): Promise<{ ok: boolean; waMessageId: string; renderedPreview: string; simulated: boolean }> {
  const tpl = buildSixtyDayRefreshMessage({
    factoryCode: params.factoryCode,
    factoryName: params.factoryName,
    contactName: params.contactName,
  });

  if (!isWhatsAppConfigured()) {
    return {
      ok: true,
      waMessageId: `wamid.sim.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`,
      renderedPreview: tpl.renderedPreview,
      simulated: true,
    };
  }

  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID!;
  const token = process.env.WHATSAPP_ACCESS_TOKEN!;
  const recipient = params.toPhoneE164.replace(/[^\d]/g, "");

  const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: recipient,
      type: "template",
      template: {
        name: tpl.templateName,
        language: { code: tpl.languageCode },
        components: tpl.components,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`WhatsApp API error ${res.status}: ${errText}`);
  }

  const json = (await res.json()) as { messages?: Array<{ id?: string }> };
  return {
    ok: true,
    waMessageId: json.messages?.[0]?.id ?? `wamid.${Date.now()}`,
    renderedPreview: tpl.renderedPreview,
    simulated: false,
  };
}

export async function downloadWhatsAppMedia(
  mediaId: string
): Promise<{ base64: string; mimeType: string } | null> {
  if (!isWhatsAppConfigured()) return null;
  const token = process.env.WHATSAPP_ACCESS_TOKEN!;

  try {
    const metaRes = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${mediaId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!metaRes.ok) return null;
    const meta = (await metaRes.json()) as { url?: string; mime_type?: string };
    if (!meta.url) return null;

    const mediaRes = await fetch(meta.url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!mediaRes.ok) return null;
    const arrayBuffer = await mediaRes.arrayBuffer();
    const base64 = Buffer.from(arrayBuffer).toString("base64");
    return { base64, mimeType: meta.mime_type || "audio/ogg" };
  } catch (err) {
    console.warn("[whatsapp] media download failed:", err);
    return null;
  }
}

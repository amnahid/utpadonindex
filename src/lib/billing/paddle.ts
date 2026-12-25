import crypto from "crypto";

export function isPaddleConfigured(): boolean {
  return Boolean(
    process.env.PADDLE_API_KEY &&
      process.env.PADDLE_API_KEY.startsWith("pdl_") &&
      process.env.PADDLE_API_KEY.length > 15
  );
}

export function verifyPaddleWebhookSignature(
  rawBody: string,
  signatureHeader: string | null
): boolean {
  const secret = process.env.PADDLE_WEBHOOK_SECRET;
  if (!secret || !signatureHeader) return false;

  const parts = signatureHeader.split(";").reduce<Record<string, string>>((acc, item) => {
    const [k, v] = item.split("=");
    if (k && v) acc[k.trim()] = v.trim();
    return acc;
  }, {});

  const ts = parts["ts"];
  const h1 = parts["h1"];
  if (!ts || !h1) return false;

  const signedPayload = `${ts}:${rawBody}`;
  const expected = crypto.createHmac("sha256", secret).update(signedPayload).digest("hex");

  try {
    return crypto.timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(h1, "hex"));
  } catch {
    return false;
  }
}

export async function createPaddleCheckoutUrl(params: {
  planId: string;
  amountUsd: number;
  userId: string;
  description: string;
}): Promise<{ ok: boolean; checkoutUrl: string; transactionId: string; simulated: boolean }> {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const transactionId = `txn_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  if (!isPaddleConfigured()) {
    return {
      ok: true,
      checkoutUrl: `${baseUrl}/buyer/billing?demo_payment=success&plan=${params.planId}&txn=${transactionId}`,
      transactionId,
      simulated: true,
    };
  }

  // Real Paddle Billing API v1 transaction creation
  const res = await fetch("https://api.paddle.com/transactions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.PADDLE_API_KEY!}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      custom_data: {
        user_id: params.userId,
        plan_id: params.planId,
      },
      items: [
        {
          price: {
            description: params.description,
            unit_price: {
              amount: String(params.amountUsd * 100),
              currency_code: "USD",
            },
            product: {
              name: params.description,
              tax_category: "standard",
            },
          },
          quantity: 1,
        },
      ],
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Paddle API error ${res.status}: ${err}`);
  }

  const json = (await res.json()) as { data?: { id?: string; checkout?: { url?: string } } };
  return {
    ok: true,
    checkoutUrl: json.data?.checkout?.url ?? `${baseUrl}/buyer/billing?txn=${json.data?.id}`,
    transactionId: json.data?.id ?? transactionId,
    simulated: false,
  };
}

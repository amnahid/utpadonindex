import crypto from "crypto";

export function isSSLCommerzConfigured(): boolean {
  return Boolean(
    process.env.SSLCOMMERZ_STORE_ID &&
      process.env.SSLCOMMERZ_STORE_PASSWD &&
      !process.env.SSLCOMMERZ_STORE_ID.includes("your_store_id")
  );
}

export async function initiateSSLCommerzPayment(params: {
  tranId: string;
  amountBdt: number;
  productName: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  userId: string;
  planId: string;
}): Promise<{ ok: boolean; gatewayUrl: string; simulated: boolean }> {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

  if (!isSSLCommerzConfigured()) {
    return {
      ok: true,
      gatewayUrl: `${baseUrl}/vendor/billing?demo_payment=success&plan=${params.planId}&tran=${params.tranId}`,
      simulated: true,
    };
  }

  const isLive = process.env.SSLCOMMERZ_IS_LIVE === "true";
  const endpoint = isLive
    ? "https://securepay.sslcommerz.com/gwprocess/v4/api.php"
    : "https://sandbox.sslcommerz.com/gwprocess/v4/api.php";

  const body = new URLSearchParams({
    store_id: process.env.SSLCOMMERZ_STORE_ID!,
    store_passwd: process.env.SSLCOMMERZ_STORE_PASSWD!,
    total_amount: String(params.amountBdt),
    currency: "BDT",
    tran_id: params.tranId,
    success_url: `${baseUrl}/vendor/billing?payment=success&tran=${params.tranId}`,
    fail_url: `${baseUrl}/vendor/billing?payment=failed`,
    cancel_url: `${baseUrl}/vendor/billing?payment=cancelled`,
    ipn_url: `${baseUrl}/api/webhooks/sslcommerz`,
    shipping_method: "NO",
    product_name: params.productName,
    product_category: "B2B_SAAS_CREDITS",
    product_profile: "non-physical-goods",
    cus_name: params.customerName,
    cus_email: params.customerEmail,
    cus_phone: params.customerPhone,
    cus_add1: "Dhaka",
    cus_city: "Dhaka",
    cus_country: "Bangladesh",
    value_a: params.userId,
    value_b: params.planId,
  });

  const res = await fetch(endpoint, { method: "POST", body });
  const data = (await res.json()) as { status?: string; GatewayPageURL?: string; failedreason?: string };
  if (data.status !== "SUCCESS" || !data.GatewayPageURL) {
    throw new Error(data.failedreason || "Failed to initiate SSLCommerz session.");
  }

  return { ok: true, gatewayUrl: data.GatewayPageURL, simulated: false };
}

export function verifySSLCommerzSignature(payload: Record<string, string>): boolean {
  const storePass = process.env.SSLCOMMERZ_STORE_PASSWD;
  if (!storePass || !payload.verify_sign || !payload.verify_key) {
    return false;
  }
  const keys = payload.verify_key.split(",").map((k) => k.trim());
  const pairs: string[] = [];
  for (const key of keys) {
    if (key in payload) pairs.push(`${key}=${payload[key]}`);
  }
  const hashedPass = crypto.createHash("md5").update(storePass).digest("hex");
  pairs.push(`store_passwd=${hashedPass}`);
  pairs.sort();
  const computed = crypto.createHash("md5").update(pairs.join("&")).digest("hex");
  return computed === payload.verify_sign;
}

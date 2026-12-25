export interface BillingPlan {
  id: string;
  track: "vendor" | "buyer";
  name: string;
  gateway: "sslcommerz" | "paddle";
  currency: "BDT" | "USD";
  amount: number;
  interval: "monthly" | "one_time";
  credits: number;
  tier: string | null;
  badge?: string;
  features: string[];
}

export const BILLING_PLANS: Record<string, BillingPlan> = {
  VENDOR_PRO_BDT: {
    id: "VENDOR_PRO_BDT",
    track: "vendor",
    name: "Vendor Pro (BDT)",
    gateway: "sslcommerz",
    currency: "BDT",
    amount: 15000,
    interval: "monthly",
    credits: 50,
    tier: "vendor_pro_bdt",
    badge: "Most Popular",
    features: [
      "50 verified procurement contact unlocks / month",
      "Full machinery, solar & raw material signal filters",
      "Instant CSV export of unlocked contacts",
      "Pay with bKash, Nagad, Rocket or Local Cards",
    ],
  },
  VENDOR_TOPUP_BDT: {
    id: "VENDOR_TOPUP_BDT",
    track: "vendor",
    name: "Credit Top-Up Pack",
    gateway: "sslcommerz",
    currency: "BDT",
    amount: 5000,
    interval: "one_time",
    credits: 15,
    tier: null,
    features: [
      "15 extra procurement contact unlocks",
      "Credits never expire while account is active",
      "Automatic anti-spam cooldown protection",
    ],
  },
  BUYER_PRO_USD: {
    id: "BUYER_PRO_USD",
    track: "buyer",
    name: "Global Buyer Pro (USD)",
    gateway: "paddle",
    currency: "USD",
    amount: 99,
    interval: "monthly",
    credits: 30,
    tier: "buyer_pro_usd",
    badge: "Recommended",
    features: [
      "30 direct factory commercial export unlocks / month",
      "Unlimited AI Tech-Pack / RFQ semantic matching",
      "Broker-risk filtered, compliance-tagged exporters",
      "Global VAT/tax handled via Paddle MoR",
    ],
  },
  LIVE_INSPECTION_USD: {
    id: "LIVE_INSPECTION_USD",
    track: "buyer",
    name: "On-Demand Live Inspection",
    gateway: "paddle",
    currency: "USD",
    amount: 199,
    interval: "one_time",
    credits: 0,
    tier: null,
    badge: "48h Dispatch",
    features: [
      "Ground agent dispatched within 48 hours",
      "Live video walkthrough of active sewing/production floor",
      "Capacity, MOQ & compliance certificate check",
      "Watermarked photo + summary verification report",
    ],
  },
};

export const VENDOR_SPAM_CAP_30D = 8;
export const AGENT_PAYOUT_PER_VISIT_BDT = 250;
export const MAX_GPS_ACCURACY_M = 150;
export const DUPLICATE_RADIUS_M = 50;

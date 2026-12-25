import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const NEXT_BIN = "./node_modules/.bin/next";

async function waitForServer(baseUrl, timeoutMs = 20_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/pricing`);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server at ${baseUrl} did not become ready in ${timeoutMs}ms`);
}

function startServer(port, extraEnv = {}) {
  return spawn("/usr/bin/node", [NEXT_BIN, "start", "-p", String(port), "-H", "127.0.0.1"], {
    env: { ...process.env, ...extraEnv },
    stdio: ["ignore", "pipe", "pipe"],
  });
}

describe("Strict Auth Mode (default without Supabase keys)", () => {
  const port = 3201;
  const base = `http://127.0.0.1:${port}`;
  let srv;

  before(async () => {
    srv = startServer(port, {
      ENABLE_DEMO_MODE: "false",
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
      SUPABASE_SERVICE_ROLE_KEY: "",
    });
    await waitForServer(base);
  });

  after(() => {
    srv?.kill("SIGTERM");
  });

  it("redirects all protected portals to /login", async () => {
    for (const p of ["/agent/intake", "/admin/audits", "/vendor/search", "/buyer/discover"]) {
      const res = await fetch(`${base}${p}`, { redirect: "manual" });
      assert.equal(res.status, 307, `${p} should redirect unauthenticated user`);
      assert.match(res.headers.get("location") || "", /\/login/);
    }
  });

  it("rejects forged uix_demo_role cookie when Demo Mode is disabled", async () => {
    const res = await fetch(`${base}/admin/audits`, {
      redirect: "manual",
      headers: { Cookie: "uix_demo_role=admin" },
    });
    assert.equal(res.status, 307);
    assert.match(res.headers.get("location") || "", /\/login/);
  });

  it("blocks POST /api/auth/demo-login with 403", async () => {
    const res = await fetch(`${base}/api/auth/demo-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "admin" }),
    });
    assert.equal(res.status, 403);
  });

  it("returns 503 on real login/register when Supabase keys are missing", async () => {
    const loginRes = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "user@example.com", password: "password123" }),
    });
    assert.equal(loginRes.status, 503);

    const regRes = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "Test User",
        companyName: "Acme Ltd",
        email: "user@example.com",
        password: "password123",
        role: "buyer",
      }),
    });
    assert.equal(regRes.status, 503);
  });

  it("serves zero fake factories when DB is not configured", async () => {
    const res = await fetch(`${base}/api/factories`);
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.count, 0);
    assert.deepEqual(json.factories, []);
  });

  it("rejects unconfigured SSLCommerz webhook with 503 when Demo Mode is disabled", async () => {
    const form = new URLSearchParams({
      status: "VALID",
      value_a: "u1",
      value_b: "VENDOR_PRO_BDT",
      tran_id: "TEST-SSL-1",
    });
    const res = await fetch(`${base}/api/webhooks/sslcommerz`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    assert.equal(res.status, 503);
  });

  it("rejects unconfigured Paddle webhook with 503 when Demo Mode is disabled", async () => {
    const res = await fetch(`${base}/api/webhooks/paddle`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        event_type: "transaction.completed",
        data: { id: "txn_fake_1", custom_data: { user_id: "u1", plan_id: "BUYER_PRO_USD" } },
      }),
    });
    assert.equal(res.status, 503);
  });

  it("rejects unauthenticated GET /api/cron/whatsapp-refresh when CRON_SECRET is unset", async () => {
    const res = await fetch(`${base}/api/cron/whatsapp-refresh`);
    assert.equal(res.status, 401);
  });

  it("rejects default WhatsApp verify token when WHATSAPP_WEBHOOK_VERIFY_TOKEN is unset", async () => {
    const res = await fetch(
      `${base}/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=utpadonindex-wa-verify-2026&hub.challenge=123`
    );
    assert.equal(res.status, 403);
  });
});

describe("End-to-End Business Logic (ENABLE_DEMO_MODE=true)", () => {
  const port = 3202;
  const base = `http://127.0.0.1:${port}`;
  let srv;
  let agentCookie = "";
  let adminCookie = "";
  let vendorCookie = "";
  let buyerCookie = "";
  let createdFactoryId = "";
  let createdFactoryCode = "";

  async function demoLogin(role) {
    const res = await fetch(`${base}/api/auth/demo-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    });
    assert.equal(res.status, 200);
    return (res.headers.get("set-cookie") || "").split(";")[0];
  }

  before(async () => {
    srv = startServer(port, {
      ENABLE_DEMO_MODE: "true",
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
      SUPABASE_SERVICE_ROLE_KEY: "",
    });
    await waitForServer(base);
    agentCookie = await demoLogin("agent");
    adminCookie = await demoLogin("admin");
    vendorCookie = await demoLogin("vendor");
    buyerCookie = await demoLogin("buyer");
  });

  after(() => {
    srv?.kill("SIGTERM");
  });

  it("detects existing factory within 50m duplicate radius", async () => {
    const res = await fetch(`${base}/api/agent/check-duplicate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lat: 23.9999, lng: 90.3198, radiusM: 50 }),
    });
    const json = await res.json();
    assert.equal(res.status, 200);
    assert.equal(json.hasDuplicate, true);
    assert.equal(json.duplicates[0].factory_code, "UIX-00001");
  });

  it("blocks agent submission with weak GPS (>150m) with 422", async () => {
    const res = await fetch(`${base}/api/agent/submit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: agentCookie },
      body: JSON.stringify({
        registered_name: "Weak GPS Test Mill",
        entity_classification: "Direct Manufacturer (Own Factory)",
        primary_sector: "Knitwear & RMG",
        industrial_cluster: "Gazipur (Konabari / Sreepur)",
        physical_address: "Plot 99, Test Road, Gazipur",
        gps_lat: 23.9845,
        gps_lng: 90.3312,
        gps_accuracy_m: 195,
        core_products: "Cotton hoodies and tees",
        commercial_contact: { name: "Ali", designation: "Export", phone: "+8801711111111" },
        procurement_contact: { name: "Babul", designation: "Purchase", phone: "+8801711111112" },
      }),
    });
    assert.equal(res.status, 422);
    const json = await res.json();
    assert.equal(json.error, "GPS_ACCURACY_TOO_LOW");
  });

  it("blocks duplicate factory submission within 50m with 409", async () => {
    const res = await fetch(`${base}/api/agent/submit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: agentCookie },
      body: JSON.stringify({
        registered_name: "Duplicate Gate Test Mill",
        entity_classification: "Direct Manufacturer (Own Factory)",
        primary_sector: "Knitwear & RMG",
        industrial_cluster: "Gazipur (Konabari / Sreepur)",
        physical_address: "Plot 42, Konabari",
        gps_lat: 23.9999,
        gps_lng: 90.3198,
        gps_accuracy_m: 12,
        core_products: "Cotton hoodies and tees",
        commercial_contact: { name: "Ali", designation: "Export", phone: "+8801711111111" },
        procurement_contact: { name: "Babul", designation: "Purchase", phone: "+8801711111112" },
      }),
    });
    assert.equal(res.status, 409);
    const json = await res.json();
    assert.equal(json.error, "DUPLICATE_FACTORY_NEARBY");
  });

  it("accepts a valid agent submission and assigns UIX-00013", async () => {
    const res = await fetch(`${base}/api/agent/submit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: agentCookie },
      body: JSON.stringify({
        registered_name: "Automated Test Knit Composite Ltd.",
        entity_classification: "Export-Oriented Vertical Mill",
        primary_sector: "Knitwear & RMG",
        industrial_cluster: "Savar / Ashulia",
        physical_address: "Plot 88, Ashulia Industrial Zone, Savar",
        workforce_size: "500 - 1,000",
        gps_lat: 23.9188,
        gps_lng: 90.2855,
        gps_accuracy_m: 11,
        core_products: "380 GSM organic cotton fleece hoodies, joggers",
        export_markets: ["EU (Germany / Netherlands / France)"],
        certifications: ["GOTS Organic", "OEKO-TEX Standard 100"],
        machinery_observed: "20 Fukuhara circular knitters, 150 Juki sewing lines",
        vendor_needs: ["Rooftop Solar EPC"],
        whatsapp_opt_in: "Yes",
        commercial_contact: { name: "Farhan Mahmud", designation: "Export Head", phone: "+8801722000001" },
        procurement_contact: { name: "Sajib Chowdhury", designation: "Purchase AGM", phone: "+8801722000002" },
        evidence_paths: [
          { evidence_type: "gate_photo", storage_path: "UIX-00013/gate_photo.jpg" },
        ],
      }),
    });
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.ok, true);
    assert.match(json.factory.factory_code, /^UIX-\d{5}$/);
    createdFactoryId = json.factory.id;
    createdFactoryCode = json.factory.factory_code;
  });

  it("allows Admin to approve the newly submitted factory", async () => {
    const res = await fetch(`${base}/api/admin/audit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        factoryId: createdFactoryId,
        action: "approve",
        auditNotes: "Verified via automated integration test.",
      }),
    });
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.ok, true);
    assert.equal(json.factory.status, "approved");
    assert.equal(json.factory.factory_code, createdFactoryCode);
  });

  it("enforces vendor 8-unlock cooldown (429), purpose isolation (403), and atomic debit", async () => {
    const cool = await fetch(`${base}/api/contacts/unlock`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: vendorCookie },
      body: JSON.stringify({ contactId: "cnt-proc-uix-00002" }),
    });
    assert.equal(cool.status, 429);

    const iso = await fetch(`${base}/api/contacts/unlock`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: vendorCookie },
      body: JSON.stringify({ contactId: "cnt-exp-uix-00003" }),
    });
    assert.equal(iso.status, 403);

    const first = await fetch(`${base}/api/contacts/unlock`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: vendorCookie },
      body: JSON.stringify({ contactId: "cnt-proc-uix-00003" }),
    });
    const firstJson = await first.json();
    assert.equal(first.status, 200);
    assert.equal(firstJson.credits_spent, 1);

    const repeat = await fetch(`${base}/api/contacts/unlock`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: vendorCookie },
      body: JSON.stringify({ contactId: "cnt-proc-uix-00003" }),
    });
    const repeatJson = await repeat.json();
    assert.equal(repeat.status, 200);
    assert.equal(repeatJson.already_unlocked, true);
    assert.equal(repeatJson.credits_spent, 0);
  });

  it("ranks UIX-00001 and newly approved UIX-00013 in top 2 for organic cotton hoodies RFQ match", async () => {
    const res = await fetch(`${base}/api/ai/rfq-match`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: buyerCookie },
      body: JSON.stringify({
        rfqText: "5000 organic cotton hoodies 400 GSM with GOTS Organic and OEKO-TEX for Germany EU market",
      }),
    });
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.ok, true);
    const topTwo = json.matches.slice(0, 2).map((m) => m.factory.factory_code);
    assert.ok(topTwo.includes("UIX-00001"), `Expected UIX-00001 in top 2, got ${topTwo}`);
    assert.ok(topTwo.includes(createdFactoryCode), `Expected ${createdFactoryCode} in top 2, got ${topTwo}`);
  });

  it("verifies Meta WhatsApp webhook challenge token", async () => {
    const res = await fetch(
      `${base}/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=utpadonindex-wa-verify-2026&hub.challenge=987654`
    );
    assert.equal(res.status, 200);
    assert.equal(await res.text(), "987654");
  });

  it("gates Agent taxonomy proposals behind Admin approval and publishes Admin-created items immediately", async () => {
    // 1. Vendor cannot propose options
    const forbidden = await fetch(`${base}/api/taxonomies`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: vendorCookie },
      body: JSON.stringify({ category: "sector", label: "Unauthorized Sector" }),
    });
    assert.equal(forbidden.status, 403);

    // 2. Agent proposes a new sector -> status 'pending'
    const propRes = await fetch(`${base}/api/taxonomies`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: agentCookie },
      body: JSON.stringify({ category: "sector", label: "Medical Devices & Diagnostics", description: "New Gazipur cleanroom unit" }),
    });
    assert.equal(propRes.status, 201);
    const propJson = await propRes.json();
    assert.equal(propJson.option.status, "pending");
    const proposalId = propJson.option.id;

    // 3. Vendor & Buyer MUST NOT see the unapproved proposal
    const vBefore = await (await fetch(`${base}/api/taxonomies?category=sector`, { headers: { Cookie: vendorCookie } })).json();
    assert.ok(!vBefore.options.some((o) => o.label === "Medical Devices & Diagnostics"));

    // 4. Admin approves proposal -> Vendor & Buyer NOW see it
    const approveRes = await fetch(`${base}/api/taxonomies/${proposalId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ action: "approve" }),
    });
    assert.equal(approveRes.status, 200);

    const vAfter = await (await fetch(`${base}/api/taxonomies?category=sector`, { headers: { Cookie: vendorCookie } })).json();
    assert.ok(vAfter.options.some((o) => o.label === "Medical Devices & Diagnostics" && o.status === "approved"));

    // 5. Admin creates an industrial cluster directly -> immediately approved & visible
    const adminCreate = await fetch(`${base}/api/taxonomies`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ category: "industrial_cluster", label: "Bogura Light Engineering Park" }),
    });
    assert.equal(adminCreate.status, 201);
    const acJson = await adminCreate.json();
    assert.equal(acJson.option.status, "approved");
    const cAfter = await (await fetch(`${base}/api/taxonomies?category=industrial_cluster`, { headers: { Cookie: vendorCookie } })).json();
    assert.ok(cAfter.options.some((o) => o.label === "Bogura Light Engineering Park"));
  });
});

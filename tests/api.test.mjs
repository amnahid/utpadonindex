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
    for (const p of [
      "/agent",
      "/agent/intake",
      "/agent/submissions",
      "/agent/radar",
      "/agent/inspections",
      "/agent/profile",
      "/admin",
      "/admin/roles",
      "/admin/users",
      "/admin/inspections",
      "/admin/billing",
      "/admin/settings",
      "/admin/audits",
      "/vendor/search",
      "/buyer/discover",
    ]) {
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

  it("serves Executive Overview stats with boolean readiness flags and enforces admin access", async () => {
    const anon = await fetch(`${base}/api/admin/overview`);
    assert.equal(anon.status, 401);

    const vendorRes = await fetch(`${base}/api/admin/overview`, { headers: { Cookie: vendorCookie } });
    assert.equal(vendorRes.status, 403);

    const adminRes = await fetch(`${base}/api/admin/overview`, { headers: { Cookie: adminCookie } });
    assert.equal(adminRes.status, 200);
    const json = await adminRes.json();
    assert.equal(json.ok, true);
    assert.equal(typeof json.stats.factories.approved, "number");
    assert.equal(typeof json.stats.readiness.supabase, "boolean");
    assert.equal(typeof json.stats.readiness.gemini, "boolean");
    assert.equal(json.stats.readiness.demoMode, true);
    assert.ok(Array.isArray(json.stats.recentAuditLogs));
  });

  it("supports Discord-style RBAC role lifecycle, hierarchy locks, and last-Super-Admin protection", async () => {
    // 1. Non-admin cannot create role
    const forbiddenCreate = await fetch(`${base}/api/admin/roles`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: vendorCookie },
      body: JSON.stringify({ name: "Sneaky Role", color: "#dc2626", position: 100 }),
    });
    assert.equal(forbiddenCreate.status, 403);

    // 2. Super Admin reads seeded hierarchy
    const listRes = await fetch(`${base}/api/admin/roles`, { headers: { Cookie: adminCookie } });
    assert.equal(listRes.status, 200);
    const listJson = await listRes.json();
    assert.equal(listJson.ok, true);
    const superRole = listJson.roles.find((r) => r.slug === "super_admin");
    assert.ok(superRole, "super_admin role should exist");
    assert.equal(superRole.position, 1000);

    // 3. Cannot modify or delete system Super Admin role
    const patchSuper = await fetch(`${base}/api/admin/roles/${superRole.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ permissions: ["admin.access"] }),
    });
    assert.equal(patchSuper.status, 403);

    const delSuper = await fetch(`${base}/api/admin/roles/${superRole.id}`, {
      method: "DELETE",
      headers: { Cookie: adminCookie },
    });
    assert.equal(delSuper.status, 400);

    // 4. Cannot remove the last active Super Admin from themselves
    const removeSelf = await fetch(`${base}/api/admin/roles/${superRole.id}/members`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ userId: "11111111-1111-4111-8111-111111111102" }),
    });
    assert.equal(removeSelf.status, 409);

    // 5. Create custom role -> update permissions -> reorder -> assign/remove member -> delete
    const createRes = await fetch(`${base}/api/admin/roles`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        name: "Regional QA Lead",
        description: "Audits Gazipur factories",
        color: "#0284c7",
        position: 350,
        permissions: ["admin.access", "audits.view"],
      }),
    });
    assert.equal(createRes.status, 201);
    const createJson = await createRes.json();
    const qaRoleId = createJson.role.id;
    assert.equal(createJson.role.slug, "regional_qa_lead");

    const patchRes = await fetch(`${base}/api/admin/roles/${qaRoleId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        permissions: ["admin.access", "audits.view", "audits.decide"],
      }),
    });
    assert.equal(patchRes.status, 200);
    const patchJson = await patchRes.json();
    assert.ok(patchJson.role.permissions.includes("audits.decide"));

    // Reorder keeping super_admin locked at 1000
    const nonSuperIds = listJson.roles.filter((r) => r.slug !== "super_admin").map((r) => r.id);
    const reorderRes = await fetch(`${base}/api/admin/roles/reorder`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ orderedRoleIds: [qaRoleId, ...nonSuperIds] }),
    });
    assert.equal(reorderRes.status, 200);
    const reorderJson = await reorderRes.json();
    const reorderedSuper = reorderJson.roles.find((r) => r.slug === "super_admin");
    assert.equal(reorderedSuper.position, 1000);
    assert.equal(reorderJson.roles[1].id, qaRoleId);

    // Assign & remove member
    const assignRes = await fetch(`${base}/api/admin/roles/${qaRoleId}/members`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ userId: "11111111-1111-4111-8111-111111111101" }),
    });
    assert.equal(assignRes.status, 200);

    const removeRes = await fetch(`${base}/api/admin/roles/${qaRoleId}/members`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ userId: "11111111-1111-4111-8111-111111111101" }),
    });
    assert.equal(removeRes.status, 200);

    // Verify audit logs recorded the actions
    const ovAfter = await (await fetch(`${base}/api/admin/overview`, { headers: { Cookie: adminCookie } })).json();
    assert.ok(ovAfter.stats.recentAuditLogs.some((l) => l.action === "role.created"));

    // Clean up custom role
    const delRes = await fetch(`${base}/api/admin/roles/${qaRoleId}`, {
      method: "DELETE",
      headers: { Cookie: adminCookie },
    });
    assert.equal(delRes.status, 200);
  });

  it("manages users, field agents, suspensions, and self-suspension guard", async () => {
    const vendorDenied = await fetch(`${base}/api/admin/users`, { headers: { Cookie: vendorCookie } });
    assert.equal(vendorDenied.status, 403);

    const listRes = await fetch(`${base}/api/admin/users`, { headers: { Cookie: adminCookie } });
    assert.equal(listRes.status, 200);
    const listJson = await listRes.json();
    assert.equal(listJson.ok, true);
    assert.ok(listJson.users.some((u) => u.role === "agent" && u.agent_stats));
    const auditorRole = listJson.roles.find((r) => r.slug === "factory_auditor");
    assert.ok(auditorRole);

    // Self-suspension must be blocked (409)
    const selfSuspend = await fetch(`${base}/api/admin/users/11111111-1111-4111-8111-111111111102`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(selfSuspend.status, 409);

    // Create new Field Agent
    const createRes = await fetch(`${base}/api/admin/users`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        fullName: "Mehedi Hasan",
        email: "mehedi.agent@utpadonindex.com",
        companyName: "Field Ops Narayanganj",
        phone: "+8801711998877",
        role: "agent",
      }),
    });
    assert.equal(createRes.status, 201);
    const createJson = await createRes.json();
    assert.match(createJson.user.agent_code || "", /^UIX-AGT-/);
    const newUserId = createJson.user.id;

    // Duplicate email rejected (409)
    const dupRes = await fetch(`${base}/api/admin/users`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        fullName: "Mehedi Clone",
        email: "mehedi.agent@utpadonindex.com",
        role: "agent",
      }),
    });
    assert.equal(dupRes.status, 409);

    // Suspend -> assign Discord role -> reactivate
    const suspRes = await fetch(`${base}/api/admin/users/${newUserId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(suspRes.status, 200);
    assert.equal((await suspRes.json()).user.is_active, false);

    const reactRes = await fetch(`${base}/api/admin/users/${newUserId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ isActive: true, rbacRoleIds: [auditorRole.id] }),
    });
    assert.equal(reactRes.status, 200);
    const reactJson = await reactRes.json();
    assert.equal(reactJson.user.is_active, true);
    assert.ok(reactJson.user.rbac_roles.some((r) => r.slug === "factory_auditor"));
  });

  it("dispatches and completes $199 live inspections with active agent verification and audit logging", async () => {
    const vendorDenied = await fetch(`${base}/api/admin/inspections`, { headers: { Cookie: vendorCookie } });
    assert.equal(vendorDenied.status, 403);

    const listRes = await fetch(`${base}/api/admin/inspections`, { headers: { Cookie: adminCookie } });
    assert.equal(listRes.status, 200);
    const listJson = await listRes.json();
    assert.equal(listJson.ok, true);
    assert.ok(listJson.activeAgents.length >= 2);
    const unassigned = listJson.inspections.find((i) => i.id === "insp-demo-2");
    assert.ok(unassigned, "insp-demo-2 should exist");
    assert.equal(unassigned.status, "requested");

    // Assign active agent & complete with report URL
    const targetAgent = listJson.activeAgents[0];
    const patchRes = await fetch(`${base}/api/admin/inspections/insp-demo-2`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        assignedAgentId: targetAgent.id,
        status: "completed",
        reportUrl: "https://reports.utpadonindex.com/insp-demo-2",
      }),
    });
    assert.equal(patchRes.status, 200);
    const patchJson = await patchRes.json();
    assert.equal(patchJson.inspection.status, "completed");
    assert.equal(patchJson.inspection.assigned_agent_id, targetAgent.id);
    assert.equal(patchJson.inspection.report_url, "https://reports.utpadonindex.com/insp-demo-2");

    const ovAfter = await (await fetch(`${base}/api/admin/overview`, { headers: { Cookie: adminCookie } })).json();
    assert.ok(ovAfter.stats.recentAuditLogs.some((l) => l.action === "inspection.updated"));
  });

  it("edits factories, resets contact cooldowns, handles payout overrides, edits taxonomies, and deletes factories", async () => {
    // 1. Vendor cannot patch factory
    const vendorDenied = await fetch(`${base}/api/admin/factories/fac-00002`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: vendorCookie },
      body: JSON.stringify({ audit_notes: "Unauthorized edit" }),
    });
    assert.equal(vendorDenied.status, 403);

    // 2. Admin patches factory fields & notes
    const patchFac = await fetch(`${base}/api/admin/factories/fac-00002`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        audit_notes: "Updated via Phase 3 admin editor.",
        status: "approved",
      }),
    });
    assert.equal(patchFac.status, 200);
    const patchFacJson = await patchFac.json();
    assert.equal(patchFacJson.factory.audit_notes, "Updated via Phase 3 admin editor.");

    // 3. Reset cooldown on cnt-proc-uix-00002 (was 8/8 -> now 0 -> vendor unlock succeeds!)
    const resetRes = await fetch(`${base}/api/admin/contacts/cnt-proc-uix-00002/reset-cooldown`, {
      method: "POST",
      headers: { Cookie: adminCookie },
    });
    assert.equal(resetRes.status, 200);
    assert.equal((await resetRes.json()).contact.unlock_count_30d, 0);

    const unlockAfterReset = await fetch(`${base}/api/contacts/unlock`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: vendorCookie },
      body: JSON.stringify({ contactId: "cnt-proc-uix-00002" }),
    });
    assert.equal(unlockAfterReset.status, 200);

    // 4. Payout phone audit -> hold -> unhold -> adjust amount
    const failAudit = await fetch(`${base}/api/admin/payouts`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        action: "phone_audit",
        payoutId: `pay-${createdFactoryCode.toLowerCase()}`,
        result: "failed",
        notes: "No answer on first attempt",
      }),
    });
    if (failAudit.status === 200) {
      assert.equal((await failAudit.json()).payout.status, "held");
      const unholdRes = await fetch(`${base}/api/admin/payouts`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({
          action: "unhold",
          payoutId: `pay-${createdFactoryCode.toLowerCase()}`,
          notes: "Callback confirmed plant gate",
        }),
      });
      assert.equal(unholdRes.status, 200);
      assert.equal((await unholdRes.json()).payout.status, "pending");

      const adjustRes = await fetch(`${base}/api/admin/payouts`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: adminCookie },
        body: JSON.stringify({
          action: "adjust_amount",
          payoutId: `pay-${createdFactoryCode.toLowerCase()}`,
          amountBdt: 350,
          notes: "Bonus for extended floor scan",
        }),
      });
      assert.equal(adjustRes.status, 200);
      assert.equal((await adjustRes.json()).payout.amount_bdt, 350);
    }

    // 5. Taxonomy inline update preserves approved status
    const taxList = await (await fetch(`${base}/api/taxonomies?category=sector`, { headers: { Cookie: adminCookie } })).json();
    const firstApproved = taxList.options.find((o) => o.status === "approved");
    assert.ok(firstApproved);
    const taxPatch = await fetch(`${base}/api/taxonomies/${firstApproved.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        action: "update",
        label: firstApproved.label,
        description: "Updated sector description in Phase 3",
      }),
    });
    assert.equal(taxPatch.status, 200);
    const taxPatchJson = await taxPatch.json();
    assert.equal(taxPatchJson.option.status, "approved");
    assert.equal(taxPatchJson.option.description, "Updated sector description in Phase 3");

    // 6. Delete created test factory -> second delete returns 404
    const delRes = await fetch(`${base}/api/admin/factories/${createdFactoryId}`, {
      method: "DELETE",
      headers: { Cookie: adminCookie },
    });
    assert.equal(delRes.status, 200);
    const delAgain = await fetch(`${base}/api/admin/factories/${createdFactoryId}`, {
      method: "DELETE",
      headers: { Cookie: adminCookie },
    });
    assert.equal(delAgain.status, 404);
  });

  it("manages billing overview, atomic wallet credit adjustments, platform settings, and filtered audit logs", async () => {
    // 1. Billing overview RBAC + payload
    const vendorBill = await fetch(`${base}/api/admin/billing`, { headers: { Cookie: vendorCookie } });
    assert.equal(vendorBill.status, 403);

    const adminBill = await fetch(`${base}/api/admin/billing`, { headers: { Cookie: adminCookie } });
    assert.equal(adminBill.status, 200);
    const billJson = await adminBill.json();
    assert.equal(billJson.ok, true);
    assert.equal(typeof billJson.billing.summary.revenueBdt, "number");
    assert.ok(billJson.billing.wallets.length >= 4);

    // 2. Wallet adjustment grants +10 credits, upgrades tier, rejects negative balance
    const targetVendorId = "11111111-1111-4111-8111-111111111103";
    const beforeBal = billJson.billing.wallets.find((w) => w.user_id === targetVendorId).balance;

    const grantRes = await fetch(`${base}/api/admin/billing/adjust`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        userId: targetVendorId,
        creditsDelta: 10,
        tier: "vendor_pro_bdt",
        expiresInDays: 30,
        description: "Pilot enterprise credit grant",
      }),
    });
    assert.equal(grantRes.status, 200);
    const grantJson = await grantRes.json();
    assert.equal(grantJson.balance, beforeBal + 10);
    assert.equal(grantJson.subscription_tier, "vendor_pro_bdt");

    const negRes = await fetch(`${base}/api/admin/billing/adjust`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        userId: targetVendorId,
        creditsDelta: -99999,
        description: "Should fail negative balance guard",
      }),
    });
    assert.equal(negRes.status, 400);

    // 3. Platform settings RBAC, update, and restore default
    const vendorSet = await fetch(`${base}/api/admin/settings`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: vendorCookie },
      body: JSON.stringify({ agent_payout_bdt: 999 }),
    });
    assert.equal(vendorSet.status, 403);

    const getSet = await (await fetch(`${base}/api/admin/settings`, { headers: { Cookie: adminCookie } })).json();
    assert.equal(getSet.ok, true);
    assert.equal(getSet.settings.agent_payout_bdt, 250);
    assert.equal(typeof getSet.readiness.gemini, "boolean");

    const patchSet = await fetch(`${base}/api/admin/settings`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ agent_payout_bdt: 300 }),
    });
    assert.equal(patchSet.status, 200);
    assert.equal((await patchSet.json()).settings.agent_payout_bdt, 300);

    // Restore default 250
    await fetch(`${base}/api/admin/settings`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ agent_payout_bdt: 250 }),
    });

    // 4. Filtered admin audit logs
    const vendorLogs = await fetch(`${base}/api/admin/audit-logs`, { headers: { Cookie: vendorCookie } });
    assert.equal(vendorLogs.status, 403);

    const logsRes = await fetch(`${base}/api/admin/audit-logs?targetType=settings`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(logsRes.status, 200);
    const logsJson = await logsRes.json();
    assert.ok(logsJson.logs.some((l) => l.action === "settings.updated"));

    const billLogs = await (
      await fetch(`${base}/api/admin/audit-logs?targetType=billing`, { headers: { Cookie: adminCookie } })
    ).json();
    assert.ok(billLogs.logs.some((l) => l.action === "billing.wallet_adjusted"));
  });

  it("serves Field Agent dashboard, submissions revision, nearby radar, inspections, OCR auto-fill & profile", async () => {
    // 1. Dashboard requires agent/admin auth
    const anonDash = await fetch(`${base}/api/agent/dashboard`);
    assert.equal(anonDash.status, 401);
    const vendorDash = await fetch(`${base}/api/agent/dashboard`, { headers: { Cookie: vendorCookie } });
    assert.equal(vendorDash.status, 401);

    const dashRes = await fetch(`${base}/api/agent/dashboard`, { headers: { Cookie: agentCookie } });
    assert.equal(dashRes.status, 200);
    const dashJson = await dashRes.json();
    assert.equal(dashJson.ok, true);
    assert.equal(dashJson.dashboard.rates.inspection_payout_bdt, 1500);
    assert.ok(dashJson.dashboard.actionNeeded.revisions.some((r) => r.id === "fac-00013"));
    assert.ok(dashJson.dashboard.actionNeeded.inspections.some((i) => i.id === "insp-demo-1"));

    // 2. My Submissions & Fix-and-Resubmit on rejected factory fac-00013
    const subRes = await fetch(`${base}/api/agent/submissions`, { headers: { Cookie: agentCookie } });
    assert.equal(subRes.status, 200);
    const subJson = await subRes.json();
    assert.ok(subJson.factories.some((f) => f.id === "fac-00013" && f.status === "rejected"));

    const revRes = await fetch(`${base}/api/agent/submissions/fac-00013`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: agentCookie },
      body: JSON.stringify({
        registered_name: "Gazipur Stitch & Wash Ltd.",
        entity_classification: "Direct Manufacturer (Own Factory)",
        primary_sector: "Knitwear & RMG",
        industrial_cluster: "Gazipur (Konabari / Sreepur)",
        physical_address: "Plot 44, Joydebpur Road, Gazipur 1700",
        workforce_size: "250 - 500",
        gps_lat: 23.9721,
        gps_lng: 90.3418,
        gps_accuracy_m: 14,
        core_products: "Cotton polo shirts, pique knitwear, enzyme washed tees",
        export_status: "Mixed Export & Domestic",
        export_markets: ["EU (Germany / Netherlands / France)"],
        moq_lead_time: "800 pcs • 35 days",
        monthly_capacity: "120,000 pcs/month",
        certifications: ["OEKO-TEX Standard 100"],
        machinery_observed: "95 Juki sewing machines, 2 washing drums, 14 circular knitters",
        raw_materials: "24/1 combed cotton yarn, reactive dyes",
        vendor_needs: ["Boiler & Steam Efficiency"],
        power_roof_profile: "900 kW REB + 25,000 sq ft tin roof",
        whatsapp_opt_in: "Yes",
        commercial_contact: { name: "Rakibul Islam", designation: "Commercial Manager", phone: "+8801718445511" },
        procurement_contact: { name: "Shohag Mia", designation: "Procurement Officer", phone: "+8801718445599" },
        evidence_paths: [{ evidence_type: "gate_photo", storage_path: "UIX-00013/gate-fixed.jpg" }],
      }),
    });
    assert.equal(revRes.status, 200);
    const revJson = await revRes.json();
    assert.equal(revJson.factory.status, "pending_audit");
    assert.equal(revJson.factory.revision_count, 1);

    // 3. Nearby Factory & Re-Verification Radar
    const radarRes = await fetch(`${base}/api/agent/nearby`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: agentCookie },
      body: JSON.stringify({ lat: 23.9845, lng: 90.3312, radiusM: 5000 }),
    });
    assert.equal(radarRes.status, 200);
    const radarJson = await radarRes.json();
    assert.ok(radarJson.count >= 2);
    assert.ok(radarJson.factories.some((f) => f.factory_code === "UIX-00014" && f.needs_refresh_flag));

    // 4. Assigned Live Inspection: check-in -> complete -> idempotent BDT bonus payout
    const inspList = await (await fetch(`${base}/api/agent/inspections`, { headers: { Cookie: agentCookie } })).json();
    assert.ok(inspList.inspections.some((i) => i.id === "insp-demo-1"));

    const checkInRes = await fetch(`${base}/api/agent/inspections/insp-demo-1`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: agentCookie },
      body: JSON.stringify({ action: "check_in", lat: 23.798, lng: 90.268, accuracyM: 12 }),
    });
    assert.equal(checkInRes.status, 200);
    assert.equal((await checkInRes.json()).inspection.status, "in_progress");

    const completeRes = await fetch(`${base}/api/agent/inspections/insp-demo-1`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: agentCookie },
      body: JSON.stringify({
        action: "complete",
        reportSummary: "Active DESMA injection line verified running; LWG Gold cert inspected on wall and valid.",
        reportChecklist: [
          { key: "machinery_active", label: "Active Machinery Lines Confirmed", result: "pass" },
        ],
        reportPhotos: [],
      }),
    });
    assert.equal(completeRes.status, 200);
    const completeJson = await completeRes.json();
    assert.equal(completeJson.inspection.status, "completed");
    assert.equal(completeJson.bonusCreditedBdt, 1500);

    // Repeating complete must NOT double-credit bonus
    const completeAgain = await fetch(`${base}/api/agent/inspections/insp-demo-1`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: agentCookie },
      body: JSON.stringify({
        action: "complete",
        reportSummary: "Active DESMA injection line verified running; LWG Gold cert inspected on wall and valid.",
        reportChecklist: [],
        reportPhotos: [],
      }),
    });
    assert.equal(completeAgain.status, 200);
    assert.equal((await completeAgain.json()).bonusCreditedBdt, 0);

    // 5. Visiting card AI OCR Auto-Fill (Demo fallback)
    const ocrRes = await fetch(`${base}/api/agent/ocr-card`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: agentCookie },
      body: JSON.stringify({
        imageBase64: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA==",
        mimeType: "image/jpeg",
        photoType: "visiting_card",
        factoryNameHint: "Apex Test Mill",
      }),
    });
    assert.equal(ocrRes.status, 200);
    const ocrJson = await ocrRes.json();
    assert.equal(ocrJson.ok, true);
    assert.ok(ocrJson.suggestion.phone);

    // 6. Agent Profile payout update + ignores role escalation
    const profRes = await fetch(`${base}/api/agent/profile`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: agentCookie },
      body: JSON.stringify({
        payout_method: "nagad",
        payout_account: "+8801711990011",
        daily_visit_target: 7,
        role: "admin",
      }),
    });
    assert.equal(profRes.status, 200);
    const profJson = await profRes.json();
    assert.equal(profJson.profile.payout_method, "nagad");
    assert.equal(profJson.profile.payout_account, "+8801711990011");
    assert.equal(profJson.profile.daily_visit_target, 7);
    assert.equal(profJson.profile.role, "agent");

    // 7. Admin settings updates inspection_payout_bdt
    const setBonus = await fetch(`${base}/api/admin/settings`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ inspection_payout_bdt: 2000 }),
    });
    assert.equal(setBonus.status, 200);
    assert.equal((await setBonus.json()).settings.inspection_payout_bdt, 2000);

    await fetch(`${base}/api/admin/settings`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ inspection_payout_bdt: 1500 }),
    });
  });
});

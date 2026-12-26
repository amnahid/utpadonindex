import { test, expect } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";

const NEXT_BIN = "./node_modules/.bin/next";

async function waitForServer(baseUrl: string, timeoutMs = 20_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/pricing`);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${baseUrl}`);
}

function startServer(port: number, extraEnv: Record<string, string>) {
  return spawn("/usr/bin/node", [NEXT_BIN, "start", "-p", String(port), "-H", "127.0.0.1"], {
    env: { ...process.env, ...extraEnv },
    stdio: ["ignore", "pipe", "pipe"],
  });
}

test.describe("Strict Auth Mode UI (default)", () => {
  const base = "http://127.0.0.1:3203";
  let srv: ChildProcess;

  test.beforeAll(async () => {
    srv = startServer(3203, {
      ENABLE_DEMO_MODE: "false",
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
      SUPABASE_SERVICE_ROLE_KEY: "",
    });
    await waitForServer(base);
  });

  test.afterAll(() => {
    srv?.kill("SIGTERM");
  });

  test("homepage shows empty state and no demo bypass buttons", async ({ page }) => {
    await page.goto(base);
    await expect(page.getByText("No verified factories published yet")).toBeVisible();
    await expect(page.getByText("Launch Interactive Demo Portal")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Create Account" })).toBeVisible();
  });

  test("unauthenticated /agent/intake redirects to /login with real auth form", async ({ page }) => {
    await page.goto(`${base}/agent/intake`);
    await expect(page).toHaveURL(/\/login\?next=%2Fagent%2Fintake/);
    await expect(page.getByRole("heading", { name: "Sign in to UtpadonIndex" })).toBeVisible();
    await expect(page.getByText("Supabase Auth Not Connected Yet")).toBeVisible();
    await expect(page.getByText("Instant Demo Mode")).toHaveCount(0);
  });

  test("/register renders real onboarding tracks without admin option", async ({ page }) => {
    await page.goto(`${base}/register`);
    await expect(page.getByRole("heading", { name: "Onboard to UtpadonIndex" })).toBeVisible();
    await expect(page.getByText("Global Sourcing Buyer (USD)")).toBeVisible();
    await expect(page.getByText("Local B2B Vendor (BDT)")).toBeVisible();
    await expect(page.getByText("Field Verification Agent")).toBeVisible();
    await expect(page.getByRole("radio", { name: /admin/i })).toHaveCount(0);
  });
});

test.describe("Interactive Demo Mode Graphical E2E Flows", () => {
  const base = "http://127.0.0.1:3204";
  let srv: ChildProcess;

  test.beforeAll(async () => {
    srv = startServer(3204, {
      ENABLE_DEMO_MODE: "true",
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
      SUPABASE_SERVICE_ROLE_KEY: "",
    });
    await waitForServer(base);
  });

  test.afterAll(() => {
    srv?.kill("SIGTERM");
  });

  test("Agent completes redesigned 5-step intake with GPS guard, watermark lightbox & receipt", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto(`${base}/login`);
    await page.getByRole("button", { name: "Field Agent PWA" }).click();
    await expect(page).toHaveURL(/\/agent$/);
    await expect(page.getByRole("heading", { name: "Field Command Dashboard" })).toBeVisible();
    await page.locator('nav[aria-label="Agent navigation"]').getByRole("link", { name: "Intake" }).click();
    await expect(page).toHaveURL(/\/agent\/intake/);
    await expect(page.getByRole("heading", { name: "Factory Verification Intake" })).toBeVisible();

    // Validation blocks Continue without GPS
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(
      page.getByRole("paragraph").filter({ hasText: "Capture a GPS lock near the main gate before continuing." })
    ).toBeVisible();

    // Open QA GPS Simulator & test Weak GPS + Duplicate guard + Unique lock
    await page.getByRole("button", { name: /Desktop \/ QA GPS Simulator/i }).click();
    await page.getByRole("button", { name: /Test Weak GPS/i }).click();
    await expect(page.getByText(/Too Weak — Blocked/i)).toBeVisible();

    await page.getByRole("button", { name: /Trigger 50m Duplicate/i }).click();
    await expect(page.getByText(/Submission Blocked — Existing Factory Within 50m/i)).toBeVisible();

    await page.getByRole("button", { name: /Gazipur Unique/i }).click();
    await expect(page.getByText(/Unique gate — no factories within 50m/i)).toBeVisible();

    // Fill Step 1 identity
    await page.locator("#f-name").fill("Padma Knitwear Playwright Ltd.");
    await page.locator("#f-addr").fill("Plot 27, Konabari BSCIC, Gazipur 1700");
    await page.getByRole("button", { name: "500 - 1,000" }).click();
    await page.getByRole("button", { name: "Continue" }).click();

    // Step 2: Sourcing Intel
    await expect(page.getByRole("heading", { name: /Buyer-Side Sourcing Intelligence/i })).toBeVisible();
    await page.locator("#f-products").fill("380 GSM organic cotton fleece hoodies and joggers");
    await page.getByRole("button", { name: "Continue" }).click();

    // Step 3: Buying Signals + quick-add machinery chips
    await expect(page.getByRole("heading", { name: /Floor Machinery & B2B Buying Signals/i })).toBeVisible();
    await page.getByRole("button", { name: "+ Fukuhara" }).click();
    await page.getByRole("button", { name: "+ Juki" }).click();
    await expect(page.locator("#f-machinery")).toHaveValue(/Fukuhara.*Juki/);
    await page.getByRole("button", { name: "Continue" }).click();

    // Step 4: Watermarked Evidence Studio + full-screen Lightbox
    await expect(page.getByRole("heading", { name: /Watermarked Evidence Studio/i })).toBeVisible();
    const qaButtons = page.getByRole("button", { name: /Generate Sample Watermarked Capture/i });
    await qaButtons.first().click();
    await expect(page.getByRole("button", { name: /Inspect Main Gate Signboard/i })).toBeVisible();
    await qaButtons.first().click(); // Floor photo
    await qaButtons.first().click(); // Visiting card
    await expect(page.getByText(/3\/3 required •/i)).toBeVisible();

    // Open & close native <dialog> lightbox
    await page.getByRole("button", { name: /Inspect Main Gate Signboard/i }).click();
    await expect(page.getByRole("heading", { name: /Main Gate Signboard — Watermark Audit/i })).toBeVisible();
    await page.getByRole("button", { name: "Close dialog" }).click();
    await page.getByRole("button", { name: "Continue" }).click();

    // Step 5: Separated Contacts + identical phone warning + submit receipt
    await expect(page.getByRole("heading", { name: /Separated Contacts, Opt-In & Final Review/i })).toBeVisible();
    await page.locator("#comm-name").fill("Imran Hasan");
    await page.locator("#comm-phone").fill("+8801733445501");
    await page.locator("#proc-name").fill("Nayeem Uddin");
    await page.locator("#proc-phone").fill("+8801733445501");
    await expect(page.getByText(/Both contacts use the exact same phone number/i)).toBeVisible();

    await page.locator("#proc-phone").fill("+8801733445502");
    await page.getByRole("button", { name: /Submit for Audit/i }).click();

    await expect(page.getByText("Ground-Truth Submission Recorded")).toBeVisible();
    await expect(page.getByText("Padma Knitwear Playwright Ltd.")).toBeVisible();
    expect(consoleErrors.filter((e) => !e.includes("openstreetmap"))).toEqual([]);
  });

  test("Admin Audit, Vendor Unlock dialog, and Buyer AI RFQ Matcher work end-to-end", async ({
    page,
  }) => {
    // Super Admin Executive Overview -> Audit Queue via sidebar
    await page.goto(`${base}/login`);
    await page.getByRole("button", { name: "Super Admin" }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("heading", { name: "Executive Command Center" })).toBeVisible();
    const overviewOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overviewOverflow).toBe(false);
    await page.locator('nav[aria-label="Admin navigation"]').getByRole("link", { name: /Audit Queue/ }).click();
    await expect(page).toHaveURL(/\/admin\/audits/);
    await expect(page.getByRole("heading", { name: "Split-Screen Audit Queue" })).toBeVisible();
    await expect(page.getByText("Gemini Vision OCR & Broker Risk Check")).toBeVisible();

    // Vendor portal cooldown & native dialog unlock + navbar overlap check
    await page.goto(`${base}/login`);
    await page.getByRole("button", { name: "B2B Vendor (BDT)" }).click();
    await expect(page).toHaveURL(/\/vendor\/search/);
    await expect(page.getByText(/Anti-spam protection active/i)).toBeVisible();
    const vendorOverlap = await page.evaluate(() => {
      const nav = document.querySelector('nav[aria-label="Portal navigation"]');
      const badge = Array.from(document.querySelectorAll("header a, header span")).find((el) =>
        el.textContent?.includes("credits")
      );
      if (!nav || !badge) return false;
      return nav.getBoundingClientRect().right > badge.getBoundingClientRect().left;
    });
    expect(vendorOverlap).toBe(false);
    await page.getByRole("button", { name: /Unlock Direct Contact/i }).first().click();
    await expect(page.getByRole("heading", { name: "Unlock Verified Factory Contact" })).toBeVisible();
    await page.getByRole("button", { name: /Confirm Unlock \(1 Credit\)/i }).click();
    await expect(page.getByRole("heading", { name: "Unlock Verified Factory Contact" })).toHaveCount(0);

    // Buyer AI RFQ Matcher + navbar overlap check
    await page.goto(`${base}/login`);
    await page.getByRole("button", { name: "Global Buyer (USD)" }).click();
    await expect(page).toHaveURL(/\/buyer\/discover/);
    const buyerOverlap = await page.evaluate(() => {
      const nav = document.querySelector('nav[aria-label="Portal navigation"]');
      const badge = Array.from(document.querySelectorAll("header a, header span")).find((el) =>
        el.textContent?.includes("credits")
      );
      if (!nav || !badge) return false;
      return nav.getBoundingClientRect().right > badge.getBoundingClientRect().left;
    });
    expect(buyerOverlap).toBe(false);
    await page.getByRole("link", { name: /AI RFQ Matcher/i }).first().click();
    await expect(page).toHaveURL(/\/buyer\/rfq-match/);
    await page.getByRole("button", { name: "EU Organic Hoodies" }).click();
    await page.getByRole("button", { name: "Match Top 10 Factories" }).click();
    await expect(page.getByText(/Top \d+ Ranked Direct Factories/i)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Apex Knit Composite Ltd." })).toBeVisible();
  });

  test("Agent proposes new sector -> hidden from Vendor -> Admin approves -> visible in Vendor", async ({
    page,
  }) => {
    // Agent proposes new sector inside /agent/intake
    await page.goto(`${base}/login`);
    await page.getByRole("button", { name: "Field Agent PWA" }).click();
    await expect(page).toHaveURL(/\/agent$/);
    await page.locator('nav[aria-label="Agent navigation"]').getByRole("link", { name: "Intake" }).click();
    await expect(page).toHaveURL(/\/agent\/intake/);
    await page.getByRole("button", { name: "Propose New" }).nth(1).click();
    await expect(page.getByRole("heading", { name: "Propose New Manufacturing Sector" })).toBeVisible();
    await page.locator("#prop-label").fill("EV Battery Components");
    await page.getByRole("button", { name: "Submit for Admin Approval" }).click();
    await expect(page.getByText(/Proposed "EV Battery Components" for Admin approval/i)).toBeVisible();

    // Vendor MUST NOT see unapproved proposal in sector dropdown
    await page.goto(`${base}/login`);
    await page.getByRole("button", { name: "B2B Vendor (BDT)" }).click();
    await expect(page).toHaveURL(/\/vendor\/search/);
    const vendorOptionsBefore = await page.locator('select[aria-label="Filter by sector"] option').allTextContents();
    expect(vendorOptionsBefore).not.toContain("EV Battery Components");

    // Admin approves proposal in /admin/taxonomies via sidebar
    await page.goto(`${base}/login`);
    await page.getByRole("button", { name: "Super Admin" }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await page.locator('nav[aria-label="Admin navigation"]').getByRole("link", { name: /Taxonomies/ }).click();
    await expect(page).toHaveURL(/\/admin\/taxonomies/);
    await expect(page.getByText("EV Battery Components")).toBeVisible();
    await page
      .locator("div", { hasText: "EV Battery Components" })
      .getByRole("button", { name: "Approve & Publish" })
      .first()
      .click();
    await expect(page.getByText(/Approved "EV Battery Components"/i)).toBeVisible();

    // Vendor NOW sees approved sector in filter dropdown
    await page.goto(`${base}/login`);
    await page.getByRole("button", { name: "B2B Vendor (BDT)" }).click();
    await expect(page).toHaveURL(/\/vendor\/search/);
    const vendorOptionsAfter = await page.locator('select[aria-label="Filter by sector"] option').allTextContents();
    expect(vendorOptionsAfter).toContain("EV Battery Components");
  });

  test("Super Admin creates Discord-style role, toggles permissions, assigns member, and persists on reload", async ({
    page,
  }) => {
    await page.goto(`${base}/login`);
    await page.getByRole("button", { name: "Super Admin" }).click();
    await expect(page).toHaveURL(/\/admin$/);

    await page
      .locator('nav[aria-label="Admin navigation"]')
      .getByRole("link", { name: /Roles & Permissions/ })
      .click();
    await expect(page).toHaveURL(/\/admin\/roles/);
    await expect(page.getByRole("heading", { name: /Roles & Permissions Hierarchy/ })).toBeVisible();

    // Check zero horizontal overflow at 1280px
    const rolesOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(rolesOverflow).toBe(false);

    // Create custom role
    await page.getByRole("button", { name: "Create Role" }).click();
    await page.locator("#new-role-name").fill("Dhaka Compliance Officer");
    await page.getByRole("button", { name: "Create Role" }).last().click();
    await expect(page.getByText(/Created role "Dhaka Compliance Officer"/i)).toBeVisible();

    // Toggle permissions & save via Discord-style floating bar
    await page.getByRole("switch", { name: "View Audit Queue" }).click();
    await page.getByRole("switch", { name: "Manage Taxonomies" }).click();
    await expect(page.getByText(/unsaved changes/i)).toBeVisible();
    await page.getByRole("button", { name: "Save Changes" }).click();
    await expect(page.getByText(/Saved changes to "Dhaka Compliance Officer"/i)).toBeVisible();

    // Assign member in Members tab
    await page.getByRole("tab", { name: /^Members/ }).click();
    await page.getByLabel("Select member to assign").selectOption({ index: 1 });
    await page.getByRole("button", { name: "Add Member" }).click();
    await expect(page.getByText(/Member assigned to "Dhaka Compliance Officer"/i)).toBeVisible();

    // Reload and verify persistence
    await page.reload();
    await expect(page.getByRole("button", { name: /Dhaka Compliance Officer Rank/i })).toBeVisible();
  });

  test("Super Admin manages Users & Agents and dispatches a $199 Live Inspection", async ({
    page,
  }) => {
    await page.goto(`${base}/login`);
    await page.getByRole("button", { name: "Super Admin" }).click();
    await expect(page).toHaveURL(/\/admin$/);

    // Users & Agents page
    await page
      .locator('nav[aria-label="Admin navigation"]')
      .getByRole("link", { name: /Users & Agents/ })
      .click();
    await expect(page).toHaveURL(/\/admin\/users/);
    await expect(page.getByRole("heading", { name: /Users & Field Agent Directory/ })).toBeVisible();
    const usersOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(usersOverflow).toBe(false);

    // Create new Field Agent
    await page.getByRole("button", { name: "Create / Invite User" }).click();
    await page.locator("#cu-name").fill("Farhan Siddiqui");
    await page.locator("#cu-email").fill("farhan.agent@utpadonindex.com");
    await page.getByRole("button", { name: "Create Account" }).click();
    await expect(page.getByText(/Created account for "Farhan Siddiqui"/i)).toBeVisible();

    // Suspend and reactivate Farhan
    const farhanRow = page.locator("tr", { hasText: "Farhan Siddiqui" });
    await farhanRow.getByRole("button", { name: "Suspend" }).click();
    await expect(page.getByText(/Suspended "Farhan Siddiqui"/i)).toBeVisible();
    await farhanRow.getByRole("button", { name: "Reactivate" }).click();
    await expect(page.getByText(/Reactivated "Farhan Siddiqui"/i)).toBeVisible();

    // Field Agent Scorecards tab
    await page.getByRole("tab", { name: /Field Agent Scorecards/ }).click();
    await expect(page.getByText("Tanvir Hossain")).toBeVisible();

    // Live Inspections dispatch page
    await page
      .locator('nav[aria-label="Admin navigation"]')
      .getByRole("link", { name: /Live Inspections/ })
      .click();
    await expect(page).toHaveURL(/\/admin\/inspections/);
    await expect(page.getByRole("heading", { name: /On-Demand \$199 Live Inspection Dispatch/ })).toBeVisible();
    const inspOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(inspOverflow).toBe(false);

    // Dispatch unassigned inspection (UIX-00001 Apex Knit) and complete with report link
    await page.getByRole("button", { name: "Dispatch / Manage" }).first().click();
    await page.locator("#disp-agent").selectOption({ index: 1 });
    await page.locator("#disp-status").selectOption("completed");
    await page.locator("#disp-report").fill("https://reports.utpadonindex.com/apex-knit-audit");
    await page.getByRole("button", { name: "Save Dispatch" }).click();
    await expect(page.getByText(/Updated UIX-00001 → COMPLETED/i)).toBeVisible();

    await page.reload();
    await expect(page.getByRole("link", { name: /View Inspection Report/i }).first()).toBeVisible();
  });

  test("Phase 3 upgrades: Registry editor & cooldown reset, Audit lightbox, Payout notes, Taxonomy edit", async ({
    page,
  }) => {
    await page.goto(`${base}/login`);
    await page.getByRole("button", { name: "Super Admin" }).click();
    await expect(page).toHaveURL(/\/admin$/);

    // Master Registry: filter UIX-00002 -> open editor -> reset cooldown -> save note
    await page
      .locator('nav[aria-label="Admin navigation"]')
      .getByRole("link", { name: /Master Registry/ })
      .click();
    await expect(page).toHaveURL(/\/admin\/factories/);
    await page.getByLabel("Search factories").fill("UIX-00002");
    await expect(page.getByText(/Cooldown \(8\/8\)/)).toBeVisible();
    await page.getByRole("button", { name: "Inspect / Edit" }).first().click();
    await page.locator("#ef-notes").fill("Phase 3 verified note");
    await page.getByRole("button", { name: "Save Changes" }).click();
    await expect(page.getByText(/Saved changes for UIX-00002/i)).toBeVisible();

    await page.getByRole("tab", { name: /Contacts & Cooldown/ }).click();
    await page.getByRole("button", { name: "Reset Cooldown" }).first().click();
    await expect(page.getByText(/Reset 30-day anti-spam cooldown/i)).toBeVisible();
    await page.getByRole("button", { name: "Close dialog" }).click();

    // Audit Queue: switch tabs + open Evidence Lightbox
    await page
      .locator('nav[aria-label="Admin navigation"]')
      .getByRole("link", { name: /Audit Queue/ })
      .click();
    await expect(page).toHaveURL(/\/admin\/audits/);
    await page.getByRole("tab", { name: /Flagged Broker/ }).click();
    await page.getByRole("tab", { name: /Pending Audit/ }).click();
    await page.getByRole("button", { name: /Zoom gate_photo evidence/i }).click();
    await expect(page.getByRole("heading", { name: /Watermarked Evidence/i })).toBeVisible();
    await page.getByRole("button", { name: "Close dialog" }).click();

    // Taxonomies: edit existing approved option
    await page
      .locator('nav[aria-label="Admin navigation"]')
      .getByRole("link", { name: /Taxonomies/ })
      .click();
    await expect(page).toHaveURL(/\/admin\/taxonomies/);
    await page.getByRole("button", { name: "Edit" }).first().click();
    await page.locator("#edit-tax-desc").fill("Phase 3 edited taxonomy description");
    await page.getByRole("button", { name: "Save Option" }).click();
    await expect(page.getByText(/Updated "/i)).toBeVisible();

    // Payouts: filter & verify page renders cleanly without overflow
    await page
      .locator('nav[aria-label="Admin navigation"]')
      .getByRole("link", { name: /Agent Payouts/ })
      .click();
    await expect(page).toHaveURL(/\/admin\/payouts/);
    await expect(page.getByLabel("Filter payouts by agent")).toBeVisible();
    const payoutsOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(payoutsOverflow).toBe(false);
  });

  test("Phase 4: Billing credit adjustment, Platform Settings, Integration Health & Audit Log", async ({
    page,
  }) => {
    await page.goto(`${base}/login`);
    await page.getByRole("button", { name: "Super Admin" }).click();
    await expect(page).toHaveURL(/\/admin$/);

    // Billing & Credits
    await page
      .locator('nav[aria-label="Admin navigation"]')
      .getByRole("link", { name: /Billing & Credits/ })
      .click();
    await expect(page).toHaveURL(/\/admin\/billing/);
    await expect(page.getByRole("heading", { name: /Billing, Credits & Unlock Monitor/ })).toBeVisible();
    const billingOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(billingOverflow).toBe(false);

    // Adjust wallet credits (+5)
    await page.getByRole("button", { name: "Adjust Credits / Plan" }).first().click();
    await page.locator("#adj-credits").fill("5");
    await page.locator("#adj-reason").fill("Playwright bonus credit test");
    await page.getByRole("button", { name: "Apply Adjustment" }).click();
    await expect(page.getByText(/Adjusted wallet for/i)).toBeVisible();

    await page.getByRole("tab", { name: /Transaction Ledger/ }).click();
    await expect(page.getByText("Playwright bonus credit test")).toBeVisible();
    await page.getByRole("tab", { name: /Unlocks & Cooldowns/ }).click();
    await expect(page.getByText(/Procurement Contact Cooldown Watch/)).toBeVisible();

    // Settings & Audit Log
    await page
      .locator('nav[aria-label="Admin navigation"]')
      .getByRole("link", { name: /Settings & Audit Log/ })
      .click();
    await expect(page).toHaveURL(/\/admin\/settings/);
    await expect(page.getByRole("heading", { name: /Platform Settings & Audit Log/ })).toBeVisible();
    const settingsOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(settingsOverflow).toBe(false);

    await page.locator("#set-payout").fill("300");
    await page.getByRole("button", { name: "Save Settings" }).click();
    await expect(page.getByText(/Platform operational guardrails saved/i)).toBeVisible();

    // Restore default 250
    await page.locator("#set-payout").fill("250");
    await page.getByRole("button", { name: "Save Settings" }).click();
    await expect(page.getByText(/Platform operational guardrails saved/i)).toBeVisible();

    await page.getByRole("tab", { name: /Integration Health/ }).click();
    await expect(page.getByText("Gemini 2.5 Flash AI")).toBeVisible();

    await page.getByRole("tab", { name: /Admin Audit Log/ }).click();
    await expect(page.getByText("settings.updated").first()).toBeVisible();
  });

  test("Field Agent Console: Dashboard, OCR auto-fill, Offline Queue resume, Submissions fix, Radar, Live Inspection bonus & Digital ID", async ({
    page,
  }) => {
    await page.goto(`${base}/login`);
    await page.getByRole("button", { name: "Field Agent PWA" }).click();
    await expect(page).toHaveURL(/\/agent$/);
    await expect(page.getByRole("heading", { name: "Field Command Dashboard" })).toBeVisible();

    const dashOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(dashOverflow).toBe(false);

    // 1. Intake AI OCR auto-fill + Save Draft to Queue -> Resume & Edit
    await page.locator('nav[aria-label="Agent navigation"]').getByRole("link", { name: "Intake" }).click();
    await expect(page).toHaveURL(/\/agent\/intake/);
    await page.getByRole("button", { name: "Fill Sample" }).click();
    await page.locator('nav[aria-label="Intake progress"]').getByRole("button", { name: /Photos/i }).click();
    await page.getByRole("button", { name: /Generate Sample Watermarked Capture/i }).first().click();
    await page.getByRole("button", { name: /Auto-Fill from Photo \(AI OCR\)/i }).first().click();
    await expect(page.getByText(/AI OCR Extracted/i)).toBeVisible();
    await page.getByRole("button", { name: "Apply to Identity" }).click();
    await page.getByRole("button", { name: /Queue Offline/i }).click();
    await expect(page.getByText(/saved offline to IndexedDB Queue/i)).toBeVisible();

    await page.locator('nav[aria-label="Agent navigation"]').getByRole("link", { name: /Queue/ }).click();
    await expect(page).toHaveURL(/\/agent\/queue/);
    await expect(page.getByRole("link", { name: /Resume & Edit/i }).first()).toBeVisible();
    await page.getByRole("link", { name: /Resume & Edit/i }).first().click();
    await expect(page).toHaveURL(/\/agent\/intake\?draftId=/);
    await expect(page.getByText(/Loaded offline draft/i)).toBeVisible();

    // 2. My Submissions: Fix & Resubmit rejected factory UIX-00013
    await page.locator('nav[aria-label="Agent navigation"]').getByRole("link", { name: /Visits/ }).click();
    await expect(page).toHaveURL(/\/agent\/submissions/);
    await expect(page.getByText("UIX-00013")).toBeVisible();
    await page.getByRole("link", { name: "Fix & Resubmit" }).first().click();
    await expect(page).toHaveURL(/\/agent\/intake\?reviseId=fac-00013/);
    await expect(page.getByText(/Fix & Resubmit Mode/i)).toBeVisible();
    await page.locator('nav[aria-label="Intake progress"]').getByRole("button", { name: /Review/i }).click();
    await page.locator("#proc-phone").fill("+8801718445599");
    await page.getByRole("button", { name: /Submit for Audit/i }).click();
    await expect(page.getByText("Revision Resubmitted for Audit")).toBeVisible();

    // 3. Nearby Radar + Download Offline Cluster Pack
    await page.locator('nav[aria-label="Agent navigation"]').getByRole("link", { name: "Radar" }).click();
    await expect(page).toHaveURL(/\/agent\/radar/);
    await page.getByRole("button", { name: /Desktop \/ QA Location Simulator/i }).click();
    await page.getByRole("button", { name: "Gazipur Konabari" }).click();
    await expect(page.getByText(/Centered radar on Gazipur Konabari/i)).toBeVisible();
    await page.getByRole("button", { name: /Download Offline Cluster Pack/i }).click();
    await expect(page.getByText(/Downloaded Offline Cluster Pack/i)).toBeVisible();

    // 4. Assigned Live Inspection -> QA Gate Check-In -> Complete Report -> verify Earnings bonus
    await page.locator('nav[aria-label="Agent navigation"]').getByRole("link", { name: /Inspections/ }).click();
    await expect(page).toHaveURL(/\/agent\/inspections/);
    await expect(page.getByText("UIX-00004")).toBeVisible();
    await page.getByRole("button", { name: "QA Gate Check-In" }).first().click();
    await expect(page.getByText(/Checked in at UIX-00004/i)).toBeVisible();
    await page.getByRole("button", { name: "Complete Report" }).first().click();
    await page.getByRole("button", { name: "Add QA Sample Photo" }).click();
    await page.locator("#insp-summary").fill("Verified DESMA footwear line running smoothly and LWG Gold certificate valid.");
    await page.getByRole("button", { name: /Complete & Submit Report/i }).click();
    await expect(page.getByText(/Live Inspection bonus added to your Earnings ledger/i)).toBeVisible();

    await page.locator('nav[aria-label="Agent navigation"]').getByRole("link", { name: /Earnings/ }).click();
    await expect(page).toHaveURL(/\/agent\/earnings/);
    await expect(page.getByText("৳1,500").first()).toBeVisible();
    await expect(page.getByText("Live Inspection").first()).toBeVisible();

    // 5. Agent Profile & Digital Gate ID modal
    await page.locator('nav[aria-label="Agent navigation"]').getByRole("link", { name: /ID & Payout/ }).click();
    await expect(page).toHaveURL(/\/agent\/profile/);
    await page.locator("#prof-payout-acc").fill("+8801711887766");
    await page.getByRole("button", { name: /Save Profile & Payout/i }).click();
    await expect(page.getByText(/Payout account and field preferences saved/i)).toBeVisible();
    await page.getByRole("button", { name: /Present Full-Screen at Gate/i }).click();
    await expect(page.getByRole("heading", { name: "Official Field Agent Pass" })).toBeVisible();
    await page.getByRole("button", { name: "Close dialog" }).click();

    // 6. Verify mobile viewport overflow on Field Command Dashboard
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${base}/agent`);
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(mobileOverflow).toBe(false);

    // 7. Verify Buyer sees the structured inspection report
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${base}/login`);
    await page.getByRole("button", { name: "Global Buyer (USD)" }).click();
    await expect(page).toHaveURL(/\/buyer\/discover/);
    await page.goto(`${base}/buyer/inspections`);
    await expect(page.getByText(/Verified DESMA footwear line running smoothly/i)).toBeVisible();
  });
});

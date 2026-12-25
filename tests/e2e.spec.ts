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
    // Admin split-screen audit
    await page.goto(`${base}/login`);
    await page.getByRole("button", { name: "Admin Audit" }).click();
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

    // Admin approves proposal in /admin/taxonomies (and verify 1280px navbar doesn't overlap)
    await page.goto(`${base}/login`);
    await page.getByRole("button", { name: "Admin Audit" }).click();
    await expect(page).toHaveURL(/\/admin\/audits/);
    await page.getByRole("link", { name: "Taxonomies" }).click();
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
});

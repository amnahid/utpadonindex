import { defineConfig } from "@playwright/test";
import fs from "node:fs";

const systemChromium = "/usr/bin/chromium";

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  reporter: [["list"]],
  use: {
    viewport: { width: 1280, height: 800 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    launchOptions: {
      executablePath: fs.existsSync(systemChromium) ? systemChromium : undefined,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-crash-reporter"],
    },
  },
});

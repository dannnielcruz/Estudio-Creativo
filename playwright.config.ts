import { defineConfig } from "@playwright/test";

// E2E contra `vite dev` (expone window.__studio solo en DEV).
// En local puedes apuntar a un Chromium ya instalado con PW_CHROMIUM=/ruta/al/binario.
export default defineConfig({
  testDir: "e2e",
  testMatch: /.*\.spec\.ts/,
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://127.0.0.1:1420/",
    viewport: { width: 1400, height: 900 },
    trace: "off",
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  webServer: {
    command: "pnpm dev",
    url: "http://127.0.0.1:1420/",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});

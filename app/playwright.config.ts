import { defineConfig } from "@playwright/test";

const prefix = process.env.PAGES_BASE || "/Sleeve_Garden/";
const baseURL = "http://127.0.0.1:4189" + prefix;
export default defineConfig({
  testDir: "./e2e",
  timeout: 30000,
  expect: { timeout: 5000 },
  workers: 1,
  use: {
    baseURL,
    channel: process.env.SG_BROWSER || undefined,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 960 } } },
    {
      name: "mobile",
      use: {
        viewport: { width: 375, height: 812 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command:
      "npm run preview -- --host 127.0.0.1 --port 4189 --bypass-lock --strictPort --base " +
      prefix,
    url: baseURL,
    reuseExistingServer: false,
  },
});

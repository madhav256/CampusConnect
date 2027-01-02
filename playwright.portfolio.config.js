import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/portfolio",
  timeout: 30000,
  workers: 1,
  use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:4173", screenshot: "only-on-failure" },
  webServer: {
    command: "npm run preview:portfolio -- --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: false,
    timeout: 30000,
  },
});

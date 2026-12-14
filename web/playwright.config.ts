import { defineConfig } from "@playwright/test";

// Product-page e2e specs run against the Vite dev server (serves /app.html;
// the specs rewrite document requests for client routes to it).
export default defineConfig({
  testDir: "./e2e",
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://localhost:4173",
    viewport: { width: 390, height: 844 }, // product pages must work at 390px
  },
  webServer: {
    command: "npm run dev -- --port 4173 --strictPort",
    url: "http://localhost:4173/app.html",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});

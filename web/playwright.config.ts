import { defineConfig } from "@playwright/test";

// Product-page e2e specs run against the Vite dev server (serves /index.html;
// the specs rewrite document requests for client routes to it).
export default defineConfig({
  testDir: "./e2e",
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://localhost:4173",
    // The demo-loop spec watches /stage while driving /stage/break: without these,
    // Chrome throttles the backgrounded projector's 15s status poll to ~1/minute
    // and "Patch published" can't light. The real projector is a foregrounded screen.
    launchOptions: {
      args: ["--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding"],
    },
    viewport: { width: 390, height: 844 }, // product pages must work at 390px
    colorScheme: "dark", // #469: goldens are shot in the app's native dark scheme
  },
  webServer: {
    command: "npm run dev -- --port 4173 --strictPort",
    url: "http://localhost:4173/",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});

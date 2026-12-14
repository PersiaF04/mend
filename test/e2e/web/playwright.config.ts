import { defineConfig } from "@playwright/test";

// Serves web/ (lane 6) as static files; the specs skip as "pending: lane 6" until it exists.
export default defineConfig({
  testDir: ".",
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL: "http://localhost:4173" },
  webServer: {
    command: "python3 -m http.server 4173 --bind 127.0.0.1 --directory ../../../web",
    url: "http://localhost:4173/",
    reuseExistingServer: !process.env.CI,
  },
});

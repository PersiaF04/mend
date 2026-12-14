import { defineConfig } from "@playwright/test";

const port = Number(process.env.WEB_E2E_PORT ?? 4174);
const baseURL = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${port}`;
const executablePath = process.env.PLAYWRIGHT_CHROME;

export default defineConfig({
  testDir: "./e2e",
  reporter: [["list"]],
  use: {
    baseURL,
    viewport: { width: 390, height: 844 },
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  ...(process.env.E2E_BASE_URL
    ? {}
    : {
        webServer: {
          command: `npx vite --host 127.0.0.1 --port ${port} --strictPort`,
          url: `${baseURL}/app.html`,
          reuseExistingServer: !process.env.CI,
        },
      }),
});

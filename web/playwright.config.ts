import { defineConfig } from "@playwright/test";

const port = Number(process.env.MEND_E2E_PORT ?? 5173);
const baseURL = process.env.MEND_E2E_URL ?? `http://127.0.0.1:${port}`;
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;

export default defineConfig({
  testDir: "./e2e",
  reporter: [["list"]],
  use: {
    baseURL,
    viewport: { width: 390, height: 844 },
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  ...(process.env.MEND_E2E_URL
    ? {}
    : {
        webServer: {
          command: `npm run dev -- --host 127.0.0.1 --port ${port} --strictPort`,
          url: `${baseURL}/app.html`,
          reuseExistingServer: !process.env.CI,
          timeout: 30_000,
        },
      }),
});

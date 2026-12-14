/// <reference types="vitest/config" />
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const coreTypes = fileURLToPath(new URL("../src/core/types.ts", import.meta.url));
const productPath = /^\/(sign-in|onboarding|clients|connections|activity|settings)(\/|$|\?)/;

const appEntry: Plugin = {
  name: "mend-app-entry",
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (req.url && productPath.test(req.url)) req.url = "/app.html";
      next();
    });
  },
};

export default defineConfig({
  plugins: [react(), appEntry],
  resolve: { alias: { "@core/types": coreTypes, "@core": fileURLToPath(new URL("../src/core", import.meta.url)) } },
  build: {
    // app.html is the React app; the raw web/*.html pages stay servable until they are ported.
    rollupOptions: { input: fileURLToPath(new URL("app.html", import.meta.url)) },
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["./src/test/setup.ts"],
    globals: false,
  },
});

/// <reference types="vitest/config" />
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const coreTypes = fileURLToPath(new URL("../src/core/types.ts", import.meta.url));
const webDir = fileURLToPath(new URL(".", import.meta.url));

/** Serve app.html for React SPA routes while keeping raw web/*.html pages accessible. */
const appFallback = (): Plugin => ({
  name: "mend-app-fallback",
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      const path = req.url?.split("?")[0] ?? "";
      const rel = path.replace(/^\/+/, "");
      const hasRawHtml = rel !== "" && !rel.includes("..") && existsSync(`${webDir}${rel}.html`);
      if (req.method === "GET" && req.headers.accept?.includes("text/html") && path !== "/" && !path.includes(".") && !path.startsWith("/api/") && !path.startsWith("/@") && !hasRawHtml) {
        req.url = "/app.html";
      }
      next();
    });
  },
});

export default defineConfig({
  plugins: [react(), appFallback()],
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

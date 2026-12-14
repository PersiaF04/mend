/// <reference types="vitest/config" />
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { FontaineTransform } from "fontaine";

const coreTypes = fileURLToPath(new URL("../src/core/types.ts", import.meta.url));

/**
 * vite preview serves dist/ flat and its SPA fallback looks for index.html,
 * which the build never emits (app.html is the input). Rewrite extensionless
 * document requests to the app shell so the built app is previewable at any
 * route — `vite dev` is untouched (it needs index.html for the raw pages).
 */
const previewAppFallback: Plugin = {
  name: "preview-app-fallback",
  configurePreviewServer(server) {
    server.middlewares.use((req, _res, next) => {
      const path = (req.url ?? "").split("?")[0];
      const accept = req.headers.accept ?? "*/*";
      const wantsHtml = accept.includes("text/html") || accept.includes("*/*");
      if (req.method === "GET" && wantsHtml && !path.includes(".")) req.url = "/app.html";
      next();
    });
  },
};

/** Metric-compatible fallbacks so font loading causes no layout shift (#92917). */
const fontaineOptions = {
  fallbacks: {
    "Inter Variable": ["Segoe UI", "Helvetica Neue", "Arial", "Noto Sans", "Liberation Sans"],
    "JetBrains Mono": ["Courier New", "Roboto Mono", "Noto Sans Mono", "Liberation Mono"],
  },
};

export default defineConfig({
  plugins: [react(), previewAppFallback, FontaineTransform.vite(fontaineOptions)],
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

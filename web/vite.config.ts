/// <reference types="vitest/config" />
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { FontaineTransform } from "fontaine";

const coreTypes = fileURLToPath(new URL("../src/core/types.ts", import.meta.url));

/** Metric-compatible fallbacks so font loading causes no layout shift (#92917). */
const fontaineOptions = {
  fallbacks: {
    "Instrument Sans Variable": ["Segoe UI", "Helvetica Neue", "Arial", "Noto Sans", "Liberation Sans"],
    "IBM Plex Mono": ["Courier New", "Roboto Mono", "Noto Sans Mono", "Liberation Mono"],
  },
};

export default defineConfig({
  plugins: [react(), FontaineTransform.vite(fontaineOptions)],
  server: {
    // Point the app's same-origin /api/* at a real Mend server: MEND_API_PROXY=http://localhost:3000
    proxy: process.env.MEND_API_PROXY ? { "/api": process.env.MEND_API_PROXY } : undefined,
  },
  resolve: { alias: { "@core/types": coreTypes, "@core": fileURLToPath(new URL("../src/core", import.meta.url)) } },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["./src/test/setup.ts"],
    globals: false,
  },
});

/// <reference types="vitest/config" />
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const coreTypes = fileURLToPath(new URL("../src/core/types.ts", import.meta.url));

export default defineConfig({
  plugins: [react()],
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

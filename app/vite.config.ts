import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  publicDir: "../workspace/public",
  base: process.env.PAGES_BASE || "./",
  test: { include: ["src/**/*.test.ts"] },
});

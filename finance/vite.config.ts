import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Relative base so the build can be served from any path (Claude artifact, GitHub Pages, file host).
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: {
    target: "es2022",
    assetsDir: "assets",
    chunkSizeWarningLimit: 900,
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});

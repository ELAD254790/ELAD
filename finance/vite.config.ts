import { defineConfig, type Plugin } from "vitest/config";
import react from "@vitejs/plugin-react";

// The artifact host rejects JS files with raw control bytes (SheetJS code-page tables have them).
// Inside string, template and regex literals "\xNN" means the same character, so escaping is safe.
function escapeControlChars(): Plugin {
  return {
    name: "escape-control-chars",
    generateBundle(_opts, bundle) {
      for (const item of Object.values(bundle)) {
        if (item.type === "chunk") {
          item.code = item.code.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, (c) => "\\x" + c.charCodeAt(0).toString(16).padStart(2, "0"));
        } else if (item.type === "asset" && item.fileName.endsWith(".js") && typeof item.source === "string") {
          item.source = item.source.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, (c) => "\\x" + c.charCodeAt(0).toString(16).padStart(2, "0"));
        }
      }
    },
  };
}

// Relative base so the build can be served from any path (Claude artifact, GitHub Pages, file host).
export default defineConfig({
  base: "./",
  plugins: [react(), escapeControlChars()],
  build: {
    target: "es2022",
    assetsDir: "assets",
    chunkSizeWarningLimit: 1300,
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
  },
});

/* The downloadable build: the whole app — code, styles, fonts, PDF and Excel readers — in one HTML file
   that opens from the disk with no server. `npm run build:offline` → dist-offline/matzpen.html */
import { defineConfig, mergeConfig, type Plugin } from "vite";
import { fileURLToPath } from "node:url";
import base from "./vite.config.ts";

function singleFile(): Plugin {
  return {
    name: "single-file",
    enforce: "post",
    generateBundle(_opts, bundle) {
      const html = Object.values(bundle).find((b) => b.type === "asset" && b.fileName === "index.html");
      if (!html || html.type !== "asset") return;
      let page = String(html.source);
      const take = (file: string) => {
        const name = file.replace(/^\.\//, "");
        const item = bundle[name];
        if (!item) throw new Error(`single-file: ${name} is not in the bundle`);
        delete bundle[name];
        return item.type === "chunk" ? item.code : String(item.source);
      };
      page = page.replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/g, (_m, src) => {
        // with code splitting off, Vite leaves its preload-list markers unfilled: there is nothing to preload
        const code = take(src)
          .replace(/__VITE_PRELOAD__[0-9a-f]{32}/g, "void 0")
          .replace(/<\/script/gi, "<\\/script")
          .replace(/<!--/g, "<\\!--");
        return `<script type="module">${code}</script>`;
      });
      page = page.replace(/<link rel="stylesheet" crossorigin href="([^"]+)">/g, (_m, href) => `<style>${take(href)}</style>`);
      page = page.replace(/<link rel="modulepreload"[^>]*>/g, "");
      const left = Object.keys(bundle).filter((k) => k !== "index.html");
      if (left.length) throw new Error(`single-file: not inlined: ${left.join(", ")}`);
      html.source = page;
      html.fileName = "matzpen.html";
    },
  };
}

export default mergeConfig(
  base,
  defineConfig({
    mode: "offline",
    plugins: [singleFile()],
    resolve: {
      alias: [{ find: /^\.\/pdfWorker$/, replacement: fileURLToPath(new URL("./src/lib/pdfWorker.offline.ts", import.meta.url)) }],
    },
    build: {
      outDir: "dist-offline",
      emptyOutDir: true,
      assetsInlineLimit: () => true,
      cssCodeSplit: false,
      modulePreload: false,
      chunkSizeWarningLimit: 8000,
      rolldownOptions: { output: { codeSplitting: false } },
    },
  }),
);

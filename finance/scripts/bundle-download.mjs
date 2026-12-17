// After both builds: ship the single-file app next to the web build (for the in-app download button)
// and keep a copy in download/ for a direct link from the repository.
import { copyFileSync, statSync } from "node:fs";
const src = "dist-offline/matzpen.html";
copyFileSync(src, "dist/matzpen.html");
copyFileSync(src, "download/matzpen.html");
console.log(`matzpen.html ${(statSync(src).size / 1e6).toFixed(1)} MB → dist/ and download/`);

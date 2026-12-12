import { copyFile, readFile, writeFile } from "node:fs/promises";
import { build as bundle } from "esbuild";
import { build as buildPanel } from "vite";

const local = process.argv.includes("--local");
const outDir = local ? "dev-dist" : "dist";
const manifest = JSON.parse(await readFile("manifest.json", "utf8"));
const origin = local ? "http://localhost:22052" : new URL(manifest.host_permissions[0]).origin;
const define = { __VOCA_ORIGIN__: JSON.stringify(origin) };
if (local) {
  manifest.name += " (Local)";
  manifest.host_permissions = ["http://localhost/*"];
}

await buildPanel({
  configFile: false,
  base: "./",
  define,
  build: {
    outDir,
    target: "chrome116",
    rollupOptions: { input: "sidepanel.html" },
  },
});

await Promise.all([
  copyFile(outDir + "/sidepanel.html", outDir + "/popup.html"),
  bundle({
    entryPoints: ["src/background.ts"],
    outfile: outDir + "/background.js",
    bundle: true,
    format: "esm",
    target: "chrome116",
    minify: true,
    define,
  }),
  bundle({
    entryPoints: ["src/content/reading.ts"],
    outfile: outDir + "/reading.js",
    bundle: true,
    format: "iife",
    target: "chrome116",
    minify: true,
  }),
  copyFile("src/content/reading.css", outDir + "/reading.css"),
  copyFile("icon-128.png", outDir + "/icon.png"),
  writeFile(outDir + "/manifest.json", JSON.stringify(manifest, null, 2) + "\n"),
]);

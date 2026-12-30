import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const WASM_FILES = [
  "vision_wasm_internal.js",
  "vision_wasm_internal.wasm",
  "vision_wasm_nosimd_internal.js",
  "vision_wasm_nosimd_internal.wasm",
];

/**
 * Self-hosts MediaPipe Vision WASM binaries from node_modules during dev & build
 * so browser-local AI hair segmentation works without external CDN dependency.
 */
function mediapipeWasmPlugin(): Plugin {
  const wasmSrcDir = path.resolve(__dirname, "node_modules/@mediapipe/tasks-vision/wasm");
  return {
    name: "tonycard-mediapipe-wasm",
    configureServer(server) {
      server.middlewares.use("/mediapipe/wasm", (req, res, next) => {
        const cleanName = path.basename((req.url || "").split("?")[0]);
        if (!WASM_FILES.includes(cleanName)) return next();
        const filePath = path.join(wasmSrcDir, cleanName);
        if (!fs.existsSync(filePath)) return next();
        res.setHeader(
          "Content-Type",
          cleanName.endsWith(".wasm") ? "application/wasm" : "application/javascript; charset=utf-8",
        );
        fs.createReadStream(filePath).pipe(res);
      });
    },
    closeBundle() {
      const destDir = path.resolve(__dirname, "dist/mediapipe/wasm");
      fs.mkdirSync(destDir, { recursive: true });
      for (const file of WASM_FILES) {
        const src = path.join(wasmSrcDir, file);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, path.join(destDir, file));
        }
      }
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), mediapipeWasmPlugin()],
  build: {
    outDir: "dist",
    sourcemap: false,
  },
});

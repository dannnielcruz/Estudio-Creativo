// Página sin interfaz que usa el paquete `estudio-copia-linux` (tools/copia) para abrir una copia de un proyecto.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  publicDir: false,
  optimizeDeps: { exclude: ["libraw-wasm", "onnxruntime-web"], include: ["@mediapipe/tasks-vision"] },
  worker: { format: "es" },
  build: {
    target: "es2022",
    sourcemap: false,
    outDir: fileURLToPath(new URL("../../tools/copia/dist/page", import.meta.url)),
    emptyOutDir: true,
    rollupOptions: { input: fileURLToPath(new URL("./copy.html", import.meta.url)) },
  },
});

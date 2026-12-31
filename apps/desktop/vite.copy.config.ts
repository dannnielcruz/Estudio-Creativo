// Página sin interfaz que usa el paquete `estudio-copia-linux` (tools/copia) para abrir una copia de un proyecto.
import { cpSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const out = fileURLToPath(new URL("../../tools/copia/dist/page", import.meta.url));

export default defineConfig({
  publicDir: false,
  // El modelo de cielo y personas de Revelado (con su licencia) viaja con la página; el resto de `public/` no hace falta.
  plugins: [
    {
      name: "modelos",
      writeBundle: (o) => cpSync(fileURLToPath(new URL("./public/models", import.meta.url)), `${o.dir}/models`, { recursive: true }),
    },
  ],
  optimizeDeps: { exclude: ["libraw-wasm", "onnxruntime-web"], include: ["@mediapipe/tasks-vision"] },
  worker: { format: "es" },
  build: {
    target: "es2022",
    sourcemap: false,
    outDir: out,
    emptyOutDir: true,
    rollupOptions: { input: fileURLToPath(new URL("./copy.html", import.meta.url)) },
  },
});

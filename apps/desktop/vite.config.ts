import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Tauri espera un puerto fijo en desarrollo.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: { port: 1420, strictPort: true, host: "127.0.0.1" },
  optimizeDeps: { exclude: ["libraw-wasm", "@jsquash/avif", "onnxruntime-web"], include: ["@mediapipe/tasks-vision"] },
  worker: { format: "es" },
  build: { target: "es2022", sourcemap: false },
});

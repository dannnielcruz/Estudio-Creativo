import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./tokens.css";
import App from "./App";
import { useApp } from "./store";
import { useVector } from "./vectorStore";
import { useMotion } from "./motion/motionStore";
import { useDevelop } from "./developStore";
import "./styles.css";

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);

// Solo en desarrollo: facilita pruebas automáticas desde el navegador.
if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__studio = { useApp, useVector, useDevelop, useMotion };

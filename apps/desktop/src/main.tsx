import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource-variable/inter/wght-italic.css";
import { installExitMotion } from "./anim/exit";
import { installHero } from "./anim/hero";
import { installScrub } from "./chrome/scrub";
import { installKeyboardAvoidance } from "./touch/keyboard";
import { installMotionTokens } from "./anim/tokens";
import { listenTablet } from "./draw/tabletState";
import { runningInTauri } from "./platform";
import "./tokens.css";
import "./accent-themes.css";
import App from "./App";
import { installErrorLog } from "./recovery/errorLog";
import { Recovery } from "./recovery/Recovery";
import { useApp } from "./store";
import { useVector } from "./vectorStore";
import { useMotion } from "./motion/motionStore";
import { useDevelop } from "./developStore";
import { useUi } from "./uiStore";
import * as uiActions from "./uiActions";
import { getBitmap, layerBounds } from "./render";
import "./styles.css";
import "./ui.css";
import "./cloud.css";
import "./chrome.css";
import "./ai.css";
import "./search/palette.css";
import "./touch/touch.css";
import "./draw/draw.css";
import "./anim/anim.css";
import "./material.css";
import "./contrast.css";
import { prepareForUpdate, unlockAfterUpdate } from "./desktopUpdate";
import { beginTask } from "./busy";
import { loadInter } from "./loadInter";

installErrorLog();
installMotionTokens();
installExitMotion();
installHero();
installScrub(() => useApp.getState().beginGesture());
// En macOS la presión de la tableta gráfica llega por la parte nativa.
if (runningInTauri() && /Mac/i.test(navigator.userAgent)) void listenTablet().catch(() => undefined);
installKeyboardAvoidance();
// Inter se carga antes de montar la app para que ningún lienzo ni exportación dibuje con la letra de respaldo.
void loadInter().then(() => createRoot(document.getElementById("root")!).render(<StrictMode><Recovery area="app"><App /></Recovery></StrictMode>));

// Solo en desarrollo: facilita pruebas automáticas desde el navegador.
if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__update = { prepareForUpdate, unlockAfterUpdate, beginTask };
if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__studio = { useApp, useVector, useDevelop, useMotion, useUi, uiActions, getBitmap, layerBounds };

import { useEffect } from "react";
import { useApp } from "../store";
import { inSpace } from "../workspaces";
import { usePalette } from "../search/paletteStore";
import { SHORTCUTS } from "./defs";
import { matches, releaseFieldFocus, repairKey, typing } from "./keys";
import { useShortcuts } from "./dialogStore";
import { runCommandKey } from "./commandKeys";

/** Despachador central: atiende los atajos con `run` de la lista según el modo activo. */
export function useShortcutDispatch() {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const dlg = useShortcuts.getState().open; const pal = usePalette.getState().open;
      const st = useApp.getState(); const inEditor = st.screen === "editor" && !!st.doc;
      const isText = typing(e.target, e);
      if (!dlg && !pal && !isText && runCommandKey(e, inEditor)) return;
      for (const s of SHORTCUTS) {
        if (!s.run) continue;
        if (s.ws !== "global" && !(inEditor && inSpace(st.workspace, s.ws))) continue;
        if (isText && !s.inText) continue;
        if ((dlg || pal) && s.keys !== "mod+/" && s.keys !== "mod+f") continue;
        const combo = s.keys.split(" / ").find((k) => matches(e, k));
        if (combo && (s.when?.() ?? true)) { e.preventDefault(); s.run(combo); return; }
      }
    };
    window.addEventListener("keydown", repairKey, true); window.addEventListener("keydown", h); window.addEventListener("pointerdown", releaseFieldFocus, true);
    return () => { window.removeEventListener("keydown", repairKey, true); window.removeEventListener("keydown", h); window.removeEventListener("pointerdown", releaseFieldFocus, true); };
  }, []);
}

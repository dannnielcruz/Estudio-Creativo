import { useEffect, useState } from "react";
import { useTouch } from "./touchStore";

/** La tablet en vertical: los paneles son una hoja inferior y las herramientas flotan en el espacio de trabajo. */
export const SHEET_QUERY = "(orientation: portrait) and (min-width: 700px)";

export function useSheetMode(): boolean {
  const touch = useTouch((s) => s.isTouch);
  const [portrait, setPortrait] = useState(() => !!window.matchMedia?.(SHEET_QUERY).matches);
  useEffect(() => {
    const m = window.matchMedia?.(SHEET_QUERY);
    if (!m) return;
    const on = () => setPortrait(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return touch && portrait;
}

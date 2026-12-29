/**
 * «Reducir transparencia» del sistema. Windows la publica como `prefers-reduced-transparency`; WebKit (Mac) no,
 * así que en la app de escritorio se pregunta a macOS (al arrancar y cada vez que la ventana recupera el foco).
 */
import { runningInTauri } from "../platform";

export function watchSystemTransparency(onChange: (reduced: boolean) => void) {
  if (typeof window === "undefined" || !window.matchMedia) return;
  const query = window.matchMedia("(prefers-reduced-transparency: reduce)");
  let native = false;
  const emit = () => onChange(query.matches || native);
  query.addEventListener?.("change", emit);
  emit();
  if (!runningInTauri()) return;
  const ask = () => void import("@tauri-apps/api/core").then(({ invoke }) => invoke<boolean>("system_reduce_transparency")).then((v) => { native = v === true; emit(); }).catch(() => {});
  window.addEventListener("focus", ask);
  ask();
}

/**
 * §8.5 · §10.1: cuando sale el teclado en pantalla, el campo que se está escribiendo no queda tapado.
 */
export function installKeyboardAvoidance() {
  const vv = window.visualViewport;
  if (!vv) return;
  let height = vv.height;
  vv.addEventListener("resize", () => {
    const shrank = vv.height < height - 80;
    height = vv.height;
    const el = document.activeElement;
    if (!shrank || !(el instanceof HTMLElement) || !el.matches("input,textarea,[contenteditable=true]")) return;
    if (el.getBoundingClientRect().bottom > vv.offsetTop + vv.height - 8) el.scrollIntoView({ block: "center" });
  });
}

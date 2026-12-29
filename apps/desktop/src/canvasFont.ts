/**
 * Fija la letra de un lienzo 2D. **Todo** lo que pinte o mida texto en un lienzo pasa por aquí.
 *
 * En Mac (WKWebView), un lienzo que no está en la página no puede usar las tipografías que la persona instaló en
 * su usuario (~/Library/Fonts): WebKit solo las permite cuando el lienzo tiene estilo, es decir, cuando está
 * conectado. Sin esto, la pantalla mostraba una letra y el PNG exportado (y las medidas del texto) usaban la de
 * respaldo. El lienzo se conecta a un contenedor invisible solo mientras se fija la letra, que es cuando WebKit la
 * resuelve y ya se queda con él, y se retira enseguida para no acumular memoria (exportaciones de video).
 */
export function setFont(ctx: CanvasRenderingContext2D, font: string): void {
  const canvas = ctx.canvas;
  // Los lienzos en pantalla ya están conectados; un OffscreenCanvas no tiene estilo que heredar.
  if (typeof HTMLCanvasElement === "undefined" || !(canvas instanceof HTMLCanvasElement) || canvas.isConnected || !document.body) {
    ctx.font = font;
    return;
  }
  fontHost().appendChild(canvas);
  try { ctx.font = font; }
  finally { canvas.remove(); }
}

let host: HTMLElement | null = null;
function fontHost(): HTMLElement {
  if (!host?.isConnected) {
    host = document.createElement("div");
    host.setAttribute("data-font-host", "");
    host.setAttribute("aria-hidden", "true");
    // Fuera de la vista y sin ocupar sitio; no `display:none`, para que el lienzo conserve su estilo.
    host.style.cssText = "position:fixed;left:-99999px;top:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none;contain:strict";
    document.body.appendChild(host);
  }
  return host;
}

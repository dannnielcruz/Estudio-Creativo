import { proofImageData, proofRgb, registerInk, setColorMode, type Ink } from "@estudio/document";
import { iccReady, iccProofRgba } from "./icc";
import { useApp } from "./store";

/**
 * Modo de documento CMYK (ADR 0026). El documento sigue guardándose en RGB, pero en este modo:
 * la vista siempre muestra el resultado impreso (prueba con el perfil ICC cargado o la aproximación),
 * los colores nuevos (primer plano/fondo) se ajustan a lo imprimible, y PNG/JPG salen tal como se ven.
 * TIFF y PDF convierten a CMYK desde el RGB original, como siempre.
 */
export const isCmykDoc = (d: { colorMode?: string } | null | undefined) => d?.colorMode === "cmyk";

/** Prueba de color en su sitio sobre píxeles RGBA (perfil ICC si hay; si no, la aproximación). */
export function proofPixels(data: Uint8ClampedArray) {
  if (iccReady()) iccProofRgba(data); else proofImageData(data);
}

/** Pasa un lienzo por la prueba de color (lo que se vería impreso). */
export function proofCanvas(c: HTMLCanvasElement) {
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const img = ctx.getImageData(0, 0, c.width, c.height);
  proofPixels(img.data); ctx.putImageData(img, 0, 0);
}

/** Color #rrggbb ajustado a lo que se puede imprimir. */
export function gamutHex(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m || useApp.getState().doc?.print?.inks["#" + m[1].toLowerCase()]) return hex;
  const n = parseInt(m[1], 16);
  const px = new Uint8ClampedArray([(n >> 16) & 255, (n >> 8) & 255, n & 255, 255]);
  if (iccReady()) iccProofRgba(px); else { const [r, g, b] = proofRgb(px[0], px[1], px[2]); px[0] = r; px[1] = g; px[2] = b; }
  return "#" + [px[0], px[1], px[2]].map((v) => v.toString(16).padStart(2, "0")).join("");
}

/** Cambia el modo de color del documento (se puede deshacer) y ajusta los colores actuales al entrar en CMYK. */
export function setDocColorMode(mode: "rgb" | "cmyk") {
  const s = useApp.getState();
  if (!s.doc) return;
  s.commit(mode === "cmyk" ? "Modo de color CMYK" : "Modo de color RGB", (d) => setColorMode(d, mode));
  if (mode === "cmyk") s.setColors({ fg: gamutHex(s.fg), bg: gamutHex(s.bg) });
  s.toast(mode === "cmyk"
    ? "Modo CMYK: la vista muestra cómo saldrá impreso. Carga un perfil ICC en Editar para colores exactos."
    : "Modo RGB: vista y colores sin limitar.");
}

/** Apunta una tinta en el documento (se puede deshacer) y devuelve su color de pantalla. */
export function addInk(ink: Ink): string {
  const s = useApp.getState();
  if (!s.doc) return "#000000";
  const r = registerInk(s.doc, ink);
  if (r.doc !== s.doc) s.commit(ink.spot ? `Tinta plana ${ink.spot}` : "Color CMYK", (d) => registerInk(d, ink).doc);
  return r.hex;
}

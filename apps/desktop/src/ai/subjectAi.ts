import { maskFromAlpha } from "@estudio/document";
import { useApp } from "../store";
import { createCanvas } from "../render";
import { setMask } from "../selectionOps";
import { selectSubjectAuto } from "../warpOps";
import { getProvider } from "./providers";
import { modelFor } from "./settings";
import { bytesToCanvas, canvasToBytes, compositeRegion } from "./imaging";
import { hasKey, makeSend } from "./transport";
import { useAi } from "./aiStore";
import { AiError } from "./types";

/**
 * Selecciona el sujeto con el proveedor de IA conectado (quita el fondo de la imagen visible y usa su transparencia como selección).
 * Solo envía la imagen cuando la persona lo pide con este comando. Sin IA conectada o si falla, usa la selección local.
 */
export async function selectSubjectAi(): Promise<void> {
  const app = useApp.getState(); const doc = app.doc; if (!doc) return;
  const ai = useAi.getState(); const provider = getProvider(ai.settings.provider);
  const ready = provider.capabilities.removeBackground && (await hasKey(provider.id).catch(() => false));
  if (!ready) { app.toast("No hay una IA conectada (Ajustes de IA): usé la selección local del sujeto."); selectSubjectAuto(); return; }
  app.toast(`Enviando la imagen a ${provider.label} para encontrar el sujeto…`);
  try {
    const size = provider.workSize(doc.width, doc.height, "removeBackground");
    const canvas = await compositeRegion(doc, { x: 0, y: 0, width: doc.width, height: doc.height }, size);
    const image = await canvasToBytes(canvas);
    const send = makeSend(provider.id, new AbortController().signal);
    const imgs = await provider.removeBackground({ image, size }, send, modelFor(ai.settings, provider.id));
    if (!imgs.length) throw new AiError("La IA no devolvió imagen.", "format");
    const out = await bytesToCanvas(imgs[0]);
    const c = createCanvas(doc.width, doc.height); const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(out, 0, 0, doc.width, doc.height);
    const m = maskFromAlpha(ctx.getImageData(0, 0, doc.width, doc.height).data, doc.width, doc.height);
    if (!m) throw new AiError("La IA no encontró un sujeto claro.", "format");
    setMask(m);
    useApp.getState().toast("Sujeto seleccionado con IA. Afina el borde en Seleccionar › Refinar borde…");
  } catch (e) {
    useApp.getState().toast(`${e instanceof AiError ? e.message : "No se pudo usar la IA."} Usé la selección local del sujeto.`);
    selectSubjectAuto();
  }
}

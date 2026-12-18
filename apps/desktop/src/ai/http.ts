import { AiError, type HttpResponse } from "./types";

const dec = new TextDecoder();

export function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToB64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Mensaje técnico del proveedor (JSON `error.message`, `errors[]`, `message`) para mostrarlo como detalle. */
export function providerMessage(res: HttpResponse): string {
  try {
    const j = JSON.parse(dec.decode(res.body));
    const m = j?.error?.message ?? j?.message ?? (Array.isArray(j?.errors) ? j.errors.join("; ") : j?.error ?? j?.name);
    if (typeof m === "string") return m.slice(0, 300);
  } catch { /* no es JSON */ }
  return dec.decode(res.body.subarray(0, 200)).replace(/\s+/g, " ").trim();
}

/** Convierte una respuesta con error en un `AiError` con mensaje claro. Lanza solo si el estado no es 2xx. */
export function assertOk(res: HttpResponse, model: string): void {
  if (res.status >= 200 && res.status < 300) return;
  const d = providerMessage(res);
  const low = d.toLowerCase();
  if (res.status === 401 || res.status === 403)
    throw new AiError("El proveedor rechazó la llave. Revisa que sea correcta y que tu cuenta tenga acceso a imágenes.", "auth", d);
  if (res.status === 402 || /billing|quota|credit|insufficient|payment/.test(low))
    throw new AiError("Tu cuenta del proveedor no tiene saldo o llegó a su límite de gasto. Revisa la facturación en su sitio.", "billing", d);
  if (res.status === 429) throw new AiError("Demasiadas peticiones seguidas. Espera un momento e inténtalo de nuevo.", "rate", d);
  if (/safety|policy|moderation|content_filter|flagged|blocked/.test(low))
    throw new AiError("El proveedor bloqueó la petición por sus políticas de contenido. Cambia la descripción o la imagen.", "policy", d);
  if (res.status === 404 || /model/.test(low) && /(not found|does not exist|invalid|unknown)/.test(low))
    throw new AiError(`El modelo «${model}» no existe o no está disponible en tu cuenta. Cámbialo en Ajustes de IA.`, "model", d);
  if (res.status >= 500) throw new AiError("El proveedor tiene un problema ahora mismo. Inténtalo de nuevo en unos minutos.", "server", d);
  throw new AiError(d ? `El proveedor no pudo completar la petición: ${d}` : `Error ${res.status} del proveedor.`, "input", d);
}

const PNG = [0x89, 0x50, 0x4e, 0x47];
const JPG = [0xff, 0xd8, 0xff];
const WEBP = [0x52, 0x49, 0x46, 0x46];
export function sniffMime(b: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | null {
  if (PNG.every((v, i) => b[i] === v)) return "image/png";
  if (JPG.every((v, i) => b[i] === v)) return "image/jpeg";
  if (WEBP.every((v, i) => b[i] === v) && b[8] === 0x57) return "image/webp";
  return null;
}

/** Valida que los bytes sean una imagen real (no confiamos en lo que declara el proveedor). */
export function asImage(data: Uint8Array): { mime: string; data: Uint8Array } {
  const mime = sniffMime(data);
  if (!mime) throw new AiError("El proveedor devolvió algo que no es una imagen.", "format");
  return { mime, data };
}

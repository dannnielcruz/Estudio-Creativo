import { assertOk, asImage, b64ToBytes } from "../http";
import { AiError, type AiProvider, type HttpResponse, type ImageBytes, type Quality, type Send, type Size } from "../types";

/** Tamaños que acepta la API de imágenes de OpenAI. */
const SIZES: Size[] = [{ width: 1024, height: 1024 }, { width: 1536, height: 1024 }, { width: 1024, height: 1536 }];

function nearest(w: number, h: number): Size {
  const r = w / h;
  return SIZES.reduce((a, b) => (Math.abs(Math.log(b.width / b.height / r)) < Math.abs(Math.log(a.width / a.height / r)) ? b : a));
}
const sizeStr = (s: Size) => `${s.width}x${s.height}`;

function parse(res: HttpResponse, model: string): ImageBytes[] {
  assertOk(res, model);
  let j: { data?: { b64_json?: string }[] };
  try { j = JSON.parse(new TextDecoder().decode(res.body)); } catch { throw new AiError("Respuesta inesperada del proveedor.", "format"); }
  const items = (j.data ?? []).filter((d) => typeof d.b64_json === "string");
  if (!items.length) throw new AiError("El proveedor no devolvió ninguna imagen.", "format");
  return items.map((d) => asImage(b64ToBytes(d.b64_json!)));
}

const q = (quality?: Quality): Record<string, string> => (quality && quality !== "auto" ? { quality } : {});

/** Proveedor predeterminado: API de imágenes de OpenAI (`/v1/images/generations` y `/v1/images/edits`). */
export const openai: AiProvider = {
  id: "openai",
  label: "OpenAI",
  blurb: "Crear, rellenar con máscara, quitar fondo y variaciones con una sola llave. Se paga por imagen (centavos de dólar).",
  keyUrl: "https://platform.openai.com/api-keys",
  keySteps: [
    "Entra a platform.openai.com y crea una cuenta (o inicia sesión).",
    "En Billing agrega un método de pago y un monto pequeño de saldo (el límite de gasto lo controlas tú).",
    "En API keys pulsa «Create new secret key», cópiala y pégala aquí.",
  ],
  keyPlaceholder: "sk-…",
  defaultModel: "gpt-image-2",
  modelEditable: true,
  capabilities: { generate: true, fill: true, removeBackground: true, variations: true },
  workSize: (w, h) => nearest(w, h),
  async generate(i, send: Send, model) {
    const res = await send({ path: "/v1/images/generations", json: { model, prompt: i.prompt, n: i.n, size: sizeStr(i.size), output_format: "png", ...q(i.quality) } });
    return parse(res, model);
  },
  async fill(i, send, model) {
    const res = await send({
      path: "/v1/images/edits",
      fields: { model, prompt: i.prompt, n: String(i.n), size: sizeStr(i.size), output_format: "png", ...q(i.quality) },
      files: [
        { name: "image", filename: "image.png", mime: "image/png", data: i.image },
        { name: "mask", filename: "mask.png", mime: "image/png", data: i.mask },
      ],
    });
    return parse(res, model);
  },
  async removeBackground(i, send, model) {
    const res = await send({
      path: "/v1/images/edits",
      fields: {
        model, n: "1", size: sizeStr(i.size), output_format: "png", background: "transparent",
        prompt: "Remove the background completely and leave it fully transparent. Keep the main subject exactly as it is: same position, size, colors and edges. Do not add anything.",
      },
      files: [{ name: "image", filename: "image.png", mime: "image/png", data: i.image }],
    });
    return parse(res, model);
  },
  async variations(i, send, model) {
    const extra = i.prompt.trim() ? ` Guidance: ${i.prompt.trim()}` : "";
    const res = await send({
      path: "/v1/images/edits",
      fields: { model, n: String(i.n), size: sizeStr(i.size), output_format: "png", ...q(i.quality), prompt: `Create a new variation of this image, keeping the same subject, style and composition but changing details.${extra}` },
      files: [{ name: "image", filename: "image.png", mime: "image/png", data: i.image }],
    });
    return parse(res, model);
  },
};

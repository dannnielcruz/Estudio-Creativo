import { assertOk, asImage } from "../http";
import { AiError, type AiProvider, type HttpResponse, type ImageBytes, type Send } from "../types";

function parse(res: HttpResponse, model: string): ImageBytes {
  assertOk(res, model);
  return asImage(res.body);
}

/** Relación de aspecto admitida más cercana. */
const RATIOS: [string, number][] = [["1:1", 1], ["16:9", 16 / 9], ["9:16", 9 / 16], ["3:2", 1.5], ["2:3", 2 / 3], ["4:5", 0.8], ["5:4", 1.25], ["21:9", 21 / 9], ["9:21", 9 / 21]];
const nearestRatio = (w: number, h: number) => RATIOS.reduce((a, b) => (Math.abs(Math.log(b[1] / (w / h))) < Math.abs(Math.log(a[1] / (w / h))) ? b : a))[0];

const many = async (n: number, one: () => Promise<ImageBytes>) => {
  const out: ImageBytes[] = [];
  for (let k = 0; k < Math.min(n, 4); k++) out.push(await one()); // una por petición: cada una se cobra aparte
  return out;
};

/** Alternativa: Stability AI. Tiene quitar fondo e inpainting dedicados (más fieles que pedirlo con texto). */
export const stability: AiProvider = {
  id: "stability",
  label: "Stability AI",
  blurb: "Quitar fondo e inpainting dedicados, muy fieles a la imagen original. Se paga con créditos.",
  keyUrl: "https://platform.stability.ai/account/keys",
  keySteps: [
    "Entra a platform.stability.ai y crea una cuenta.",
    "Compra créditos en Account → Billing (hay un saldo de prueba al registrarte).",
    "En API Keys pulsa «Create API Key», cópiala y pégala aquí.",
  ],
  keyPlaceholder: "sk-…",
  defaultModel: "sd3.5-large",
  modelEditable: true,
  capabilities: { generate: true, fill: true, removeBackground: true, variations: true },
  workSize(w, h) {
    const s = Math.min(1, 1536 / Math.max(w, h));
    return { width: Math.max(64, Math.round((w * s) / 8) * 8), height: Math.max(64, Math.round((h * s) / 8) * 8) };
  },
  async generate(i, send: Send, model) {
    return many(i.n, async () =>
      parse(await send({
        path: "/v2beta/stable-image/generate/sd3", accept: "image/*",
        fields: { prompt: i.prompt, aspect_ratio: nearestRatio(i.size.width, i.size.height), output_format: "png", model },
        // sd3 exige multipart aunque no haya archivos: el transporte lo envía como formulario.
      }), model));
  },
  async fill(i, send, model) {
    return many(i.n, async () =>
      parse(await send({
        path: "/v2beta/stable-image/edit/inpaint", accept: "image/*",
        fields: { prompt: i.prompt, output_format: "png", grow_mask: "4" },
        files: [
          { name: "image", filename: "image.png", mime: "image/png", data: i.image },
          { name: "mask", filename: "mask.png", mime: "image/png", data: i.maskWhite },
        ],
      }), model));
  },
  async removeBackground(i, send, model) {
    return [parse(await send({
      path: "/v2beta/stable-image/edit/remove-background", accept: "image/*",
      fields: { output_format: "png" },
      files: [{ name: "image", filename: "image.png", mime: "image/png", data: i.image }],
    }), model)];
  },
  async variations(i, send, model) {
    if (!i.prompt.trim()) throw new AiError("Describe en una frase qué debe conservar o cambiar la variación.", "input");
    return many(i.n, async () =>
      parse(await send({
        path: "/v2beta/stable-image/generate/sd3", accept: "image/*",
        fields: { prompt: i.prompt, mode: "image-to-image", strength: "0.65", output_format: "png", model },
        files: [{ name: "image", filename: "image.png", mime: "image/png", data: i.image }],
      }), model));
  },
};

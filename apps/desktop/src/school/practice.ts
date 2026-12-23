import { addAsset, addLayer, newAsset, newRasterLayer, newShapeLayer, newTextLayer, type StudioDocument } from "@estudio/document";
import { createCanvas } from "../render";

/** Foto sintética de atardecer (cielo, sol, colinas y agua): archivo de práctica sin derechos de autor. */
export function sunsetCanvas(w: number, h: number, flat = false): HTMLCanvasElement {
  const c = createCanvas(w, h);
  const x = c.getContext("2d")!;
  const sky = x.createLinearGradient(0, 0, 0, h * 0.62);
  if (flat) {
    sky.addColorStop(0, "#8d94a0");
    sky.addColorStop(1, "#b9b2a8");
  } else {
    sky.addColorStop(0, "#1d2b64");
    sky.addColorStop(0.5, "#c0507a");
    sky.addColorStop(1, "#ffb066");
  }
  x.fillStyle = sky;
  x.fillRect(0, 0, w, h);
  x.fillStyle = flat ? "#d8d3c8" : "#fff0b8";
  x.beginPath();
  x.arc(w * 0.68, h * 0.52, h * 0.09, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = flat ? "#59606a" : "#2b2440";
  x.beginPath();
  x.moveTo(0, h * 0.62);
  for (let i = 0; i <= 8; i++) x.lineTo((w * i) / 8, h * (0.56 + 0.05 * Math.sin(i * 1.7)));
  x.lineTo(w, h * 0.66);
  x.lineTo(0, h * 0.66);
  x.fill();
  const sea = x.createLinearGradient(0, h * 0.64, 0, h);
  sea.addColorStop(0, flat ? "#6b727c" : "#3a2f58");
  sea.addColorStop(1, flat ? "#3f454d" : "#141225");
  x.fillStyle = sea;
  x.fillRect(0, h * 0.64, w, h * 0.36);
  x.fillStyle = flat ? "rgba(220,215,205,.35)" : "rgba(255,200,130,.45)";
  for (let i = 0; i < 9; i++) x.fillRect(w * 0.68 - (60 - i * 6) * (w / 1000), h * (0.67 + i * 0.03), (120 - i * 12) * (w / 1000), 3);
  return c;
}

/** Añade una capa de imagen con ese lienzo al proyecto. */
export function withPicture(doc: StudioDocument, name: string, c: HTMLCanvasElement): StudioDocument {
  const asset = newAsset(c.toDataURL("image/png"), c.width, c.height);
  const layer = newRasterLayer(doc, name, asset.id, { width: c.width, height: c.height });
  return addLayer(addAsset(doc, asset), layer, null);
}

export const withSunset =
  (name = "Atardecer", flat = false) =>
  (doc: StudioDocument) =>
    withPicture(doc, name, sunsetCanvas(doc.width, doc.height, flat));

export const withText = (doc: StudioDocument, text: string, x: number, y: number, extra: Record<string, unknown> = {}) =>
  addLayer(doc, newTextLayer({ x, y, text, ...extra } as never), null);
export const withRect = (doc: StudioDocument, x: number, y: number, fill: string, w = 200, h = 120) =>
  addLayer(doc, newShapeLayer({ x, y, shape: "rect", width: w, height: h, fill } as never), null);

/** Archivo de imagen de práctica (PNG) para importar como medio de video. */
export function sunsetFile(name: string, flat = false): Promise<File> {
  const c = sunsetCanvas(1280, 720, flat);
  return new Promise((res, rej) =>
    c.toBlob((b) => (b ? res(new File([b], name, { type: "image/png" })) : rej(new Error("png"))), "image/png"),
  );
}

/** Variantes del atardecer con un defecto concreto, para practicar su corrección. */
export type Flaw = "azul" | "ruido" | "quemada" | "torcida";

export function flawedCanvas(w: number, h: number, flaw: Flaw): HTMLCanvasElement {
  const c = createCanvas(w, h);
  const x = c.getContext("2d")!;
  if (flaw === "torcida") {
    x.translate(w / 2, h / 2);
    x.rotate((-6 * Math.PI) / 180);
    x.drawImage(sunsetCanvas(w * 1.2, h * 1.2), -w * 0.6, -h * 0.6);
    return c;
  }
  x.drawImage(sunsetCanvas(w, h), 0, 0);
  if (flaw === "azul") {
    x.globalCompositeOperation = "multiply";
    x.fillStyle = "#8fb4ff";
    x.fillRect(0, 0, w, h);
  } else if (flaw === "quemada") {
    x.globalCompositeOperation = "screen";
    x.fillStyle = "#8a8a8a";
    x.fillRect(0, 0, w, h);
  } else {
    // Grano repetible (sin Math.random) para que la práctica sea siempre igual.
    const img = x.getImageData(0, 0, w, h);
    let seed = 7;
    for (let i = 0; i < img.data.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      const n = (seed % 71) - 35;
      img.data[i] += n;
      img.data[i + 1] += n;
      img.data[i + 2] += n;
    }
    x.putImageData(img, 0, 0);
  }
  return c;
}

/** Foto real incluida en la app (ver assets/credits.ts). */
export const withPhoto = (name: string, url: string, width: number, height: number) => (doc: StudioDocument) => {
  const asset = newAsset(url, width, height);
  const layer = newRasterLayer(doc, name, asset.id, { width: doc.width, height: doc.height });
  return addLayer(addAsset(doc, asset), layer, null);
};

export const withFlaw = (name: string, flaw: Flaw) => (doc: StudioDocument) =>
  withPicture(doc, name, flawedCanvas(doc.width, doc.height, flaw));

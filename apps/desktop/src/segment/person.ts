/**
 * Personas en el equipo (ADR 0102): un detector encuentra dónde están y el segmentador las recorta dentro de ese
 * recuadro, así una figura lejana se ve con tanto detalle como un retrato. Lo comparten Video (vertical automático y
 * rotoscopía) y Revelado (seleccionar persona): es el único modelo de personas de la app.
 */
import type { ImageSegmenter, ObjectDetector } from "@mediapipe/tasks-vision";
import loaderUrl from "@mediapipe/tasks-vision/vision_wasm_internal.js?url";
import wasmUrl from "@mediapipe/tasks-vision/vision_wasm_internal.wasm?url";
import segmenterUrl from "./models/personas.tflite?url";
import detectorUrl from "./models/detector.tflite?url";

/** Recuadro en fracciones de la imagen. */
export interface PersonBox { x: number; y: number; w: number; h: number; score: number }
/** Probabilidad 0..255 de que cada píxel sea persona. */
export interface PersonMask { width: number; height: number; data: Uint8ClampedArray }

const files = { wasmLoaderPath: loaderUrl, wasmBinaryPath: wasmUrl };
let detector: Promise<ObjectDetector> | null = null;
let segmenter: Promise<ImageSegmenter> | null = null;

const load = <T>(make: () => Promise<T>, forget: () => void) =>
  make().catch((e) => { forget(); throw new Error("No se pudo cargar el modelo de personas en este equipo.", { cause: e }); });

function getDetector() {
  return (detector ??= load(async () => {
    const { ObjectDetector } = await import("@mediapipe/tasks-vision");
    return ObjectDetector.createFromOptions(files, {
      baseOptions: { modelAssetPath: detectorUrl, delegate: "CPU" }, runningMode: "IMAGE",
      categoryAllowlist: ["person"], scoreThreshold: 0.35,
    });
  }, () => { detector = null; }));
}

function getSegmenter() {
  return (segmenter ??= load(async () => {
    const { ImageSegmenter } = await import("@mediapipe/tasks-vision");
    return ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetPath: segmenterUrl, delegate: "CPU" }, runningMode: "IMAGE",
      outputConfidenceMasks: true, outputCategoryMask: false,
    });
  }, () => { segmenter = null; }));
}

function canvasOf(w: number, h: number) {
  const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}

/** Personas de la imagen, de la más grande a la más pequeña. */
export async function findPeople(source: CanvasImageSource, sw: number, sh: number): Promise<PersonBox[]> {
  const d = await getDetector();
  const k = Math.min(1, 640 / Math.max(sw, sh));
  const c = canvasOf(sw * k, sh * k); c.getContext("2d")!.drawImage(source, 0, 0, c.width, c.height);
  return d.detect(c).detections.flatMap((x) => {
    const b = x.boundingBox; if (!b) return [];
    return [{ x: b.originX / c.width, y: b.originY / c.height, w: b.width / c.width, h: b.height / c.height, score: x.categories[0]?.score ?? 0 }];
  }).sort((a, b) => b.w * b.h - a.w * a.h);
}

/** Recuadro que reúne a las personas, con margen. Sin ninguna detectada, la imagen entera. */
export function unionBox(boxes: PersonBox[], margin = 0.08): { x: number; y: number; w: number; h: number } {
  if (!boxes.length) return { x: 0, y: 0, w: 1, h: 1 };
  const x0 = Math.min(...boxes.map((b) => b.x)), y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w)), y1 = Math.max(...boxes.map((b) => b.y + b.h));
  const mx = (x1 - x0) * margin, my = (y1 - y0) * margin;
  const x = Math.max(0, x0 - mx), y = Math.max(0, y0 - my);
  return { x, y, w: Math.min(1, x1 + mx) - x, h: Math.min(1, y1 + my) - y };
}

/**
 * Máscara de las personas de la imagen, del tamaño pedido (`maxSide` en el lado mayor, sin ampliar).
 * `boxes` evita detectar dos veces si ya se llamó a `findPeople`.
 */
export async function personMask(source: CanvasImageSource, sw: number, sh: number, maxSide = 1024, boxes?: PersonBox[]): Promise<PersonMask> {
  const found = boxes ?? (await findPeople(source, sw, sh));
  const seg = await getSegmenter();
  const k = Math.min(1, maxSide / Math.max(sw, sh));
  const width = Math.max(1, Math.round(sw * k)), height = Math.max(1, Math.round(sh * k));
  const b = unionBox(found);
  const rx = Math.floor(b.x * width), ry = Math.floor(b.y * height);
  const rw = Math.max(1, Math.min(width - rx, Math.ceil(b.w * width))), rh = Math.max(1, Math.min(height - ry, Math.ceil(b.h * height)));
  const crop = canvasOf(rw, rh);
  crop.getContext("2d")!.drawImage(source, (rx / width) * sw, (ry / height) * sh, (rw / width) * sw, (rh / height) * sh, 0, 0, rw, rh);
  const data = new Uint8ClampedArray(width * height);
  const result = seg.segment(crop);
  try {
    // La primera máscara es el fondo: persona es todo lo demás (pelo, piel, ropa y accesorios).
    const bg = result.confidenceMasks?.[0];
    if (!bg) return { width, height, data };
    const values = bg.getAsFloat32Array(), mw = bg.width, mh = bg.height;
    for (let y = 0; y < rh; y++) {
      const my = Math.min(mh - 1, Math.floor((y * mh) / rh));
      for (let x = 0; x < rw; x++) data[(ry + y) * width + rx + x] = (1 - values[my * mw + Math.min(mw - 1, Math.floor((x * mw) / rw))]) * 255;
    }
  } finally { result.close(); }
  return { width, height, data };
}

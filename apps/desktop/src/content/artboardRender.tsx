import { pixelRatio } from "../uiScale";
import { useEffect, useRef, useState } from "react";
import { approxBox, visibleLayers, type Artboard, type StudioDocument } from "@estudio/document";
import { createCanvas, ensureAssets, onBitmapLoaded, renderDocument } from "../render";

/** Documento reducido a una mesa: sus capas, desplazadas al origen. Así el renderizador común sirve para cualquier mesa. */
export function artboardDoc(doc: StudioDocument, ab: Artboard, o: { skipFullBleed?: boolean } = {}): StudioDocument {
  let layers = visibleLayers(doc, ab);
  if (o.skipFullBleed) layers = layers.filter((l) => { const b = approxBox(l); return !(b.width >= ab.width * 0.9 && b.height >= ab.height * 0.9); });
  return { ...doc, width: ab.width, height: ab.height, artboards: [{ ...ab, x: 0, y: 0 }], layers: layers.map((l) => ({ ...l, x: l.x - ab.x, y: l.y - ab.y })) };
}

export interface DrawOptions { transparent?: boolean; skipFullBleed?: boolean }
/** Dibuja la mesa en (dx, dy, dw, dh) de un contexto, a la escala que haga falta (el vectorial queda nítido a cualquier tamaño). */
export function drawArtboard(ctx: CanvasRenderingContext2D, doc: StudioDocument, ab: Artboard, dx: number, dy: number, dw: number, dh: number, o: DrawOptions = {}) {
  ctx.save(); ctx.translate(dx, dy); ctx.scale(dw / ab.width, dh / ab.height);
  renderDocument(ctx, artboardDoc(doc, ab, o), { transparent: o.transparent });
  ctx.restore();
}

export async function rasterizeArtboard(doc: StudioDocument, ab: Artboard, w: number, h: number, o: DrawOptions = {}): Promise<HTMLCanvasElement> {
  await ensureAssets(doc);
  const c = createCanvas(w, h); const ctx = c.getContext("2d")!; ctx.imageSmoothingQuality = "high";
  drawArtboard(ctx, doc, ab, 0, 0, w, h, o);
  return c;
}

/** Lienzo que muestra una mesa y se vuelve a dibujar cuando cambia el documento o carga una imagen. */
export function ArtboardCanvas({ doc, ab, width, height, transparent, className, label }: { doc: StudioDocument; ab: Artboard; width: number; height: number; transparent?: boolean; className?: string; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null); const raf = useRef(0);
  const [tick, setTick] = useState(0);
  useEffect(() => onBitmapLoaded(() => setTick((n) => n + 1)), []);
  useEffect(() => {
    let live = true;
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      const c = ref.current; if (!c) return;
      const dpr = Math.min(2, pixelRatio());
      const w = Math.max(1, Math.round(width * dpr)), h = Math.max(1, Math.round(height * dpr));
      void ensureAssets(doc).then(() => {
        if (!live || !ref.current) return;
        if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
        const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, w, h); ctx.imageSmoothingQuality = "high";
        drawArtboard(ctx, doc, ab, 0, 0, w, h, { transparent });
      });
    });
    return () => { live = false; cancelAnimationFrame(raf.current); };
  }, [doc, ab, width, height, transparent, tick]);
  return <canvas ref={ref} className={className} style={{ width, height }} role="img" aria-label={label ?? ab.name} />;
}

/** Cabe `w`×`h` dentro de `maxW`×`maxH` sin pasar de su tamaño natural ×`cap`. */
export function fitBox(w: number, h: number, maxW: number, maxH: number, cap = 1) {
  const s = Math.min(maxW / w, maxH / h, cap); return { width: Math.max(1, Math.floor(w * s)), height: Math.max(1, Math.floor(h * s)), scale: s };
}

/** Tamaño disponible de un contenedor (se actualiza al redimensionar la ventana). Usa ref de función: el elemento puede aparecer más tarde. */
export function useBox<T extends HTMLElement>() {
  const [el, setEl] = useState<T | null>(null); const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ width: el.clientWidth, height: el.clientHeight })); ro.observe(el);
    setSize({ width: el.clientWidth, height: el.clientHeight });
    return () => ro.disconnect();
  }, [el]);
  return [setEl, size] as const;
}

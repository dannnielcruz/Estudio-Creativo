import { APP_INTER } from "@estudio/document";
import { readPsd, type Layer as PsdLayer } from "ag-psd";
import { addAsset, addLayer, createDocument, createGroup, newAsset, newRasterLayer, newTextLayer, updateGroup, type BlendMode, type StudioDocument } from "@estudio/document";
import { createCanvas, setBitmap } from "./render";
import { useApp } from "./store";

const BLEND: Record<string, BlendMode> = {
  normal: "normal", multiply: "multiply", screen: "screen", overlay: "overlay", darken: "darken", lighten: "lighten",
  "color dodge": "color-dodge", "color burn": "color-burn", "hard light": "hard-light", "soft light": "soft-light",
  difference: "difference", exclusion: "exclusion", hue: "hue", saturation: "saturation", color: "color", luminosity: "luminosity",
};
export const psdBlend = (m?: string): BlendMode => BLEND[m ?? "normal"] ?? "normal";

export interface PsdImportResult { doc: StudioDocument; bitmaps: Record<string, HTMLCanvasElement>; layers: number; texts: number; skipped: string[] }

const hex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
/** Color de texto de Photoshop (0-255 o fracciones 0-1) a `#rrggbb`. */
export function psdColor(c: unknown): string {
  const o = c as Record<string, number> | undefined;
  if (!o) return "#000000";
  if ("fr" in o) return `#${hex(o.fr * 255)}${hex(o.fg * 255)}${hex(o.fb * 255)}`;
  if ("r" in o) return `#${hex(o.r)}${hex(o.g)}${hex(o.b)}`;
  return "#000000";
}

const toCanvas = (src: HTMLCanvasElement): HTMLCanvasElement => { const c = createCanvas(src.width, src.height); c.getContext("2d")!.drawImage(src, 0, 0); return c; };

/** Lee un PSD y lo convierte en un documento nuevo: capas de píxeles, texto básico, grupos, opacidad, mezcla, visibilidad y recorte. */
export function psdToDocument(buf: ArrayBuffer, name: string, base: StudioDocument): PsdImportResult {
  const psd = readPsd(buf, { skipCompositeImageData: true, skipThumbnail: true, useImageData: false });
  let doc: StudioDocument = { ...base, name, width: Math.max(1, Math.min(16384, psd.width)), height: Math.max(1, Math.min(16384, psd.height)), background: null, layers: [], assets: {}, artboards: [{ id: base.artboards[0].id, name: "Mesa 1", x: 0, y: 0, width: psd.width, height: psd.height }] };
  const bitmaps: Record<string, HTMLCanvasElement> = {};
  const skipped: string[] = []; let layers = 0, texts = 0;

  const walk = (list: PsdLayer[], groupId: string | null) => {
    for (const l of list) {
      const x = l.left ?? 0, y = l.top ?? 0;
      const common = { name: l.name || "Capa", visible: !l.hidden, opacity: Math.max(0, Math.min(1, l.opacity ?? 1)), blendMode: psdBlend(l.blendMode), x, y, ...(l.clipping ? { clip: true } : {}) };
      if (l.children) {
        const before = doc.layers.length;
        walk(l.children, null);
        const ids = doc.layers.slice(before).map((q) => q.id);
        if (ids.length) {
          const g = createGroup(doc, ids, l.name || "Grupo"); doc = g.doc;
          if (g.groupId) doc = updateGroup(doc, g.groupId, { visible: !l.hidden, opacity: Math.max(0, Math.min(1, l.opacity ?? 1)), blendMode: psdBlend(l.blendMode === "pass through" ? "normal" : l.blendMode), collapsed: !l.opened });
        }
        continue;
      }
      void groupId;
      const t = l.text;
      if (t && t.text && t.style?.fontSize) {
        const k = Math.abs(t.transform?.[3] ?? 1) || 1;
        const style = t.style, fname = style.font?.name ?? "";
        const align = t.paragraphStyle?.justification;
        doc = addLayer(doc, newTextLayer({
          ...common, text: t.text.replace(/\r/g, "\n").replace(/\n$/, ""), fontSize: Math.max(4, Math.round(style.fontSize! * k)),
          fontFamily: fname ? `'${fname.replace(/-(Bold|Italic|Regular|BoldItalic).*$/i, "").replace(/'/g, "")}', sans-serif` : APP_INTER,
          bold: /bold/i.test(fname) || !!style.fauxBold, italic: /italic|oblique/i.test(fname) || !!style.fauxItalic,
          color: psdColor(style.fillColor), align: align === "center" ? "center" : align === "right" ? "right" : "left",
        }));
        layers++; texts++; continue;
      }
      if (!l.canvas || l.canvas.width < 1 || l.canvas.height < 1) { if (l.name) skipped.push(l.name); continue; }
      const c = toCanvas(l.canvas);
      const asset = newAsset(c.toDataURL("image/png"), c.width, c.height, "image/png");
      bitmaps[asset.id] = c;
      doc = addAsset(doc, asset);
      doc = addLayer(doc, { ...newRasterLayer(doc, common.name, asset.id, { width: c.width, height: c.height }), ...common });
      layers++;
    }
  };
  walk(psd.children ?? [], null);
  return { doc, bitmaps, layers, texts, skipped } as PsdImportResult & { layers: number };
}


/** Abre un PSD como proyecto nuevo en Foto (cada capa de Photoshop queda como capa editable). */
export async function openPsdFile(file: File): Promise<void> {
  const st = useApp.getState();
  try {
    if (file.size > 600 * 1024 * 1024) throw new Error("El PSD es demasiado grande (máximo 600 MB).");
    const r = psdToDocument(await file.arrayBuffer(), file.name.replace(/\.[^.]+$/, ""), createDocument());
    if (!r.layers) throw new Error("Este PSD no tiene capas que se puedan importar.");
    for (const [id, c] of Object.entries(r.bitmaps)) setBitmap(id, c);
    await st.openDocument(r.doc, "foto");
    const extra = r.skipped.length ? ` ${r.skipped.length} capa(s) de ajuste o efectos de Photoshop no se importaron.` : "";
    st.toast(`PSD importado: ${r.layers} capas${r.texts ? `, ${r.texts} de texto` : ""}.${extra}`);
  } catch (e) { st.toast((e as Error).message || "No se pudo abrir el PSD.", "error"); }
}

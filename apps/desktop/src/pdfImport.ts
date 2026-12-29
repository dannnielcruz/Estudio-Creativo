import { addAsset, addLayer, createDocument, newAsset, newRasterLayer, type StudioDocument } from "@estudio/document";
// La versión «legacy» también funciona en los WebView antiguos de Android y macOS.
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { createCanvas, setBitmap } from "./render";
import { useApp } from "./store";
import { create } from "zustand";
import { pdfVectorDocument } from "./pdfVector";

const MAX_PAGES = 30;
const MAX_SIDE = 4096;

/** PDF y los archivos de Illustrator (que por dentro son PDF). */
export const isPdfFile = (f: { name: string; type: string }) => /\.(pdf|ai)$/i.test(f.name) || f.type === "application/pdf";

/** Archivo que espera la elección «vectores editables» o «imagen». */
export const usePdfChoice = create<{ file: File | null }>(() => ({ file: null }));

/** Abre un PDF o AI como proyecto nuevo. `vector`: trazados y texto editables (una mesa por página); `image`: fiel, una capa por página a 144 ppp. */
export async function openPdfFile(file: File, how: "image" | "vector" = "image"): Promise<void> {
  const st = useApp.getState();
  try {
    if (file.size > 300 * 1024 * 1024) throw new Error("El archivo es demasiado grande (máximo 300 MB).");
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
    try {
      const pdf = await task.promise;
      if (how === "vector") {
        const r = await pdfVectorDocument(pdfjs, pdf, file.name.replace(/\.[^.]+$/, ""));
        await st.openDocument(r.doc, "vector");
        const done = pdf.numPages > r.pages ? `Importadas las primeras ${r.pages} de ${pdf.numPages} páginas.` : "Importado con trazados y texto editables.";
        st.toast(r.warning ? `${done} ${r.warning}` : done, r.warning ? "info" : undefined);
        return;
      }
      let doc: StudioDocument | null = null;
      const bitmaps: Record<string, HTMLCanvasElement> = {};
      const pages = Math.min(pdf.numPages, MAX_PAGES);
      for (let n = 1; n <= pages; n++) {
        const page = await pdf.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: Math.min(2, MAX_SIDE / Math.max(base.width, base.height)) });
        const c = createCanvas(Math.max(1, Math.round(viewport.width)), Math.max(1, Math.round(viewport.height)));
        await page.render({ canvas: c, viewport }).promise;
        if (!doc) {
          const empty = createDocument();
          doc = { ...empty, name: file.name.replace(/\.[^.]+$/, ""), width: c.width, height: c.height, layers: [], assets: {}, artboards: [{ id: empty.artboards[0].id, name: "Mesa 1", x: 0, y: 0, width: c.width, height: c.height }] };
        }
        const asset = newAsset(c.toDataURL("image/png"), c.width, c.height, "image/png");
        bitmaps[asset.id] = c;
        doc = addAsset(doc, asset);
        doc = addLayer(doc, { ...newRasterLayer(doc, `Página ${n}`, asset.id, { width: c.width, height: c.height }), visible: n === 1 });
      }
      if (!doc) throw new Error("Este PDF no tiene páginas.");
      for (const [id, c] of Object.entries(bitmaps)) setBitmap(id, c);
      await st.openDocument(doc, "foto");
      st.toast(pdf.numPages > pages ? `Importadas las primeras ${pages} de ${pdf.numPages} páginas.` : pages === 1 ? "PDF importado como imagen." : `PDF importado: ${pages} páginas, una por capa.`);
    } finally {
      await task.destroy();
    }
  } catch (e) {
    const name = (e as Error).name;
    st.toast(name === "PasswordException" ? "El PDF tiene contraseña y no se puede abrir." : name === "InvalidPDFException" ? "No se pudo leer: el archivo no es un PDF o un AI compatible." : (e as Error).message || "No se pudo abrir el PDF.", "error");
  }
}

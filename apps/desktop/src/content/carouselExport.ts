import { captionText, carouselSlides, zipFiles, type Carousel, type StudioDocument } from "@estudio/document";
import { saveFile, saveFiles } from "../platform";
import { asBlob, exportSocial, slug } from "./export";

/** Exporta las láminas en orden (`nombre-01.jpg`, `nombre-02.jpg`…) y, si hay texto, `nombre-caption.txt`. */
export async function exportCarousel(
  doc: StudioDocument, car: Carousel, o: { ext: "png" | "jpg"; scale: number; zip: boolean }, onProgress?: (done: number, total: number) => void,
): Promise<boolean> {
  const slides = carouselSlides(doc, car);
  const base = slug(car.name);
  const pad = String(slides.length).length < 2 ? 2 : String(slides.length).length;
  const files: { name: string; blob: Blob; bytes: Uint8Array }[] = [];
  for (let i = 0; i < slides.length; i++) {
    const s = slides[i];
    const name = `${base}-${String(i + 1).padStart(pad, "0")}.${o.ext}`;
    const out = await exportSocial(doc, [{ artboardId: s.id, path: name, width: Math.round(s.width * o.scale), height: Math.round(s.height * o.scale) }], o.ext);
    files.push({ name, blob: out.blob, bytes: new Uint8Array(await out.blob.arrayBuffer()) });
    onProgress?.(i + 1, slides.length);
  }
  const text = captionText(car);
  if (text) {
    const bytes = new TextEncoder().encode(text);
    files.push({ name: `${base}-caption.txt`, blob: asBlob(bytes, "text/plain;charset=utf-8"), bytes });
  }
  if (!o.zip) return saveFiles(files);
  const zip = asBlob(zipFiles(files.map((f) => ({ path: f.name, data: f.bytes }))), "application/zip");
  return saveFile({ blob: zip, defaultName: `${base}.zip`, filterName: "ZIP", extensions: ["zip"] });
}

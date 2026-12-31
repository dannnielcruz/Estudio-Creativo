import { IMAGE_SLOT, addDeck, addLayer, addSlide, addAsset, buildBrandManual, deckById, deckPages, deckSlides, decksOf, encodePdfVector, layersInArtboard, newAsset, newRasterLayer, updateLayer, type SlideLayout } from "@estudio/document";
import { useApp } from "../store";
import { ensureAssets, loadImage } from "../render";
import { rasterizeLayer } from "../vectorActions";
import { fontForLayer, pdfTextLayout } from "../pdfFonts";
import { deflate } from "../printOps";
import { pickFiles, readFileAsDataURL, saveFile } from "../platform";
import { goSpace } from "../search/commands/general";
import { useContent } from "./contentStore";

/** La presentación elegida o, si no, la primera. */
export function currentDeck() {
  const doc = useApp.getState().doc; if (!doc) return null;
  return deckById(doc, useContent.getState().deckId) ?? decksOf(doc)[0] ?? null;
}

export function openDecks(patch: { deckId?: string; slideId?: string | null } = {}) {
  goSpace("contenido");
  useContent.getState().set({ view: "crear", tab: "presentacion", ...patch });
}

export function newPresentation() {
  openDecks();
  let deckId = "", slideId = "";
  useApp.getState().commit("Nueva presentación", (d) => {
    const made = addDeck(d, { name: `Presentación ${decksOf(d).filter((x) => x.kind === "presentacion").length + 1}` });
    const first = addSlide(made.doc, made.deck.id, "portada");
    deckId = made.deck.id; slideId = first.slideId; return first.doc;
  });
  useContent.getState().set({ deckId, slideId });
}

export function newSlide(layout: SlideLayout) {
  const deck = currentDeck(); if (!deck) return;
  const at = deck.slides.indexOf(useContent.getState().slideId ?? "");
  let slideId = "";
  useApp.getState().commit("Nueva lámina", (d) => { const r = addSlide(d, deck.id, layout, { index: at < 0 ? undefined : at + 1 }); slideId = r.slideId; return r.doc; });
  useContent.getState().set({ deckId: deck.id, slideId });
}

/** Crea el manual de marca o, si ya hay uno, lo abre (volver a generarlo es un botón aparte). */
export function openBrandManual(regenerate = false) {
  openDecks();
  const doc = useApp.getState().doc; if (!doc) return;
  const existing = decksOf(doc).find((d) => d.kind === "manual");
  if (existing && !regenerate) { useContent.getState().set({ deckId: existing.id, slideId: existing.slides[0] ?? null }); return; }
  let deckId = "", slideId: string | null = null;
  useApp.getState().commit(existing ? "Volver a generar el manual" : "Crear manual de marca", (d) => {
    const r = buildBrandManual(d, { deckId: existing?.id }); deckId = r.deck.id; slideId = r.deck.slides[0] ?? null; return r.doc;
  });
  useContent.getState().set({ deckId, slideId });
  useApp.getState().toast(existing ? "Manual generado de nuevo. Deshacer recupera el anterior." : "Manual de marca creado. Revísalo y expórtalo en PDF.");
}

export async function exportDeckPdf() {
  const app = useApp.getState(); const deck = currentDeck();
  if (!app.doc || !deck || !deck.slides.length) { app.toast("No hay láminas que exportar.", "info"); return; }
  try {
    const doc = app.doc; await ensureAssets(doc);
    const pages = deckPages(doc, deck.id);
    const r = await encodePdfVector(doc, { pages, deflate, title: deck.name, rasterize: (l) => rasterizeLayer(doc, l), fontFor: fontForLayer, textLayout: pdfTextLayout });
    const name = deck.name.replace(/[\\/:*?"<>|]+/g, " ").trim() || "presentacion";
    if (await saveFile({ blob: new Blob([r.bytes as BlobPart], { type: "application/pdf" }), defaultName: `${name}.pdf`, filterName: "PDF", extensions: ["pdf"] }))
      app.toast(`PDF de ${pages.length} ${pages.length === 1 ? "lámina" : "láminas"} exportado.${r.notes.length ? " " + r.notes[0] : ""}`);
  } catch { app.toast("No se pudo exportar el PDF.", "error"); }
}

export function startPresenting(fromStart = false) {
  const doc = useApp.getState().doc; const deck = currentDeck();
  if (!doc || !deck || !deckSlides(doc, deck).length) { useApp.getState().toast("Primero crea una presentación.", "info"); return; }
  const at = fromStart ? 0 : Math.max(0, deck.slides.indexOf(useContent.getState().slideId ?? ""));
  useContent.getState().set({ deckId: deck.id, presenting: at });
}

/** Pone una imagen del equipo en el hueco de la lámina (o centrada si no lo tiene). */
export async function placeSlideImage(slideId: string) {
  const [file] = await pickFiles("image/png,image/jpeg,image/webp,image/svg+xml"); if (!file) return;
  try {
    const src = await readFileAsDataURL(file); const img = await loadImage(src);
    const asset = newAsset(src, img.naturalWidth || 1024, img.naturalHeight || 768, file.type || "image/png");
    useApp.getState().commit("Imagen en la lámina", (d) => {
      const ab = d.artboards.find((a) => a.id === slideId); if (!ab) return d;
      const slot = layersInArtboard(d, ab).find((l) => l.kind === "shape" && l.name === IMAGE_SLOT);
      const box = slot && slot.kind === "shape" ? slot : { x: ab.x + 320, y: ab.y + 180, width: ab.width - 640, height: ab.height - 360 };
      const k = Math.min(box.width / asset.width, box.height / asset.height);
      const w = Math.round(asset.width * k), h = Math.round(asset.height * k);
      const layer = { ...newRasterLayer(d, file.name.replace(/\.[^.]+$/, ""), asset.id, { width: w, height: h }), x: Math.round(box.x + (box.width - w) / 2), y: Math.round(box.y + (box.height - h) / 2) };
      const next = addLayer(addAsset(d, asset), layer, null);
      return slot ? updateLayer(next, slot.id, { visible: false }) : next;
    });
  } catch { useApp.getState().toast("No se pudo leer la imagen.", "error"); }
}

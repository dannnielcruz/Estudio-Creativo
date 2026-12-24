import {
  carouselSlides, contentOf, dayKey, platformLabel, postCaptionFile, postTitle, postsToIcs, scheduleDraft, schedulePost, scheduledPosts,
  unschedulePost, visiblePosts, zipFiles, type Draft, type ProfilePost, type StudioDocument,
} from "@estudio/document";
import { useApp } from "../store";
import { saveFile } from "../platform";
import { asBlob, exportSocial, slug } from "./export";
import { useContent } from "./contentStore";

export const DEFAULT_TIME = "10:00";
export const today = () => dayKey(new Date());

export function openCalendar(mode?: "mes" | "cola") {
  useContent.getState().set({ view: "calendario", ...(mode ? { calMode: mode } : {}) });
}

/** Programa la publicación (conserva su hora si ya tenía) en el día dado y la deja elegida. */
export function scheduleOn(postId: string, day: string) {
  const doc = useApp.getState().doc; if (!doc) return;
  const post = visiblePosts(doc).find((p) => p.id === postId); if (!post) return;
  useApp.getState().commit("Programar publicación", (d) => schedulePost(d, postId, `${day}T${post.at?.slice(11) ?? DEFAULT_TIME}`));
  useContent.getState().set({ postId, calDay: day, calMonth: day.slice(0, 7) });
}

export function scheduleDraftOn(draft: Draft, day: string) {
  let id = "";
  useApp.getState().commit("Programar publicación", (d) => { const r = scheduleDraft(d, draft, `${day}T${DEFAULT_TIME}`); id = r.id; return r.doc; });
  useContent.getState().set({ postId: id, calDay: day, calMonth: day.slice(0, 7) });
}

export function unscheduleSelected() {
  const id = useContent.getState().postId; const doc = useApp.getState().doc;
  if (!id || !doc || !visiblePosts(doc).find((p) => p.id === id)?.at) return;
  useApp.getState().commit("Quitar la fecha", (d) => unschedulePost(d, id));
}

const encode = (s: string) => new TextEncoder().encode(s);
const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

/** Las imágenes de la publicación tal como se suben: láminas en orden, una mesa o la imagen importada. */
export async function postImages(doc: StudioDocument, p: ProfilePost): Promise<{ path: string; data: Uint8Array }[]> {
  if (p.assetId) {
    const a = doc.assets[p.assetId];
    const blob = await (await fetch(a.src)).blob();
    const ext = blob.type === "image/jpeg" ? "jpg" : blob.type === "image/webp" ? "webp" : "png";
    return [{ path: `${p.kind === "reel" ? "portada" : "imagen"}.${ext}`, data: await bytesOf(blob) }];
  }
  const car = contentOf(doc).carousels.find((c) => c.id === p.carouselId);
  const boards = car ? carouselSlides(doc, car) : doc.artboards.filter((a) => a.id === p.artboardId);
  const out: { path: string; data: Uint8Array }[] = [];
  for (let i = 0; i < boards.length; i++) {
    const b = boards[i];
    const path = car ? `lamina-${String(i + 1).padStart(2, "0")}.png` : p.kind === "reel" ? "portada.png" : "imagen.png";
    const r = await exportSocial(doc, [{ artboardId: b.id, path, width: Math.round(b.width), height: Math.round(b.height) }], "png");
    out.push({ path, data: await bytesOf(r.blob) });
  }
  return out;
}

const summary = (doc: StudioDocument, p: ProfilePost) => [
  `Publicación: ${postTitle(doc, p)}`,
  `Red: ${p.network ? platformLabel(p.network) : "sin elegir"}`,
  `Fecha y hora: ${p.at ? p.at.replace("T", " ") : "sin fecha"}`,
  `Estado: ${p.status ?? "borrador"}`,
  ...(p.kind === "reel" ? ["El video del reel se exporta desde Video; aquí va la portada."] : []),
  "Estudio no publica solo: sube estos archivos desde la app de la red.",
].join("\n") + "\n";

/** Paquete listo para publicar: imágenes, texto, ficha y, si tiene fecha, el recordatorio para el calendario. */
export async function publishPackage(doc: StudioDocument, p: ProfilePost): Promise<{ path: string; data: Uint8Array }[]> {
  const files = await postImages(doc, p);
  const caption = postCaptionFile(doc, p);
  if (caption) files.push({ path: "caption.txt", data: encode(caption) });
  files.push({ path: "publicacion.txt", data: encode(summary(doc, p)) });
  if (p.at) files.push({ path: "recordatorio.ics", data: encode(postsToIcs(doc, [p], new Date())) });
  return files;
}

export async function exportPackage(postId = useContent.getState().postId) {
  const { doc, toast } = useApp.getState();
  const post = doc && visiblePosts(doc).find((p) => p.id === postId);
  if (!doc || !post) { toast("Elige una publicación del calendario.", "info"); return; }
  try {
    const blob = asBlob(zipFiles(await publishPackage(doc, post)), "application/zip");
    const name = `${post.at ? post.at.slice(0, 10) + "-" : ""}${slug(postTitle(doc, post))}.zip`;
    if (await saveFile({ blob, defaultName: name, filterName: "ZIP", extensions: ["zip"] })) toast("Paquete listo para publicar exportado");
  } catch (e) { toast((e as Error).message || "No se pudo exportar.", "error"); }
}

/** .ics de una publicación o de todo lo programado. */
export async function exportIcs(postId?: string) {
  const { doc, toast } = useApp.getState(); if (!doc) return;
  const posts = scheduledPosts(doc).filter((p) => (postId ? p.id === postId : p.status !== "publicada"));
  if (!posts.length) { toast("No hay publicaciones con fecha.", "info"); return; }
  const blob = new Blob([postsToIcs(doc, posts, new Date())], { type: "text/calendar;charset=utf-8" });
  const name = posts.length === 1 && postId ? `${posts[0].at!.slice(0, 10)}-${slug(postTitle(doc, posts[0]))}.ics` : "calendario-de-contenido.ics";
  if (await saveFile({ blob, defaultName: name, filterName: "Calendario", extensions: ["ics"] })) toast("Archivo de calendario guardado: ábrelo para añadirlo");
}

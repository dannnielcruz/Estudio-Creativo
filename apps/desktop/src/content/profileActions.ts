import {
  addImportedPost, moveProfilePost, newAsset, profileOf, removeProfilePost, setProfileAvatar, visiblePosts, type Asset, type PostKind,
} from "@estudio/document";
import { useApp } from "../store";
import { pickFiles, readFileAsDataURL, saveFile } from "../platform";
import { createCanvas } from "../render";
import { useContent } from "./contentStore";
import { renderProfilePng } from "./profileRender";

/** Lado máximo de una imagen importada: de sobra para la maqueta sin hinchar el proyecto. */
const MAX_SIDE = 2048;

/** Lee una imagen (respetando su rotación) y la reduce si hace falta. */
export async function imageAsset(file: File): Promise<Asset> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const s = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * s)), h = Math.max(1, Math.round(bmp.height * s));
  if (s === 1 && /image\/(png|jpeg|webp)/.test(file.type)) { bmp.close(); return newAsset(await readFileAsDataURL(file), w, h, file.type); }
  const c = createCanvas(w, h); const ctx = c.getContext("2d")!; ctx.imageSmoothingQuality = "high"; ctx.drawImage(bmp, 0, 0, w, h); bmp.close();
  const mime = file.type === "image/jpeg" ? "image/jpeg" : "image/png";
  return newAsset(c.toDataURL(mime, 0.92), w, h, mime);
}

export function openProfile() {
  useContent.getState().set({ view: "perfil" });
}

export async function importPosts(kind: PostKind) {
  const files = await pickFiles("image/png,image/jpeg,image/webp", kind !== "reel");
  if (!files.length) return;
  const assets: Asset[] = [];
  let failed = 0;
  for (const f of files.slice(0, 60)) { try { assets.push(await imageAsset(f)); } catch { failed++; } }
  const { commit, toast } = useApp.getState();
  let last = "";
  // la primera elegida queda arriba a la izquierda
  if (assets.length) commit("Importar al perfil", (d) => assets.reduceRight((acc, a) => { const r = addImportedPost(acc, a, kind); last = r.id; return r.doc; }, d));
  if (last) useContent.getState().set({ view: "perfil", postId: last });
  if (failed) toast(`${failed} archivos no se pudieron leer como imagen.`, "error");
}

export async function chooseAvatar() {
  const [file] = await pickFiles("image/png,image/jpeg,image/webp");
  if (!file) return;
  try {
    const asset = await imageAsset(file);
    useApp.getState().commit("Foto de perfil", (d) => setProfileAvatar(d, asset));
  } catch { useApp.getState().toast("No se pudo leer esa imagen.", "error"); }
}

/** La publicación elegida, si sigue en la cuadrícula. */
function selected() {
  const doc = useApp.getState().doc; const id = useContent.getState().postId;
  if (!doc || !id) return null;
  const index = visiblePosts(doc).findIndex((p) => p.id === id);
  return index < 0 ? null : { doc, id, index };
}

/** Mueve una publicación a la posición `to` entre las visibles. */
export function movePost(id: string, to: number) {
  useApp.getState().commit("Reordenar perfil", (d) => {
    const target = visiblePosts(d)[to];
    return target ? moveProfilePost(d, id, profileOf(d).posts.findIndex((p) => p.id === target.id)) : d;
  });
}
export function moveSelectedPost(delta: number) {
  const s = selected(); if (s) movePost(s.id, Math.max(0, s.index + delta));
}
export function removeSelectedPost() {
  const s = selected(); if (!s) return;
  useApp.getState().commit("Quitar del perfil", (d) => removeProfilePost(d, s.id));
  useContent.getState().set({ postId: null });
}

export const mockIsDark = () => useContent.getState().mockDark ?? useApp.getState().theme === "dark";

export async function exportProfile() {
  const { doc, toast } = useApp.getState(); if (!doc) return;
  try {
    const blob = await renderProfilePng(doc, mockIsDark());
    if (await saveFile({ blob, defaultName: "perfil.png", filterName: "PNG", extensions: ["png"] })) toast("Cuadrícula del perfil exportada");
  } catch (e) { toast((e as Error).message || "No se pudo exportar.", "error"); }
}

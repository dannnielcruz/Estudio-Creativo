import { setFont } from "../canvasFont";
import { brandOf, contentOf, profileOf, visiblePosts, type Artboard, type ProfilePost, type StudioDocument } from "@estudio/document";
import { createCanvas } from "../render";
import { rasterizeArtboard } from "./artboardRender";

/** Proporción (ancho / alto) de una casilla de la cuadrícula. */
export const TILE = 3 / 4;

export type PostSource = { assetId: string; width: number; height: number; src: string } | { ab: Artboard; width: number; height: number };

/** De dónde se dibuja una publicación (la primera lámina si es un carrusel). */
export function postSource(doc: StudioDocument, p: Pick<ProfilePost, "assetId" | "artboardId" | "carouselId">): PostSource | null {
  if (p.assetId) { const a = doc.assets[p.assetId]; return a ? { assetId: a.id, width: a.width, height: a.height, src: a.src } : null; }
  const id = p.artboardId ?? contentOf(doc).carousels.find((c) => c.id === p.carouselId)?.slideIds[0];
  const ab = doc.artboards.find((a) => a.id === id);
  return ab ? { ab, width: ab.width, height: ab.height } : null;
}

/** Tamaño y desplazamiento para llenar una caja recortando según el foco. */
export function cover(sw: number, sh: number, w: number, h: number, fx = 0.5, fy = 0.5) {
  const s = Math.max(w / sw, h / sh); const width = sw * s, height = sh * s;
  return { width, height, x: (w - width) * fx, y: (h - height) * fy };
}

const loadImage = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("No se pudo leer una imagen del perfil.")); i.src = src; });

async function drawSource(ctx: CanvasRenderingContext2D, doc: StudioDocument, s: PostSource, x: number, y: number, w: number, h: number, fx?: number, fy?: number) {
  const c = cover(s.width, s.height, w, h, fx, fy);
  const img = "ab" in s ? await rasterizeArtboard(doc, s.ab, Math.round(c.width), Math.round(c.height)) : await loadImage(s.src);
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.drawImage(img, x + c.x, y + c.y, c.width, c.height); ctx.restore();
}

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > max) { out.push(line); line = word; } else line = next;
    }
    out.push(line);
  }
  return out.slice(0, 8);
}

/** Imagen del perfil: encabezado y cuadrícula en orden, 1080 px de ancho. */
export async function renderProfilePng(doc: StudioDocument, dark: boolean): Promise<Blob> {
  const p = profileOf(doc), posts = visiblePosts(doc);
  const W = 1080, gap = 4, tw = (W - gap * 2) / 3, th = Math.round(tw / TILE);
  const font = brandOf(doc).fonts.body;
  const measure = createCanvas(1, 1).getContext("2d")!; setFont(measure, `34px ${font}`);
  const bio = p.bio.trim() ? wrap(measure, p.bio.trim(), W - 96) : [];
  const head = 300 + bio.length * 46;
  const rows = Math.ceil(posts.length / 3);
  const c = createCanvas(W, head + Math.max(0, rows * (th + gap) - gap)); const ctx = c.getContext("2d")!; ctx.imageSmoothingQuality = "high";
  const bg = dark ? "#111014" : "#ffffff", fg = dark ? "#f4f2f7" : "#17151c", muted = dark ? "#a9a5b3" : "#5d5868", soft = dark ? "#26242c" : "#eceaf0";
  ctx.fillStyle = bg; ctx.fillRect(0, 0, c.width, c.height);
  ctx.save(); ctx.beginPath(); ctx.arc(144, 144, 96, 0, Math.PI * 2); ctx.clip(); ctx.fillStyle = soft; ctx.fillRect(48, 48, 192, 192);
  const avatar = p.avatarAssetId ? doc.assets[p.avatarAssetId] : undefined;
  if (avatar) await drawSource(ctx, doc, { assetId: avatar.id, width: avatar.width, height: avatar.height, src: avatar.src }, 48, 48, 192, 192);
  ctx.restore();
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = fg; setFont(ctx, `700 52px ${font}`); ctx.fillText(p.name || "Tu nombre", 280, 124, W - 328);
  ctx.fillStyle = muted; setFont(ctx, `34px ${font}`); ctx.fillText(p.handle ? `@${p.handle}` : "@usuario", 280, 176, W - 328);
  ctx.fillText(`${posts.length} ${posts.length === 1 ? "publicación" : "publicaciones"}`, 280, 224);
  ctx.fillStyle = fg; bio.forEach((l, i) => ctx.fillText(l, 48, 300 + i * 46));
  for (let i = 0; i < posts.length; i++) {
    const s = postSource(doc, posts[i]); if (!s) continue;
    const x = (i % 3) * (tw + gap), y = head + Math.floor(i / 3) * (th + gap);
    ctx.fillStyle = soft; ctx.fillRect(x, y, tw, th);
    await drawSource(ctx, doc, s, x, y, tw, th, posts[i].fx, posts[i].fy);
  }
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("No se pudo generar la imagen"))), "image/png"));
}

import {
  ICNS_SIZES, ICON_TEMPLATES, MASK_RADIUS, androidAdaptiveXml, androidColorsXml, approxBox, brandOf, brandRoles, buildIcns, buildIco, buildSvgSprite, exportSvg,
  faviconHtml, iconFiles, iconTemplateById, iosContentsJson, layersInArtboard, webManifest, zipFiles, type Artboard, type ExportItem, type IconFile, type IconMask, type IconProject,
  type IconPlatform, type StudioDocument,
} from "@estudio/document";
import { rasterText, createCanvas } from "../render";
import { drawArtboard, rasterizeArtboard } from "./artboardRender";

const canvasBytes = (c: HTMLCanvasElement, type: "image/png" | "image/jpeg", q = 0.92): Promise<Uint8Array> =>
  new Promise((res, rej) => c.toBlob((b) => (b ? b.arrayBuffer().then((a) => res(new Uint8Array(a))) : rej(new Error("No se pudo generar la imagen"))), type, q));

export const asBlob = (bytes: Uint8Array, type: string) => new Blob([bytes as BlobPart], { type });

/** Publicaciones: una imagen por mesa (o un .zip con carpetas por plataforma si son varias). */
export async function exportSocial(doc: StudioDocument, items: ExportItem[], ext: "png" | "jpg", onProgress?: (done: number, total: number) => void): Promise<{ blob: Blob; name: string }> {
  const files: { path: string; data: Uint8Array }[] = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i]; const ab = doc.artboards.find((a) => a.id === it.artboardId)!;
    const c = await rasterizeArtboard(doc, ab, it.width, it.height);
    if (ext === "jpg") { // JPG no tiene transparencia: se aplana sobre blanco
      const flat = createCanvas(c.width, c.height); const fx = flat.getContext("2d")!; fx.fillStyle = "#ffffff"; fx.fillRect(0, 0, c.width, c.height); fx.drawImage(c, 0, 0);
      files.push({ path: it.path, data: await canvasBytes(flat, "image/jpeg") });
    } else files.push({ path: it.path, data: await canvasBytes(c, "image/png") });
    onProgress?.(i + 1, items.length);
  }
  if (files.length === 1) return { blob: asBlob(files[0].data, ext === "png" ? "image/png" : "image/jpeg"), name: files[0].path.split("/").pop()! };
  return { blob: asBlob(zipFiles(files), "application/zip"), name: `${doc.name || "publicaciones"}-redes.zip` };
}

/** Color del fondo del ícono: la primera forma que cubre toda la mesa (necesario para iOS, que no admite transparencia). */
export function iconBackground(doc: StudioDocument, ab: Artboard): string | null {
  for (const l of layersInArtboard(doc, ab)) {
    const b = approxBox(l);
    if (l.kind === "shape" && l.shape === "rect" && l.fill && b.width >= ab.width * 0.9 && b.height >= ab.height * 0.9) return l.fill;
  }
  return null;
}

function clipMask(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, mask: IconMask) {
  if (mask === "none") return;
  ctx.beginPath(); ctx.roundRect(x, y, s, s, s * MASK_RADIUS[mask]); ctx.clip();
}

/** PNG de un ícono para un archivo concreto del conjunto (máscara, margen macOS, primer plano adaptable…). */
export async function iconCanvas(doc: StudioDocument, ab: Artboard, templateId: string, f: IconFile): Promise<HTMLCanvasElement> {
  const tpl = iconTemplateById(templateId) ?? ICON_TEMPLATES[0];
  const s = f.size; const c = createCanvas(s, s); const ctx = c.getContext("2d")!; ctx.imageSmoothingQuality = "high";
  const bg = iconBackground(doc, ab);
  if (f.adaptive) { drawArtboard(ctx, doc, ab, 0, 0, s, s, { transparent: true, skipFullBleed: true }); return c; }
  if (f.macos && tpl.id !== "app-macos") {
    const inset = Math.round((s * 100) / 1024), inner = s - inset * 2;
    ctx.save(); ctx.beginPath(); ctx.roundRect(inset, inset, inner, inner, inner * MASK_RADIUS.roundrect); ctx.clip();
    drawArtboard(ctx, doc, ab, inset, inset, inner, inner, { transparent: true }); ctx.restore(); return c;
  }
  ctx.save();
  const mask = f.opaque ? "none" : f.mask ?? "none";
  clipMask(ctx, 0, 0, s, mask);
  if (f.opaque) { ctx.fillStyle = bg ?? "#ffffff"; ctx.fillRect(0, 0, s, s); }
  // Android clásico: del lienzo de 108 dp solo se ve el centro de 72 dp
  const crop = tpl.id === "app-android" && f.mask ? 72 / 108 : 1;
  const d = s / crop; drawArtboard(ctx, doc, ab, -(d - s) / 2, -(d - s) / 2, d, d, { transparent: true });
  ctx.restore(); return c;
}

export const slug = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "icono";

export interface IconBundle { blob: Blob; name: string; files: number }
/** Conjunto de íconos para las plataformas elegidas, en un .zip listo para copiar a cada proyecto. */
export async function exportIconBundle(doc: StudioDocument, icon: IconProject, platforms: IconPlatform[], o: { sprite: boolean; icons: IconProject[] }, onProgress?: (n: number, total: number) => void): Promise<IconBundle> {
  const ab = doc.artboards.find((a) => a.id === icon.artboardId); if (!ab) throw new Error("La mesa del ícono ya no existe");
  const files: { path: string; data: Uint8Array | string }[] = []; const cache = new Map<string, Uint8Array>();
  const png = async (f: IconFile) => {
    const key = `${f.size}|${f.opaque ? 1 : 0}|${f.mask ?? ""}|${f.macos ? 1 : 0}|${f.adaptive ? 1 : 0}`;
    let b = cache.get(key); if (!b) { b = await canvasBytes(await iconCanvas(doc, ab, icon.template, f), "image/png"); cache.set(key, b); } return b;
  };
  const total = platforms.reduce((n, p) => n + iconFiles(p).length, 0); let done = 0;
  const brand = brandRoles(brandOf(doc)); const bg = iconBackground(doc, ab) ?? brand.primary;
  for (const p of platforms) {
    const list = iconFiles(p);
    for (const f of list) { files.push({ path: f.path, data: await png(f) }); onProgress?.(++done, total); }
    if (p === "ios") files.push({ path: "ios/AppIcon.appiconset/Contents.json", data: iosContentsJson() });
    if (p === "macos") {
      const imgs = await Promise.all(ICNS_SIZES.map(async (size) => ({ size, png: await png({ path: "", size, macos: true }) })));
      files.push({ path: "macos/AppIcon.icns", data: buildIcns(imgs) });
    }
    if (p === "windows") {
      const imgs = await Promise.all(list.map(async (f) => ({ size: f.size, png: await png(f) })));
      files.push({ path: "windows/icon.ico", data: buildIco(imgs) });
    }
    if (p === "android") {
      files.push({ path: "android/res/mipmap-anydpi-v26/ic_launcher.xml", data: androidAdaptiveXml() }, { path: "android/res/mipmap-anydpi-v26/ic_launcher_round.xml", data: androidAdaptiveXml() },
        { path: "android/res/values/ic_launcher_background.xml", data: androidColorsXml(bg) });
    }
    if (p === "web") {
      const imgs = await Promise.all([16, 32, 48].map(async (size) => ({ size, png: await png({ path: "", size }) })));
      files.push({ path: "web/favicon.ico", data: buildIco(imgs) }, { path: "web/site.webmanifest", data: webManifest(doc.name || "App", bg, brand.primary) },
        { path: "web/head.html", data: faviconHtml(o.sprite) });
      if (o.sprite) files.push({ path: "web/favicon.svg", data: exportSvg(doc, { artboardId: ab.id, rasterText: (l) => rasterText(doc, l) }) });
    }
  }
  if (o.sprite) {
    const items = o.icons.flatMap((i) => (doc.artboards.some((a) => a.id === i.artboardId) ? [{ name: i.name, svg: exportSvg(doc, { artboardId: i.artboardId, rasterText: (l) => rasterText(doc, l) }) }] : []));
    files.push({ path: "svg/sprite.svg", data: buildSvgSprite(items) });
  }
  return { blob: asBlob(zipFiles(files), "application/zip"), name: `${slug(icon.name)}-iconos.zip`, files: files.length };
}

/** Un solo archivo (.icns o .ico) sin pasar por el .zip. */
export async function exportSingleIcon(doc: StudioDocument, icon: IconProject, kind: "icns" | "ico" | "png" | "svg"): Promise<{ blob: Blob; name: string }> {
  const ab = doc.artboards.find((a) => a.id === icon.artboardId)!;
  const base = slug(icon.name);
  if (kind === "svg") return { blob: new Blob([exportSvg(doc, { artboardId: ab.id, rasterText: (l) => rasterText(doc, l) })], { type: "image/svg+xml" }), name: `${base}.svg` };
  if (kind === "png") return { blob: asBlob(await canvasBytes(await iconCanvas(doc, ab, icon.template, { path: "", size: Math.min(1024, ab.width) }), "image/png"), "image/png"), name: `${base}.png` };
  const sizes = kind === "icns" ? ICNS_SIZES : [16, 24, 32, 48, 64, 128, 256];
  const imgs = await Promise.all(sizes.map(async (size) => ({ size, png: await canvasBytes(await iconCanvas(doc, ab, icon.template, { path: "", size, macos: kind === "icns" }), "image/png") })));
  return kind === "icns" ? { blob: asBlob(buildIcns(imgs), "image/x-icns"), name: `${base}.icns` } : { blob: asBlob(buildIco(imgs), "image/x-icon"), name: `${base}.ico` };
}

import { uid } from "../ids";
import { newShapeLayer } from "../document";
import type { Artboard, StudioDocument } from "../types";
import { brandOf, brandRoles, textOn } from "./brand";
import { artboardRight, contentOf, type IconProject } from "./social";

// ---------- Plantillas de cuadrícula (keylines) ----------
export type Guide =
  | { type: "rect"; x: number; y: number; width: number; height: number; label?: string; radius?: number }
  | { type: "circle"; cx: number; cy: number; d: number; label?: string }
  | { type: "line"; x1: number; y1: number; x2: number; y2: number };
export type IconMask = "none" | "squircle" | "circle" | "roundrect";
export interface IconTemplate {
  id: string; name: string; size: number; mask: IconMask; note: string;
  /** Coordenadas como fracción del lado (0..1). */
  guides: Guide[];
  /** Fracción del lado donde debe vivir el dibujo importante. */
  live: number;
  /** Preajuste para la vista de píxeles. */
  previewSizes: number[];
}
const c = (d: number, label?: string): Guide => ({ type: "circle", cx: 0.5, cy: 0.5, d, label });
const sq = (s: number, label?: string, radius = 0): Guide => ({ type: "rect", x: (1 - s) / 2, y: (1 - s) / 2, width: s, height: s, label, radius });
const rc = (w: number, h: number, label?: string): Guide => ({ type: "rect", x: (1 - w) / 2, y: (1 - h) / 2, width: w, height: h, label });
const cross: Guide[] = [{ type: "line", x1: 0.5, y1: 0, x2: 0.5, y2: 1 }, { type: "line", x1: 0, y1: 0.5, x2: 1, y2: 0.5 }];

export const ICON_TEMPLATES: IconTemplate[] = [
  { id: "app-ios", name: "App iOS / iPadOS", size: 1024, mask: "squircle", live: 0.8, previewSizes: [1024, 180, 120, 60, 40, 29],
    note: "Cuadrado completo sin transparencia: el sistema aplica la esquina. Mantén lo importante dentro del círculo.",
    guides: [...cross, c(0.72, "Círculo"), sq(0.62, "Cuadrado"), rc(0.5, 0.66, "Vertical"), rc(0.68, 0.5, "Horizontal")] },
  { id: "app-macos", name: "App macOS", size: 1024, mask: "roundrect", live: 0.72, previewSizes: [1024, 512, 256, 128, 64, 32, 16],
    note: "El ícono ocupa 824×824 centrado (con margen para la sombra) y esquina redondeada.",
    guides: [...cross, sq(824 / 1024, "Área del ícono", 0.225), c(0.62, "Círculo"), sq(0.5, "Cuadrado")] },
  { id: "app-android", name: "Android adaptable", size: 1024, mask: "circle", live: 66 / 108, previewSizes: [512, 192, 144, 96, 72, 48],
    note: "Capa de primer plano de 108 dp: lo importante dentro del círculo de 66 dp; el sistema recorta hasta 72 dp.",
    guides: [...cross, c(72 / 108, "Máscara visible 72 dp"), c(66 / 108, "Zona segura 66 dp"), sq(66 / 108)] },
  { id: "favicon", name: "Favicon / sitio web", size: 512, mask: "none", live: 0.88, previewSizes: [512, 192, 180, 64, 48, 32, 16],
    note: "Debe leerse a 16 px: una sola forma, pocos detalles, trazos gruesos.",
    guides: [...cross, sq(0.88, "Margen mínimo"), c(0.8)] },
  { id: "ui-glyph", name: "Glifo de interfaz 24", size: 480, mask: "none", live: 20 / 24, previewSizes: [480, 96, 48, 32, 24, 16],
    note: "Cuadrícula de 24 unidades con 2 de relleno. Trazos de 2 unidades y esquinas redondeadas coherentes.",
    guides: [...cross, sq(20 / 24, "Área viva 20"), c(20 / 24, "Círculo 20"), sq(18 / 24, "Cuadrado 18"), rc(16 / 24, 20 / 24, "Vertical"), rc(20 / 24, 16 / 24, "Horizontal")] },
];
export const iconTemplateById = (id: string) => ICON_TEMPLATES.find((t) => t.id === id);

/** Radio de esquina de la máscara como fracción del lado. */
export const MASK_RADIUS: Record<IconMask, number> = { none: 0, squircle: 0.2237, circle: 0.5, roundrect: 0.225 };

/** Crea una mesa del tamaño de la plantilla con un ícono de partida editable (fondo + glifo). */
export function createIconProject(doc: StudioDocument, templateId: string, name?: string, size?: number): { doc: StudioDocument; project: IconProject; artboard: Artboard } {
  const t = iconTemplateById(templateId); if (!t) throw new Error("Plantilla de ícono desconocida");
  const colors = brandRoles(brandOf(doc));
  const empty = doc.layers.length === 0 && doc.artboards.length === 1;
  const abName = name ?? t.name;
  const S = size ?? t.size;
  const artboard: Artboard = empty ? { ...doc.artboards[0], name: abName, x: 0, y: 0, width: S, height: S } : { id: uid("ab"), name: abName, x: artboardRight(doc) + 120, y: 0, width: S, height: S };
  const ox = artboard.x, oy = artboard.y;
  const glyph = t.id === "ui-glyph" ? colors.dark : textOn(colors.primary);
  const layers = [
    ...(t.id === "ui-glyph" ? [] : [newShapeLayer({ name: "Fondo", x: ox, y: oy, width: S, height: S, fill: colors.primary, shape: "rect", radius: 0 })]),
    newShapeLayer({ name: "Forma", x: ox + S * 0.3, y: oy + S * 0.3, width: S * 0.4, height: S * 0.4, fill: glyph, shape: "ellipse" }),
    newShapeLayer({ name: "Detalle", x: ox + S * 0.42, y: oy + S * 0.42, width: S * 0.16, height: S * 0.16, fill: t.id === "ui-glyph" ? colors.light : colors.accent, shape: "ellipse" }),
  ];
  const base = empty ? { ...doc, width: S, height: S, artboards: [artboard] } : { ...doc, artboards: [...doc.artboards, artboard] };
  const project: IconProject = { id: uid("icon"), name: abName, artboardId: artboard.id, template: templateId };
  const content = contentOf(doc);
  return { doc: { ...base, layers: [...base.layers, ...layers], content: { ...content, icons: [...content.icons, project] }, updatedAt: Date.now() }, project, artboard };
}

export function removeIconProject(doc: StudioDocument, id: string): StudioDocument {
  const c = contentOf(doc); return { ...doc, content: { ...c, icons: c.icons.filter((i) => i.id !== id) }, updatedAt: Date.now() };
}

// ---------- Tamaños y archivos por plataforma ----------
export type IconPlatform = "ios" | "macos" | "windows" | "android" | "web";
export const ICON_PLATFORMS: { id: IconPlatform; label: string; detail: string }[] = [
  { id: "ios", label: "iOS / iPadOS", detail: "AppIcon.appiconset (PNG sin transparencia + Contents.json)" },
  { id: "macos", label: "macOS", detail: "AppIcon.icns + .iconset" },
  { id: "windows", label: "Windows", detail: "icon.ico (16–256 px)" },
  { id: "android", label: "Android", detail: "mipmap-* (clásico, redondo y adaptable) + Play Store 512" },
  { id: "web", label: "Web", detail: "favicon.ico, PNG, apple-touch-icon, manifest y SVG" },
];

/** Un archivo a generar: lado en píxeles, ruta en el paquete y cómo preparar la imagen. */
export interface IconFile { path: string; size: number; /** sin transparencia (iOS) */ opaque?: boolean; /** recorta con máscara */ mask?: IconMask; /** macOS: 824/1024 con margen y esquina */ macos?: boolean; /** Android adaptable: primer plano a 66/108 */ adaptive?: boolean }

const IOS: { pt: number; scale: number; idiom: string }[] = [
  { pt: 20, scale: 2, idiom: "iphone" }, { pt: 20, scale: 3, idiom: "iphone" }, { pt: 29, scale: 2, idiom: "iphone" }, { pt: 29, scale: 3, idiom: "iphone" },
  { pt: 40, scale: 2, idiom: "iphone" }, { pt: 40, scale: 3, idiom: "iphone" }, { pt: 60, scale: 2, idiom: "iphone" }, { pt: 60, scale: 3, idiom: "iphone" },
  { pt: 20, scale: 1, idiom: "ipad" }, { pt: 20, scale: 2, idiom: "ipad" }, { pt: 29, scale: 1, idiom: "ipad" }, { pt: 29, scale: 2, idiom: "ipad" },
  { pt: 40, scale: 1, idiom: "ipad" }, { pt: 40, scale: 2, idiom: "ipad" }, { pt: 76, scale: 1, idiom: "ipad" }, { pt: 76, scale: 2, idiom: "ipad" },
  { pt: 83.5, scale: 2, idiom: "ipad" }, { pt: 1024, scale: 1, idiom: "ios-marketing" },
];
const iosPx = (e: { pt: number; scale: number }) => Math.round(e.pt * e.scale);
const ANDROID: { dir: string; px: number }[] = [{ dir: "mdpi", px: 48 }, { dir: "hdpi", px: 72 }, { dir: "xhdpi", px: 96 }, { dir: "xxhdpi", px: 144 }, { dir: "xxxhdpi", px: 192 }];
export const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];
export const ICNS_SIZES = [16, 32, 64, 128, 256, 512, 1024];

export function iconFiles(platform: IconPlatform): IconFile[] {
  switch (platform) {
    case "ios": {
      const sizes = [...new Set(IOS.map(iosPx))];
      return sizes.map((s) => ({ path: `ios/AppIcon.appiconset/icon-${s}.png`, size: s, opaque: true }));
    }
    case "macos": {
      const pairs: [number, number][] = [[16, 1], [16, 2], [32, 1], [32, 2], [128, 1], [128, 2], [256, 1], [256, 2], [512, 1], [512, 2]];
      return pairs.map(([p, s]) => ({ path: `macos/AppIcon.iconset/icon_${p}x${p}${s === 2 ? "@2x" : ""}.png`, size: p * s, macos: true }));
    }
    case "windows": return ICO_SIZES.map((s) => ({ path: `windows/png/icon-${s}.png`, size: s }));
    case "android": return [
      ...ANDROID.flatMap((a) => [
        { path: `android/mipmap-${a.dir}/ic_launcher.png`, size: a.px, mask: "roundrect" as IconMask },
        { path: `android/mipmap-${a.dir}/ic_launcher_round.png`, size: a.px, mask: "circle" as IconMask },
        { path: `android/mipmap-${a.dir}/ic_launcher_foreground.png`, size: Math.round((a.px * 108) / 48), adaptive: true },
      ]),
      { path: "android/play-store-icon-512.png", size: 512, mask: "none" as IconMask, opaque: true },
    ];
    case "web": return [
      { path: "web/favicon-16x16.png", size: 16 }, { path: "web/favicon-32x32.png", size: 32 }, { path: "web/favicon-48x48.png", size: 48 },
      { path: "web/apple-touch-icon.png", size: 180, opaque: true }, { path: "web/android-chrome-192x192.png", size: 192 }, { path: "web/android-chrome-512x512.png", size: 512 },
    ];
  }
}

/** Todos los tamaños distintos que hace falta rasterizar para un conjunto de plataformas. */
export const iconSizesFor = (platforms: IconPlatform[]) => [...new Set(platforms.flatMap(iconFiles).map((f) => f.size))].sort((a, b) => a - b);

// ---------- Archivos de apoyo (texto) ----------
export function iosContentsJson(): string {
  const images = IOS.map((e) => ({ idiom: e.idiom, size: `${e.pt}x${e.pt}`, scale: `${e.scale}x`, filename: `icon-${iosPx(e)}.png` }));
  return JSON.stringify({ images, info: { author: "estudio-creativo", version: 1 } }, null, 2);
}
export function androidAdaptiveXml(): string {
  return `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@color/ic_launcher_background"/>\n    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n</adaptive-icon>\n`;
}
export function androidColorsXml(background: string): string {
  return `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${background}</color>\n</resources>\n`;
}
export function webManifest(name: string, background: string, theme: string): string {
  return JSON.stringify({ name, short_name: name.slice(0, 12), icons: [{ src: "/android-chrome-192x192.png", sizes: "192x192", type: "image/png" }, { src: "/android-chrome-512x512.png", sizes: "512x512", type: "image/png" }], theme_color: theme, background_color: background, display: "standalone" }, null, 2);
}
export function faviconHtml(hasSvg: boolean): string {
  return [hasSvg ? `<link rel="icon" href="/favicon.svg" type="image/svg+xml">` : "", `<link rel="icon" href="/favicon.ico" sizes="48x48">`,
    `<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">`, `<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">`,
    `<link rel="apple-touch-icon" href="/apple-touch-icon.png">`, `<link rel="manifest" href="/site.webmanifest">`].filter(Boolean).join("\n") + "\n";
}

// ---------- Contenedores binarios ----------
const u32be = (n: number) => new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
export function pngSize(png: Uint8Array): { width: number; height: number } | null {
  if (png.length < 24 || PNG_SIG.some((b, i) => png[i] !== b)) return null;
  const dv = new DataView(png.buffer, png.byteOffset, png.byteLength);
  return { width: dv.getUint32(16), height: dv.getUint32(20) };
}

/** .ico con PNG incrustados (válido desde Windows Vista; los navegadores lo leen igual). */
export function buildIco(images: { size: number; png: Uint8Array }[]): Uint8Array {
  const list = images.filter((i) => i.size >= 1 && i.size <= 256).sort((a, b) => a.size - b.size);
  if (!list.length) throw new Error("El .ico necesita al menos una imagen de 256 px o menos");
  const head = 6 + list.length * 16; const total = head + list.reduce((n, i) => n + i.png.length, 0);
  const out = new Uint8Array(total); const dv = new DataView(out.buffer);
  dv.setUint16(2, 1, true); dv.setUint16(4, list.length, true);
  let off = head;
  list.forEach((img, i) => {
    const e = 6 + i * 16;
    out[e] = img.size === 256 ? 0 : img.size; out[e + 1] = img.size === 256 ? 0 : img.size;
    dv.setUint16(e + 4, 1, true); dv.setUint16(e + 6, 32, true); dv.setUint32(e + 8, img.png.length, true); dv.setUint32(e + 12, off, true);
    out.set(img.png, off); off += img.png.length;
  });
  return out;
}

const ICNS_TYPES: Record<number, string[]> = { 16: ["icp4"], 32: ["icp5", "ic11"], 64: ["icp6", "ic12"], 128: ["ic07"], 256: ["ic08", "ic13"], 512: ["ic09", "ic14"], 1024: ["ic10"] };
/** .icns con PNG: acepta los lados 16, 32, 64, 128, 256, 512 y 1024. */
export function buildIcns(images: { size: number; png: Uint8Array }[]): Uint8Array {
  const chunks: Uint8Array[] = [];
  for (const img of images) for (const type of ICNS_TYPES[img.size] ?? []) {
    const body = new Uint8Array(8 + img.png.length);
    body.set(new TextEncoder().encode(type), 0); body.set(u32be(8 + img.png.length), 4); body.set(img.png, 8); chunks.push(body);
  }
  if (!chunks.length) throw new Error("El .icns necesita lados de 16, 32, 64, 128, 256, 512 o 1024 px");
  const total = 8 + chunks.reduce((n, c) => n + c.length, 0); const out = new Uint8Array(total);
  out.set(new TextEncoder().encode("icns"), 0); out.set(u32be(total), 4);
  let off = 8; for (const c of chunks) { out.set(c, off); off += c.length; }
  return out;
}

// ---------- Hoja SVG (sprite) ----------
const symbolId = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "icono";
/** Une SVG individuales en una hoja `<symbol>` (uso: `<use href="sprite.svg#nombre"/>`). */
export function buildSvgSprite(items: { name: string; svg: string }[]): string {
  const used = new Set<string>(); const symbols: string[] = [];
  for (const it of items) {
    const m = /<svg\b([^>]*)>([\s\S]*)<\/svg>\s*$/.exec(it.svg); if (!m) continue;
    const vb = /viewBox="([^"]+)"/.exec(m[1])?.[1]; if (!vb) continue;
    let id = symbolId(it.name), n = 2; while (used.has(id)) id = `${symbolId(it.name)}-${n++}`; used.add(id);
    // los ids internos (degradados) se prefijan para que no choquen entre símbolos
    const inner = m[2].replace(/id="([^"]+)"/g, `id="${id}__$1"`).replace(/url\(#([^)]+)\)/g, `url(#${id}__$1)`);
    symbols.push(`<symbol id="${id}" viewBox="${vb}">${inner}</symbol>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" style="display:none">\n${symbols.join("\n")}\n</svg>\n`;
}

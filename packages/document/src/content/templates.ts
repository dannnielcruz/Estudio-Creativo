import { newShapeLayer, newTextLayer } from "../document";
import type { Layer } from "../types";
import { brandOf, brandRoles, textOn, type BrandKit, type BrandRoles } from "./brand";
import type { Box } from "../path";
import { fitText } from "./text";

export interface TemplateText { key: string; label: string; default: string }
export type TemplateCategory = "promo" | "contenido" | "evento" | "producto" | "portada" | "carrusel";
export interface TemplateCtx {
  w: number; h: number; /** unidad: 1 en un lienzo de 1080 de lado menor */ u: number;
  c: BrandRoles; fonts: BrandKit["fonts"]; safe: Box; t: (key: string) => string; wide: boolean;
}
export interface Template {
  id: string; name: string; category: TemplateCategory; texts: TemplateText[];
  /** Dibuja en coordenadas locales (0,0 = esquina de la mesa). */
  build(c: TemplateCtx): Layer[];
}

const rect = (name: string, x: number, y: number, w: number, h: number, fill: string, radius = 0, extra: Partial<Layer> = {}) =>
  newShapeLayer({ name, x, y, width: w, height: h, fill, shape: "rect", radius, ...extra } as any);
const circle = (name: string, x: number, y: number, d: number, fill: string, opacity = 1) =>
  newShapeLayer({ name, x, y, width: d, height: d, fill, shape: "ellipse", opacity });
function text(c: TemplateCtx, name: string, key: string, box: Box, o: { max: number; min?: number; color: string; bold?: boolean; font?: string; align?: "left" | "center" | "right" }): Layer {
  const bold = o.bold ?? false;
  const fit = fitText(c.t(key), box, o.max, o.min ?? Math.max(10, o.max * 0.4), bold);
  const lines = fit.text.split("\n");
  const th = lines.length * fit.size * 1.2;
  // centrado vertical dentro de la caja; el alineado se resuelve con x según `align`
  const y = box.y + Math.max(0, (box.height - th) / 2);
  const align = o.align ?? "left";
  const x = align === "left" ? box.x : align === "center" ? box.x + box.width / 2 - Math.max(...lines.map((l) => l.length)) * fit.size * 0.27 : box.x + box.width;
  return newTextLayer({ name, x, y, text: fit.text, fontSize: fit.size, bold, color: o.color, fontFamily: o.font ?? c.fonts.heading, align });
}
/** Texto alineado a la izquierda anclado arriba de su caja (para listas y bloques de lectura). */
const top = (c: TemplateCtx, name: string, key: string, box: Box, o: { max: number; min?: number; color: string; bold?: boolean; font?: string }): Layer => {
  const l = text(c, name, key, box, o) as any; l.y = box.y; return l;
};
const pill = (c: TemplateCtx, key: string, x: number, y: number, fill: string, size: number) => {
  const label = c.t(key); const w = Math.max(label.length * size * 0.6 + size * 2.2, size * 6), h = size * 2.4;
  return [rect("Botón", x, y, w, h, fill, h / 2), newTextLayer({ name: "Llamada a la acción", x: x + (w - label.length * size * 0.54) / 2, y: y + (h - size * 1.2) / 2, text: label, fontSize: size, bold: true, color: textOn(fill), fontFamily: c.fonts.body })];
};
const bar = (c: TemplateCtx, x: number, y: number, w: number) => rect("Acento", x, y, w, Math.max(4, 10 * c.u), c.c.accent, 99);

/** En lienzos muy apaisados (banners) cualquier plantilla cae a este diseño de una fila. */
function banner(c: TemplateCtx, bg: string, fg: string): Layer[] {
  const s = c.safe, half = s.width * 0.62;
  return [
    rect("Fondo", 0, 0, c.w, c.h, bg),
    rect("Franja", 0, c.h - Math.max(6, c.h * 0.05), c.w, Math.max(6, c.h * 0.05), c.c.accent),
    text(c, "Título", "title", { x: s.x, y: s.y, width: half, height: s.height * 0.62 }, { max: s.height * 0.5, min: s.height * 0.1, color: fg, bold: true }),
    text(c, "Subtítulo", "subtitle", { x: s.x, y: s.y + s.height * 0.62, width: half, height: s.height * 0.38 }, { max: s.height * 0.22, color: fg, font: c.fonts.body }),
  ];
}
const T = (key: string, label: string, def: string): TemplateText => ({ key, label, default: def });
export const TEMPLATES: Template[] = [
  { id: "oferta", name: "Oferta", category: "promo", texts: [T("title", "Cifra o titular", "-30%"), T("subtitle", "Detalle", "Solo esta semana en toda la tienda"), T("cta", "Botón", "Compra ahora")],
    build(c) {
      if (c.wide) return banner(c, c.c.primary, textOn(c.c.primary));
      const s = c.safe, fg = textOn(c.c.primary);
      return [rect("Fondo", 0, 0, c.w, c.h, c.c.primary), circle("Círculo decorativo", c.w * 0.52, -c.h * 0.08, c.w * 0.7, c.c.secondary, 0.35), circle("Círculo decorativo 2", -c.w * 0.18, c.h * 0.72, c.w * 0.5, c.c.accent, 0.3),
        text(c, "Cifra", "title", { x: s.x, y: s.y + s.height * 0.12, width: s.width, height: s.height * 0.36 }, { max: 360 * c.u, color: fg, bold: true }),
        text(c, "Detalle", "subtitle", { x: s.x, y: s.y + s.height * 0.5, width: s.width * 0.8, height: s.height * 0.16 }, { max: 62 * c.u, color: fg, font: c.fonts.body }),
        ...pill(c, "cta", s.x, s.y + s.height * 0.76, c.c.accent, 40 * c.u)];
    } },
  { id: "cita", name: "Cita", category: "contenido", texts: [T("title", "Cita", "Diseñar es pensar con las manos."), T("subtitle", "Autor", "— Nombre Apellido")],
    build(c) {
      if (c.wide) return banner(c, c.c.light, c.c.dark);
      const s = c.safe;
      return [rect("Fondo", 0, 0, c.w, c.h, c.c.light), newTextLayer({ name: "Comillas", x: s.x - 6 * c.u, y: s.y - 40 * c.u, text: "“", fontSize: 420 * c.u, bold: true, color: c.c.primary, fontFamily: "Georgia, serif" }),
        text(c, "Cita", "title", { x: s.x, y: s.y + s.height * 0.22, width: s.width, height: s.height * 0.5 }, { max: 100 * c.u, color: c.c.dark, bold: true }),
        bar(c, s.x, s.y + s.height * 0.78, 120 * c.u),
        text(c, "Autor", "subtitle", { x: s.x, y: s.y + s.height * 0.82, width: s.width, height: s.height * 0.1 }, { max: 44 * c.u, color: c.c.dark, font: c.fonts.body })];
    } },
  { id: "anuncio", name: "Anuncio", category: "promo", texts: [T("title", "Titular", "Gran novedad"), T("subtitle", "Texto", "Cuéntanos lo más importante en una frase corta."), T("cta", "Botón", "Descúbrelo")],
    build(c) {
      if (c.wide) return banner(c, c.c.dark, textOn(c.c.dark));
      const s = c.safe, fg = textOn(c.c.dark);
      return [rect("Fondo", 0, 0, c.w, c.h, c.c.dark), circle("Resplandor", c.w * 0.45, c.h * 0.05, Math.min(c.w, c.h) * 0.75, c.c.primary, 0.55), circle("Resplandor 2", c.w * 0.62, c.h * 0.32, Math.min(c.w, c.h) * 0.4, c.c.secondary, 0.5),
        text(c, "Titular", "title", { x: s.x, y: s.y + s.height * 0.3, width: s.width * 0.86, height: s.height * 0.3 }, { max: 150 * c.u, color: fg, bold: true }),
        top(c, "Texto", "subtitle", { x: s.x, y: s.y + s.height * 0.63, width: s.width * 0.78, height: s.height * 0.16 }, { max: 52 * c.u, color: fg, font: c.fonts.body }),
        ...pill(c, "cta", s.x, s.y + s.height * 0.84, c.c.accent, 38 * c.u)];
    } },
  { id: "evento", name: "Evento", category: "evento", texts: [T("title", "Nombre del evento", "Taller de diseño"), T("subtitle", "Fecha y lugar", "Sábado 14 · 10:00 h\nCentro Creativo"), T("date", "Día", "14")],
    build(c) {
      if (c.wide) return banner(c, c.c.secondary, textOn(c.c.secondary));
      const s = c.safe, band = c.h * 0.46;
      return [rect("Fondo", 0, 0, c.w, c.h, c.c.light), rect("Bloque de color", 0, 0, c.w, band, c.c.secondary), circle("Fecha", s.x, band - 120 * c.u, 240 * c.u, c.c.accent),
        text(c, "Día", "date", { x: s.x + 30 * c.u, y: band - 90 * c.u, width: 180 * c.u, height: 180 * c.u }, { max: 150 * c.u, color: textOn(c.c.accent), bold: true, align: "center" }),
        text(c, "Nombre", "title", { x: s.x, y: s.y + 20 * c.u, width: s.width, height: band - 220 * c.u - s.y }, { max: 130 * c.u, color: textOn(c.c.secondary), bold: true }),
        top(c, "Fecha y lugar", "subtitle", { x: s.x, y: band + 170 * c.u, width: s.width, height: c.h - band - 170 * c.u - (c.h - s.y - s.height) }, { max: 58 * c.u, color: c.c.dark, font: c.fonts.body })];
    } },
  { id: "consejo", name: "Consejos", category: "contenido", texts: [T("title", "Título", "3 claves para empezar"), T("i1", "Punto 1", "Define tu objetivo"), T("i2", "Punto 2", "Elige tu paleta"), T("i3", "Punto 3", "Publica con constancia")],
    build(c) {
      if (c.wide) return banner(c, c.c.light, c.c.dark);
      const s = c.safe, rowH = s.height * 0.2, y0 = s.y + s.height * 0.3;
      const out: Layer[] = [rect("Fondo", 0, 0, c.w, c.h, c.c.light), text(c, "Título", "title", { x: s.x, y: s.y, width: s.width, height: s.height * 0.24 }, { max: 100 * c.u, color: c.c.dark, bold: true })];
      ["i1", "i2", "i3"].forEach((k, i) => {
        const y = y0 + i * (rowH + s.height * 0.03), d = Math.min(rowH, 130 * c.u);
        out.push(circle(`Número ${i + 1}`, s.x, y + (rowH - d) / 2, d, c.c.primary),
          newTextLayer({ name: `Número ${i + 1} (texto)`, x: s.x + d * 0.33, y: y + (rowH - d * 0.5) / 2 - d * 0.02, text: String(i + 1), fontSize: d * 0.5, bold: true, color: textOn(c.c.primary), fontFamily: c.fonts.heading }),
          text(c, `Punto ${i + 1}`, k, { x: s.x + d + 30 * c.u, y, width: s.width - d - 30 * c.u, height: rowH }, { max: 58 * c.u, color: c.c.dark, font: c.fonts.body }));
      });
      return out;
    } },
  { id: "producto", name: "Producto", category: "producto", texts: [T("title", "Nombre", "Nombre del producto"), T("subtitle", "Precio", "$ 49.00"), T("cta", "Etiqueta", "Nuevo")],
    build(c) {
      if (c.wide) return banner(c, c.c.light, c.c.dark);
      const s = c.safe, imgH = s.height * 0.6;
      return [rect("Fondo", 0, 0, c.w, c.h, c.c.light), rect("Foto del producto", s.x, s.y, s.width, imgH, c.c.primary, 36 * c.u, { opacity: 0.18 } as any),
        ...pill(c, "cta", s.x + 28 * c.u, s.y + 28 * c.u, c.c.accent, 30 * c.u),
        text(c, "Nombre", "title", { x: s.x, y: s.y + imgH + 36 * c.u, width: s.width, height: s.height * 0.2 }, { max: 84 * c.u, color: c.c.dark, bold: true }),
        text(c, "Precio", "subtitle", { x: s.x, y: s.y + imgH + s.height * 0.22 + 36 * c.u, width: s.width, height: s.height * 0.12 }, { max: 64 * c.u, color: c.c.primary, bold: true, font: c.fonts.body })];
    } },
  { id: "portada", name: "Portada / miniatura", category: "portada", texts: [T("title", "Titular", "CÓMO HACERLO MEJOR"), T("subtitle", "Etiqueta", "Guía completa")],
    build(c) {
      if (c.wide) return banner(c, c.c.dark, textOn(c.c.dark));
      const s = c.safe, fg = textOn(c.c.primary);
      return [rect("Fondo", 0, 0, c.w, c.h, c.c.dark), rect("Panel", 0, 0, c.w * 0.62, c.h, c.c.primary), rect("Diagonal", c.w * 0.62 - 1, 0, c.w * 0.04, c.h, c.c.accent),
        circle("Decoración", c.w * 0.7, c.h * 0.2, c.h * 0.6, c.c.secondary), circle("Decoración 2", c.w * 0.8, c.h * 0.32, c.h * 0.36, c.c.accent, 0.9),
        text(c, "Titular", "title", { x: s.x, y: s.y + s.height * 0.12, width: c.w * 0.62 - s.x - 30 * c.u, height: s.height * 0.62 }, { max: 190 * c.u, color: fg, bold: true, font: c.fonts.heading }),
        ...pill(c, "subtitle", s.x, s.y + s.height * 0.82, c.c.accent, 36 * c.u)];
    } },
  { id: "testimonio", name: "Testimonio", category: "contenido", texts: [T("title", "Opinión", "Superó todo lo que esperaba. Lo recomiendo muchísimo."), T("subtitle", "Cliente", "Ana López · Cliente")],
    build(c) {
      if (c.wide) return banner(c, c.c.light, c.c.dark);
      const s = c.safe, d = 150 * c.u;
      return [rect("Fondo", 0, 0, c.w, c.h, c.c.primary), rect("Tarjeta", s.x * 0.7, s.y + s.height * 0.1, c.w - s.x * 1.4, s.height * 0.8, c.c.light, 40 * c.u),
        newTextLayer({ name: "Estrellas", x: s.x + 20 * c.u, y: s.y + s.height * 0.16, text: "★★★★★", fontSize: 80 * c.u, color: c.c.accent, fontFamily: "Arial, sans-serif" }),
        top(c, "Opinión", "title", { x: s.x + 20 * c.u, y: s.y + s.height * 0.3, width: s.width - 40 * c.u, height: s.height * 0.4 }, { max: 76 * c.u, color: c.c.dark, bold: true }),
        circle("Foto", s.x + 20 * c.u, s.y + s.height * 0.74, d * 0.6, c.c.secondary),
        text(c, "Cliente", "subtitle", { x: s.x + 20 * c.u + d * 0.6 + 24 * c.u, y: s.y + s.height * 0.74, width: s.width - d, height: d * 0.6 }, { max: 44 * c.u, color: c.c.dark, font: c.fonts.body })];
    } },
  // Plantillas de carrusel (no salen en la galería general)
  { id: "car-portada", name: "Carrusel · portada", category: "carrusel", texts: [T("title", "Título", "Guía en 5 pasos"), T("subtitle", "Subtítulo", "Desliza para verla"), T("counter", "Indicador", "1/5")],
    build(c) {
      const s = c.safe, fg = textOn(c.c.primary);
      return [rect("Fondo", 0, 0, c.w, c.h, c.c.primary), circle("Decoración", c.w * 0.5, c.h * 0.58, c.w * 0.8, c.c.secondary, 0.4),
        text(c, "Título", "title", { x: s.x, y: s.y + s.height * 0.15, width: s.width, height: s.height * 0.5 }, { max: 170 * c.u, color: fg, bold: true }),
        text(c, "Subtítulo", "subtitle", { x: s.x, y: s.y + s.height * 0.7, width: s.width * 0.7, height: s.height * 0.1 }, { max: 50 * c.u, color: fg, font: c.fonts.body }),
        newTextLayer({ name: "Flecha", x: c.w - s.x - 110 * c.u, y: s.y + s.height * 0.72, text: "→", fontSize: 120 * c.u, bold: true, color: c.c.accent, fontFamily: "Arial, sans-serif" }),
        newTextLayer({ name: "Indicador", x: s.x, y: s.y + s.height - 44 * c.u, text: c.t("counter"), fontSize: 36 * c.u, color: fg, fontFamily: c.fonts.body })];
    } },
  { id: "car-contenido", name: "Carrusel · contenido", category: "carrusel", texts: [T("title", "Título", "Paso 2"), T("subtitle", "Texto", "Explica una sola idea por diapositiva, con frases cortas."), T("counter", "Indicador", "2/5")],
    build(c) {
      const s = c.safe;
      return [rect("Fondo", 0, 0, c.w, c.h, c.c.light), rect("Lateral", 0, 0, 24 * c.u, c.h, c.c.primary),
        text(c, "Título", "title", { x: s.x, y: s.y + s.height * 0.08, width: s.width, height: s.height * 0.22 }, { max: 130 * c.u, color: c.c.primary, bold: true }),
        top(c, "Texto", "subtitle", { x: s.x, y: s.y + s.height * 0.36, width: s.width, height: s.height * 0.5 }, { max: 66 * c.u, color: c.c.dark, font: c.fonts.body }),
        newTextLayer({ name: "Indicador", x: s.x, y: s.y + s.height - 44 * c.u, text: c.t("counter"), fontSize: 36 * c.u, color: c.c.dark, fontFamily: c.fonts.body }),
        newTextLayer({ name: "Flecha", x: c.w - s.x - 100 * c.u, y: s.y + s.height - 80 * c.u, text: "→", fontSize: 90 * c.u, bold: true, color: c.c.accent, fontFamily: "Arial, sans-serif" })];
    } },
  { id: "car-cierre", name: "Carrusel · cierre", category: "carrusel", texts: [T("title", "Título", "¿Te sirvió?"), T("subtitle", "Texto", "Guárdalo y compártelo con quien lo necesite."), T("cta", "Botón", "Sígueme"), T("counter", "Indicador", "5/5")],
    build(c) {
      const s = c.safe, fg = textOn(c.c.dark);
      return [rect("Fondo", 0, 0, c.w, c.h, c.c.dark), circle("Resplandor", -c.w * 0.2, c.h * 0.5, c.w * 0.9, c.c.primary, 0.5),
        text(c, "Título", "title", { x: s.x, y: s.y + s.height * 0.18, width: s.width, height: s.height * 0.3 }, { max: 160 * c.u, color: fg, bold: true }),
        top(c, "Texto", "subtitle", { x: s.x, y: s.y + s.height * 0.52, width: s.width * 0.85, height: s.height * 0.2 }, { max: 58 * c.u, color: fg, font: c.fonts.body }),
        ...pill(c, "cta", s.x, s.y + s.height * 0.78, c.c.accent, 40 * c.u),
        newTextLayer({ name: "Indicador", x: c.w - s.x - 120 * c.u, y: s.y + s.height - 44 * c.u, text: c.t("counter"), fontSize: 36 * c.u, color: fg, fontFamily: c.fonts.body })];
    } },
];
export const templateById = (id: string) => TEMPLATES.find((t) => t.id === id);
export const GALLERY_TEMPLATES = TEMPLATES.filter((t) => t.category !== "carrusel");
export const TEMPLATE_CATEGORIES: { id: TemplateCategory; label: string }[] = [
  { id: "promo", label: "Promoción" }, { id: "contenido", label: "Contenido" }, { id: "evento", label: "Eventos" }, { id: "producto", label: "Producto" }, { id: "portada", label: "Portadas" },
];

export interface BuildOptions { kit?: BrandKit; texts?: Record<string, string>; safe?: Box }
/** Capas de una plantilla en una mesa de `w`×`h`, desplazadas a (ox, oy). */
export function buildTemplate(templateId: string, w: number, h: number, o: BuildOptions & { ox?: number; oy?: number } = {}): Layer[] {
  const tpl = templateById(templateId);
  if (!tpl) throw new Error(`Plantilla desconocida: ${templateId}`);
  const kit = o.kit ?? brandOf({} as any);
  const defaults = Object.fromEntries(tpl.texts.map((t) => [t.key, t.default]));
  const texts = { ...defaults, ...(o.texts ?? {}) };
  const u = Math.min(w, h) / 1080;
  const m = Math.min(w, h) * 0.08;
  const safe = o.safe ?? { x: m, y: m, width: w - 2 * m, height: h - 2 * m };
  const ctx: TemplateCtx = { w, h, u, c: brandRoles(kit), fonts: kit.fonts, safe, t: (k) => texts[k] ?? "", wide: w / h > 2.2 };
  const layers = tpl.build(ctx);
  const ox = o.ox ?? 0, oy = o.oy ?? 0;
  return layers.map((l) => ({ ...l, x: l.x + ox, y: l.y + oy }));
}

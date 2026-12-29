import { patchStyled } from "../textruns";
import { uid } from "../ids";
import { newRasterLayer, newShapeLayer, newTextLayer } from "../document";
import type { Artboard, Layer, StudioDocument } from "../types";
import type { Box } from "../path";
import { brandOf, brandRoles } from "./brand";
import { SOCIAL_FORMATS, safeRect } from "./formats";
import { approxBox } from "./text";
import { contentOf, layersInArtboard, type Carousel } from "./social";

/**
 * Carrusel como tira continua (ADR 0060): las láminas son mesas pegadas una a otra, en orden.
 * Sobre esa tira viven tres cosas que las láminas comparten:
 * - elementos que cruzan (`span`): anclados a la tira, se ven en cada lámina que tocan;
 * - una maestra (`masterId`): mesa aparte que se dibuja en todas las láminas, salvo las de `noMaster`;
 * - el texto de la publicación (`caption`, `hashtags`, `alt` por lámina).
 */

export const MAX_SLIDES = 20;
/** Referencias habituales de las redes; solo se usan para avisar, nunca para recortar. */
export const CAPTION_HINT = 2200;
export const HASHTAG_HINT = 30;

const touch = (d: StudioDocument): StudioDocument => ({ ...d, updatedAt: Date.now() });
const carouselById = (doc: StudioDocument, id: string) => contentOf(doc).carousels.find((c) => c.id === id);
export const carouselOfSlide = (doc: Pick<StudioDocument, "content">, artboardId: string): Carousel | undefined =>
  contentOf(doc).carousels.find((c) => c.slideIds.includes(artboardId));
export const carouselOfMaster = (doc: Pick<StudioDocument, "content">, artboardId: string): Carousel | undefined =>
  contentOf(doc).carousels.find((c) => c.masterId === artboardId);
export const carouselSlides = (doc: StudioDocument, car: Carousel): Artboard[] =>
  car.slideIds.map((id) => doc.artboards.find((a) => a.id === id)).filter((a): a is Artboard => !!a);
export const spanIds = (doc: Pick<StudioDocument, "content">) => new Set(contentOf(doc).carousels.flatMap((c) => c.span ?? []));

export function updateCarousel(doc: StudioDocument, id: string, patch: (c: Carousel) => Carousel): StudioDocument {
  const content = contentOf(doc);
  return touch({ ...doc, content: { ...content, carousels: content.carousels.map((c) => (c.id === id ? patch(c) : c)) } });
}

const overlaps = (a: Box, b: Box) => a.x < b.x + b.width - 0.5 && a.x + a.width > b.x + 0.5 && a.y < b.y + b.height - 0.5 && a.y + a.height > b.y + 0.5;
const centerX = (l: Layer) => { const b = approxBox(l); return b.x + b.width / 2; };

/** Elementos que cruzan de este carrusel, en orden de dibujo. */
export const spanLayers = (doc: StudioDocument, car: Carousel): Layer[] => {
  const ids = new Set(car.span ?? []);
  return doc.layers.filter((l) => ids.has(l.id));
};

/** Esquina donde empieza la tira. */
export function stripOrigin(doc: StudioDocument, car: Carousel): { x: number; y: number } | undefined {
  const slides = carouselSlides(doc, car);
  return slides.length ? { x: Math.min(...slides.map((s) => s.x)), y: slides[0].y } : undefined;
}

/**
 * Pega las láminas una a otra en el orden del carrusel. Las capas de cada lámina viajan con ella;
 * las que cruzan se quedan en su sitio de la tira. Si la tira chocara con otras mesas, baja a una fila libre.
 */
export function layoutStrip(doc: StudioDocument, carouselId: string, origin?: { x: number; y: number }): StudioDocument {
  const car = carouselById(doc, carouselId); if (!car) return doc;
  const slides = carouselSlides(doc, car); if (!slides.length) return doc;
  const own = new Map<string, number>(); // capa -> índice de lámina (una sola vez, aunque toque el borde)
  slides.forEach((s, i) => { for (const l of layersInArtboard(doc, s)) if (!own.has(l.id)) own.set(l.id, i); });
  // `origin` es dónde empezaba la tira antes del cambio (al quitar la primera lámina, las demás vuelven ahí)
  const x0 = origin?.x ?? Math.min(...slides.map((s) => s.x)), y0 = origin?.y ?? slides[0].y;
  const width = slides.reduce((n, s) => n + s.width, 0), height = Math.max(...slides.map((s) => s.height));
  const mine = new Set(car.slideIds);
  const others = doc.artboards.filter((a) => !mine.has(a.id));
  let ox = x0, oy = y0;
  if (others.some((a) => overlaps(a, { x: x0, y: y0, width, height }))) { ox = 0; oy = Math.max(...others.map((a) => a.y + a.height)) + 120; }
  let x = ox;
  const moved = slides.map((s) => { const to = { ...s, x, y: oy }; x += s.width; return { from: s, to }; });
  const byId = new Map(moved.map((m) => [m.to.id, m.to]));
  const span = new Set(car.span ?? []);
  const layers = doc.layers.map((l) => {
    const i = own.get(l.id);
    if (i !== undefined) { const m = moved[i]; return { ...l, x: l.x + m.to.x - m.from.x, y: l.y + m.to.y - m.from.y } as Layer; }
    return span.has(l.id) ? ({ ...l, x: l.x + ox - x0, y: l.y + oy - y0 } as Layer) : l;
  });
  return touch({ ...doc, artboards: doc.artboards.map((a) => byId.get(a.id) ?? a), layers: backgroundsUnderSpan(layers, span, moved.map((m) => m.to)) });
}

const covers = (l: Layer, ab: Box) => { const b = approxBox(l); return b.width >= ab.width * 0.98 && b.height >= ab.height * 0.98; };

/** En el lienzo común (Vector, Foto) los fondos de las láminas quedan bajo lo que cruza, aunque la lámina se haya creado después. */
function backgroundsUnderSpan(layers: Layer[], span: Set<string>, slides: Artboard[]): Layer[] {
  const first = layers.findIndex((l) => span.has(l.id));
  if (first < 0) return layers;
  const isBg = (l: Layer) => !span.has(l.id) && slides.some((s) => covers(l, s) && Math.abs(approxBox(l).x - s.x) < s.width / 2 && Math.abs(approxBox(l).y - s.y) < s.height / 2);
  const late = layers.slice(first).filter(isBg);
  if (!late.length) return layers;
  const moved = new Set(late.map((l) => l.id));
  const rest = layers.filter((l) => !moved.has(l.id));
  const at = rest.findIndex((l) => span.has(l.id));
  return [...rest.slice(0, at), ...late, ...rest.slice(at)];
}

/** Al insertar o quitar una lámina, corre los elementos que cruzan que estén después de `afterX`. */
export function shiftSpan(doc: StudioDocument, carouselId: string, afterX: number, dx: number): StudioDocument {
  const car = carouselById(doc, carouselId); if (!car?.span?.length) return doc;
  const ids = new Set(car.span);
  return { ...doc, layers: doc.layers.map((l) => (ids.has(l.id) && centerX(l) > afterX + 0.5 ? ({ ...l, x: l.x + dx } as Layer) : l)) };
}

const fillTokens = (s: string, n: number, total: number) => s.replace(/\{pagina\}/gi, String(n)).replace(/\{paginas\}/gi, String(total));

/**
 * Capas que se ven en una mesa. Para una lámina: su fondo, encima la maestra y encima su contenido junto con
 * los elementos que cruzan (en el orden del documento). Las coordenadas siguen siendo las del lienzo común.
 */
export function visibleLayers(doc: StudioDocument, ab: Artboard): Layer[] {
  const car = carouselOfSlide(doc, ab.id);
  if (!car) return layersInArtboard(doc, ab);
  const own = layersInArtboard(doc, ab);
  const ownIds = new Set(own.map((l) => l.id));
  const span = new Set(car.span ?? []);
  let lead = 0;
  while (lead < own.length && covers(own[lead], ab)) lead++;
  const bg = own.slice(0, lead);
  const bgIds = new Set(bg.map((l) => l.id));
  const rest = doc.layers.filter((l) => (ownIds.has(l.id) && !bgIds.has(l.id)) || (span.has(l.id) && overlaps(approxBox(l), ab)));
  const master = car.masterId && !car.noMaster?.includes(ab.id) ? doc.artboards.find((a) => a.id === car.masterId) : undefined;
  if (!master) return [...bg, ...rest];
  const n = car.slideIds.indexOf(ab.id) + 1;
  const shared = layersInArtboard(doc, master).map((l) => {
    const moved = { ...l, x: l.x + ab.x - master.x, y: l.y + ab.y - master.y } as Layer;
    return moved.kind === "text" ? patchStyled(moved, { text: fillTokens(moved.text, n, car.slideIds.length) }) : moved;
  });
  return [...bg, ...shared, ...rest];
}

// ---------- Maestra ----------

export function addCarouselMaster(doc: StudioDocument, carouselId: string): { doc: StudioDocument; master: Artboard | null } {
  const car = carouselById(doc, carouselId); const first = car && carouselSlides(doc, car)[0];
  if (!car || !first || doc.artboards.some((a) => a.id === car.masterId)) return { doc, master: null };
  const master: Artboard = { id: uid("ab"), name: `${car.name} · Maestra`, x: first.x, y: Math.max(...doc.artboards.map((a) => a.y + a.height)) + 120, width: first.width, height: first.height };
  const kit = brandOf(doc), c = brandRoles(kit);
  const f = SOCIAL_FORMATS.find((x) => x.width === master.width && x.height === master.height);
  const s = f ? safeRect(f) : { x: master.width * 0.06, y: master.height * 0.06, width: master.width * 0.88, height: master.height * 0.88 };
  const u = Math.min(master.width, master.height) / 1080;
  const handle = "@" + (kit.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "") || "tumarca");
  const layers: Layer[] = [
    newShapeLayer({ name: "Filete de marca", shape: "rect", x: master.x + s.x, y: master.y + s.y, width: 96 * u, height: 10 * u, radius: 5 * u, fill: c.accent }),
    newTextLayer({ name: "Cuenta", x: master.x + s.x, y: master.y + s.y + 28 * u, text: handle, fontSize: 30 * u, bold: true, color: c.accent, fontFamily: kit.fonts.body }),
  ];
  const next = updateCarousel({ ...doc, artboards: [...doc.artboards, master], layers: [...doc.layers, ...layers] }, carouselId, (x) => ({ ...x, masterId: master.id }));
  return { doc: next, master };
}
export function removeCarouselMaster(doc: StudioDocument, carouselId: string): StudioDocument {
  const car = carouselById(doc, carouselId); const m = car && doc.artboards.find((a) => a.id === car.masterId); if (!car || !m) return doc;
  const drop = new Set(layersInArtboard(doc, m).map((l) => l.id));
  const next = { ...doc, artboards: doc.artboards.filter((a) => a.id !== m.id), layers: doc.layers.filter((l) => !drop.has(l.id)) };
  return updateCarousel(next, carouselId, ({ masterId: _m, noMaster: _n, ...x }) => x);
}
export const setSlideMaster = (doc: StudioDocument, carouselId: string, slideId: string, on: boolean) =>
  updateCarousel(doc, carouselId, (c) => ({ ...c, noMaster: on ? (c.noMaster ?? []).filter((x) => x !== slideId) : [...new Set([...(c.noMaster ?? []), slideId])] }));

// ---------- Elementos que cruzan ----------

export type SpanKind = "banda" | "circulo" | "texto" | "logo";
/** Crea un elemento a caballo entre la lámina dada y la siguiente (o la anterior, si es la última). */
export function addSpanElement(doc: StudioDocument, carouselId: string, slideId: string, kind: SpanKind): { doc: StudioDocument; layer: Layer | null } {
  const car = carouselById(doc, carouselId); if (!car || car.slideIds.length < 2) return { doc, layer: null };
  const slides = carouselSlides(doc, car); const i = slides.findIndex((s) => s.id === slideId); if (i < 0) return { doc, layer: null };
  const left = slides[Math.min(i, slides.length - 2)];
  const seam = left.x + left.width, W = left.width, H = left.height, u = Math.min(W, H) / 1080;
  const c = brandRoles(brandOf(doc));
  let layer: Layer;
  if (kind === "banda") layer = newShapeLayer({ name: "Banda que cruza", shape: "rect", x: seam - W * 0.4, y: left.y + H * 0.82, width: W * 0.8, height: 24 * u, radius: 12 * u, fill: c.accent });
  else if (kind === "circulo") layer = newShapeLayer({ name: "Círculo que cruza", shape: "ellipse", x: seam - W * 0.2, y: left.y + H * 0.08, width: W * 0.4, height: W * 0.4, fill: c.secondary, opacity: 0.85 });
  else if (kind === "texto") {
    const size = 72 * u, text = "Desliza →";
    layer = newTextLayer({ name: "Texto que cruza", x: seam - text.length * size * 0.27, y: left.y + H * 0.5, text, fontSize: size, bold: true, color: c.accent, fontFamily: brandOf(doc).fonts.heading });
  } else {
    const logo = brandOf(doc).logos[0]; const a = logo && doc.assets[logo.assetId];
    if (!a) return { doc, layer: null };
    const w = W * 0.36, h = (w * a.height) / a.width;
    layer = { ...newRasterLayer(doc, "Logotipo que cruza", logo.assetId, { width: w, height: h }), x: seam - w / 2, y: left.y + H * 0.4 };
  }
  return { doc: updateCarousel({ ...doc, layers: [...doc.layers, layer] }, carouselId, (x) => ({ ...x, span: [...(x.span ?? []), layer.id] })), layer };
}
/** Marca o desmarca una capa existente como «cruza láminas». */
export const setLayerSpan = (doc: StudioDocument, carouselId: string, layerId: string, on: boolean) =>
  updateCarousel(doc, carouselId, (c) => ({ ...c, span: on ? [...new Set([...(c.span ?? []), layerId])] : (c.span ?? []).filter((x) => x !== layerId) }));
export const removeSpanElement = (doc: StudioDocument, carouselId: string, layerId: string): StudioDocument =>
  setLayerSpan({ ...doc, layers: doc.layers.filter((l) => l.id !== layerId) }, carouselId, layerId, false);

// ---------- Publicación y exportación ----------

export const setCarouselText = (doc: StudioDocument, carouselId: string, patch: { caption?: string; hashtags?: string }) =>
  updateCarousel(doc, carouselId, (c) => ({ ...c, ...patch }));
export const setSlideAlt = (doc: StudioDocument, carouselId: string, slideId: string, alt: string) =>
  updateCarousel(doc, carouselId, (c) => { const next = { ...c.alt }; if (alt) next[slideId] = alt; else delete next[slideId]; return { ...c, alt: next }; });

/** «moda, #Verano  ofertas» → ["#moda", "#Verano", "#ofertas"] (sin repetidos). */
export function parseHashtags(s: string): string[] {
  const seen = new Set<string>();
  return s.split(/[\s,#]+/).map((w) => w.replace(/[^\p{L}\p{N}_]/gu, "")).filter((w) => w && !seen.has(w.toLowerCase()) && !!seen.add(w.toLowerCase())).map((w) => "#" + w);
}

/** Texto que acompaña a la publicación, listo para pegar, con el texto alternativo de cada lámina al final. */
export function captionText(car: Carousel): string {
  const parts = [car.caption?.trim() ?? "", parseHashtags(car.hashtags ?? "").join(" ")].filter(Boolean);
  const alts = car.slideIds.map((id, i) => (car.alt?.[id]?.trim() ? `${i + 1}. ${car.alt[id].trim()}` : "")).filter(Boolean);
  if (alts.length) parts.push(["Texto alternativo por lámina:", ...alts].join("\n"));
  return parts.join("\n\n") + (parts.length ? "\n" : "");
}


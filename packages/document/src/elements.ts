/**
 * Elementos listos para usar (ADR 0125): formas y textos de diseño propio, sin archivos ni licencias de terceros.
 * Son capas normales agrupadas, que toman los colores y las tipografías de la marca al insertarse.
 */
import { brandOf, brandRoles, textOn, type BrandKit, type BrandRoles } from "./content/brand";
import { estimateTextWidth } from "./content/text";
import { newShapeLayer, newTextLayer } from "./document";
import { uid } from "./ids";
import type { Anchor, Layer, StudioDocument, Subpath } from "./types";
import { buildShape, newPathLayer } from "./vector";

const starPath = (w: number, h: number, points: number, innerRatio: number) => buildShape("star", w, h, { points, innerRatio });
const polygonPath = (w: number, h: number, sides: number) => buildShape("polygon", w, h, { sides });

export type ElementCategory = "insignias" | "flechas" | "rotulos" | "globos" | "marcos" | "adornos" | "maquetas";
export const ELEMENT_CATEGORIES: { id: ElementCategory; label: string }[] = [
  { id: "insignias", label: "Insignias" }, { id: "rotulos", label: "Etiquetas y botones" }, { id: "flechas", label: "Flechas y líneas" },
  { id: "globos", label: "Globos de diálogo" }, { id: "marcos", label: "Marcos" }, { id: "adornos", label: "Adornos" }, { id: "maquetas", label: "Maquetas" },
];

interface Pen {
  c: BrandRoles; fonts: BrandKit["fonts"];
  rect(x: number, y: number, w: number, h: number, fill: string | null, o?: { radius?: number; stroke?: string; sw?: number; opacity?: number; rotation?: number; name?: string }): void;
  oval(x: number, y: number, w: number, h: number, fill: string | null, o?: { stroke?: string; sw?: number; opacity?: number; name?: string }): void;
  path(subpaths: Subpath[], fill: string | null, o?: { x?: number; y?: number; stroke?: string; sw?: number; opacity?: number; name?: string; dash?: number[]; evenodd?: boolean }): void;
  text(value: string, cx: number, cy: number, size: number, color: string, o?: { body?: boolean; bold?: boolean; spacing?: number }): void;
}

export interface ElementDef { id: string; name: string; category: ElementCategory; /** caja de diseño */ w: number; h: number; draw(p: Pen): void }

// ---------- Trazados ----------
const node = (x: number, y: number, inX = 0, inY = 0, outX = 0, outY = 0): Anchor => ({ x, y, inX, inY, outX, outY });
const poly = (pts: [number, number][], closed = true): Subpath => ({ closed, nodes: pts.map(([x, y]) => node(x, y)) });
/** Curva por los puntos: cada uno con su manija de salida (la de entrada es la opuesta). */
const smooth = (pts: [number, number, number, number][], closed = false): Subpath => ({ closed, nodes: pts.map(([x, y, hx, hy]) => node(x, y, -hx, -hy, hx, hy)) });
const circleSub = (cx: number, cy: number, r: number): Subpath => {
  const k = r * 0.5522847;
  return { closed: true, nodes: [node(cx, cy - r, -k, 0, k, 0), node(cx + r, cy, 0, -k, 0, k), node(cx, cy + r, k, 0, -k, 0), node(cx - r, cy, 0, k, 0, -k)] };
};
const shift = (s: Subpath[], dx: number, dy: number): Subpath[] => s.map((p) => ({ closed: p.closed, nodes: p.nodes.map((n) => ({ ...n, x: n.x + dx, y: n.y + dy })) }));
/** Borde con muchas puntas suaves, para sellos. */
const burst = (cx: number, cy: number, r1: number, r2: number, n: number): Subpath =>
  poly(Array.from({ length: n * 2 }, (_, i) => { const a = (i * Math.PI) / n - Math.PI / 2, r = i % 2 ? r2 : r1; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as [number, number]; }));
/** Trazos sueltos alrededor de un centro (destellos). */
const rays = (cx: number, cy: number, r1: number, r2: number, n: number, from = -90, span = 360): Subpath[] =>
  Array.from({ length: n }, (_, i) => { const a = ((from + (span * i) / (span === 360 ? n : n - 1)) * Math.PI) / 180; return poly([[cx + Math.cos(a) * r1, cy + Math.sin(a) * r1], [cx + Math.cos(a) * r2, cy + Math.sin(a) * r2]], false); });
const sparkle = (cx: number, cy: number, r: number): Subpath => ({ closed: true, nodes: [
  node(cx, cy - r, 0, 0, 0, r * 0.55), node(cx + r, cy, -r * 0.55, 0, -r * 0.55, 0), node(cx, cy + r, 0, -r * 0.55, 0, -r * 0.55), node(cx - r, cy, r * 0.55, 0, r * 0.55, 0),
] });

const E = (id: string, name: string, category: ElementCategory, w: number, h: number, draw: ElementDef["draw"]): ElementDef => ({ id, name, category, w, h, draw });

export const ELEMENTS: ElementDef[] = [
  // Insignias
  E("sello-nuevo", "Sello «Nuevo»", "insignias", 400, 400, (p) => { p.path([burst(200, 200, 198, 172, 24)], p.c.accent, { name: "Sello" }); p.oval(52, 52, 296, 296, null, { stroke: textOn(p.c.accent), sw: 5 }); p.text("NUEVO", 200, 200, 74, textOn(p.c.accent)); }),
  E("sello-descuento", "Sello de descuento", "insignias", 400, 400, (p) => { p.oval(0, 0, 400, 400, p.c.primary); p.oval(22, 22, 356, 356, null, { stroke: textOn(p.c.primary), sw: 6 }); p.text("-30%", 200, 186, 122, textOn(p.c.primary)); p.text("SOLO HOY", 200, 288, 36, textOn(p.c.primary), { body: true, spacing: 4 }); }),
  E("medalla", "Medalla", "insignias", 320, 440, (p) => { p.path([poly([[80, 230], [20, 420], [88, 398], [122, 440], [170, 260]])], p.c.secondary, { name: "Cinta izquierda" }); p.path([poly([[240, 230], [300, 420], [232, 398], [198, 440], [150, 260]])], p.c.secondary, { name: "Cinta derecha" }); p.oval(10, 0, 300, 300, p.c.primary); p.oval(40, 30, 240, 240, p.c.light); p.path(starPath(150, 144, 5, 0.45), p.c.accent, { x: 85, y: 78, name: "Estrella" }); }),
  E("sello-garantia", "Sello de calidad", "insignias", 400, 400, (p) => { p.path([burst(200, 200, 196, 182, 36)], p.c.dark); p.oval(48, 48, 304, 304, null, { stroke: p.c.accent, sw: 6 }); p.path([poly([[128, 184], [178, 232], [278, 128]], false)], null, { stroke: p.c.accent, sw: 26, name: "Palomita" }); p.text("GARANTIZADO", 200, 288, 28, textOn(p.c.dark), { body: true, spacing: 2 }); }),
  E("numero", "Número en círculo", "insignias", 200, 200, (p) => { p.oval(0, 0, 200, 200, p.c.primary); p.text("1", 100, 100, 112, textOn(p.c.primary)); }),
  E("cinta", "Cinta con texto", "insignias", 560, 150, (p) => { p.path([poly([[0, 30], [90, 30], [90, 150], [0, 150], [34, 90]])], p.c.secondary, { name: "Cola izquierda" }); p.path([poly([[560, 30], [470, 30], [470, 150], [560, 150], [526, 90]])], p.c.secondary, { name: "Cola derecha" }); p.rect(60, 0, 440, 120, p.c.primary); p.text("DESTACADO", 280, 60, 54, textOn(p.c.primary), { spacing: 3 }); }),
  // Etiquetas y botones
  E("boton", "Botón redondeado", "rotulos", 440, 120, (p) => { p.rect(0, 0, 440, 120, p.c.primary, { radius: 60 }); p.text("Comprar ahora", 220, 60, 46, textOn(p.c.primary), { body: true }); }),
  E("boton-contorno", "Botón de contorno", "rotulos", 440, 120, (p) => { p.rect(4, 4, 432, 112, null, { radius: 56, stroke: p.c.primary, sw: 8 }); p.text("Saber más", 220, 60, 46, p.c.primary, { body: true }); }),
  E("boton-flecha", "Botón con flecha", "rotulos", 500, 120, (p) => { p.rect(0, 0, 500, 120, p.c.dark, { radius: 24 }); p.text("Ver más", 200, 60, 46, textOn(p.c.dark), { body: true }); p.oval(394, 16, 88, 88, p.c.accent); p.path([poly([[418, 60], [456, 60]], false), poly([[440, 42], [458, 60], [440, 78]], false)], null, { stroke: textOn(p.c.accent), sw: 9, name: "Flecha" }); }),
  E("etiqueta-precio", "Etiqueta de precio", "rotulos", 420, 200, (p) => { p.path([poly([[0, 100], [90, 0], [420, 0], [420, 200], [90, 200]]), circleSub(76, 100, 20)], p.c.accent, { evenodd: true, name: "Etiqueta" }); p.text("$ 49", 252, 100, 96, textOn(p.c.accent)); }),
  E("hashtag", "Etiqueta de tema", "rotulos", 440, 110, (p) => { p.rect(0, 0, 440, 110, p.c.light, { radius: 16, stroke: p.c.primary, sw: 4 }); p.text("#tutema", 220, 55, 52, p.c.primary, { body: true }); }),
  E("rotulo-nombre", "Rótulo con nombre", "rotulos", 620, 180, (p) => { p.rect(0, 0, 14, 180, p.c.accent); p.rect(14, 0, 606, 180, p.c.dark); p.text("Nombre Apellido", 320, 66, 54, textOn(p.c.dark)); p.text("Cargo o descripción", 320, 132, 32, textOn(p.c.dark), { body: true, bold: false }); }),
  // Flechas y líneas
  E("flecha-curva", "Flecha curva a mano", "flechas", 400, 260, (p) => { p.path([smooth([[14, 210, 40, -130], [190, 56, 70, -6], [366, 132, 36, 58]])], null, { stroke: p.c.primary, sw: 16, name: "Trazo" }); p.path([poly([[316, 118], [372, 146], [392, 84]], false)], null, { stroke: p.c.primary, sw: 16, name: "Punta" }); }),
  E("flecha-gruesa", "Flecha gruesa", "flechas", 420, 240, (p) => { p.path([poly([[0, 76], [250, 76], [250, 0], [420, 120], [250, 240], [250, 164], [0, 164]])], p.c.primary); }),
  E("flecha-fina", "Flecha fina", "flechas", 500, 100, (p) => { p.path([poly([[8, 50], [480, 50]], false), poly([[432, 10], [484, 50], [432, 90]], false)], null, { stroke: p.c.dark, sw: 10, name: "Flecha" }); }),
  E("linea-ondulada", "Línea ondulada", "flechas", 520, 80, (p) => { p.path([smooth(Array.from({ length: 9 }, (_, i) => [8 + i * 63, i % 2 ? 66 : 14, 34, 0] as [number, number, number, number]))], null, { stroke: p.c.accent, sw: 12, name: "Onda" }); }),
  E("linea-puntos", "Línea de puntos", "flechas", 520, 30, (p) => { p.path([poly([[10, 15], [510, 15]], false)], null, { stroke: p.c.secondary, sw: 14, dash: [1, 34], name: "Puntos" }); }),
  E("subrayado", "Subrayado a mano", "flechas", 500, 70, (p) => { p.path([smooth([[10, 48, 120, -34], [360, 24, 90, 0], [490, 38, 40, 12]]), smooth([[60, 62, 100, -20], [420, 52, 60, 0]])], null, { stroke: p.c.accent, sw: 11, name: "Subrayado" }); }),
  E("rodeo", "Círculo a mano", "flechas", 460, 260, (p) => { p.path([smooth([[330, 34, -110, -34], [34, 116, -6, 80], [224, 240, 140, 4], [436, 132, 0, -76], [268, 20, -90, -10]])], null, { stroke: p.c.accent, sw: 12, name: "Círculo" }); }),
  // Globos
  E("globo-redondo", "Globo redondeado", "globos", 480, 340, (p) => { p.path([poly([[90, 232], [70, 336], [190, 248]])], p.c.primary, { name: "Pico" }); p.rect(0, 0, 480, 260, p.c.primary, { radius: 56 }); p.text("¡Hola!", 240, 130, 84, textOn(p.c.primary)); }),
  E("globo-ovalado", "Globo ovalado", "globos", 480, 340, (p) => { p.path([poly([[300, 244], [404, 336], [372, 214]])], p.c.light, { name: "Pico" }); p.oval(0, 0, 480, 280, p.c.light); p.text("¿Sabías que…?", 240, 140, 54, p.c.dark); }),
  E("globo-pensamiento", "Globo de idea", "globos", 480, 360, (p) => { p.rect(20, 0, 440, 240, p.c.secondary, { radius: 120 }); p.oval(110, 252, 66, 66, p.c.secondary); p.oval(66, 318, 38, 38, p.c.secondary); p.text("Una idea", 240, 120, 68, textOn(p.c.secondary)); }),
  // Marcos
  E("marco-simple", "Marco doble", "marcos", 500, 500, (p) => { p.rect(6, 6, 488, 488, null, { stroke: p.c.primary, sw: 12 }); p.rect(34, 34, 432, 432, null, { stroke: p.c.accent, sw: 3 }); }),
  E("marco-esquinas", "Esquinas", "marcos", 500, 500, (p) => { p.path([poly([[8, 130], [8, 8], [130, 8]], false), poly([[370, 8], [492, 8], [492, 130]], false), poly([[492, 370], [492, 492], [370, 492]], false), poly([[130, 492], [8, 492], [8, 370]], false)], null, { stroke: p.c.primary, sw: 16, name: "Esquinas" }); }),
  E("marco-polaroid", "Foto instantánea", "marcos", 420, 500, (p) => { p.rect(0, 0, 420, 500, "#ffffff", { radius: 10, stroke: p.c.dark, sw: 2, name: "Papel" }); p.rect(30, 30, 360, 360, p.c.secondary, { opacity: 0.25, name: "Hueco de imagen" }); p.text("Un buen recuerdo", 210, 446, 40, "#16141c", { body: true, bold: false }); }),
  E("marco-arco", "Arco", "marcos", 400, 520, (p) => { p.path([{ closed: true, nodes: [node(0, 520), node(0, 200, 0, 0, 0, -110.5), node(200, 0, -110.5, 0, 110.5, 0), node(400, 200, 0, -110.5), node(400, 520)] }], p.c.secondary, { name: "Arco" }); }),
  // Adornos
  E("destellos", "Destellos", "adornos", 300, 300, (p) => { p.path([sparkle(130, 170, 130)], p.c.accent, { name: "Destello grande" }); p.path([sparkle(250, 56, 52)], p.c.primary, { name: "Destello" }); p.path([sparkle(266, 236, 30)], p.c.secondary, { name: "Destello chico" }); }),
  E("rayos", "Rayos de atención", "adornos", 300, 200, (p) => { p.path(rays(150, 190, 70, 172, 5, -160, 140), null, { stroke: p.c.accent, sw: 16, name: "Rayos" }); }),
  E("rejilla-puntos", "Rejilla de puntos", "adornos", 320, 200, (p) => { p.path(Array.from({ length: 28 }, (_, i) => circleSub(16 + (i % 7) * 48, 16 + Math.floor(i / 7) * 56, 10)), p.c.primary, { name: "Puntos" }); }),
  E("mancha", "Mancha orgánica", "adornos", 440, 400, (p) => { p.path([smooth([[230, 6, 100, 0], [430, 170, -4, 100], [280, 392, -112, -6], [60, 300, -36, -70], [70, 82, 40, -60]], true)], p.c.secondary, { name: "Mancha" }); }),
  E("semicirculos", "Semicírculos", "adornos", 400, 200, (p) => { [p.c.primary, p.c.accent, p.c.secondary].forEach((color, i) => { const r = 200 - i * 62; p.path([{ closed: true, nodes: [node(200 - r, 200, 0, 0, 0, -r * 0.5522847), node(200, 200 - r, -r * 0.5522847, 0, r * 0.5522847, 0), node(200 + r, 200, 0, -r * 0.5522847)] }], color, { name: `Aro ${i + 1}` }); }); }),
  E("hexagono", "Hexágono", "adornos", 300, 300, (p) => { p.path(polygonPath(300, 300, 6), p.c.primary, { name: "Hexágono" }); p.path(shift(polygonPath(220, 220, 6), 40, 40), null, { stroke: p.c.accent, sw: 8, name: "Borde" }); }),
  E("estrellas", "Valoración de 5 estrellas", "adornos", 520, 100, (p) => { for (let i = 0; i < 5; i++) p.path(starPath(92, 92, 5, 0.45), p.c.accent, { x: i * 107, y: 4, name: `Estrella ${i + 1}` }); }),
  // Maquetas
  E("maqueta-telefono", "Teléfono", "maquetas", 300, 620, (p) => { p.rect(0, 0, 300, 620, p.c.dark, { radius: 52, name: "Cuerpo" }); p.rect(14, 14, 272, 592, p.c.light, { radius: 40, name: "Hueco de imagen" }); p.rect(105, 28, 90, 24, p.c.dark, { radius: 12, name: "Cámara" }); }),
  E("maqueta-portatil", "Computadora portátil", "maquetas", 640, 390, (p) => { p.rect(60, 0, 520, 340, p.c.dark, { radius: 22, name: "Pantalla" }); p.rect(76, 18, 488, 304, p.c.light, { radius: 6, name: "Hueco de imagen" }); p.path([poly([[0, 344], [640, 344], [606, 384], [34, 384]])], "#b9b7c0", { name: "Base" }); p.rect(270, 344, 100, 12, "#8e8c96", { radius: 6, name: "Muesca" }); }),
  E("maqueta-navegador", "Ventana de navegador", "maquetas", 640, 440, (p) => { p.rect(0, 0, 640, 440, "#ffffff", { radius: 20, stroke: p.c.dark, sw: 3, name: "Ventana" }); ["#ff5f57", "#febc2e", "#28c840"].forEach((c, i) => p.oval(22 + i * 34, 20, 20, 20, c)); p.rect(140, 14, 360, 32, "#eceaf0", { radius: 16, name: "Barra de dirección" }); p.rect(14, 62, 612, 364, p.c.secondary, { radius: 8, opacity: 0.2, name: "Hueco de imagen" }); }),
];

export const elementById = (id: string) => ELEMENTS.find((e) => e.id === id);

/** Capas del elemento, con su esquina en (x, y) y de `width` px de ancho. Comparten grupo. */
export function buildElement(id: string, o: { x?: number; y?: number; width?: number; kit?: BrandKit; idBase?: string } = {}): Layer[] {
  const def = elementById(id);
  if (!def) throw new Error(`Elemento desconocido: ${id}`);
  const kit = o.kit ?? brandOf({});
  const k = (o.width ?? def.w) / def.w, x0 = o.x ?? 0, y0 = o.y ?? 0, group = o.idBase ? `${o.idBase}-g` : uid("grp");
  const out: Layer[] = [];
  const add = (l: Layer) => { out.push({ ...l, ...(o.idBase ? { id: `${o.idBase}-${out.length + 1}` } : {}), groupId: group }); };
  const X = (v: number) => x0 + v * k, Y = (v: number) => y0 + v * k;
  const scaled = (s: Subpath[]): Subpath[] => s.map((p) => ({ closed: p.closed, nodes: p.nodes.map((n) => ({ x: n.x * k, y: n.y * k, inX: n.inX * k, inY: n.inY * k, outX: n.outX * k, outY: n.outY * k })) }));
  def.draw({
    c: brandRoles(kit), fonts: kit.fonts,
    rect: (x, y, w, h, fill, s = {}) => add(newShapeLayer({ shape: "rect", x: X(x), y: Y(y), width: w * k, height: h * k, fill, radius: (s.radius ?? 0) * k, stroke: s.stroke ?? null, strokeWidth: (s.sw ?? 0) * k, opacity: s.opacity ?? 1, ...(s.name ? { name: s.name } : {}) })),
    oval: (x, y, w, h, fill, s = {}) => add(newShapeLayer({ shape: "ellipse", x: X(x), y: Y(y), width: w * k, height: h * k, fill, stroke: s.stroke ?? null, strokeWidth: (s.sw ?? 0) * k, opacity: s.opacity ?? 1, ...(s.name ? { name: s.name } : {}) })),
    path: (subpaths, fill, s = {}) => add(newPathLayer({ subpaths: scaled(subpaths), x: X(s.x ?? 0), y: Y(s.y ?? 0), fill, stroke: s.stroke ?? null, strokeWidth: (s.sw ?? 0) * k, cap: "round", join: "round", dash: (s.dash ?? []).map((d) => d * k), fillRule: s.evenodd ? "evenodd" : "nonzero", opacity: s.opacity ?? 1, name: s.name ?? "Forma" })),
    text: (value, cx, cy, size, color, s = {}) => {
      const bold = s.bold ?? true, spacing = s.spacing ?? 0, font = s.body ? kit.fonts.body : kit.fonts.heading;
      // La caja va holgada (la medida es estimada) y centrada: el texto no se parte ni se corre.
      const width = (estimateTextWidth(value, size, bold) + spacing * value.length) * 1.4;
      add(newTextLayer({ x: X(cx - width / 2), y: Y(cy - size * 0.6), text: value, fontSize: size * k, fontFamily: font, bold, color, align: "center", boxWidth: width * k, name: value, ...(spacing ? { letterSpacing: spacing * k } : {}) }));
    },
  });
  return out;
}

/** Pone el elemento centrado en una mesa (o en el punto pedido), a un tamaño proporcionado a ella. */
export function insertElement(doc: StudioDocument, id: string, o: { artboardId?: string | null; x?: number; y?: number; width?: number; idBase?: string } = {}): { doc: StudioDocument; layerIds: string[] } {
  const def = elementById(id);
  if (!def) throw new Error(`Elemento desconocido: ${id}`);
  const ab = doc.artboards.find((a) => a.id === o.artboardId) ?? doc.artboards[0];
  const area = ab ?? { x: 0, y: 0, width: doc.width, height: doc.height };
  // Que ocupe cerca de un tercio de la mesa, sin pasarse ni de ancho ni de alto.
  const width = o.width ?? Math.round(Math.min(area.width * 0.4, (area.height * 0.4 * def.w) / def.h));
  const height = (width * def.h) / def.w;
  const layers = buildElement(id, { width, idBase: o.idBase, kit: brandOf(doc), x: Math.round(o.x ?? area.x + (area.width - width) / 2), y: Math.round(o.y ?? area.y + (area.height - height) / 2) });
  return { doc: { ...doc, layers: [...doc.layers, ...layers], updatedAt: Date.now() }, layerIds: layers.map((l) => l.id) };
}

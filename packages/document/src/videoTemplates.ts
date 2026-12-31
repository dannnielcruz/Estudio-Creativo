/**
 * Plantillas de video (ADR 0124): grupos de clips de título y placas, de diseño propio, con los colores y las
 * tipografías de la marca. Todo queda como clips normales que se editan, mueven y borran uno a uno.
 */
import { brandOf, brandRoles, textOn } from "./content/brand";
import { estimateTextWidth } from "./content/text";
import { uid } from "./ids";
import type { StudioDocument } from "./types";
import { addTrack, clipEnd, newTitleClip, updateVideo, type TitleStyle, type VClip, type VideoProject, type VTrack } from "./video";

export type VideoTemplateId = "intro" | "rotulo" | "seccion" | "lista" | "cita" | "oferta" | "evento" | "cierre";
export const VIDEO_TEMPLATES: { id: VideoTemplateId; name: string; hint: string; duration: number; /** tapa todo el cuadro */ full: boolean }[] = [
  { id: "intro", name: "Entrada de marca", hint: "Nombre y lema a pantalla completa", duration: 4, full: true },
  { id: "rotulo", name: "Rótulo con nombre", hint: "Nombre y cargo en la esquina inferior", duration: 5, full: false },
  { id: "seccion", name: "Capítulo", hint: "Número y título de una parte", duration: 3, full: true },
  { id: "lista", name: "Tres puntos", hint: "Una lista que aparece en orden", duration: 6, full: true },
  { id: "cita", name: "Cita", hint: "Una frase destacada y su autor", duration: 5, full: true },
  { id: "oferta", name: "Oferta", hint: "Cifra grande, detalle y botón", duration: 5, full: true },
  { id: "evento", name: "Evento", hint: "Fecha, nombre y lugar", duration: 5, full: true },
  { id: "cierre", name: "Cierre", hint: "Despedida y llamada a seguirte", duration: 5, full: true },
];

/** Clips de abajo hacia arriba, con `start` relativo al inicio de la plantilla. */
export function buildVideoTemplate(doc: StudioDocument, id: VideoTemplateId): VClip[] {
  const tpl = VIDEO_TEMPLATES.find((t) => t.id === id);
  if (!tpl) throw new Error(`Plantilla de video desconocida: ${id}`);
  const kit = brandOf(doc); const c = brandRoles(kit);
  const W = doc.width, H = doc.height, u = Math.min(W, H) / 1080, tall = H > W * 1.2;
  const M = 90 * u, dur = tpl.duration;
  const out: VClip[] = [];

  /** Placa con el borde superior izquierdo en (x, y) del cuadro. */
  const plate = (name: string, x: number, y: number, w: number, h: number, color: string, o: { radius?: number; delay?: number; enter?: VClip["enter"] } = {}) => {
    const delay = o.delay ?? 0;
    const clip = newTitleClip(delay, dur - delay, { text: "", background: color, plate: { width: Math.round(w), height: Math.round(h), ...(o.radius ? { radius: Math.round(o.radius) } : {}) } },
      { x: Math.round(x + w / 2 - W / 2), y: Math.round(y + h / 2 - H / 2), ...(o.enter ? { enter: o.enter } : {}) });
    out.push({ ...clip, name });
  };
  /**
   * Texto dentro de una caja (x, y, w, h). El tamaño baja hasta que la línea más larga quepa; la placa transparente
   * fija los márgenes, así que el texto queda alineado aunque la persona lo cambie.
   */
  const text = (name: string, value: string, x: number, y: number, w: number, size: number, color: string,
    o: { font?: string; bold?: boolean; align?: TitleStyle["align"]; delay?: number; enter?: VClip["enter"]; fill?: string; radius?: number; h?: number } = {}) => {
    const lines = value.split("\n"); const bold = o.bold ?? true; const delay = o.delay ?? 0.15;
    const widest = Math.max(...lines.map((l) => estimateTextWidth(l, size, bold)));
    const inner = w - Math.min(size, w * 0.1) * 2;
    const fontSize = Math.max(8, Math.floor(widest > inner ? (size * inner) / widest : size));
    const h = o.h ?? lines.length * fontSize * 1.2;
    // Alineado a la izquierda, las letras empiezan justo en `x`: la placa se abre lo que mide su margen interior.
    if ((o.align ?? "left") === "left") { const pad = Math.min(fontSize, w * 0.125); x -= pad; w += pad * 2; }
    const clip = newTitleClip(delay, dur - delay, { text: value, fontSize, bold, color, fontFamily: o.font ?? kit.fonts.heading, align: o.align ?? "left", background: o.fill ?? null,
      plate: { width: Math.round(w), height: Math.round(h), ...(o.radius ? { radius: Math.round(o.radius) } : {}) } },
      { x: Math.round(x + w / 2 - W / 2), y: Math.round(y + h / 2 - H / 2), enter: o.enter ?? { type: "subir", duration: 0.5 } });
    out.push({ ...clip, name });
    return h;
  };
  const full = (color: string) => plate("Fondo", 0, 0, W, H, color, { enter: { type: "fundido", duration: 0.3 } });
  const body = kit.fonts.body;
  const pop = { type: "salto" as const, duration: 0.45 }, side = { type: "deslizar" as const, duration: 0.5 };

  switch (id) {
    case "intro": {
      const on = textOn(c.primary);
      full(c.primary);
      plate("Franja", 0, H * 0.82, W, H * 0.18, c.dark, { delay: 0.2, enter: { type: "subir", duration: 0.5 } });
      plate("Filete", W / 2 - 90 * u, H / 2 + 110 * u, 180 * u, 14 * u, c.accent, { radius: 7 * u, delay: 0.5, enter: pop });
      text("Marca", kit.name, M, H / 2 - 90 * u, W - 2 * M, 150 * u, on, { align: "center", delay: 0.3 });
      text("Lema", "Tu lema en una frase", M, H / 2 + 170 * u, W - 2 * M, 52 * u, on, { align: "center", bold: false, font: body, delay: 0.6 });
      break;
    }
    case "rotulo": {
      const w = Math.min(W - 2 * M, 900 * u), x = M, y = H - M - 210 * u - (tall ? H * 0.14 : 0);
      plate("Acento", x, y, 16 * u, 190 * u, c.accent, { enter: side });
      plate("Caja", x + 16 * u, y, w, 190 * u, c.dark, { delay: 0.1, enter: side });
      text("Nombre", "Nombre Apellido", x + 56 * u, y + 24 * u, w - 80 * u, 68 * u, textOn(c.dark), { delay: 0.3, enter: side });
      text("Cargo", "Cargo o descripción", x + 56 * u, y + 112 * u, w - 80 * u, 40 * u, textOn(c.dark), { bold: false, font: body, delay: 0.45, enter: side });
      break;
    }
    case "seccion": {
      const on = textOn(c.dark);
      full(c.dark);
      plate("Bloque", M, H / 2 - 210 * u, 190 * u, 190 * u, c.primary, { radius: 32 * u, delay: 0.1, enter: pop });
      text("Número", "01", M, H / 2 - 180 * u, 190 * u, 100 * u, textOn(c.primary), { align: "center", delay: 0.2, enter: pop });
      text("Título", "Primera parte", M, H / 2 + 30 * u, W - 2 * M, 120 * u, on, { delay: 0.35 });
      plate("Filete", M, H / 2 + 200 * u, 220 * u, 14 * u, c.accent, { radius: 7 * u, delay: 0.55, enter: side });
      break;
    }
    case "lista": {
      full(c.light);
      const row = 170 * u, top = H / 2 - (200 * u + 3 * row) / 2;
      text("Título", "Tres claves", M, top, W - 2 * M, 100 * u, c.dark, { delay: 0.2 });
      ["Primer punto", "Segundo punto", "Tercer punto"].forEach((p, i) => {
        const y = top + 200 * u + i * row, delay = 0.7 + i * 0.6;
        plate(`Círculo ${i + 1}`, M, y, 110 * u, 110 * u, c.primary, { radius: 55 * u, delay, enter: pop });
        text(`Número ${i + 1}`, String(i + 1), M, y + 22 * u, 110 * u, 56 * u, textOn(c.primary), { align: "center", delay, enter: pop });
        text(`Punto ${i + 1}`, p, M + 130 * u, y + 24 * u, W - 2 * M - 130 * u, 56 * u, c.dark, { bold: false, font: body, delay: delay + 0.1, enter: side });
      });
      break;
    }
    case "cita": {
      full(c.light);
      text("Comillas", "“", M, H / 2 - 390 * u, 240 * u, 300 * u, c.primary, { font: "Georgia, serif", delay: 0.1, enter: pop });
      text("Cita", "Diseñar es pensar\ncon las manos.", M, H / 2 - 110 * u, W - 2 * M, 96 * u, c.dark, { delay: 0.3 });
      plate("Filete", M, H / 2 + 180 * u, 140 * u, 12 * u, c.accent, { radius: 6 * u, delay: 0.7, enter: side });
      text("Autor", "Nombre Apellido", M, H / 2 + 220 * u, W - 2 * M, 44 * u, c.dark, { bold: false, font: body, delay: 0.8 });
      break;
    }
    case "oferta": {
      const on = textOn(c.primary);
      full(c.primary);
      text("Cifra", "-30%", M, H / 2 - 370 * u, W - 2 * M, 330 * u, on, { align: "center", delay: 0.15, enter: pop });
      text("Detalle", "Solo esta semana en toda la tienda", M, H / 2 + 50 * u, W - 2 * M, 54 * u, on, { align: "center", bold: false, font: body, delay: 0.5 });
      const bw = Math.min(W - 2 * M, 540 * u);
      text("Botón", "Compra ahora", (W - bw) / 2, H / 2 + 200 * u, bw, 52 * u, textOn(c.accent), { align: "center", font: body, fill: c.accent, radius: 65 * u, h: 130 * u, delay: 0.8, enter: pop });
      break;
    }
    case "evento": {
      full(c.light);
      plate("Bloque", 0, 0, W, H * 0.45, c.secondary, { enter: { type: "fundido", duration: 0.4 } });
      plate("Fecha", M, H * 0.45 - 130 * u, 260 * u, 260 * u, c.accent, { radius: 40 * u, delay: 0.25, enter: pop });
      text("Día", "14", M, H * 0.45 - 112 * u, 260 * u, 150 * u, textOn(c.accent), { align: "center", delay: 0.3, enter: pop });
      text("Mes", "MARZO", M, H * 0.45 + 62 * u, 260 * u, 40 * u, textOn(c.accent), { align: "center", delay: 0.35, enter: pop });
      text("Nombre", "Taller de diseño", M, H * 0.45 + 190 * u, W - 2 * M, 100 * u, c.dark, { delay: 0.5 });
      text("Lugar", "Sábado 10:00 · Centro Creativo", M, H * 0.45 + 340 * u, W - 2 * M, 44 * u, c.dark, { bold: false, font: body, delay: 0.7 });
      break;
    }
    case "cierre": {
      const on = textOn(c.dark);
      full(c.dark);
      text("Despedida", "¡Gracias por ver!", M, H / 2 - 200 * u, W - 2 * M, 120 * u, on, { align: "center", delay: 0.2 });
      const bw = Math.min(W - 2 * M, 480 * u);
      text("Botón", "Sígueme", (W - bw) / 2, H / 2 + 10 * u, bw, 56 * u, textOn(c.accent), { align: "center", font: body, fill: c.accent, radius: 70 * u, h: 140 * u, delay: 0.6, enter: pop });
      text("Cuenta", "@tumarca", M, H / 2 + 200 * u, W - 2 * M, 48 * u, on, { align: "center", bold: false, font: body, delay: 0.9 });
      break;
    }
  }
  return out;
}

const overlaps = (t: VTrack, from: number, to: number) => t.clips.some((c) => c.start < to - 1e-3 && clipEnd(c) > from + 1e-3);

/** Coloca los clips en pistas de video apiladas por encima de todo lo que ya suene en ese tramo. */
export function placeClipStack(v: VideoProject, clips: VClip[], at: number, idBase?: string): VideoProject {
  const from = Math.max(0, at), to = from + Math.max(...clips.map((c) => c.start + c.duration));
  let next = v;
  const videos = () => next.tracks.filter((t) => t.kind === "video");
  let added = 0;
  const grow = () => {
    const before = new Set(next.tracks.map((t) => t.id));
    next = addTrack(next, "video");
    if (idBase) { const id = `${idBase}-pista-${++added}`; next = { ...next, tracks: next.tracks.map((t) => (before.has(t.id) ? t : { ...t, id })) }; }
  };
  let index = videos().reduce((n, t, i) => (overlaps(t, from, to) ? i + 1 : n), 0);
  for (const clip of clips) {
    while (videos()[index]?.locked) index++;
    while (!videos()[index]) grow();
    const track = videos()[index++];
    const placed = { ...clip, start: Math.round((from + clip.start) * 1000) / 1000 };
    next = { ...next, tracks: next.tracks.map((t) => (t.id === track.id ? { ...t, clips: [...t.clips, placed].sort((a, b) => a.start - b.start) } : t)) };
  }
  return next;
}

export function addVideoTemplate(doc: StudioDocument, id: VideoTemplateId, at = 0, idBase?: string): { doc: StudioDocument; clipIds: string[] } {
  const clips = buildVideoTemplate(doc, id).map((c, i) => ({ ...c, id: idBase ? `${idBase}-${i + 1}` : uid("clip") }));
  return { doc: updateVideo(doc, (v) => placeClipStack(v, clips, at, idBase)), clipIds: clips.map((c) => c.id) };
}

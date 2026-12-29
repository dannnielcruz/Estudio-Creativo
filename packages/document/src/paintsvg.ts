import { fmt } from "./path";
import { colorAlpha, hasStopAlpha, gradientColorAt, gradientGeometry, isGradient, meshQuads, patternShapes } from "./vector";
import type { Paint } from "./types";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Marcado `<defs>` de un relleno degradado o de motivo con el id dado, o null si es un color liso. Compartido por los exportadores SVG. */
export function paintDef(p: Paint, box: { x: number; y: number; width: number; height: number }, id: string): string | null {
  if (typeof p === "string") return null;
  if (p.type === "pattern") {
    const s = Math.max(2, p.size);
    const shapes = patternShapes(p.kind, s).map((sh) => {
      if (sh.t === "rect") return `<rect x="${fmt(sh.x)}" y="${fmt(sh.y)}" width="${fmt(sh.w)}" height="${fmt(sh.h)}" fill="${esc(p.fg)}"/>`;
      if (sh.t === "circle") return `<circle cx="${fmt(sh.cx)}" cy="${fmt(sh.cy)}" r="${fmt(sh.r)}" fill="${esc(p.fg)}"/>`;
      return `<path d="${sh.d}" fill="${esc(p.fg)}"/>`;
    }).join("");
    const bg = p.bg ? `<rect width="${fmt(s)}" height="${fmt(s)}" fill="${esc(p.bg)}"/>` : "";
    const rot = p.angle ? ` patternTransform="rotate(${fmt(p.angle)})"` : "";
    return `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${fmt(s)}" height="${fmt(s)}"${rot}>${bg}${shapes}</pattern>`;
  }
  if (p.type === "mesh") {
    // SVG no tiene mallas: cuadriláteros de color liso dentro de un patrón del tamaño de la caja, con un leve solape.
    const pt = (q: { x: number; y: number }) => `${fmt(box.x + q.x * box.width)} ${fmt(box.y + q.y * box.height)}`;
    const quads = meshQuads(p).map(({ pts, rgba }) => {
      const fill = `#${rgba.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
      return `<path d="M${pts.map(pt).join("L")}Z" fill="${fill}"${rgba[3] < 1 ? ` fill-opacity="${fmt(rgba[3])}"` : ` stroke="${fill}" stroke-width="0.7"`}/>`;
    }).join("");
    const v = `${fmt(box.x)} ${fmt(box.y)} ${fmt(box.width || 1)} ${fmt(box.height || 1)}`;
    return `<pattern id="${id}" patternUnits="userSpaceOnUse" x="${fmt(box.x)}" y="${fmt(box.y)}" width="${fmt(box.width || 1)}" height="${fmt(box.height || 1)}" viewBox="${v}">${quads}</pattern>`;
  }
  if (!isGradient(p)) return null;
  const geo = gradientGeometry(p, box);
  // La opacidad de cada parada va aparte (`stop-opacity`): muchos programas no leen `#rrggbbaa`.
  const stops = p.stops.map((s) => {
    const { color, alpha } = colorAlpha(s.color);
    return `<stop offset="${fmt(s.offset)}" stop-color="${esc(color)}"${alpha < 1 ? ` stop-opacity="${fmt(alpha)}"` : ""}/>`;
  }).join("");
  if ("start" in geo) {
    // SVG no tiene degradado cónico: se aproxima con cuñas dentro de un patrón del tamaño de la caja.
    const N = 90, R = Math.hypot(box.width, box.height);
    const wedges: string[] = [];
    for (let i = 0; i < N; i++) {
      const a0 = geo.start - Math.PI / 2 + (i / N) * Math.PI * 2, a1 = a0 + (Math.PI * 2) / N + (hasStopAlpha(p) ? 0 : 0.012); // con transparencia, solaparse oscurece las juntas
      const pt = (a: number) => `${fmt(geo.cx + Math.cos(a) * R)} ${fmt(geo.cy + Math.sin(a) * R)}`;
      const { color, alpha } = colorAlpha(gradientColorAt(p, (i + 0.5) / N));
      wedges.push(`<path d="M${fmt(geo.cx)} ${fmt(geo.cy)}L${pt(a0)}L${pt(a1)}Z" fill="${esc(color)}"${alpha < 1 ? ` fill-opacity="${fmt(alpha)}"` : ""}/>`);
    }
    return `<pattern id="${id}" patternUnits="userSpaceOnUse" x="${fmt(box.x)}" y="${fmt(box.y)}" width="${fmt(box.width)}" height="${fmt(box.height)}" viewBox="${fmt(box.x)} ${fmt(box.y)} ${fmt(box.width)} ${fmt(box.height)}">${wedges.join("")}</pattern>`;
  }
  if ("r" in geo) return `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${fmt(geo.cx)}" cy="${fmt(geo.cy)}" r="${fmt(geo.r)}">${stops}</radialGradient>`;
  return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${fmt(geo.x1)}" y1="${fmt(geo.y1)}" x2="${fmt(geo.x2)}" y2="${fmt(geo.y2)}">${stops}</linearGradient>`;
}

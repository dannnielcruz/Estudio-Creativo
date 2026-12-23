import type { Mistake } from "./demos";

/** Piezas SVG compartidas por las demostraciones. */
export const sw = (x: number, y: number, fill: string, w = 46, h = 46) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${fill}"/>`;
export const tx = (x: number, y: number, t: string, size: number, extra = "") =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="currentColor" font-family="system-ui, sans-serif" ${extra}>${t}</text>`;
export const mk = (badText: string, badArt: string, goodText: string, goodArt: string): Mistake => ({
  badText,
  bad: "",
  badArt,
  goodText,
  good: "",
  goodArt,
});

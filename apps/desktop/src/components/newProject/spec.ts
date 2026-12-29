/** Estado del diálogo «Crear proyecto»: valores por modo, preajustes rápidos, recientes y preajustes propios. */
import { FONT_CHOICES, PRESET_GROUPS, deviceById, formatById, iconTemplateById, type PresetGroup, type ProjectKind, type ProjectSpec } from "@estudio/document";
import { workspaceById } from "../../workspaces";

export const MAX_SIDE = 16384;
export const clampSide = (n: number) => Math.max(1, Math.min(MAX_SIDE, Math.round(n) || 1));

/** Categorías de tamaños que se ofrecen en cada modo (UI y Contenido usan dispositivos y formatos). */
export const GROUPS_BY_MODE: Record<ProjectKind, PresetGroup["id"][]> = {
  foto: ["social", "photo", "print", "web", "app"],
  dibujo: ["social", "photo", "print", "web", "app"],
  vector: ["app", "print", "web", "social"],
  revelado: ["photo", "print"],
  video: ["video", "social"],
  motion: ["video", "social", "web"],
  ui: [], contenido: [], marca: [],
};

const allPresets = () => PRESET_GROUPS.flatMap((g) => g.presets.map((p) => ({ ...p, group: g.id })));
export const presetById = (id: string) => allPresets().find((p) => p.id === id);
/** Preajustes pensados en medidas físicas: se muestran en mm o cm a 300 ppp. */
const physical = (group: string, id: string) => group === "print" || (group === "photo" && /^photo-\dx/.test(id));

export function presetPatch(id: string): Partial<ProjectSpec> {
  const p = presetById(id)!;
  const print = physical(p.group, p.id);
  return { width: p.width, height: p.height, dpi: print ? 300 : 72, unit: print ? (p.group === "photo" ? "cm" : "mm") : "px", keepDpi: print };
}

export function defaultSpec(workspace: ProjectKind): ProjectSpec {
  const w = workspaceById(workspace);
  const base: ProjectSpec = {
    workspace, name: "", width: 1920, height: 1080, unit: "px", dpi: 72, keepDpi: false,
    background: "#ffffff", cmyk: false, bleedMm: 0, marginPx: 0,
    fps: 30, duration: 5, sampleRate: 48000, channels: 2, artboards: 1,
    ui: { deviceId: "desktop", screens: 1, columns: 0, gutter: 20, margin: 24 },
    content: { kind: "post", formatId: "ig-post", slides: 5, iconTemplate: "app-ios", pages: 4 },
    brand: { base: "#6d5efc", harmony: "analogous", heading: FONT_CHOICES[0].value, body: FONT_CHOICES[0].value },
  };
  if (workspace === "ui") return { ...base, width: deviceById("desktop")!.w, height: deviceById("desktop")!.h };
  if (workspace === "contenido") return withContent(base, {});
  if (workspace === "marca") return { ...base, width: 1200, height: 630 };
  return { ...base, ...presetPatch(w.presetId) };
}

/** Cambia el tipo de contenido y ajusta el tamaño que le corresponde. */
export function withContent(s: ProjectSpec, patch: Partial<ProjectSpec["content"]>): ProjectSpec {
  const content = { ...s.content, ...patch };
  const toCarousel = patch.kind === "carousel" && s.content.kind !== "carousel";
  if (content.kind === "carousel" && (toCarousel || formatById(content.formatId)?.kind !== "post")) content.formatId = "ig-carousel";
  if (content.kind === "post" && s.content.kind === "carousel" && content.formatId === "ig-carousel") content.formatId = "ig-post";
  if (patch.kind !== undefined && patch.kind !== s.content.kind) delete content.fill;
  const next = { ...s, content };
  // Cambiar solo láminas, páginas o fondo no debe deshacer el tamaño elegido.
  if (s.content.kind === content.kind && patch.kind === undefined && patch.formatId === undefined && patch.iconTemplate === undefined && Object.keys(patch).length) return next;
  if (content.kind === "icon") {
    const t = iconTemplateById(content.iconTemplate)!;
    return { ...next, width: t.size, height: t.size, unit: "px", dpi: 72, keepDpi: false };
  }
  if (content.kind === "document") {
    return { ...next, width: 794, height: 1123, unit: "mm", dpi: 96, keepDpi: true };
  }
  const f = formatById(content.formatId)!;
  return { ...next, width: f.width, height: f.height, unit: "px", dpi: 72, keepDpi: false };
}

export interface SavedSpec { id: string; label: string; spec: ProjectSpec }
const RECENT = "estudio.newproj.recent", MINE = "estudio.newproj.mine";

/** Lee una lista guardada completando lo que falte, para que un formato viejo o dañado no rompa el diálogo. */
function read(key: string): SavedSpec[] {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? "[]");
    return (Array.isArray(raw) ? raw : []).flatMap((r: any) => {
      if (!r?.spec || !workspaceById(r.spec.workspace) || !(r.spec.width > 0) || !(r.spec.height > 0)) return [];
      const d = defaultSpec(r.spec.workspace);
      return [{ id: String(r.id), label: String(r.label), spec: { ...d, ...r.spec, ui: { ...d.ui, ...r.spec.ui }, content: { ...d.content, ...r.spec.content }, brand: { ...d.brand, ...r.spec.brand } } }];
    });
  } catch { return []; }
}
const write = (key: string, list: SavedSpec[]) => { try { localStorage.setItem(key, JSON.stringify(list)); } catch { /* sin espacio: no se guarda */ } };

export const recentSpecs = () => read(RECENT);
export const mySpecs = () => read(MINE);
export const sizeText = (s: ProjectSpec) => `${clampSide(s.width)} × ${clampSide(s.height)}`;

export function rememberSpec(spec: ProjectSpec) {
  const same = (a: ProjectSpec) => JSON.stringify({ ...a, name: "" }) === JSON.stringify({ ...spec, name: "" });
  write(RECENT, [{ id: `r${Date.now()}`, label: spec.name.trim() || workspaceById(spec.workspace).label, spec }, ...recentSpecs().filter((r) => !same(r.spec))].slice(0, 6));
}
export function saveMySpec(label: string, spec: ProjectSpec): SavedSpec[] {
  const list = [{ id: `m${Date.now()}`, label: label.trim() || sizeText(spec), spec: { ...spec, name: "" } }, ...mySpecs()].slice(0, 30);
  write(MINE, list); return list;
}
export function removeMySpec(id: string): SavedSpec[] {
  const list = mySpecs().filter((s) => s.id !== id); write(MINE, list); return list;
}

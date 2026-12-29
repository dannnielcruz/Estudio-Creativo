import type { FxOverlay, Layer, LayerFx } from "./types";
import { boxOfLayer } from "./vector";

export const DEFAULT_FX: Required<Omit<LayerFx, "overlays">> = {
  shadow: { enabled: true, color: "#000000", opacity: 0.5, dx: 8, dy: 8, blur: 12 },
  glow: { enabled: true, color: "#ffd24a", opacity: 0.8, size: 16 },
  stroke: { enabled: true, color: "#ffffff", opacity: 1, width: 4, position: "outside" },
};

/** ¿La capa tiene algún estilo activo? */
export function hasFx(l: Pick<Layer, "fx">): boolean {
  const f = l.fx;
  return !!f && !!(f.shadow?.enabled || f.glow?.enabled || f.stroke?.enabled || activeOverlays(l).length);
}

/** Superposiciones que se ven, de abajo arriba. */
export const activeOverlays = (l: Pick<Layer, "fx">): FxOverlay[] => (l.fx?.overlays ?? []).filter((o) => o.enabled && o.opacity > 0);

/** Caja sobre la que se reparte un degradado superpuesto. En texto sin medidas del lienzo, se estima. */
export function overlayBox(l: Layer): { x: number; y: number; width: number; height: number } {
  if (l.kind !== "text") return boxOfLayer(l);
  const lines = l.text.split("\n");
  return { x: l.x, y: l.y, width: l.boxWidth ?? l.fontSize * Math.max(1, ...lines.map((t) => t.length)) * 0.55, height: l.fontSize * (l.lineHeight ?? 1.2) * lines.length };
}

/** Devuelve `fx` con la lista de superposiciones dada (vacía = se quita). */
export function withOverlays(fx: LayerFx | undefined, overlays: FxOverlay[]): LayerFx | undefined {
  const next: LayerFx = { ...(fx ?? {}), overlays };
  if (!overlays.length) delete next.overlays;
  return Object.keys(next).length ? next : undefined;
}

/** Devuelve `fx` con el efecto `key` reemplazado (o creado con sus valores por defecto) y sin efectos vacíos. */
export function withFx<K extends keyof typeof DEFAULT_FX>(fx: LayerFx | undefined, key: K, patch: Partial<NonNullable<LayerFx[K]>> | null): LayerFx | undefined {
  const next: LayerFx = { ...(fx ?? {}) };
  if (patch === null) delete next[key];
  else next[key] = { ...(DEFAULT_FX[key] as object), ...((fx?.[key] as object) ?? {}), ...patch } as never;
  return Object.keys(next).length ? next : undefined;
}

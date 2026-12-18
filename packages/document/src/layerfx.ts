import type { Layer, LayerFx } from "./types";

export const DEFAULT_FX: Required<LayerFx> = {
  shadow: { enabled: true, color: "#000000", opacity: 0.5, dx: 8, dy: 8, blur: 12 },
  glow: { enabled: true, color: "#ffd24a", opacity: 0.8, size: 16 },
  stroke: { enabled: true, color: "#ffffff", opacity: 1, width: 4, position: "outside" },
};

/** ¿La capa tiene algún estilo activo? */
export function hasFx(l: Pick<Layer, "fx">): boolean {
  const f = l.fx;
  return !!f && !!(f.shadow?.enabled || f.glow?.enabled || f.stroke?.enabled);
}

/** Devuelve `fx` con el efecto `key` reemplazado (o creado con sus valores por defecto) y sin efectos vacíos. */
export function withFx<K extends keyof LayerFx>(fx: LayerFx | undefined, key: K, patch: Partial<NonNullable<LayerFx[K]>> | null): LayerFx | undefined {
  const next: LayerFx = { ...(fx ?? {}) };
  if (patch === null) delete next[key];
  else next[key] = { ...(DEFAULT_FX[key] as object), ...((fx?.[key] as object) ?? {}), ...patch } as never;
  return Object.keys(next).length ? next : undefined;
}

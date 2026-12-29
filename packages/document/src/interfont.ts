/**
 * La Inter que viaja con la app se llama «Inter Variable». Lo que se crea ahora la pide por ese nombre y se ve igual en Mac,
 * Windows y tablet; lo ya guardado conserva `SYSTEM_INTER` (la del equipo, o una de respaldo) hasta que la persona lo cambie
 * (ADR 0079).
 */
export const APP_INTER = "'Inter Variable', Inter, system-ui, sans-serif";
export const SYSTEM_INTER = "Inter, system-ui, sans-serif";

/** El mismo documento con todo lo que pedía la Inter del equipo pasado a la de la app; si no había nada, el mismo objeto. */
export function toAppInter<T>(value: T): T {
  if (Array.isArray(value)) {
    const out = value.map((v) => toAppInter(v) as unknown);
    return (out.some((v, i) => v !== value[i]) ? out : value) as T;
  }
  if (!value || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype) return value;
  let changed = false;
  const out = Object.fromEntries(
    Object.entries(value).map(([k, v]) => {
      const next = k === "fontFamily" && v === SYSTEM_INTER ? APP_INTER : toAppInter(v);
      changed ||= next !== v;
      return [k, next];
    }),
  );
  return (changed ? out : value) as T;
}

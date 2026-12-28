import { useEffect, useRef } from "react";
import { NumberInput } from "../NumberInput";
import { useApp } from "../../store";
import { endPreviewUi } from "../../uiActions";
import { ColorControl } from "../../color";

/** Aplica cambios en vivo y los agrupa en una sola entrada del historial al terminar (o tras una pausa). */
export function useLive(label: string) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined); const dirty = useRef(false);
  const end = () => { clearTimeout(timer.current); if (dirty.current) { dirty.current = false; endPreviewUi(label); } };
  const live = (fn: () => void) => { dirty.current = true; fn(); clearTimeout(timer.current); timer.current = setTimeout(end, 700); };
  useEffect(() => () => end(), []);  
  return { live, end };
}

export function NumField({ label, value, onLive, min, max, step = 1, suffix, disabled, width, title, testid }: {
  label?: React.ReactNode; value: number; onLive(v: number): void; min?: number; max?: number; step?: number; suffix?: string; disabled?: boolean; width?: number; title?: string; testid?: string;
}) {
  const { live, end } = useLive("Editar");
  return (
    <label className="num" title={title} style={width ? { width } : undefined}>
      {label !== undefined && <span>{label}</span>}
      <NumberInput value={Math.round(value * 100) / 100} min={min} max={max} step={step} disabled={disabled} data-testid={testid}
        onValue={(v) => live(() => onLive(v))} onFocus={(e) => e.target.select()} onBlur={end} onKeyDown={(e) => e.stopPropagation()} />
      {suffix && <em>{suffix}</em>}
    </label>
  );
}

/** Color de UI/Web. Con `alpha`, el valor puede ser #rrggbbaa. */
export function ColorField({ value, onLive, title = "Color", disabled, alpha }: { value: string; onLive(v: string): void; title?: string; disabled?: boolean; alpha?: boolean }) {
  const hex = /^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(value) ? (alpha ? value : value.slice(0, 7)) : "#000000";
  return <ColorControl label={title} value={hex} alpha={alpha} disabled={disabled} onChange={onLive} onCommit={() => endPreviewUi("Cambiar color")} />;
}

export const toast = (t: string, kind: "info" | "error" = "info") => useApp.getState().toast(t, kind);

export function Seg<T extends string>({ value, options, onChange, small = true }: { value: T; options: { id: T; label: React.ReactNode; title?: string }[]; onChange(v: T): void; small?: boolean }) {
  return <div className={"seg" + (small ? " sm" : "")}>{options.map((o) => <button key={o.id} className={value === o.id ? "on" : ""} title={o.title} onClick={() => onChange(o.id)}>{o.label}</button>)}</div>;
}

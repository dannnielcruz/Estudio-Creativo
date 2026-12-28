import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { useApp } from "../store";
import { isScrubbing } from "../chrome/scrub";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "defaultValue" | "onChange" | "min" | "max"> & {
  value: number | "";
  onValue(v: number): void;
  min?: number;
  max?: number;
  /** false: lo escrito solo se aplica al salir del campo o con Enter (arrastrando siempre es en vivo). */
  live?: boolean;
};

/**
 * Único campo numérico de la app. Mientras se escribe manda lo tecleado (se puede borrar todo y escribir
 * cualquier número); solo avisa de valores dentro del rango y al salir se ajusta a él o vuelve al anterior.
 * Lo escrito queda como un solo paso de deshacer.
 */
export function NumberInput({ value, onValue, min, max, live = true, onFocus, onBlur, onKeyDown, ...rest }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const initial = useRef<number | "">(value);
  const sent = useRef<number | "">(value);
  const typed = useRef(false);
  const close = useRef<(() => void) | null>(null);
  const outside = useRef<((e: Event) => void) | null>(null);
  const clamp = (v: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
  const emit = (v: number) => { if (v !== sent.current) { sent.current = v; onValue(v); } };
  /** Cierra el paso de deshacer (al salir del campo o al tocar fuera). */
  const endGroup = () => {
    if (outside.current) document.removeEventListener("pointerdown", outside.current, true);
    outside.current = null; close.current?.(); close.current = null;
  };
  const startGroup = (el: HTMLInputElement) => {
    if (close.current) return;
    close.current = useApp.getState().beginGesture();
    outside.current = (ev) => { if (ev.target !== el) endGroup(); };
    document.addEventListener("pointerdown", outside.current, true);
  };
  useEffect(() => endGroup, []);
  return (
    <input {...rest} type="number" min={min} max={max} value={draft ?? String(value)}
      onFocus={(e) => {
        initial.current = sent.current = value; typed.current = false;
        setDraft(String(value)); endGroup(); startGroup(e.currentTarget);
        onFocus?.(e);
      }}
      onChange={(e) => {
        const text = e.target.value; setDraft(text); typed.current = true;
        const v = text === "" ? NaN : Number(text);
        if ((live || isScrubbing()) && Number.isFinite(v) && v === clamp(v)) {
          startGroup(e.target);
          emit(v);
        }
      }}
      onBlur={(e) => {
        if (typed.current) {
          const text = e.target.value; const v = text === "" ? NaN : Number(text);
          if (Number.isFinite(v)) emit(clamp(v));
          else if (initial.current !== "") emit(initial.current);
        }
        typed.current = false; setDraft(null); endGroup(); onBlur?.(e);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        else if (e.key === "Escape" && typed.current) {
          e.stopPropagation();
          if (initial.current !== "") emit(initial.current);
          typed.current = false; e.currentTarget.blur();
        }
        onKeyDown?.(e);
      }} />
  );
}

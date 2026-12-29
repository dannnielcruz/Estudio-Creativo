import { useLayoutEffect, useRef, useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../components/Icon";
import { activePreset, BrushPresets, Sample } from "./BrushPresets";
import { useImportedBrushes } from "./abrBrushes";
import { useApp } from "../store";
import { AssistPanel } from "./DrawMode";
import { useDraw } from "./drawStore";

type Open = "library" | "guides" | null;

/** Biblioteca de pinceles y simetría/guías en la barra de opciones de Foto, sin entrar al modo de dibujo. */
export function BrushMenus({ brush }: { brush: boolean }) {
  const drawing = useDraw((s) => s.active);
  const assisting = useDraw((s) => s.symmetry !== "off" || s.perspective !== "off" || s.shapePhoto);
  const [open, setOpen] = useState<Open>(null);
  const preset = useApp((s) => activePreset(s.options));
  const anchor = useRef<HTMLButtonElement | null>(null);
  const panel = useRef<HTMLDivElement>(null);

  // Los importados se cargan al abrir la barra, para que su punta esté lista antes de pintar.
  useImportedBrushes((s) => s.brushes);
  useEffect(() => { void useImportedBrushes.getState().load(); }, []);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { const t = e.target as Element; if (!panel.current?.contains(t) && !anchor.current?.contains(t)) setOpen(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); };
    window.addEventListener("pointerdown", away, true); window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("pointerdown", away, true); window.removeEventListener("keydown", esc); };
  }, [open]);

  useLayoutEffect(() => {
    const p = panel.current, a = anchor.current; if (!p || !a) return;
    const r = a.getBoundingClientRect(), clamp = (v: number, max: number) => Math.max(8, Math.min(v, max - 8));
    const below = r.bottom + 8 + p.offsetHeight <= innerHeight - 8;
    p.style.left = clamp(r.left, innerWidth - p.offsetWidth) + "px";
    p.style.top = clamp(below ? r.bottom + 8 : r.top - p.offsetHeight - 8, innerHeight - p.offsetHeight) + "px";
  });

  // En el modo de dibujo la cápsula ya tiene las dos cosas.
  if (drawing) return null;
  const button = (id: Exclude<Open, null>, icon: string, label: string, on: boolean) => (
    <button type="button" className={"btn photo-brush-btn" + (on ? " on" : "")} data-testid={`photo-${id}`} aria-expanded={open === id}
      onClick={(e) => { anchor.current = e.currentTarget; setOpen(open === id ? null : id); }}>
      <Icon name={icon} size={16} /> {label}
    </button>
  );
  return (
    <>
      {brush && (
        <button type="button" className="btn photo-brush-btn photo-brush-current" data-testid="photo-library" aria-expanded={open === "library"}
          title="Biblioteca de pinceles" aria-label={`Biblioteca de pinceles. En uso: ${preset?.name ?? "pincel personalizado"}`}
          onClick={(e) => { anchor.current = e.currentTarget; setOpen(open === "library" ? null : "library"); }}>
          {preset ? <Sample preset={preset} /> : <Icon name="brush" size={16} />} <span>{preset?.name.replace(" (estabilizada)", "") ?? "Personalizado"}</span>
        </button>
      )}
      {button("guides", "symmetry", "Simetría y guías", assisting)}
      {open && createPortal(
        <div ref={panel} className={"draw-pop draw-pop-" + (open === "library" ? "tool" : "assist")} data-testid={`photo-pop-${open}`}>
          {open === "library" ? <BrushPresets /> : <AssistPanel photo />}
        </div>,
        document.querySelector(".app") ?? document.body,
      )}
    </>
  );
}

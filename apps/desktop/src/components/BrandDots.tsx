import { brandOf } from "@estudio/document";
import { useApp } from "../store";
import { holdTextFocus } from "../textFocus";

/** Colores del kit de marca como puntos de un clic. No aparece si el proyecto aún no define un kit. */
export function BrandDots({ onPick, current }: { onPick(color: string): void; current?: string | null }) {
  const kit = useApp((s) => (s.doc?.brand ? brandOf(s.doc) : null));
  if (!kit) return null;
  return (
    <div className="brand-dots" data-color-control onMouseDown={holdTextFocus} role="group" aria-label="Colores de marca" data-testid="brand-dots">
      {kit.colors.slice(0, 8).map((c) => (
        <button key={c.id} className={"brand-dot" + (current?.toLowerCase() === c.value ? " on" : "")} style={{ background: c.value }} title={`${c.name} ${c.value}`} aria-label={`Color de marca ${c.name}`} onClick={() => onPick(c.value)} />
      ))}
    </div>
  );
}

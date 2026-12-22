import { useApp } from "../store";
import { Icon } from "./Icon";

/** Ángulo de la vista, solo cuando está girada: al tocarlo vuelve a 0°. */
export function RotationChip({ rot }: { rot?: number }) {
  if (!rot) return null;
  return (
    <button className="rotation-chip" data-testid="view-rotation" title="Enderezar la vista (volver a 0°)" aria-label="Enderezar la vista"
      onPointerDown={(e) => e.stopPropagation()} onClick={() => useApp.getState().setView({ rot: 0 })}>
      <Icon name="undo" size={16} /> {Math.round(rot)}° → 0°
    </button>
  );
}

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { prepareSvgs, sampleAt } from "./sample";

/** Capa a pantalla completa mientras se toma un color: arrastra, mira la lupa y suelta. Esc cancela. */
export function Dropper({ onPick, onCancel }: { onPick(hex: string): void; onCancel(): void }) {
  const svgs = useRef<ReturnType<typeof prepareSvgs> | null>(null);
  svgs.current ??= prepareSvgs();
  const [at, setAt] = useState<{ x: number; y: number; color: string | null; finger: boolean } | null>(null);
  const read = (e: React.PointerEvent) => {
    const color = sampleAt(e.clientX, e.clientY, svgs.current!);
    setAt({ x: e.clientX, y: e.clientY, color, finger: e.pointerType === "touch" });
    return color;
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onCancel();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [onCancel]);
  const lift = at?.finger ? 76 : 44;
  return createPortal(
    <div
      className="color-dropper"
      data-testid="color-dropper"
      onPointerDown={(e) => {
        e.stopPropagation();
        e.preventDefault(); // sin esto se suelta el texto que se está escribiendo
        e.currentTarget.setPointerCapture(e.pointerId);
        read(e);
      }}
      onPointerMove={read}
      onPointerUp={(e) => {
        e.stopPropagation();
        const color = read(e);
        if (color) onPick(color);
        else onCancel();
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <p className="color-dropper-hint">Toca el color que quieres tomar · Esc cancela</p>
      {at && <i className="color-loupe" style={{ left: at.x, top: Math.max(30, at.y - lift), background: at.color ?? "transparent" }} />}
    </div>,
    document.querySelector(".app") ?? document.body,
  );
}

import { useEffect, useRef } from "react";
import { BRUSH_PRESETS, type BrushPreset } from "../brushPresets";
import { useApp } from "../store";

const W = 120, H = 34;

/** Trazo de muestra: una onda con la dureza, opacidad y presión del preajuste, a escala. */
function Sample({ preset }: { preset: BrushPreset }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const theme = useApp((s) => s.theme);
  useEffect(() => {
    const c = ref.current; const g = c?.getContext("2d"); if (!c || !g) return;
    const o = preset.opts;
    const color = getComputedStyle(c).color;
    const stroke = document.createElement("canvas"); stroke.width = W * 2; stroke.height = H * 2;
    const s = stroke.getContext("2d")!; s.scale(2, 2);
    const size = Math.max(2, Math.min(20, Math.sqrt(o.brushSize) * 2.2));
    const soft = (1 - o.brushHardness / 100) * size * 0.45;
    // La sombra desenfocada dibuja el borde suave (el punto real queda fuera del lienzo).
    s.shadowColor = color; s.shadowBlur = soft * 2; s.shadowOffsetX = W * 4; s.fillStyle = color;
    for (let i = 0; i <= 90; i++) {
      const t = i / 90;
      const r = (size * (o.brushPressure ? 0.25 + 0.75 * Math.sin(Math.PI * t) : 1)) / 2;
      s.beginPath(); s.arc(10 + t * (W - 20) - W * 2, H / 2 + Math.sin(t * Math.PI * 2) * 8, Math.max(0.6, r - soft / 2), 0, Math.PI * 2); s.fill();
    }
    g.clearRect(0, 0, c.width, c.height);
    g.globalAlpha = o.brushOpacity / 100;
    g.drawImage(stroke, 0, 0);
  }, [preset, theme]);
  return <canvas ref={ref} width={W * 2} height={H * 2} style={{ width: W, height: H }} aria-hidden />;
}

const isActive = (p: BrushPreset, o: ReturnType<typeof useApp.getState>["options"]) =>
  Object.entries(p.opts).every(([k, v]) => o[k as keyof BrushPreset["opts"]] === v);

export function BrushPresets() {
  const options = useApp((s) => s.options);
  const setOptions = useApp((s) => s.setOptions);
  return (
    <div className="draw-presets" role="group" aria-label="Preajustes de pincel">
      {BRUSH_PRESETS.map((p) => (
        <button key={p.id} className={"draw-preset" + (isActive(p, options) ? " on" : "")} aria-pressed={isActive(p, options)} data-testid={`draw-preset-${p.id}`} aria-label={p.name} onClick={() => setOptions(p.opts)}>
          <Sample preset={p} />
          <span>{p.name.replace(" (estabilizada)", "")}</span>
        </button>
      ))}
    </div>
  );
}

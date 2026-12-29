import type { Layer, RasterLayer } from "@estudio/document";
import { AdjSlider, ColorOpsPanel, CurveEditor, LevelsPanel, useAdjust } from "./RevealPanels";
import { autoLevels, computeHistogram } from "@estudio/document";
import { useApp } from "../store";
import { createCanvas, renderLayers } from "../render";
import { Section } from "./Panels";

/** Ajustes de una capa de ajuste (Foto): los mismos controles de Revelado, aplicados a todo lo que hay debajo. */
export function AdjustSection({ l }: { l: Layer }) {
  if (l.kind !== "raster" || !l.adjustsBelow) return null;
  return <AdjustBody layer={l} />;
}

function AdjustBody({ layer }: { layer: RasterLayer }) {
  const { adj, set, done } = useAdjust(layer);
  const sp = { adj, set, done };
  // «Automático» mira lo que hay debajo de la capa de ajuste, no el resultado ya ajustado.
  const auto = () => {
    const doc = useApp.getState().doc; if (!doc) return undefined;
    const c = createCanvas(doc.width, doc.height);
    renderLayers(c.getContext("2d", { willReadFrequently: true })!, { ...doc, layers: doc.layers.slice(0, doc.layers.findIndex((l) => l.id === layer.id)) });
    return autoLevels(computeHistogram(c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data));
  };
  const warm = "linear-gradient(90deg,#3b82f6,#e5e7eb,#f59e0b)";
  return (
    <Section title="Ajuste">
      <div data-testid="adjust-panel">
        <AdjSlider k="exposure" label="Exposición" step={0.05} digits={2} {...sp} />
        <AdjSlider k="contrast" label="Contraste" {...sp} />
        <AdjSlider k="highlights" label="Luces altas" {...sp} />
        <AdjSlider k="shadows" label="Sombras" {...sp} />
        <AdjSlider k="temperature" label="Temperatura" {...sp} track={warm} />
        <AdjSlider k="vibrance" label="Intensidad" {...sp} />
        <AdjSlider k="saturation" label="Saturación" {...sp} />
        <LevelsPanel {...sp} auto={auto} />
        <ColorOpsPanel {...sp} />
        <CurveEditor {...sp} />
      </div>
    </Section>
  );
}

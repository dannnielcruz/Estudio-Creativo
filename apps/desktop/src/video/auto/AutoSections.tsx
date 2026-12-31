import { useState } from "react";
import { type VClip } from "@estudio/document";
import { useApp } from "../../store";
import { Section } from "../../components/Panels";
import { autoVertical, nudge, openSilences } from "./autoStore";
import { endPatch } from "../videoStore";

export function SilenceSection({ clip }: { clip: VClip }) {
  return (
    <Section title="Silencios" defaultOpen={false}>
      <p className="hint small">Busca las pausas de la voz y córtalas. Antes de cortar verás cada una.</p>
      <button className="btn sm" data-testid="silence-open" onClick={() => void openSilences(clip.id)}>Quitar silencios…</button>
    </Section>
  );
}

export function VerticalSection({ clip }: { clip: VClip }) {
  const vertical = useApp((s) => !!s.doc && s.doc.height > s.doc.width), width = useApp((s) => s.doc?.width ?? 1080);
  const [shift, setShift] = useState(0);
  return (
    <Section title="Vertical automático" defaultOpen={false}>
      <p className="hint small">Lleva el video a 9:16 siguiendo a la persona. Queda como fotogramas clave de «Posición X».</p>
      <button className="btn sm" data-testid="vertical-run" onClick={() => void autoVertical()}>{vertical ? "Volver a seguir al sujeto" : "Pasar a vertical"}</button>
      {vertical && (
        <label className="opt-line"><span>Encuadre</span>
          <input type="range" data-testid="vertical-nudge" min={-width / 2} max={width / 2} step={1} value={shift}
            onChange={(e) => { const v = +e.target.value; nudge(clip.id, v - shift, true); setShift(v); }}
            onPointerUp={() => { endPatch("Ajustar encuadre"); setShift(0); }} onKeyUp={() => { endPatch("Ajustar encuadre"); setShift(0); }} />
        </label>
      )}
    </Section>
  );
}

import { useEffect, useState } from "react";
import type { Demo, Stage } from "./demos";

const reducedMotion = () =>
  document.documentElement.dataset.motion === "reduced" || !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Demostración por etapas: se anima trazo a trazo y se puede avanzar a mano. */
export function DemoPlayer({ demo }: { demo: Demo }) {
  const n = demo.stages.length;
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(() => !reducedMotion());
  const [final, setFinal] = useState(false);
  const [zones, setZones] = useState(false);
  const [other, setOther] = useState(false);
  useEffect(() => {
    if (!playing || final) return;
    if (step >= n - 1) return setPlaying(false);
    const id = setTimeout(() => setStep((s) => s + 1), 2600);
    return () => clearTimeout(id);
  }, [playing, step, final, n]);
  const extra = other ? demo.other : undefined;
  const go = (s: number) => {
    setOther(false);
    setPlaying(false);
    setFinal(false);
    setStep(s);
  };
  const all = final ? demo.stages : demo.stages.slice(0, step + 1);
  // En fotografía cada etapa es una foto distinta: no se apilan.
  const shown = demo.swap ? all.slice(-1) : all;
  return (
    <div className="school-demo" data-testid="demo">
      <svg viewBox="0 0 320 220" role="img" aria-label={extra ? "Otro ejemplo" : final ? "Ejemplo terminado" : demo.stages[step].t}>
        {extra ? (
          <g dangerouslySetInnerHTML={{ __html: extra.art }} />
        ) : final && demo.art ? (
          <g dangerouslySetInnerHTML={{ __html: demo.art }} />
        ) : null}
        {final && zones && demo.zones ? <g data-testid="demo-zones-art" dangerouslySetInnerHTML={{ __html: demo.zones }} /> : null}
        {(extra || (final && demo.art) ? [] : shown).map((s, i) => (
          <StageArt
            key={`${i}-${!final && i === step ? step : "done"}`}
            stage={s}
            active={!final && i === step}
            final={final}
            ink={demo.ink}
          />
        ))}
      </svg>
      <p className="school-demo-text" aria-live="polite">
        {extra ? (
          <b>Otro ejemplo: fíjate en el pelaje y el volumen.</b>
        ) : final ? (
          <b>Ejemplo terminado: compara con el tuyo.</b>
        ) : (
          <>
            <b>
              Paso {step + 1} de {n}.
            </b>{" "}
            {demo.stages[step].t}
          </>
        )}
      </p>
      {demo.credit && <p className="school-credit">{extra ? extra.credit : demo.credit}</p>}
      <div className="row">
        <button className="btn sm" disabled={!final && step === 0} onClick={() => go(final ? n - 1 : step - 1)} data-testid="demo-prev">
          Anterior
        </button>
        <button className="btn sm" disabled={final || step === n - 1} onClick={() => go(step + 1)} data-testid="demo-next">
          Siguiente
        </button>
        <button
          className="btn sm"
          onClick={() => {
            setOther(false);
            setFinal(false);
            setStep(0);
            setPlaying(true);
          }}
          data-testid="demo-play"
        >
          Reproducir
        </button>
        <button
          className={"btn sm" + (final && !other ? " primary" : "")}
          aria-pressed={final && !other}
          onClick={() => {
            setPlaying(false);
            setOther(false);
            setFinal(other || !final);
          }}
          data-testid="demo-final"
        >
          Ejemplo terminado
        </button>
        {demo.other && (
          <button
            className={"btn sm" + (other ? " primary" : "")}
            aria-pressed={other}
            onClick={() => {
              setPlaying(false);
              setFinal(true);
              setOther(!other);
            }}
            data-testid="demo-other"
          >
            Otro ejemplo
          </button>
        )}
        {final && demo.zones && (
          <button
            className={"btn sm" + (zones ? " primary" : "")}
            aria-pressed={zones}
            onClick={() => setZones(!zones)}
            data-testid="demo-zones"
          >
            Nombres de las zonas
          </button>
        )}
      </div>
    </div>
  );
}

function StageArt({ stage, active, final, ink }: { stage: Stage; active: boolean; final: boolean; ink?: string }) {
  // En el ejemplo terminado la construcción casi desaparece.
  const faint = stage.faint ? (final ? 0.18 : 0.45) : 1;
  return (
    <g>
      {stage.art && <g className={active ? "demo-fill" : undefined} dangerouslySetInnerHTML={{ __html: stage.art }} />}
      {stage.fill?.map((f, i) => (
        <path key={i} d={f.d} className={active ? "demo-fill" : undefined} fill="currentColor" fillOpacity={f.o} stroke="none" />
      ))}
      {stage.d.map((d, i) => (
        <path
          key={i}
          d={d}
          pathLength={1}
          className={active ? "demo-stroke" : undefined}
          style={active ? { animationDelay: `${Math.min(i * 0.35, 1.4)}s` } : undefined}
          fill="none"
          stroke={ink ?? (active ? "var(--ws, #7c5cff)" : "currentColor")}
          strokeOpacity={ink && !active ? 0.4 : faint}
          strokeWidth={ink ? (active ? 1.3 : 0.9) : stage.faint ? 1.5 : 2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </g>
  );
}

export function Mistakes({ demo }: { demo: Demo }) {
  const art = (d: string, label: string, tones?: string) =>
    tones ? (
      <svg viewBox="0 0 150 100" role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: tones }} />
    ) : (
      <svg viewBox="0 0 150 100" role="img" aria-label={label}>
        <path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  return (
    <div data-testid="mistakes">
      {demo.mistakes.map((m) => (
        <div key={m.badText} className="school-mistake">
          <figure className="bad">
            {art(m.bad, m.badText, m.badArt)}
            <figcaption>✕ {m.badText}</figcaption>
          </figure>
          <figure className="good">
            {art(m.good, m.goodText, m.goodArt)}
            <figcaption>✓ {m.goodText}</figcaption>
          </figure>
        </div>
      ))}
    </div>
  );
}

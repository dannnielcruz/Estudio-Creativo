import { RotoSection } from "./Roto";
import { SilenceSection, VerticalSection } from "./auto/AutoSections";
import { TypographyPanel, applyParagraph, keepCaret, paragraphValue, type Caret, type TextPatch } from "../components/TypographyPanel";
import { StyledTextarea } from "../components/StyledTextarea";
import { FontSelect } from "../components/FontSelect";
import { previewText } from "../textPreview";
import { APP_INTER, SYSTEM_INTER, styleRange, type TextRun } from "@estudio/document";
import { useEffect, useState } from "react";
import { NumberInput } from "../components/NumberInput";
import { fxChains } from "./audioFx";
import {
  VIDEO_FPS, fpsLabel, presetsFromJson, presetsToJson, BLEND_MODES, DEFAULT_CHROMA, NEUTRAL_AUDIOFX, type ClipAudioFx, BUILTIN_PRESETS, RANGES, applyPreset, defaultAdjustments, findClip, formatTimecode, getVideo, isNeutral, normalizeAdjustments, projectDuration,
  setAdjustment, shakeAmount, RAMP_PRESETS, addRampPoint, moveRampPoint, clipSpeed, clipValue, curveValue, isClipAnimated, type TimeCurve, type VTransitionType, type ClipChroma, type ClipProp, type Adjustments, type NumericAdjustment, type VClip,
} from "@estudio/document";
import { useApp } from "../store";
import { pickFiles, saveFile } from "../platform";
import { useDevelop } from "../developStore";
import { Section } from "../components/Panels";
import { AdjSlider, ColorOpsPanel, CurveEditor, HslPanel, LevelsPanel, Slider, WheelsPanel } from "../components/RevealPanels";
import { Icon } from "../components/Icon";
import { addAdjustment, applyClipLut, cancelStabilize, stabilizeClip, endPatch, importLut, patchClip, patchTitle, reverseSelected, setClipProp, setFps, setSpeed, setSpeedCurve, setTransition, toggleClipAnim, useVideo, openClipSequence, unnestSelected } from "./videoStore";
import { cancelTracking, followPoint } from "./trackStore";
import { ColorControl } from "../color";
import { textColorTarget, useTextColorTarget } from "../textColor";
import { BeatSection, CaptionSection, MotionSection, ZoomSection } from "./ReelPanels";
import { TRANSITIONS } from "./transitions";

const FONTS = [APP_INTER, SYSTEM_INTER, "Georgia, serif", "'Courier New', monospace", "Impact, sans-serif", "'Trebuchet MS', sans-serif", "'Times New Roman', serif"];

/** Control animable: cronómetro activa la animación; el rombo agrega/quita un fotograma en el cabezal. */
function AnimSlider({ clip, k, label, min, max, step = 1, digits = 0, reset, scale = 1 }: { clip: VClip; k: ClipProp; label: string; min: number; max: number; step?: number; digits?: number; reset: number; scale?: number }) {
  const time = useVideo((s) => s.time);
  const anim = isClipAnimated(clip, k);
  const keyHere = anim && (clip.keys![k] ?? []).some((f) => Math.abs(f.t - (time - clip.start)) < 0.5 / getVideo(useApp.getState().doc!).fps);
  return (
    <div className="anim-row">
      <button className={"mo-watch" + (anim ? " on" : "")} title={anim ? "Quitar animación (conserva el valor actual)" : "Animar con fotogramas clave"} aria-pressed={anim}
        data-testid={"anim-" + k} onClick={() => toggleClipAnim(clip.id, k, false)}><Icon name="stopwatch" size={14} /></button>
      <div className="anim-slider">
        <Slider id={k} label={label} value={clipValue(clip, k, time) * scale} min={min} max={max} step={step} digits={digits} reset={reset * scale}
          onChange={(n) => setClipProp(clip.id, k, n / scale, true)} onDone={() => endPatch(label)} />
      </div>
      <button className={"mo-key" + (keyHere ? " on" : "")} disabled={!anim} title="Agregar o quitar fotograma clave aquí" data-testid={"key-" + k}
        onClick={() => toggleClipAnim(clip.id, k, true)}>◆</button>
    </div>
  );
}

const sameCurve = (a: TimeCurve | undefined, b: TimeCurve | null) => (a?.length ?? 0) === (b?.length ?? 0) && (a ?? []).every((p, i) => Math.abs(p[0] - b![i][0]) < 0.01 && Math.abs(p[1] - b![i][1]) < 0.01);

/** Editor de la curva de tiempo: la diagonal es velocidad constante; arrastra los puntos para hacer rampas. */
function TimeCurveEditor({ clip }: { clip: VClip }) {
  const W = 200, H = 120, P = 12;
  const pts = clip.curve!;
  const px = (x: number) => P + x * (W - 2 * P), py = (y: number) => H - P - y * (H - 2 * P);
  const path = Array.from({ length: 61 }, (_, i) => { const x = i / 60; return `${i ? "L" : "M"}${px(x).toFixed(1)},${py(curveValue(pts, x)).toFixed(1)}`; }).join(" ");
  const drag = (idx: number) => (e: React.PointerEvent<SVGCircleElement>) => {
    const svg = e.currentTarget.ownerSVGElement!; e.currentTarget.setPointerCapture(e.pointerId);
    let cur = pts;
    const move = (ev: PointerEvent) => {
      const r = svg.getBoundingClientRect();
      cur = moveRampPoint(cur, idx, (((ev.clientX - r.left) / r.width) * W - P) / (W - 2 * P), 1 - (((ev.clientY - r.top) / r.height) * H - P) / (H - 2 * P));
      setSpeedCurve(clip.id, cur, true);
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); endPatch("Remapeo de tiempo"); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };
  return (
    <>
      <svg className="time-curve" width={W} height={H} viewBox={`0 0 ${W} ${H}`} data-testid="time-curve" role="img" aria-label="Curva de remapeo de tiempo">
        <rect x={P} y={P} width={W - 2 * P} height={H - 2 * P} fill="none" stroke="var(--line, #888)" strokeOpacity={0.4} />
        <line x1={px(0)} y1={py(0)} x2={px(1)} y2={py(1)} stroke="var(--line, #888)" strokeOpacity={0.5} strokeDasharray="3 3" />
        <path d={path} fill="none" stroke="var(--accent, #6aa)" strokeWidth={2} />
        {pts.map((p, i) => <circle key={i} cx={px(p[0])} cy={py(p[1])} r={7} fill="var(--accent, #6aa)" stroke="#fff" strokeWidth={1.5} style={{ cursor: "move", touchAction: "none" }} data-testid={"curve-handle-" + i} onPointerDown={drag(i)} />)}
      </svg>
      <div className="row">
        <button className="btn sm" data-testid="curve-add" disabled={pts.length >= 6} onClick={() => setSpeedCurve(clip.id, addRampPoint(pts, (x) => curveValue(pts, x)))}>Añadir punto</button>
        <button className="btn sm" data-testid="curve-remove" disabled={pts.length <= 1} onClick={() => setSpeedCurve(clip.id, pts.slice(0, -1))}>Quitar punto</button>
      </div>
    </>
  );
}

function ClipSlider({ clip, k, label, min, max, step = 1, digits = 0, reset, scale = 1 }: { clip: VClip; k: "volume" | "fadeIn" | "fadeOut"; label: string; min: number; max: number; step?: number; digits?: number; reset: number; scale?: number }) {
  return <Slider id={k} label={label} value={clip[k] * scale} min={min} max={max} step={step} digits={digits} reset={reset * scale}
    onChange={(n) => patchClip(clip.id, { [k]: n / scale } as Partial<VClip>, true)} onDone={() => endPatch(label)} />;
}

const COLOR_KEYS: [NumericAdjustment, string, number?][] = [
  ["exposure", "Exposición", 0.05], ["contrast", "Contraste"], ["highlights", "Luces"], ["shadows", "Sombras"],
  ["temperature", "Temperatura"], ["tint", "Tinte"], ["saturation", "Saturación"], ["vibrance", "Intensidad"], ["vignette", "Viñeta"],
];

function LutControls({ clip }: { clip: VClip }) {
  const luts = useApp((st) => (st.doc ? getVideo(st.doc).luts : undefined)) ?? {};
  const entries = Object.entries(luts);
  return (
    <div className="vid-lut">
      <label className="opt-line"><span>LUT de color</span>
        <select aria-label="LUT de color" data-testid="lut-select" value={clip.lut?.id ?? ""} onChange={(e) => applyClipLut(clip.id, e.target.value ? { id: e.target.value, amount: clip.lut?.amount ?? 1 } : null)}>
          <option value="">Ninguna</option>
          {entries.map(([id, l]) => <option key={id} value={id}>{l.name}</option>)}
        </select>
      </label>
      {clip.lut && <Slider id="lut-amount" label="Intensidad de la LUT" value={Math.round(clip.lut.amount * 100)} min={0} max={100} step={1} digits={0}
        onChange={(n) => applyClipLut(clip.id, { id: clip.lut!.id, amount: n / 100 }, true)} onDone={() => endPatch("LUT de color")} />}
      <button className="btn sm" data-testid="lut-import" onClick={async () => { const f = (await pickFiles(".cube,text/plain"))[0]; if (f) await importLut(clip.id, f); }}>Importar LUT (.cube)</button>
    </div>
  );
}

/** Preajustes propios, compartidos con Revelado; se pueden llevar a otro equipo como archivo. */
function UserPresets({ adj, apply }: { adj: Adjustments; apply: (a: Adjustments) => void }) {
  const { presets, savePreset, deletePreset, addPresets } = useDevelop();
  const [name, setName] = useState("");
  const exportAll = () =>
    saveFile({
      blob: new Blob([presetsToJson(presets)], { type: "application/json" }),
      defaultName: "preajustes.json",
      filterName: "Preajustes",
      extensions: ["json"],
    });
  const importFile = async () => {
    const f = (await pickFiles(".json,application/json"))[0];
    if (!f) return;
    try {
      const list = presetsFromJson(await f.text());
      addPresets(list);
      useApp.getState().toast(`${list.length} preajustes importados`);
    } catch {
      useApp.getState().toast("Ese archivo no tiene preajustes de Estudio");
    }
  };
  return (
    <div className="vid-userpresets" data-testid="video-presets">
      <div className="vid-presetrow">
        {presets.map((p) => (
          <span key={p.id} className="chipbtn-group">
            <button className="chipbtn" onClick={() => apply(normalizeAdjustments(p.adjustments))}>
              {p.name}
            </button>
            <button className="chipbtn" aria-label={`Borrar preajuste ${p.name}`} onClick={() => deletePreset(p.id)}>
              ×
            </button>
          </span>
        ))}
      </div>
      <div className="vid-presetrow">
        <input
          aria-label="Nombre del preajuste"
          placeholder="Nombre del preajuste"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button
          className="btn sm"
          data-testid="video-preset-save"
          disabled={isNeutral(adj)}
          onClick={() => {
            savePreset(name, adj);
            setName("");
          }}
        >
          Guardar
        </button>
      </div>
      <div className="vid-presetrow">
        <button className="btn sm" data-testid="video-preset-export" disabled={!presets.length} onClick={exportAll}>
          Exportar
        </button>
        <button className="btn sm" data-testid="video-preset-import" onClick={importFile}>
          Importar
        </button>
      </div>
    </div>
  );
}

function ColorSection({ clip, open = false }: { clip: VClip; open?: boolean }) {
  const adj = clip.adjustments ?? defaultAdjustments();
  const set = (next: Adjustments, live: boolean) => {
    const a = isNeutral(next) ? undefined : next;
    if (live) patchClip(clip.id, { adjustments: a }, true); else patchClip(clip.id, { adjustments: a }, false, "Color");
  };
  return (
    <Section title="Color" defaultOpen={open}>
      <div className="vid-presetrow">
        {BUILTIN_PRESETS.slice(0, 6).map((p) => <button key={p.id} className="chipbtn" onClick={() => set(applyPreset(adj, p), false)}>{p.name}</button>)}
      </div>
      {COLOR_KEYS.map(([k, label, step]) => {
        const [min, max] = RANGES[k];
        return <Slider key={k} id={k} label={label} value={adj[k]} min={min} max={max} step={step ?? 1} digits={step ? 2 : 0}
          onChange={(n) => set(setAdjustment(adj, k, n), true)} onDone={() => endPatch("Color")} />;
      })}
      <ColorGrade adj={adj} set={set} />
      <UserPresets adj={adj} apply={(a) => set(a, false)} />
      <LutControls clip={clip} />
      <button className="btn sm" disabled={!clip.adjustments} onClick={() => set(normalizeAdjustments(defaultAdjustments()), false)}>Restablecer color</button>
    </Section>
  );
}

const HUE_TRACK = "linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)";

/** Las herramientas de color de Revelado, aplicadas al clip. */
function ColorGrade({ adj, set }: { adj: Adjustments; set(next: Adjustments, live: boolean): void }) {
  const sp = { adj, set, done: () => endPatch("Color") };
  const part = (id: string, title: string, body: React.ReactNode) => (
    <details className="vid-grade" data-testid={`clip-${id}`}>
      <summary>{title}</summary>
      {body}
    </details>
  );
  return (
    <>
      {part("primary", "Ruedas de color", <WheelsPanel {...sp} />)}
      {part("wheels", "Sombras y luces", <>
        <AdjSlider k="toneShadowHue" label="Sombras: tono" {...sp} track={HUE_TRACK} />
        <AdjSlider k="toneShadowSat" label="Sombras: intensidad" {...sp} />
        <AdjSlider k="toneHighHue" label="Luces: tono" {...sp} track={HUE_TRACK} />
        <AdjSlider k="toneHighSat" label="Luces: intensidad" {...sp} />
      </>)}
      {part("curves", "Curvas", <CurveEditor {...sp} />)}
      {part("mixer", "Mezclador de color", <HslPanel {...sp} />)}
      {part("levels", "Niveles y degradado", <LevelsPanel {...sp} />)}
      {part("selective", "Color selectivo y reemplazar", <ColorOpsPanel {...sp} />)}
      {part("detail", "Ruido y nitidez", <>
        <AdjSlider k="denoise" label="Reducir ruido" {...sp} />
        <AdjSlider k="sharpen" label="Nitidez" {...sp} />
      </>)}
    </>
  );
}

const BLEND_LABELS: Record<string, string> = {
  normal: "Normal", multiply: "Multiplicar", screen: "Trama", overlay: "Superponer", darken: "Oscurecer", lighten: "Aclarar", "color-dodge": "Sobreexponer color",
  "color-burn": "Subexponer color", "hard-light": "Luz fuerte", "soft-light": "Luz suave", difference: "Diferencia", exclusion: "Exclusión", hue: "Tono",
  saturation: "Saturación", color: "Color", luminosity: "Luminosidad",
};

/** Mezcla con las pistas de abajo, recorte de bordes y croma (pantalla verde). */
function CompositeSection({ clip }: { clip: VClip }) {
  const crop = clip.crop ?? { l: 0, t: 0, r: 0, b: 0 };
  const sides: [keyof typeof crop, string][] = [["l", "Izquierda"], ["r", "Derecha"], ["t", "Arriba"], ["b", "Abajo"]];
  const setCrop = (k: keyof typeof crop, pct: number, live: boolean) => {
    const next = { ...crop, [k]: pct / 100 };
    const empty = !next.l && !next.r && !next.t && !next.b;
    patchClip(clip.id, { crop: empty ? undefined : next }, live, "Recortar clip");
  };
  const ch = clip.chroma;
  const setChroma = (patch: Partial<ClipChroma> | null, live = false) => patchClip(clip.id, { chroma: patch ? { ...(ch ?? DEFAULT_CHROMA), ...patch } : undefined }, live, "Croma");
  return (
    <Section title="Mezcla, recorte y croma" defaultOpen={false}>
      <label className="opt-line"><span>Mezcla</span>
        <select value={clip.blend ?? "normal"} data-testid="clip-blend" onChange={(e) => patchClip(clip.id, { blend: e.target.value === "normal" ? undefined : (e.target.value as VClip["blend"]) }, false, "Mezcla del clip")}>
          {BLEND_MODES.map((b) => <option key={b} value={b}>{BLEND_LABELS[b] ?? b}</option>)}
        </select></label>
      {sides.map(([k, label]) => (
        <Slider key={k} id={"crop-" + k} label={"Recorte: " + label} value={Math.round(crop[k] * 100)} min={0} max={90} onChange={(n) => setCrop(k, n, true)} onDone={() => endPatch("Recortar clip")} />
      ))}
      <label className="opt-line"><span>Croma (pantalla verde)</span>
        <input type="checkbox" checked={!!ch} data-testid="chroma-on" onChange={(e) => setChroma(e.target.checked ? {} : null)} /></label>
      {ch && (
        <>
          <div className="opt-line"><span>Color a quitar</span>
            <ColorControl label="Color a quitar" testid="chroma-color" value={ch.color} onChange={(c) => setChroma({ color: c }, true)} onCommit={() => endPatch("Croma")} /></div>
          <Slider id="chroma-tol" label="Tolerancia" value={Math.round(ch.tolerance * 100)} min={0} max={100} onChange={(n) => setChroma({ tolerance: n / 100 }, true)} onDone={() => endPatch("Croma")} />
          <Slider id="chroma-soft" label="Suavizado" value={Math.round(ch.softness * 100)} min={0} max={100} onChange={(n) => setChroma({ softness: n / 100 }, true)} onDone={() => endPatch("Croma")} />
        </>
      )}
    </Section>
  );
}

/** Estabilización: mide la sacudida de la cámara y la compensa; el recorrido queda guardado en el clip. */
function StabilizeSection({ clip }: { clip: VClip }) {
  const [busy, setBusy] = useState<number | null>(null);
  const st = clip.stabilize;
  const run = async () => { setBusy(0); try { await stabilizeClip(clip.id, setBusy); } finally { setBusy(null); } };
  const shake = st ? shakeAmount(st.track, st.smooth) : null;
  return (
    <Section title="Estabilizar" defaultOpen={false}>
      {busy !== null ? (
        <>
          <div className="vid-progress" data-testid="stab-progress" aria-label="Analizando"><div style={{ width: `${Math.round(busy * 100)}%` }} /><span>Analizando {Math.round(busy * 100)} %</span></div>
          <button className="btn sm" onClick={cancelStabilize}>Cancelar análisis</button>
        </>
      ) : (
        <button className="btn sm" data-testid="stab-run" onClick={run}>{st ? "Analizar de nuevo" : "Analizar y estabilizar"}</button>
      )}
      {st && (
        <>
          <Slider id="stab-smooth" label="Suavizado" value={st.smooth} min={0} max={100} onChange={(n) => patchClip(clip.id, { stabilize: { ...st, smooth: n } }, true)} onDone={() => endPatch("Suavizado de estabilización")} />
          <label className="opt-line"><span>Ampliar para ocultar bordes</span>
            <input type="checkbox" checked={st.crop} data-testid="stab-crop" onChange={(e) => patchClip(clip.id, { stabilize: { ...st, crop: e.target.checked } }, false, "Estabilización: bordes")} /></label>
          {shake && <span className="hint small" data-testid="stab-shake">Temblor medido: {shake.before.toFixed(2)} % del cuadro → {shake.after.toFixed(2)} % tras estabilizar.</span>}
          <button className="link" onClick={() => patchClip(clip.id, { stabilize: undefined }, false, "Quitar estabilización")}>Quitar estabilización</button>
        </>
      )}
      <span className="hint small">Corrige el temblor de la cámara (desplazamiento). No corrige giro ni distorsión de obturador.</span>
    </Section>
  );
}

/** Seguir un punto del video y pegarle un título o una imagen. */
function TrackSection({ clip }: { clip: VClip }) {
  const doc = useApp((s) => s.doc)!;
  const pick = useVideo((s) => s.trackPick), busy = useVideo((s) => s.tracking);
  const [target, setTarget] = useState("");
  const v = getVideo(doc);
  const others = v.tracks.filter((t) => t.kind === "video" && !t.clips.some((c) => c.id === clip.id)).flatMap((t) => t.clips)
    .filter((c) => c.start < clip.start + clip.duration && clip.start < c.start + c.duration);
  const chosen = others.some((c) => c.id === target) ? target : others[0]?.id ?? "";
  return (
    <Section title="Seguimiento" defaultOpen={false}>
      {busy !== null ? (
        <>
          <div className="vid-progress" data-testid="track-progress" aria-label="Siguiendo"><div style={{ width: `${Math.round(busy * 100)}%` }} /><span>Siguiendo {Math.round(busy * 100)} %</span></div>
          <button className="btn sm" onClick={cancelTracking}>Cancelar</button>
        </>
      ) : (
        <button className={`btn sm${pick === clip.id ? " active" : ""}`} data-testid="track-start" onClick={() => useVideo.getState().set({ trackPick: pick === clip.id ? null : clip.id })}>
          {pick === clip.id ? "Cancelar" : clip.tracker ? "Elegir otro punto" : "Elegir punto a seguir"}
        </button>
      )}
      {clip.tracker && busy === null && (
        <>
          {others.length ? (
            <>
              <label className="opt-line"><span>Que lo siga</span>
                <select data-testid="track-target" value={chosen} onChange={(e) => setTarget(e.target.value)}>
                  {others.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select></label>
              <button className="btn sm" data-testid="track-apply" onClick={() => followPoint(clip.id, chosen)}>Pegar al punto</button>
            </>
          ) : <span className="hint small">Pon un título o una imagen en otra pista, a la vez que este clip, para pegarlo al punto.</span>}
          <button className="link" onClick={() => patchClip(clip.id, { tracker: undefined }, false, "Quitar seguimiento")}>Quitar seguimiento</button>
        </>
      )}
      <span className="hint small">Lleva el cabezal a un fotograma donde se vea bien y pulsa una esquina o un detalle marcado. No sigue giros ni cambios grandes de tamaño.</span>
    </Section>
  );
}

/** Medidor de nivel de pico del clip (solo vive mientras suena). */
function LevelMeter({ id }: { id: string }) {
  const [lvl, setLvl] = useState(0);
  useEffect(() => {
    let raf = 0, hold = 0;
    const tick = () => { const v = fxChains.get(id)?.level() ?? 0; hold = Math.max(v, hold * 0.92); setLvl(hold); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [id]);
  const db = lvl > 0.001 ? Math.round(20 * Math.log10(lvl)) : -60;
  return (
    <div className="opt-line" data-testid="level-meter" title="Nivel de pico del clip">
      <span>Nivel</span>
      <div style={{ flex: 1, height: 8, background: "var(--bg-3, #2a2a33)", borderRadius: "var(--r-control)", overflow: "hidden" }}>
        <div data-testid="level-bar" style={{ width: `${Math.round(Math.min(1, lvl) * 100)}%`, height: "100%", background: lvl > 0.9 ? "#ef4444" : lvl > 0.6 ? "#f59e0b" : "#22c55e" }} />
      </div>
      <b>{db <= -60 ? "−∞" : `${db} dB`}</b>
    </div>
  );
}

/** Ecualizador de tres bandas, compresor y balance del audio del clip. */
function AudioFxControls({ clip }: { clip: VClip }) {
  const fx = clip.audioFx ?? NEUTRAL_AUDIOFX;
  const set = (patch: Partial<ClipAudioFx>, live: boolean) => {
    const next = { ...fx, ...patch };
    patchClip(clip.id, { audioFx: next.low || next.mid || next.high || next.pan || next.comp || next.denoise ? next : undefined }, live, "Audio del clip");
  };
  const rows: [Exclude<keyof ClipAudioFx, "comp" | "denoise">, string, number, number, number][] = [["low", "Graves (dB)", -12, 12, 1], ["mid", "Medios (dB)", -12, 12, 1], ["high", "Agudos (dB)", -12, 12, 1], ["pan", "Balance (I ↔ D)", -100, 100, 1]];
  return (
    <>
      {rows.map(([k, label, min, max]) => (
        <Slider key={k} id={"fx-" + k} label={label} value={k === "pan" ? Math.round(fx.pan * 100) : fx[k]} min={min} max={max} onChange={(n) => set({ [k]: k === "pan" ? n / 100 : n }, true)} onDone={() => endPatch("Audio del clip")} />
      ))}
      <Slider id="fx-comp" label="Compresor (%)" value={Math.round(fx.comp * 100)} min={0} max={100} onChange={(n) => set({ comp: n / 100 }, true)} onDone={() => endPatch("Audio del clip")} />
      <Slider id="fx-denoise" label="Reducir ruido (%)" value={Math.round((fx.denoise ?? 0) * 100)} min={0} max={100} onChange={(n) => set({ denoise: n / 100 }, true)} onDone={() => endPatch("Audio del clip")} />
      {!!fx.denoise && <span className="hint small">Quita zumbido, ventilador o siseo constantes. Al darle a reproducir se prepara unos segundos.</span>}
      <LevelMeter id={clip.id} />
    </>
  );
}

function TitleSection({ clip }: { clip: VClip }) {
  const t = clip.title!;
  const picked = useTextColorTarget(clip.id);
  const [panelSel, setPanelSel] = useState<Caret>(null);
  const caret: Caret = panelSel && { start: Math.min(panelSel.start, t.text.length), end: Math.min(panelSel.end, t.text.length) };
  const sel = caret ?? { start: 0, end: 0 };
  const setRuns = (runs: TextRun[] | undefined) => { endPatch("Editar título"); patchTitle(clip.id, { runs }); };
  const whole = (patch: TextPatch) => patchTitle(clip.id, patch);
  return (
    <Section title="Título">
      <StyledTextarea className="vid-text" rows={3} value={t} previewId={clip.id} onSel={setPanelSel} aria-label="Texto del título" data-testid="title-text" onChange={(e) => patchTitle(clip.id, { text: e.target.value }, true)} onLeave={() => endPatch("Editar título")}
        onRuns={(runs, live) => { if (!live) endPatch("Editar título"); patchTitle(clip.id, { runs }, live); }} onRunsEnd={() => endPatch("Editar título")} />
      <div className="opt-line"><span>Tipografía</span>
        <FontSelect value={t.fontFamily} extra={FONTS} testId="title-font" onChange={(fontFamily) => patchTitle(clip.id, { fontFamily })}
          onPreview={(css) => previewText([clip.id], css ? { fontFamily: css } : null)} /></div>
      <div className="grid2">
        <label className="opt">Tamaño <NumberInput min={8} max={600} value={t.fontSize} onValue={(fontSize) => patchTitle(clip.id, { fontSize })} /></label>
        <div className="opt">Color <ColorControl label="Color del título" value={picked?.color ?? (/^#[0-9a-f]{6}$/i.test(t.color) ? t.color : "#ffffff")} onChange={(c) => { const s = textColorTarget(clip.id); if (s) s.set(c, true); else patchTitle(clip.id, { color: c }, true); }} onCommit={() => endPatch("Editar título")} /></div>
      </div>
      <div className="row">
        <button className={"chip" + (t.bold ? " on" : "")} title="Negrita" onClick={() => patchTitle(clip.id, { bold: !t.bold, weight: undefined })}><b>N</b></button>
        <button className={"chip" + (t.italic ? " on" : "")} title="Cursiva" onClick={() => patchTitle(clip.id, { italic: !t.italic })}><i>K</i></button>
        <div className="seg sm" {...keepCaret}>{(["left", "center", "right"] as const).map((a) => <button key={a} className={paragraphValue(t, caret).align === a ? "on" : ""} onClick={() => applyParagraph(t, caret, { align: a, justify: "none" }, setRuns, whole)}>{a === "left" ? "Izq." : a === "center" ? "Centro" : "Der."}</button>)}</div>
      </div>
      <TypographyPanel value={t} sel={sel} caret={caret} onRuns={setRuns} box={false} basics onRange={(patch) => { endPatch("Editar título"); patchTitle(clip.id, { runs: styleRange(t, sel.start, sel.end, patch) }); }}
        onWhole={whole} />
      {t.plate ? (<>
        <div className="opt-line"><span>Color de la placa</span>
          <ColorControl label="Color de la placa" value={/^#[0-9a-f]{6}$/i.test(t.background ?? "") ? t.background! : "#000000"} onChange={(c) => patchTitle(clip.id, { background: c }, true)} onCommit={() => endPatch("Editar título")} /></div>
        <div className="grid2">
          <label className="opt">Ancho <NumberInput aria-label="Ancho de la placa" min={1} max={20000} value={Math.round(t.plate.width)} onValue={(width) => patchTitle(clip.id, { plate: { ...t.plate!, width } })} /></label>
          <label className="opt">Alto <NumberInput aria-label="Alto de la placa" min={1} max={20000} value={Math.round(t.plate.height)} onValue={(height) => patchTitle(clip.id, { plate: { ...t.plate!, height } })} /></label>
          <label className="opt">Esquinas <NumberInput min={0} max={10000} value={Math.round(t.plate.radius ?? 0)} onValue={(radius) => patchTitle(clip.id, { plate: { ...t.plate!, radius } })} /></label>
        </div>
      </>) : (
        <label className="opt-line"><span>Fondo</span>
          <span className="row"><input type="checkbox" checked={!!t.background} onChange={(e) => patchTitle(clip.id, { background: e.target.checked ? "rgba(0,0,0,.55)" : null })} /> Caja detrás del texto</span></label>
      )}
      <div className="vid-presetrow">
        <button className="chipbtn" onClick={() => patchClip(clip.id, { x: 0, y: 0 }, false, "Posición")}>Centro</button>
        <button className="chipbtn" onClick={() => patchClip(clip.id, { x: 0, y: -(useApp.getState().doc!.height * 0.32) }, false, "Posición")}>Arriba</button>
        <button className="chipbtn" onClick={() => patchClip(clip.id, { x: 0, y: useApp.getState().doc!.height * 0.32 }, false, "Posición")}>Abajo</button>
      </div>
    </Section>
  );
}

function TrDuration({ clip }: { clip: VClip }) {
  const tr = clip.transition!; const [d, setD] = useState(tr.duration);
  return <Slider label="Duración (s)" value={d} min={0.2} max={Math.max(0.3, Math.min(3, clip.duration * 0.9))} step={0.1} digits={1} reset={1}
    onChange={setD} onDone={() => { if (Math.abs(d - tr.duration) > 0.01) setTransition(clip.id, tr.type, d); }} />;
}

/** Capa de ajuste: solo color, cuánto se nota y sus fundidos; no tiene imagen ni sonido propios. */
function AdjustInspector({ clip, track }: { clip: VClip; track: string }) {
  const fps = getVideo(useApp.getState().doc!).fps;
  return (
    <>
      <Section title="Capa de ajuste">
        <input className="vid-name" value={clip.name} aria-label="Nombre del clip" onChange={(e) => patchClip(clip.id, { name: e.target.value }, true)} onBlur={() => endPatch("Renombrar clip")} />
        <div className="vid-facts">
          <div><span>Inicio</span><b>{formatTimecode(clip.start, fps)}</b></div>
          <div><span>Duración</span><b>{formatTimecode(clip.duration, fps)}</b></div>
          <div><span>Pista</span><b>{track}</b></div>
        </div>
        <p className="vid-help">Su color se aplica a todo lo que se ve debajo mientras dura. Muévela o recórtala como cualquier clip.</p>
        <AnimSlider clip={clip} k="opacity" label="Intensidad" min={0} max={100} reset={1} scale={100} />
      </Section>
      <ColorSection key={clip.id} clip={clip} open />
      <Section title="Fundidos" defaultOpen={false}>
        <ClipSlider clip={clip} k="fadeIn" label="Fundido de entrada (s)" min={0} max={Math.min(5, clip.duration)} step={0.1} digits={1} reset={0} />
        <ClipSlider clip={clip} k="fadeOut" label="Fundido de salida (s)" min={0} max={Math.min(5, clip.duration)} step={0.1} digits={1} reset={0} />
      </Section>
    </>
  );
}

export function Inspector() {
  const doc = useApp((s) => s.doc)!; const selected = useVideo((s) => s.selected);
  const v = getVideo(doc); const f = selected.length === 1 ? findClip(v, selected[0]) : null;
  if (selected.length > 1) return (
    <Section title="Selección">
      <p className="empty">{selected.length} clips seleccionados. Puedes moverlos, duplicarlos o borrarlos juntos.</p>
      <p className="vid-help">Para darles el mismo color a todos, ponles encima una capa de ajuste.</p>
      <button className="btn sm" data-testid="adjust-selection" onClick={addAdjustment}>Capa de ajuste sobre la selección</button>
    </Section>
  );
  if (!f) {
    return (
      <Section title="Proyecto">
        <div className="vid-facts">
          <div><span>Tamaño</span><b>{doc.width} × {doc.height}</b></div>
          <div><span>Duración</span><b>{formatTimecode(projectDuration(v), v.fps)}</b></div>
          <div><span>Clips</span><b>{v.tracks.reduce((n, t) => n + t.clips.length, 0)}</b></div>
        </div>
        <label className="opt-line"><span>Fotogramas por segundo</span>
          <select value={v.fps} onChange={(e) => setFps(+e.target.value)} data-testid="fps">{VIDEO_FPS.map((n) => <option key={n} value={n}>{fpsLabel(n)} fps</option>)}{!VIDEO_FPS.includes(v.fps) && <option value={v.fps}>{fpsLabel(v.fps)} fps</option>}</select></label>
        <p className="empty">Selecciona un clip en la línea de tiempo para ajustar su posición, audio, color o título.</p>
      </Section>
    );
  }
  const { clip, track } = f; const m = clip.mediaId ? v.media[clip.mediaId] : undefined;
  if (clip.kind === "adjust") return <AdjustInspector clip={clip} track={track.name} />;
  const visual = clip.kind !== "media" || m?.kind === "video" || m?.kind === "image";
  const sound = clip.kind === "sequence" || (!!m && m.kind !== "image" && m.hasAudio);
  const dissolveFrom = clip.transition;
  return (
    <>
      <Section title="Clip">
        <input className="vid-name" value={clip.name} aria-label="Nombre del clip" onChange={(e) => patchClip(clip.id, { name: e.target.value }, true)} onBlur={() => endPatch("Renombrar clip")} />
        <div className="vid-facts">
          <div><span>Inicio</span><b>{formatTimecode(clip.start, v.fps)}</b></div>
          <div><span>Duración</span><b>{formatTimecode(clip.duration, v.fps)}</b></div>
          <div><span>Pista</span><b>{track.name}</b></div>
        </div>
      </Section>
      {clip.kind === "sequence" && (
        <Section title="Secuencia">
          <p className="hint small">Un grupo de clips que se mueve y se ajusta como uno solo. Lo que cambies dentro se ve en todas sus copias.</p>
          <div className="btn-row">
            <button className="btn sm" data-testid="seq-open" onClick={() => openClipSequence(clip.id)}>Abrir y editar</button>
            <button className="btn sm" data-testid="seq-unnest" onClick={unnestSelected}>Deshacer secuencia</button>
          </div>
        </Section>
      )}
      {visual && (
        <Section title="Transformar">
          <AnimSlider clip={clip} k="opacity" label="Opacidad" min={0} max={100} reset={1} scale={100} />
          <AnimSlider clip={clip} k="scale" label="Escala" min={10} max={400} reset={1} scale={100} />
          <AnimSlider clip={clip} k="x" label="Posición X" min={-doc.width} max={doc.width} reset={0} />
          <AnimSlider clip={clip} k="y" label="Posición Y" min={-doc.height} max={doc.height} reset={0} />
          <AnimSlider clip={clip} k="rotation" label="Rotación" min={-180} max={180} reset={0} />
        </Section>
      )}
      {m && m.kind !== "image" && (
        <Section title="Velocidad">
          <div className="seg sm" data-testid="speed-presets">
            {[0.25, 0.5, 1, 2, 4].map((n) => <button key={n} className={Math.abs(clipSpeed(clip) - n) < 0.01 ? "on" : ""} data-testid={"speed-" + n} onClick={() => setSpeed(clip.id, n)}>{n}×</button>)}
          </div>
          <div className="row" style={{ gap: 6, margin: "6px 0" }}>
            <button className={"btn sm" + (clip.reverse ? " on" : "")} aria-pressed={!!clip.reverse} data-testid="reverse" title="Reproducir el tramo al revés (R)" onClick={() => reverseSelected(clip.id)}>⟲ Invertir</button>
          </div>
          <div className="seg sm" data-testid="curve-presets" style={{ flexWrap: "wrap" }}>
            {RAMP_PRESETS.map((c) => <button key={c.id} data-testid={"curve-" + c.id} className={sameCurve(clip.curve, c.curve) ? "on" : ""} onClick={() => setSpeedCurve(clip.id, c.curve)}>{c.label}</button>)}
          </div>
          {clip.curve?.length ? <TimeCurveEditor clip={clip} /> : null}
          <p className="vid-help">Rampas: la curva por debajo de la diagonal va en cámara lenta y por encima, rápido; el clip dura lo mismo.</p>
          <p className="vid-help">Cámara lenta o rápida. Al cambiarla, el clip dura más o menos en la línea de tiempo; el sonido cambia de velocidad sin cambiar de tono.</p>
        </Section>
      )}
      <Section title="Fundidos">
        <ClipSlider clip={clip} k="fadeIn" label="Fundido de entrada (s)" min={0} max={Math.min(5, clip.duration)} step={0.1} digits={1} reset={0} />
        <ClipSlider clip={clip} k="fadeOut" label="Fundido de salida (s)" min={0} max={Math.min(5, clip.duration)} step={0.1} digits={1} reset={0} />
        <p className="vid-help">Fundido a negro en el video y subida/bajada de volumen en el audio.</p>
      </Section>
      {sound && (
        <Section title="Audio">
          <AnimSlider clip={clip} k="volume" label="Volumen (%)" min={0} max={200} reset={1} scale={100} />
          <AudioFxControls clip={clip} />
        </Section>
      )}
      {(dissolveFrom || (visual && clip.kind !== "title")) && (
        <Section title="Transición" defaultOpen={!!dissolveFrom}>
          {dissolveFrom ? (
            <>
              <label className="opt-line"><span>Tipo</span>
                <select aria-label="Tipo de transición" data-testid="tr-type" value={dissolveFrom.type} onChange={(e) => setTransition(clip.id, e.target.value as VTransitionType, dissolveFrom.duration)}>
                  {TRANSITIONS.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select></label>
              <TrDuration key={clip.id + dissolveFrom.duration} clip={clip} />
              <div className="row"><button className="btn sm" onClick={() => setTransition(clip.id, null)}>Quitar</button></div>
            </>
          ) : <p className="empty">Ve a “Transiciones” para unir este clip con el anterior.</p>}
        </Section>
      )}
      {m && (m.kind === "video" || m.kind === "image") && <CompositeSection clip={clip} />}
      {clip.kind === "sequence" && <CompositeSection clip={clip} />}
      {sound && m && <SilenceSection clip={clip} />}
      {m && (m.kind === "video" || m.kind === "image") && <VerticalSection key={"vert-" + clip.id} clip={clip} />}
      {m && (m.kind === "video" || m.kind === "image") && <RotoSection clip={clip} />}
      {m && m.kind === "video" && <StabilizeSection clip={clip} />}
      {m && m.kind === "video" && <TrackSection key={"track-" + clip.id} clip={clip} />}
      {clip.kind === "title" && <TitleSection clip={clip} />}
      {clip.kind === "title" && <CaptionSection clip={clip} />}
      {visual && <MotionSection clip={clip} />}
      {m && (m.kind === "video" || m.kind === "image") && <ZoomSection clip={clip} />}
      {sound && <BeatSection key={clip.id} clip={clip} open={m?.kind === "audio"} />}
      {m && (m.kind === "video" || m.kind === "image") && <ColorSection clip={clip} />}
    </>
  );
}

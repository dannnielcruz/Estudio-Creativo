import { brandOf } from "@estudio/document";
import { useApp } from "../store";
import { BRUSH_PRESETS } from "../brushPresets";
import { applyTransform, cancelTransform, setTransformBox, useTransform } from "../transformOps";
import { scaleBox } from "../transformMath";

const Slider = ({ label, value, min, max, onChange, unit = "" }: { label: string; value: number; min: number; max: number; unit?: string; onChange(v: number): void }) => (
  <label className="opt">{label}
    <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(+e.target.value)} />
    <b>{value}{unit}</b>
  </label>
);

/** Barra de la transformación libre: ancho y alto en píxeles, proporción, giro y aplicar/cancelar. */
function TransformBar() {
  const box = useTransform((s) => s.box); const startBox = useTransform((s) => s.startBox); const keep = useTransform((s) => s.keep);
  if (!box || !startBox) return null;
  const setW = (w: number) => { if (w >= 1) setTransformBox({ ...box, w, h: keep ? box.h * (w / box.w) : box.h }); };
  const setH = (h: number) => { if (h >= 1) setTransformBox({ ...box, h, w: keep ? box.w * (h / box.h) : box.w }); };
  return (
    <div className="optionsbar transform-fields" data-testid="transform-bar">
      <b>Transformación libre</b>
      <label className="opt">Ancho<input type="number" min={1} value={Math.round(box.w)} data-testid="tf-w" onChange={(e) => setW(+e.target.value)} /> px
        <span className="hint small">({Math.round((box.w / startBox.w) * 100)}%)</span></label>
      <label className="opt" title="Mantener proporción"><input type="checkbox" checked={keep} data-testid="tf-keep" onChange={(e) => useTransform.getState().set({ keep: e.target.checked })} /> Proporción</label>
      <label className="opt">Alto<input type="number" min={1} value={Math.round(box.h)} data-testid="tf-h" onChange={(e) => setH(+e.target.value)} /> px
        <span className="hint small">({Math.round((box.h / startBox.h) * 100)}%)</span></label>
      <label className="opt">Giro<input type="number" min={-180} max={180} step={1} value={box.rot} data-testid="tf-rot" onChange={(e) => setTransformBox({ ...box, rot: +e.target.value })} /> °</label>
      <button className="btn sm" onClick={() => setTransformBox(scaleBox(startBox, 1, 1, true))} title="Volver a las medidas de partida">Restablecer</button>
      <button className="btn sm" onClick={cancelTransform} data-testid="tf-cancel" title="Esc">Cancelar</button>
      <button className="btn sm primary" onClick={applyTransform} data-testid="tf-apply" title="Enter">Aplicar</button>
      <span className="hint small">Mayús: proporción · Alt: desde el centro · fuera de una esquina: girar</span>
    </div>
  );
}

export function OptionsBar() {
  const transforming = useTransform((s) => s.active);
  if (transforming) return <TransformBar />;
  return <OptionsBarInner />;
}

function OptionsBarInner() {
  const editTarget = useApp((st) => st.editTarget);
  const { workspace, wsUi, options: o, setOptions, selection, setSelection, doc, activeLayerId, patchLayer, commit } = useApp();
  const tool = wsUi[workspace].tool;
  const brand = doc?.brand ? brandOf(doc) : null;
  const hints: Record<string, string> = {
    move: "Arrastra para mover la capa.",
    marquee: "Arrastra para seleccionar. Mayús suma, Alt resta, Mayús+Alt interseca. Supr borra lo seleccionado.",
    lasso: "Dibuja a mano alzada el contorno de la selección. Mayús suma, Alt resta.",
    wand: "Clic selecciona la zona contigua de color parecido. Mayús suma, Alt resta.",
    text: "Haz clic en el lienzo para añadir texto.",
    zoom: "Clic para acercar, Alt+clic para alejar.",
    hand: "Arrastra para mover la vista. También: barra espaciadora.",
    ruler: "Arrastra para medir: distancia, ángulo y desplazamientos (Mayús = ángulos de 45°). La medida se queda hasta la siguiente.",
    eyedropper: "Clic toma el color de la imagen como color principal; Alt+clic, como color de fondo.",
    bucket: "Clic rellena la zona contigua de la capa activa con el color principal.",
    gradient: "Arrastra para trazar el degradado del color principal al de fondo.",
    clone: "Alt+clic elige el origen; luego pinta para copiar esa zona.",
    spot: "Pinta sobre una mancha o grano: se rellena con lo que la rodea.",
    heal: "Alt+clic elige el origen; pinta: copia la textura pero conserva la luz y el color de destino.",
    redeye: "Clic o arrastra sobre la pupila roja para neutralizarla.",
    smudge: "Arrastra para difuminar y mezclar los colores.",
    dodge: "Arrastra para aclarar (esquivar) u oscurecer (quemar) la capa.",
    crop: "Arrastra el área a conservar y pulsa Enter.",
  };
  return (
    <div className="optionsbar">
      {tool === "move" && (<label className="opt"><input type="checkbox" checked={o.autoSelect} onChange={(e) => setOptions({ autoSelect: e.target.checked })} /> Seleccionar capa al hacer clic</label>)}
      {tool === "brush" && (<>
        <label className="opt">Preajuste
          <select value="" data-testid="brush-preset" onChange={(e) => { const p = BRUSH_PRESETS.find((x) => x.id === e.target.value); if (p) setOptions(p.opts); }}>
            <option value="">Elegir…</option>{BRUSH_PRESETS.map((p) => <option key={p.id} value={p.id} title={p.hint}>{p.name}</option>)}
          </select></label>
        <Slider label="Tamaño" value={o.brushSize} min={1} max={400} unit=" px" onChange={(v) => setOptions({ brushSize: v })} />
        <Slider label="Dureza" value={o.brushHardness} min={0} max={100} unit="%" onChange={(v) => setOptions({ brushHardness: v })} />
        <Slider label="Opacidad" value={o.brushOpacity} min={1} max={100} unit="%" onChange={(v) => setOptions({ brushOpacity: v })} />
        <Slider label="Espaciado" value={o.brushSpacing} min={1} max={100} unit="%" onChange={(v) => setOptions({ brushSpacing: v })} />
        <Slider label="Estabilizador" value={o.brushSmoothing} min={0} max={95} unit="%" onChange={(v) => setOptions({ brushSmoothing: v })} />
        <label className="opt"><input type="checkbox" checked={o.brushPressure} onChange={(e) => setOptions({ brushPressure: e.target.checked })} data-testid="brush-pressure" /> Presión del lápiz</label>
      </>)}
      {tool === "eraser" && (<>
        <Slider label="Tamaño" value={o.eraserSize} min={1} max={600} unit=" px" onChange={(v) => setOptions({ eraserSize: v })} />
        <Slider label="Opacidad" value={o.brushOpacity} min={1} max={100} unit="%" onChange={(v) => setOptions({ brushOpacity: v })} />
      </>)}
      {tool === "bucket" && (<>
        <Slider label="Tolerancia" value={o.bucketTolerance} min={0} max={128} onChange={(v) => setOptions({ bucketTolerance: v })} />
        <Slider label="Opacidad" value={o.brushOpacity} min={1} max={100} unit="%" onChange={(v) => setOptions({ brushOpacity: v })} />
      </>)}
      {(tool === "clone" || tool === "smudge" || tool === "dodge" || tool === "heal" || tool === "spot" || tool === "redeye") && (<>
        {tool === "dodge" && <div className="seg sm">
          {(["dodge", "burn"] as const).map((m) => <button key={m} className={o.dodgeMode === m ? "on" : ""} onClick={() => setOptions({ dodgeMode: m })}>{m === "dodge" ? "Esquivar" : "Quemar"}</button>)}
        </div>}
        <Slider label="Tamaño" value={o.retouchSize} min={2} max={400} unit=" px" onChange={(v) => setOptions({ retouchSize: v })} />
        <Slider label="Dureza" value={o.brushHardness} min={0} max={100} unit="%" onChange={(v) => setOptions({ brushHardness: v })} />
        <Slider label="Fuerza" value={o.retouchStrength} min={1} max={100} unit="%" onChange={(v) => setOptions({ retouchStrength: v })} />
      </>)}
      {tool === "gradient" && (<>
        <div className="seg sm">
          {(["linear", "radial"] as const).map((t) => <button key={t} className={o.gradientType === t ? "on" : ""} onClick={() => setOptions({ gradientType: t })}>{t === "linear" ? "Lineal" : "Radial"}</button>)}
        </div>
        <Slider label="Opacidad" value={o.brushOpacity} min={1} max={100} unit="%" onChange={(v) => setOptions({ brushOpacity: v })} />
      </>)}
      {tool === "text" && (<>
        <select value={o.fontFamily} onChange={(e) => setOptions({ fontFamily: e.target.value })} aria-label="Tipografía">
          {[...new Set([...(brand ? [brand.fonts.heading, brand.fonts.body] : []), "Inter, system-ui, sans-serif", "Georgia, serif", "'Courier New', monospace", "Impact, sans-serif", "'Trebuchet MS', sans-serif"])].map((f) => <option key={f} value={f}>{f.split(",")[0].replace(/'/g, "")}{brand && (f === brand.fonts.heading || f === brand.fonts.body) ? " · marca" : ""}</option>)}
        </select>
        <label className="opt">Tamaño <input type="number" min={6} max={800} value={o.fontSize} onChange={(e) => setOptions({ fontSize: +e.target.value })} /></label>
        <button className={"chip" + (o.bold ? " on" : "")} onClick={() => setOptions({ bold: !o.bold })}><b>N</b></button>
        <button className={"chip" + (o.italic ? " on" : "")} onClick={() => setOptions({ italic: !o.italic })}><i>K</i></button>
      </>)}
      {tool === "shape" && (<>
        <div className="seg sm">
          {(["rect", "ellipse", "line"] as const).map((t) => <button key={t} className={o.shapeType === t ? "on" : ""} onClick={() => setOptions({ shapeType: t })}>{t === "rect" ? "Rectángulo" : t === "ellipse" ? "Elipse" : "Línea"}</button>)}
        </div>
        <label className="opt">Relleno <input type="color" value={o.shapeFill} onChange={(e) => setOptions({ shapeFill: e.target.value })} /></label>
        <label className="opt">Borde <input type="color" value={o.shapeStroke} onChange={(e) => setOptions({ shapeStroke: e.target.value })} /></label>
        <Slider label="Grosor" value={o.shapeStrokeWidth} min={0} max={60} unit=" px" onChange={(v) => setOptions({ shapeStrokeWidth: v })} />
        {o.shapeType === "rect" && <Slider label="Esquinas" value={o.shapeRadius} min={0} max={200} unit=" px" onChange={(v) => setOptions({ shapeRadius: v })} />}
      </>)}
      {tool === "crop" && (
        <label className="opt">Proporción
          <select value={o.cropRatio} onChange={(e) => setOptions({ cropRatio: e.target.value as any })}>
            <option value="free">Libre</option><option value="1:1">1:1</option><option value="4:5">4:5</option><option value="16:9">16:9</option><option value="9:16">9:16</option>
          </select>
        </label>
      )}
      {tool === "wand" && <Slider label="Tolerancia" value={o.wandTolerance} min={0} max={128} onChange={(v) => setOptions({ wandTolerance: v })} />}
      {tool === "marquee" && doc && (<>
        <div className="seg sm">
          {(["rect", "ellipse"] as const).map((t) => <button key={t} className={o.marqueeShape === t ? "on" : ""} onClick={() => setOptions({ marqueeShape: t })} data-testid={"marquee-" + t}>{t === "rect" ? "Rectángulo" : "Elipse"}</button>)}
        </div>
        <button className="btn sm" onClick={() => setSelection({ x: 0, y: 0, width: doc.width, height: doc.height })}>Seleccionar todo</button>
        <button className="btn sm" disabled={!selection} onClick={() => setSelection(null)}>Deseleccionar</button>
        <button className="btn sm" disabled={!selection || !activeLayerId} onClick={() => clearSelection(commit, selection!, activeLayerId!)}>Borrar selección</button>
      </>)}
      {editTarget === "mask" && (tool === "brush" || tool === "eraser" || tool === "gradient") && <span className="chip on" data-testid="mask-mode">Editando la máscara · pincel claro muestra, oscuro oculta</span>}
      <span className="hint">{hints[tool] ?? ""}</span>
      {void patchLayer}
    </div>
  );
}

import { addAsset, updateLayer, type RasterLayer } from "@estudio/document";
import { createCanvas, getBitmap } from "../render";
import { maskCanvas } from "../selectionOps";
import { commitVersion } from "../raster";
import { blockSmart } from "../smartOps";

export function clearSelection(commit: ReturnType<typeof useApp.getState>["commit"], sel: { x: number; y: number; width: number; height: number }, layerId: string) {
  const st = useApp.getState();
  const l = st.doc?.layers.find((x) => x.id === layerId);
  if (!l || l.kind !== "raster") return st.toast("Selecciona una capa de pintura.", "error");
  if (l.locked) return st.toast("La capa está bloqueada.", "error");
  if (blockSmart(l)) return;
  const c = createCanvas(l.width, l.height); const ctx = c.getContext("2d")!;
  const cur = getBitmap((l as RasterLayer).assetId); if (cur) ctx.drawImage(cur, 0, 0, l.width, l.height);
  if (st.selMask) {
    // Con forma: se borra con la cobertura de la máscara (los bordes suaves borran a medias).
    ctx.save(); ctx.globalCompositeOperation = "destination-out";
    ctx.drawImage(maskCanvas(st.selMask), st.selMask.x - l.x, st.selMask.y - l.y);
    ctx.restore();
  } else ctx.clearRect(sel.x - l.x, sel.y - l.y, sel.width, sel.height);
  const a = commitVersion((l as RasterLayer).assetId, c, { x: sel.x - l.x, y: sel.y - l.y, width: sel.width, height: sel.height });
  commit("Borrar selección", (d) => updateLayer(addAsset(d, a), l.id, { assetId: a.id } as any));
}

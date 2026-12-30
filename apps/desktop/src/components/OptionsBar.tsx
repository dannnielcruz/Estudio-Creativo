import { fillFromSurroundings } from "../patchOps";
import { useTouch } from "../touch/touchStore";
import { allPatterns, definePattern, fillWithPattern, usePatterns } from "../patterns";
import { NumberInput } from "./NumberInput";
import { MIX_NAMES, WET_NAMES, type WetKind } from "../draw/wet";
import { TEXTURE_NAMES, TIP_NAMES, type BrushTexture, type BrushTip } from "../draw/brushEngine";
import { FontSelect } from "./FontSelect";
import { brandOf, type TextLayer } from "@estudio/document";
import { useApp } from "../store";
import { keepTextFocus, patchText, previewTextFont, useShownText } from "../textOps";
import { ToolModes } from "./Toolbar";
import { BrushMenus } from "../draw/BrushMenus";
import { applyTransform, cancelTransform, pushTransformStep, setTransformBox, useTransform } from "../transformOps";
import { scaleBox } from "../transformMath";

const Slider = ({ label, value, min, max, onChange, onDone, unit = "" }: { label: string; value: number; min: number; max: number; unit?: string; onChange(v: number): void; onDone?(): void }) => (
  <label className="opt">{label}
    <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(+e.target.value)} onPointerUp={onDone} onKeyUp={onDone} />
    <b>{value}{unit}</b>
  </label>
);

/** Tipografía, tamaño, negrita y cursiva. Usarlos no cierra la escritura en el lienzo (`data-text-style`). */
function TextOptions({ layer }: { layer: TextLayer | null }) {
  const o = useApp((s) => s.options); const setOptions = useApp((s) => s.setOptions);
  const shown = useShownText(layer);
  const set = (patch: Partial<TextLayer>, label: string) => { setOptions(patch as Parameters<typeof setOptions>[0]); if (layer) patchText(layer.id, patch, label); };
  const bold = shown?.bold ?? o.bold, italic = shown?.italic ?? o.italic;
  return (
    <div style={{ display: "contents" }} data-text-style onMouseDown={keepTextFocus}>
      <FontSelect value={shown?.fontFamily ?? o.fontFamily} onChange={(fontFamily) => set({ fontFamily }, "Tipografía")} testId="opt-font" onPreview={(css) => previewTextFont(layer?.id ?? null, css)} />
      <label className="opt">Tamaño <NumberInput min={6} max={800} value={Math.round(shown?.fontSize ?? o.fontSize)} onValue={(fontSize) => set({ fontSize }, "Tamaño de texto")} data-testid="opt-font-size" /></label>
      <button className={"chip" + (bold ? " on" : "")} aria-pressed={!!bold} data-testid="opt-bold" onClick={() => set({ bold: !bold, weight: undefined }, "Negrita")}><b>N</b></button>
      <button className={"chip" + (italic ? " on" : "")} aria-pressed={!!italic} data-testid="opt-italic" onClick={() => set({ italic: !italic }, "Cursiva")}><i>K</i></button>
      <span className="hint small">Clic: texto libre · arrastrar: cuadro</span>
    </div>
  );
}

/** Barra de la transformación libre: ancho y alto en píxeles, proporción, giro y aplicar/cancelar. */
function TransformBar() {
  const box = useTransform((s) => s.box); const startBox = useTransform((s) => s.startBox); const keep = useTransform((s) => s.keep);
  const floating = useTransform((s) => !!s.floating);
  if (!box || !startBox) return null;
  const setW = (w: number) => { if (w >= 1) setTransformBox({ ...box, w, h: keep ? box.h * (w / box.w) : box.h }); };
  const setH = (h: number) => { if (h >= 1) setTransformBox({ ...box, h, w: keep ? box.w * (h / box.h) : box.w }); };
  return (
    <div className="optionsbar transform-fields" data-testid="transform-bar">
      <b>{floating ? "Transformar selección" : "Transformación libre"}</b>
      <label className="opt">Ancho<NumberInput min={1} data-testid="tf-w" onFocus={pushTransformStep} value={Math.round(box.w)} onValue={setW} /> px
        <span className="hint small">({Math.round((box.w / startBox.w) * 100)}%)</span></label>
      <label className="opt" title="Mantener proporción"><input type="checkbox" checked={keep} data-testid="tf-keep" onChange={(e) => useTransform.getState().set({ keep: e.target.checked })} /> Proporción</label>
      <label className="opt">Alto<NumberInput min={1} data-testid="tf-h" onFocus={pushTransformStep} value={Math.round(box.h)} onValue={setH} /> px
        <span className="hint small">({Math.round((box.h / startBox.h) * 100)}%)</span></label>
      <label className="opt">Giro<NumberInput min={-180} max={180} step={1} data-testid="tf-rot" onFocus={pushTransformStep} value={box.rot} onValue={(rot) => setTransformBox({ ...box, rot })} /> °</label>
      <button className="btn sm" onClick={() => { pushTransformStep(); setTransformBox(scaleBox(startBox, 1, 1, true)); }} title="Volver a las medidas de partida">Restablecer</button>
      <button className="btn sm" onClick={cancelTransform} data-testid="tf-cancel" title="Esc">Cancelar</button>
      <button className="btn sm primary" onClick={applyTransform} data-testid="tf-apply" title="Enter">Aplicar</button>
      <span className="hint small kbd-hint">Mayús: proporción · Alt: desde el centro · fuera de una esquina: girar</span>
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
  const activeLayerObj = doc?.layers.find((l) => l.id === activeLayerId) ?? null;
  const activeTextL = activeLayerObj;
  const activeText = activeTextL?.kind === "text" ? activeTextL : null;
  const selRect = activeLayerObj?.kind === "shape" && activeLayerObj.shape === "rect" ? activeLayerObj : null;
  const isTouch = useTouch((s) => s.isTouch);
  const hints: Record<string, string> = {
    move: "Arrastra para mover la capa.",
    marquee: "Arrastra para seleccionar. Mayús suma, Alt resta, Mayús+Alt interseca. Supr borra lo seleccionado.",
    lasso: "Dibuja a mano alzada el contorno de la selección. Mayús suma, Alt resta.",
    polyLasso: "Haz clic en cada esquina. Cierra en el primer punto, con doble clic o Enter. ⌫ quita el último.",
    magLasso: "Haz clic y recorre el borde: el contorno se pega solo. Clic fija un punto, ⌫ lo quita. Cierra en el primero, con doble clic o Enter.",
    quickSelect: "Pinta sobre lo que quieres elegir: la selección se extiende hasta los bordes. Alt resta.",
    blurBrush: "Pinta para desenfocar.",
    sharpenBrush: "Pinta para enfocar.",
    sponge: "Pinta para subir o bajar el color.",
    patch: "Selecciona lo que sobra y arrástralo hasta una zona limpia.",
    patternStamp: "Pinta para estampar el patrón elegido.",
    historyBrush: "Pinta para recuperar cómo estaba la capa en el paso elegido.",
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
  if (isTouch)
    Object.assign(hints, {
      marquee: "Arrastra para seleccionar. Abajo: sumar, restar, cuadrado o desde el centro.",
      lasso: "Dibuja el contorno de la selección. Abajo: sumar o restar.",
      polyLasso: "Toca cada esquina y vuelve a tocar el primer punto para cerrar.",
      magLasso: "Toca y arrastra por el borde: el contorno se pega solo. Toca el primer punto para cerrar.",
      quickSelect: "Pinta sobre lo que quieres elegir. Abajo: restar.",
      wand: "Toca para elegir la zona de color parecido. Abajo: sumar o restar.",
      zoom: "Toca para acercar; con «Alejar», para alejar. También con dos dedos.",
      eyedropper: "Toca para tomar el color; con «Color de fondo», como fondo.",
      clone: "Toca «Elegir origen», marca el punto y luego pinta para copiar esa zona.",
      heal: "Toca «Elegir origen», marca el punto y pinta: copia la textura y conserva la luz.",
      ruler: "Arrastra para medir distancia y ángulo.",
    });
  return (
    <div className="optionsbar" ref={scrollCue}>
      <QuickMaskButtons />
      <ToolModes />
      {tool === "move" && (<label className="opt"><input type="checkbox" checked={o.autoSelect} onChange={(e) => setOptions({ autoSelect: e.target.checked })} /> Seleccionar capa al hacer clic</label>)}
      {tool === "move" && activeLayerObj && <Slider label="Opacidad de la capa" value={Math.round(activeLayerObj.opacity * 100)} min={0} max={100} unit="%" onChange={(v) => patchLayer(activeLayerObj.id, { opacity: v / 100 }, "Opacidad", true)} onDone={() => useApp.getState().endPreview("Opacidad")} />}
      {(tool === "brush" || tool === "eraser") && <BrushMenus brush={tool === "brush"} />}
      {tool === "brush" && (<>
        <Slider label="Tamaño" value={o.brushSize} min={1} max={400} unit=" px" onChange={(v) => setOptions({ brushSize: v })} />
        <label className="opt">Pintura
          <select value={o.brushWet} data-testid="brush-wet" onChange={(e) => setOptions({ brushWet: e.target.value as WetKind })}>{Object.entries(WET_NAMES).map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
        {o.brushWet !== "none" && <Slider label={MIX_NAMES[o.brushWet]} value={o.brushMix} min={0} max={100} unit="%" onChange={(v) => setOptions({ brushMix: v })} />}
        {o.brushWet === "none" && (<>
        <Slider label="Dureza" value={o.brushHardness} min={0} max={100} unit="%" onChange={(v) => setOptions({ brushHardness: v })} />
        <label className="opt">Punta
          <select value={o.brushTip} data-testid="brush-tip" onChange={(e) => setOptions({ brushTip: e.target.value as BrushTip })}>{Object.entries(TIP_NAMES).map(([id, n]) => <option key={id} value={id}>{n}</option>)}{o.brushTip.startsWith("abr:") && <option value={o.brushTip}>Importada</option>}</select></label>
        {o.brushTip !== "round" && <Slider label="Ángulo" value={o.brushAngle} min={-90} max={90} unit="°" onChange={(v) => setOptions({ brushAngle: v })} />}
        <Slider label="Dispersión" value={o.brushScatter} min={0} max={100} unit="%" onChange={(v) => setOptions({ brushScatter: v })} />
        <label className="opt">Textura
          <select value={o.brushTexture} data-testid="brush-texture" onChange={(e) => setOptions({ brushTexture: e.target.value as BrushTexture })}>{Object.entries(TEXTURE_NAMES).map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
        </>)}
        <Slider label="Opacidad" value={o.brushOpacity} min={1} max={100} unit="%" onChange={(v) => setOptions({ brushOpacity: v })} />
        {o.brushWet === "none" && <Slider label="Espaciado" value={o.brushSpacing} min={1} max={100} unit="%" onChange={(v) => setOptions({ brushSpacing: v })} />}
        <Slider label="Estabilizador" value={o.brushSmoothing} min={0} max={95} unit="%" onChange={(v) => setOptions({ brushSmoothing: v })} />
        <label className="opt"><input type="checkbox" checked={o.brushPressure} onChange={(e) => setOptions({ brushPressure: e.target.checked })} data-testid="brush-pressure" /> Presión del lápiz</label>
        <label className="opt"><input type="checkbox" checked={o.brushPressureOpacity} onChange={(e) => setOptions({ brushPressureOpacity: e.target.checked })} data-testid="brush-pressure-opacity" /> Presión en la opacidad</label>
        {(o.brushPressure || o.brushPressureOpacity) && <Slider label="Curva de presión" value={o.brushCurve} min={-100} max={100} onChange={(v) => setOptions({ brushCurve: v })} />}
      </>)}
      {tool === "eraser" && (<>
        <Slider label="Tamaño" value={o.eraserSize} min={1} max={600} unit=" px" onChange={(v) => setOptions({ eraserSize: v })} />
        <Slider label="Opacidad" value={o.brushOpacity} min={1} max={100} unit="%" onChange={(v) => setOptions({ brushOpacity: v })} />
      </>)}
      {tool === "bgEraser" && (<>
        <Slider label="Tamaño" value={o.eraserSize} min={1} max={600} unit=" px" onChange={(v) => setOptions({ eraserSize: v })} />
        <Slider label="Tolerancia" value={o.bgTolerance} min={1} max={128} onChange={(v) => setOptions({ bgTolerance: v })} />
        <Slider label="Dureza" value={o.brushHardness} min={0} max={100} unit="%" onChange={(v) => setOptions({ brushHardness: v })} />
        <span className="hint small">Quita el color que hay bajo el centro del pincel al empezar el trazo.</span>
      </>)}
      {tool === "magicEraser" && (<>
        <Slider label="Tolerancia" value={o.magicTolerance} min={0} max={128} onChange={(v) => setOptions({ magicTolerance: v })} />
        <label className="opt"><input type="checkbox" checked={o.magicContiguous} data-testid="magic-contiguous" onChange={(e) => setOptions({ magicContiguous: e.target.checked })} /> Solo contiguos</label>
        <span className="hint small">Clic: borra el color parecido (respeta la selección).</span>
      </>)}
      {tool === "bucket" && (<>
        <Slider label="Tolerancia" value={o.bucketTolerance} min={0} max={128} onChange={(v) => setOptions({ bucketTolerance: v })} />
        <Slider label="Cerrar huecos" value={o.bucketGap} min={0} max={20} unit=" px" onChange={(v) => setOptions({ bucketGap: v })} />
        <Slider label="Opacidad" value={o.brushOpacity} min={1} max={100} unit="%" onChange={(v) => setOptions({ brushOpacity: v })} />
      </>)}
      {(tool === "patternStamp" || tool === "historyBrush" || tool === "clone" || tool === "smudge" || tool === "dodge" || tool === "heal" || tool === "spot" || tool === "redeye" || tool === "blurBrush" || tool === "sharpenBrush" || tool === "sponge") && (<>
        {tool === "patternStamp" && <PatternPick />}
        {tool === "historyBrush" && <HistorySource />}
        {tool === "sponge" && <div className="seg sm">
          {(["desaturate", "saturate"] as const).map((m) => <button key={m} className={o.spongeMode === m ? "on" : ""} onClick={() => setOptions({ spongeMode: m })}>{m === "saturate" ? "Saturar" : "Desaturar"}</button>)}
        </div>}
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
      {tool === "text" && (<TextOptions layer={activeText} />)}
      {tool === "shape" && (<>
        <div className="seg sm">
          {(["rect", "ellipse", "line"] as const).map((t) => <button key={t} className={o.shapeType === t ? "on" : ""} onClick={() => setOptions({ shapeType: t })}>{t === "rect" ? "Rectángulo" : t === "ellipse" ? "Elipse" : "Línea"}</button>)}
        </div>
        <div className="opt">Relleno <ColorControl label="Relleno de la forma" value={o.shapeFill} onChange={(c) => setOptions({ shapeFill: c })} /></div>
        <div className="opt">Borde <ColorControl label="Borde de la forma" value={o.shapeStroke} onChange={(c) => setOptions({ shapeStroke: c })} /></div>
        <Slider label="Grosor" value={o.shapeStrokeWidth} min={0} max={60} unit=" px" onChange={(v) => setOptions({ shapeStrokeWidth: v })} />
        {(o.shapeType === "rect" || selRect) && (
          <Slider label="Esquinas" value={selRect ? selRect.radius : o.shapeRadius} min={0} max={200} unit=" px"
            onChange={(v) => { setOptions({ shapeRadius: v }); if (selRect) patchLayer(selRect.id, { radius: v } as Partial<typeof selRect>, "Esquinas", true); }}
            onDone={() => { if (selRect) useApp.getState().endPreview("Esquinas"); }} />
        )}
        {selRect && <span className="hint small">Edita la forma seleccionada</span>}
      </>)}
      {tool === "patch" && (<>
        <span className="seg sm" role="radiogroup" aria-label="Modo del parche">
          {([["patch", "Parche"], ["move", "Mover según contenido"]] as const).map(([v, l]) => (
            <button key={v} type="button" role="radio" aria-checked={o.patchMode === v} className={o.patchMode === v ? "on" : ""} data-testid={`patch-mode-${v}`} onClick={() => setOptions({ patchMode: v })}>{l}</button>
          ))}
        </span>
        <button className="btn sm" data-testid="content-fill" onClick={() => fillFromSurroundings()}>Rellenar según el entorno</button>
      </>)}
      {tool === "crop" && (
        <label className="opt">Proporción
          <select value={o.cropRatio} onChange={(e) => setOptions({ cropRatio: e.target.value as any })}>
            <option value="free">Libre</option><option value="original">Original</option>{["1:1", "3:2", "2:3", "4:3", "3:4", "5:4", "4:5", "16:9", "9:16"].map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>
      )}
      {tool === "quickSelect" && <Slider label="Tamaño" value={o.quickSize} min={4} max={300} unit=" px" onChange={(v) => setOptions({ quickSize: v })} />}
      {tool === "wand" && <label className="opt"><input type="checkbox" data-testid="wand-contiguous" checked={o.wandContiguous} onChange={(e) => setOptions({ wandContiguous: e.target.checked })} /> Solo zona contigua</label>}
      {(tool === "wand" || tool === "quickSelect") && <Slider label="Tolerancia" value={o.wandTolerance} min={0} max={128} onChange={(v) => setOptions({ wandTolerance: v })} />}
      {tool === "polyLasso" && <PolyLassoButtons />}
      {tool === "magLasso" && <MagLassoButtons />}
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
import { ColorControl } from "../color";
import { scrollCue } from "../chrome/scrollCue";
import { cancelPolyLasso, closePolyLasso, usePolyLasso } from "../polyLasso";
import { cancelMagLasso, closeMagLasso, useMagLasso } from "../magLasso";
import { exitQuickMask, useQuickMask } from "../quickMask";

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

/** Con un dedo no hay Enter ni Esc: botones para cerrar o descartar el lazo poligonal. */
function PolyLassoButtons() {
  const n = usePolyLasso((s) => s.pts.length);
  if (!n) return null;
  return (<>
    <button className="btn sm" data-testid="poly-close" disabled={n < 3} onClick={closePolyLasso}>Cerrar selección</button>
    <button className="btn sm" data-testid="poly-cancel" onClick={cancelPolyLasso}>Cancelar</button>
  </>);
}

function HistorySource() {
  const labels = useApp((s) => s.histLabels);
  const step = useApp((s) => s.options.historyStep);
  const setOptions = useApp((s) => s.setOptions);
  return (
    <label className="opt">Pintar desde <select data-testid="history-source" aria-label="Paso del historial" value={Math.min(step, Math.max(0, labels.length - 1))} onChange={(e) => setOptions({ historyStep: +e.target.value })}>
      {labels.map((l, i) => <option key={i} value={i}>{i + 1}. {l}</option>)}
    </select></label>
  );
}

function PatternPick() {
  const own = usePatterns((s) => s.own);
  const current = usePatterns((s) => s.current);
  const pick = usePatterns((s) => s.pick);
  return (
    <>
      <label className="opt">Patrón <select data-testid="pattern-pick" aria-label="Patrón" value={current} onChange={(e) => pick(e.target.value)}>
        {allPatterns(own).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select></label>
      <button className="btn sm" data-testid="pattern-define" onClick={definePattern}>Definir desde la selección</button>
      <button className="btn sm" data-testid="pattern-fill" onClick={fillWithPattern}>Rellenar</button>
    </>
  );
}

function MagLassoButtons() {
  const n = useMagLasso((s) => s.path.length);
  if (!n) return null;
  return (<>
    <button className="btn sm" data-testid="mag-close" disabled={n < 3} onClick={closeMagLasso}>Cerrar selección</button>
    <button className="btn sm" data-testid="mag-cancel" onClick={cancelMagLasso}>Cancelar</button>
  </>);
}

/** Aviso y salida de la máscara rápida (en tablet no hay teclado). */
function QuickMaskButtons() {
  const on = useQuickMask((s) => !!s.cover);
  if (!on) return null;
  return (<>
    <span className="chip on" data-testid="quickmask-chip">Máscara rápida · negro protege, blanco selecciona</span>
    <button className="btn sm primary" data-testid="quickmask-apply" onClick={() => exitQuickMask()}>Convertir en selección</button>
    <button className="btn sm" data-testid="quickmask-cancel" onClick={() => exitQuickMask(false)}>Descartar</button>
  </>);
}

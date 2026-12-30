import { useEffect, useLayoutEffect, useRef } from "react";
import { isRich, updateLayer, type TextLayer } from "@estudio/document";
import { useApp } from "../store";
import { viewDelta, viewPoint } from "../viewRotate";
import { fontString, textMetrics } from "../render";
import { useTransform } from "../transformOps";
import { RichTextInput, selectedRange } from "./RichTextInput";
import { TextStyleBar } from "./TextStyleBar";
import { TEXT_CONTROLS } from "../textFocus";
import { finishTextEdit, resizeTextBox, scaleTextBox, setEditingText, useTextEdit, useTextPreview, withTextPreview } from "../textOps";

interface View { zoom: number; panX: number; panY: number; rot?: number }

/**
 * Escritura de texto directamente sobre el lienzo + marco con tiradores para cambiar el ancho del cuadro.
 * Se coloca dentro del visor (mismo origen que el lienzo) y usa la vista (zoom y desplazamiento) para ubicarse.
 */
export function TextEditor({ view, showFrame, frameId }: { view: View; showFrame: boolean; frameId?: string | null }) {
  const editId = useTextEdit((s) => s.id); const draft = useTextEdit((s) => s.draft);
  const activeId = useApp((s) => frameId !== undefined ? frameId : s.activeLayerId);
  const layer = useApp((s) => { const id = useTextEdit.getState().id ?? (frameId !== undefined ? frameId : s.activeLayerId); const l = s.doc?.layers.find((x) => x.id === id); return l && l.kind === "text" ? l : null; });
  const ta = useRef<HTMLTextAreaElement>(null);
  const rich = useRef<HTMLDivElement>(null);
  const styled = !!layer && isRich(layer);
  // Al recorrer la lista de fuentes, el marco y el cursor siguen a la fuente bajo el puntero; las letras las pinta el lienzo.
  const trying = useTextPreview((s) => !!layer && s.ids.includes(layer.id) && s.patch);
  const transforming = useTransform((s) => s.active);
  /** Termina de escribir y pasa a Mover para poder girar, mover o transformar el texto recién creado. */
  const done = (keepEmpty = false) => { finishTextEdit(keepEmpty); const st = useApp.getState(); if (st.wsUi[st.workspace].tool === "text") st.setTool("move"); };
  const resizing = useRef<{ side: "l" | "r"; x0: number; y0: number; start: TextLayer } | null>(null);
  const scaling = useRef<{ hx: -1 | 0 | 1; hy: -1 | 1; start: TextLayer } | null>(null);

  // Cerrar la edición si el componente desaparece (cambio de espacio, pantalla, etc.).
  useEffect(() => () => finishTextEdit(), []);

  // Con el foco en un control de texto (tamaño, lista de fuentes del estilo…) no llega `blur`: un clic fuera termina.
  // En burbuja, para que el lienzo vea antes que todavía se estaba escribiendo.
  useEffect(() => {
    if (!editId) return;
    const outside = (e: PointerEvent) => {
      const to = e.target as Element, focus = document.activeElement;
      if (to.closest(`${TEXT_CONTROLS},[data-testid=text-editor]`) || focus?.closest("[data-testid=text-editor]") || focus === document.body) return;
      done(!!to.closest(".sidepanel"));
    };
    window.addEventListener("pointerdown", outside);
    return () => window.removeEventListener("pointerdown", outside);
  }, [editId]);
  // Enfocar al abrir y ajustar la altura al contenido.
  useEffect(() => { if (editId && ta.current) { ta.current.focus(); const n = ta.current.value.length; ta.current.setSelectionRange(n, n); } }, [editId]);
  // La selección se sigue en los dos modos de escritura; al pasar el foco a la barra de estilo se conserva la última.
  useEffect(() => {
    if (!editId) return;
    const track = () => {
      const el = ta.current, box = rich.current;
      const range = el && document.activeElement === el ? { start: el.selectionStart, end: el.selectionEnd } : box && document.activeElement === box ? selectedRange(box) : null;
      const prev = useTextEdit.getState().sel;
      if (range && (range.start !== prev.start || range.end !== prev.end)) useTextEdit.setState({ sel: range });
    };
    document.addEventListener("selectionchange", track);
    return () => document.removeEventListener("selectionchange", track);
  }, [editId]);
  useLayoutEffect(() => { const el = ta.current; if (el) { el.style.height = "0px"; el.style.height = el.scrollHeight + "px"; } });

  const sx = (x: number) => x * view.zoom + view.panX, sy = (y: number) => y * view.zoom + view.panY;
  const accent = "var(--accent, #7a5cf0)";

  const draftEl = draft && (
    <div data-testid="text-draft" style={{ position: "absolute", left: sx(Math.min(draft.x0, draft.x1)), top: sy(Math.min(draft.y0, draft.y1)), width: Math.abs(draft.x1 - draft.x0) * view.zoom, height: Math.abs(draft.y1 - draft.y0) * view.zoom, border: `1.5px dashed ${accent}`, pointerEvents: "none", zIndex: 9 }} />
  );
  if (!layer || (!editId && (!showFrame || activeId !== layer.id || layer.pathId || layer.locked))) return draftEl || null;

  const doc = useApp.getState().doc;
  const shown = (trying && doc ? withTextPreview(doc).layers.find((x) => x.id === layer.id) : layer) as TextLayer;
  const m = textMetrics(shown);
  const rot = layer.rotation ?? 0;
  const place: React.CSSProperties = { position: "absolute", left: sx(layer.x), top: sy(layer.y), width: m.width * view.zoom, height: m.height * view.zoom, transform: rot ? `rotate(${rot}deg)` : undefined, transformOrigin: "50% 50%", zIndex: 10, pointerEvents: "none" };

  const inputStyle: React.CSSProperties = { position: "absolute", left: 0, top: 0, margin: 0, padding: 0, border: 0, outline: `${1.5}px dashed ${accent}`, outlineOffset: 2, background: "transparent", resize: "none", overflow: "hidden",
            // El interlineado va dentro de `font`: mezclar la forma corta y la larga falla al cambiar de fuente mientras se escribe.
            font: fontString(shown).replace("px ", `px/${m.lh}px `), color: trying ? "transparent" : layer.color, caretColor: layer.color, letterSpacing: `${m.sp}px`, textAlign: layer.align, textDecoration: layer.underline ? "underline" : "none",
            whiteSpace: layer.boxWidth ? "pre-wrap" : "pre", wordBreak: layer.boxWidth ? "break-word" : "normal", transform: `scale(${view.zoom})`, transformOrigin: "0 0",
            pointerEvents: "auto", width: layer.boxWidth ? m.width : m.width + layer.fontSize * 0.4, minHeight: m.lh };
  const shared = {
    "aria-label": "Escribir sobre el lienzo",
    onBlur: (e: React.FocusEvent) => {
      const to = e.relatedTarget instanceof HTMLElement ? e.relatedTarget : null;
      // La barra de estilo y su selector de color son parte de la escritura.
      if (to?.closest(TEXT_CONTROLS)) return;
      if (useTextEdit.getState().id === layer.id) done(!!to?.closest(".sidepanel"));
    },
    onKeyDown: (e: React.KeyboardEvent) => { e.stopPropagation(); if (e.key === "Escape" || ((e.metaKey || e.ctrlKey) && e.key === "Enter")) { e.preventDefault(); done(); } },
    onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
    onDoubleClick: (e: React.MouseEvent) => e.stopPropagation(),
  };

  const startResize = (side: "l" | "r") => (e: React.PointerEvent) => {
    e.stopPropagation(); e.preventDefault(); (e.currentTarget as Element).setPointerCapture(e.pointerId);
    resizing.current = { side, x0: e.clientX, y0: e.clientY, start: layer };
  };
  const moveResize = (e: React.PointerEvent) => {
    const r = resizing.current; if (!r) return; e.stopPropagation();
    const th = ((r.start.rotation ?? 0) * Math.PI) / 180;
    const dx = (viewDelta(e.clientX - r.x0, e.clientY - r.y0, view.rot).x * Math.cos(th)) / view.zoom; // solo la parte a lo largo del texto
    const w0 = textMetrics(r.start).width;
    const patch = resizeTextBox(r.start, r.side, w0 + (r.side === "r" ? dx : -dx));
    useApp.getState().preview((d) => updateLayer(d, r.start.id, patch as Partial<TextLayer>));
  };
  const endResize = (e: React.PointerEvent) => {
    if (!resizing.current) return; e.stopPropagation(); resizing.current = null;
    useApp.getState().endPreview("Tamaño del cuadro de texto");
  };

  // Esquinas y bordes superior/inferior: escalan el texto (tamaño de letra y cuadro) con el punto opuesto fijo.
  const startScale = (hx: -1 | 0 | 1, hy: -1 | 1) => (e: React.PointerEvent) => {
    e.stopPropagation(); e.preventDefault(); (e.currentTarget as Element).setPointerCapture(e.pointerId);
    scaling.current = { hx, hy, start: layer };
  };
  const moveScale = (e: React.PointerEvent) => {
    const r = scaling.current; if (!r) return; e.stopPropagation();
    const vp = (e.currentTarget as HTMLElement).closest(".viewport"); if (!vp) return;
    const q = viewPoint(e, vp, view.rot);
    const p = { x: (q.x - view.panX) / view.zoom, y: (q.y - view.panY) / view.zoom };
    useApp.getState().preview((d) => updateLayer(d, r.start.id, scaleTextBox(r.start, r.hx, r.hy, p) as Partial<TextLayer>));
  };
  const endScale = (e: React.PointerEvent) => {
    if (!scaling.current) return; e.stopPropagation(); scaling.current = null;
    useApp.getState().endPreview("Escalar texto");
  };
  const corner = (hx: -1 | 0 | 1, hy: -1 | 1): React.CSSProperties => ({ position: "absolute", left: hx === 0 ? "50%" : hx < 0 ? -5 : undefined, right: hx > 0 ? -5 : undefined, top: hy < 0 ? -5 : undefined, bottom: hy > 0 ? -5 : undefined, marginLeft: hx === 0 ? -11 : 0, width: hx === 0 ? 22 : 10, height: hx === 0 ? 10 : 10, background: "#fff", border: `1.5px solid ${accent}`, borderRadius: hx === 0 ? 4 : 5, cursor: hx === 0 ? "ns-resize" : hx === hy ? "nwse-resize" : "nesw-resize", touchAction: "none", pointerEvents: "auto", boxSizing: "border-box" });

  const handle = (side: "l" | "r"): React.CSSProperties => ({ position: "absolute", top: "50%", [side === "l" ? "left" : "right"]: -5, width: 10, height: 22, marginTop: -11, background: "#fff", border: `1.5px solid ${accent}`, borderRadius: 4, cursor: "ew-resize", touchAction: "none", pointerEvents: "auto", boxSizing: "border-box" });

  return (<>
    {draftEl}
    {editId && <TextStyleBar layer={layer} />}
    <div style={place} data-testid={editId ? "text-editor" : "text-frame"}>
      {editId && styled ? (
        <RichTextInput key={editId} ref={rich} layer={shown} initial={useTextEdit.getState().sel.end ? useTextEdit.getState().sel : { start: layer.text.length, end: layer.text.length }} onText={setEditingText} {...shared} data-testid="text-canvas-input" style={{ ...inputStyle, color: "transparent", caretColor: layer.color, textDecoration: "none" }} />
      ) : editId ? (
        <textarea key={editId} ref={ta} value={layer.text} spellCheck={false} wrap={layer.boxWidth ? "soft" : "off"} data-testid="text-canvas-input"
          onChange={(e) => setEditingText(e.target.value)} {...shared}
          style={inputStyle} />
      ) : (
        <div style={{ position: "absolute", inset: -2, border: `1px dashed ${accent}`, pointerEvents: "none" }} />
      )}
      {!editId && !transforming && ([[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1]] as const).map(([hx, hy]) => (
        <div key={`${hx},${hy}`} style={corner(hx, hy)} data-testid={`text-scale-${hx},${hy}`} title="Arrastra para escalar el texto (esquinas: tamaño y cuadro; arriba/abajo: tamaño)"
          onPointerDown={startScale(hx, hy)} onPointerMove={moveScale} onPointerUp={endScale} onPointerCancel={endScale} />
      ))}
      {(["l", "r"] as const).map((side) => (
        <div key={side} style={handle(side)} data-testid={`text-handle-${side}`} title="Arrastra para cambiar el ancho del cuadro"
          onPointerDown={startResize(side)} onPointerMove={moveResize} onPointerUp={endResize} onPointerCancel={endResize} />
      ))}
    </div>
  </>);
}

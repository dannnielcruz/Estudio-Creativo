import { create } from "zustand";
import { addLayer, newTextLayer, removeLayer, runsAfterPatch, styleRange, updateLayer, type TextLayer, type TextRunStyle, type StudioDocument, isRich } from "@estudio/document";
import { useApp } from "./store";
import { textMetrics } from "./render";

/** Edición de texto directamente en el lienzo (Foto y Vector). Una sola capa de texto se edita a la vez. */
interface TState {
  id: string | null;
  isNew: boolean;
  /** Texto con el que se abrió, para no guardar un paso de historial si no cambió. */
  original: string;
  /** Estilos por tramo con los que se abrió (o los del último cambio de estilo ya guardado). */
  originalRuns: string;
  /** Letras seleccionadas en el lienzo, para darles estilo. */
  sel: { start: number; end: number };
  /** Se abrió con doble clic desde otra herramienta: un clic fuera solo termina (no crea otro texto). */
  fromDouble: boolean;
  /** Cuadro que se está arrastrando para crear texto en cuadro (coordenadas de documento). */
  draft: { x0: number; y0: number; x1: number; y1: number } | null;
}
export const useTextEdit = create<TState>(() => ({ id: null, isNew: false, original: "", originalRuns: "", sel: { start: 0, end: 0 }, fromDouble: false, draft: null }));

/**
 * Capa que el lienzo no pinta porque la está pintando el editor. Con varios estilos sí la pinta el lienzo (el editor
 * pone solo cursor y selección).
 */
export function hiddenWhileEditing(doc: StudioDocument): string | null {
  const id = useTextEdit.getState().id;
  const l = id ? doc.layers.find((x) => x.id === id) : null;
  return l?.kind === "text" && isRich(l) ? null : id;
}

/** Mínimo de ancho de un cuadro de texto (px de documento). */
export const MIN_BOX = 24;

/** Crea una capa de texto vacía en (x, y) y empieza a escribir. `boxWidth` = texto en cuadro; sin él, texto libre. */
export function beginTextAt(x: number, y: number, defaults: Partial<TextLayer>, boxWidth?: number, onCreated?: (id: string) => void): string | null {
  const st = useApp.getState(); if (!st.doc || st.readOnly) return null;
  finishTextEdit();
  const l = newTextLayer({ ...defaults, x: Math.round(x), y: Math.round(y), text: "", ...(boxWidth ? { boxWidth: Math.max(MIN_BOX, Math.round(boxWidth)) } : {}) });
  st.preview((d) => addLayer(d, l, st.activeLayerId));
  useApp.setState({ activeLayerId: l.id });
  onCreated?.(l.id);
  useTextEdit.setState({ id: l.id, isNew: true, original: "", originalRuns: "", sel: { start: 0, end: 0 }, fromDouble: false, draft: null });
  return l.id;
}

/** Edita una capa de texto existente en el lienzo. */
export function editText(id: string, onSelect?: (id: string) => void) {
  const st = useApp.getState(); const l = st.doc?.layers.find((x) => x.id === id);
  if (!l || l.kind !== "text" || st.readOnly) return;
  if (l.locked) { st.toast("La capa está bloqueada.", "error"); return; }
  if (l.pathId) { st.toast("El texto sobre trazado se edita en el panel de la derecha.", "info"); return; }
  if (useTextEdit.getState().id === id) return;
  finishTextEdit();
  useApp.setState({ activeLayerId: id }); onSelect?.(id);
  useTextEdit.setState({ id, isNew: false, original: l.text, originalRuns: JSON.stringify(l.runs ?? []), sel: { start: 0, end: 0 }, fromDouble: false, draft: null });
}

/** Doble clic sobre un texto del lienzo: se edita y queda elegida la herramienta Texto. */
export function editTextByDoubleClick(id: string, onSelect?: (id: string) => void) {
  editText(id, onSelect);
  if (useTextEdit.getState().id !== id) return; // bloqueada, sobre trazado o solo lectura
  useApp.getState().setTool("text");
  useTextEdit.setState({ fromDouble: true });
}

export function setEditingText(text: string) {
  const t = useTextEdit.getState(); if (!t.id) return;
  useApp.getState().preview((d) => updateLayer(d, t.id!, { text }));
}

/** Da estilo solo a las letras seleccionadas; cada cambio es su propio paso de deshacer. */
export function styleSelection(patch: TextRunStyle) {
  const t = useTextEdit.getState(); const st = useApp.getState();
  const l = st.doc?.layers.find((x) => x.id === t.id);
  if (!l || l.kind !== "text" || t.sel.end <= t.sel.start) return;
  const runs = styleRange(l, t.sel.start, t.sel.end, patch);
  st.preview((d) => updateLayer(d, l.id, { runs } as Partial<TextLayer>));
  if (t.isNew) return;
  st.endPreview("Estilo de texto");
  useTextEdit.setState({ original: l.text, originalRuns: JSON.stringify(runs ?? []) });
}

/** Cierra la edición: un solo paso de historial, y si queda vacío se elimina la capa (salvo `keepEmpty`: se pasó a escribir en el panel). */
export function finishTextEdit(keepEmpty = false) {
  const t = useTextEdit.getState(); if (!t.id) return;
  useTextEdit.setState({ id: null, isNew: false, original: "", originalRuns: "", sel: { start: 0, end: 0 }, fromDouble: false, draft: null });
  const st = useApp.getState(); const l = st.doc?.layers.find((x) => x.id === t.id);
  if (!l || l.kind !== "text") return;
  if (l.text.trim() === "" && keepEmpty) { if (t.isNew) st.endPreview("Texto"); return; }
  if (l.text.trim() === "") {
    if (t.isNew) { st.preview((d) => removeLayer(d, t.id!)); useApp.setState({ activeLayerId: null }); }
    else { st.preview((d) => removeLayer(d, t.id!)); st.endPreview("Eliminar texto"); useApp.setState({ activeLayerId: null }); }
    return;
  }
  if (t.isNew) st.endPreview("Texto");
  else if (l.text !== t.original || JSON.stringify(l.runs ?? []) !== t.originalRuns) st.endPreview("Editar texto");
}

/** Cambia el ancho del cuadro de texto manteniendo fijo el borde opuesto (también con la capa girada). */
export function resizeTextBox(start: TextLayer, side: "l" | "r", newWidth: number): Partial<TextLayer> {
  const w0 = textMetrics(start).width; const m0 = textMetrics(start);
  const w = Math.max(MIN_BOX, Math.round(newWidth));
  const next = { ...start, boxWidth: w } as TextLayer;
  const m1 = textMetrics(next);
  const th = ((start.rotation ?? 0) * Math.PI) / 180, ux = Math.cos(th), uy = Math.sin(th);
  const c0 = { x: start.x + w0 / 2, y: start.y + m0.height / 2 };
  const sgn = side === "r" ? -1 : 1; // borde fijo: el contrario al que se arrastra
  const fixed = { x: c0.x + sgn * (w0 / 2) * ux, y: c0.y + sgn * (w0 / 2) * uy };
  const c1 = { x: fixed.x - sgn * (w / 2) * ux, y: fixed.y - sgn * (w / 2) * uy };
  return { boxWidth: w, x: Math.round(c1.x - w / 2), y: Math.round(c1.y - m1.height / 2) };
}

/**
 * Transformación del cuadro de texto desde una esquina o el borde superior/inferior: escala el tamaño de letra
 * (y el ancho del cuadro con las esquinas) manteniendo fijo el punto opuesto, también con la capa girada.
 * `hx`/`hy` son el lado que se arrastra (−1, 0, 1); `p` es el puntero en coordenadas de documento.
 */
export function scaleTextBox(start: TextLayer, hx: -1 | 0 | 1, hy: -1 | 1, p: { x: number; y: number }): Partial<TextLayer> {
  const m0 = textMetrics(start); const w0 = m0.width, h0 = m0.height;
  const th = ((start.rotation ?? 0) * Math.PI) / 180, c = Math.cos(th), s = Math.sin(th);
  const R = (v: { x: number; y: number }) => ({ x: v.x * c - v.y * s, y: v.x * s + v.y * c });
  const Ri = (v: { x: number; y: number }) => ({ x: v.x * c + v.y * s, y: -v.x * s + v.y * c });
  const C0 = { x: start.x + w0 / 2, y: start.y + h0 / 2 };
  const ra = R({ x: -hx * w0 / 2, y: -hy * h0 / 2 });
  const A = { x: C0.x + ra.x, y: C0.y + ra.y }; // punto opuesto: queda fijo
  const q = Ri({ x: p.x - A.x, y: p.y - A.y });
  const d0 = { x: hx * w0, y: hy * h0 };
  const k = Math.min(50, Math.max(0.05, (q.x * d0.x + q.y * d0.y) / (d0.x * d0.x + d0.y * d0.y)));
  const fontSize = Math.min(1000, Math.max(4, Math.round(start.fontSize * k)));
  const kk = fontSize / start.fontSize;
  const patch: Partial<TextLayer> = { fontSize };
  if (start.letterSpacing) patch.letterSpacing = Math.round(start.letterSpacing * kk * 100) / 100;
  if (hx !== 0 && start.boxWidth) patch.boxWidth = Math.max(MIN_BOX, Math.round(start.boxWidth * kk));
  const m1 = textMetrics({ ...start, ...patch, runs: runsAfterPatch(start, patch) } as TextLayer);
  const rb = R({ x: -hx * m1.width / 2, y: -hy * m1.height / 2 });
  const C1 = { x: A.x - rb.x, y: A.y - rb.y };
  return { ...patch, x: Math.round(C1.x - m1.width / 2), y: Math.round(C1.y - m1.height / 2) };
}

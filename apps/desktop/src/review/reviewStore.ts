/**
 * Comentarios y visto bueno (ADR 0120): estado del panel y las acciones. Los datos viven en `doc.review`; se cambian
 * con `annotate`, fuera de deshacer, para que volver atrás en el diseño no borre lo que otros dijeron.
 */
import { create } from "zustand";
import {
  addApproval, addComment, addReply, contentStamp, currentApprovals, mergeReview, newestInfo, openProject, removeComment, reviewNews, setResolved, uid,
  type ApprovalStatus, type CommentAnchor, type ReviewComment,
} from "@estudio/document";
import { useApp } from "../store";
import { useVector } from "../vectorStore";
import { useUi } from "../uiStore";
import { useVideo, transport } from "../video/videoStore";
import { useMotion } from "../motion/motionStore";
import { useDraw } from "../draw/drawStore";
import { desktopFiles, projectRead } from "../fileio";
import { androidApp, isContentUri, pickFiles } from "../platform";
import type { WorkspaceId } from "../workspaces";

const NAME_KEY = "estudio.nombre";
const storedName = () => { try { return localStorage.getItem(NAME_KEY) ?? ""; } catch { return ""; } };

interface ReviewState {
  open: boolean;
  /** Esperando que se toque el punto del lienzo. */
  placing: boolean;
  /** Punto ya señalado para el comentario que se está escribiendo. */
  point: CommentAnchor | null;
  selected: string | null;
  filter: "open" | "done";
  /** Nombre con el que se firma en este equipo. */
  name: string;
  show(open: boolean): void;
  setName(name: string): void;
}

export const useReview = create<ReviewState>((set) => ({
  open: false, placing: false, point: null, selected: null, filter: "open", name: storedName(),
  show: (open) => set({ open, placing: false, point: null, selected: null }),
  setName: (name) => { try { localStorage.setItem(NAME_KEY, name); } catch { /* sin almacenamiento */ } set({ name }); },
}));

// Lo que se estaba señalando en un proyecto no pasa a otro.
let lastDoc: string | null = null;
useApp.subscribe((s) => {
  const id = s.doc?.id ?? null;
  if (id !== lastDoc) { lastDoc = id; useReview.setState({ open: false, placing: false, point: null, selected: null, filter: "open" }); }
});

/** Los modos que comparten las coordenadas del lienzo; UI / Web tiene las suyas. */
export const sameSurface = (a: string, b: string) => (a === "ui") === (b === "ui");
export const timed = (space: string) => space === "video" || space === "motion";

export const currentSpace = (): WorkspaceId => {
  const s = useApp.getState();
  return useDraw.getState().active ? "dibujo" : s.workspace;
};

/** Lo que hay elegido ahora en el modo activo, para colgarle el comentario. */
export function selectedTarget(): { id: string; name: string } | null {
  const s = useApp.getState(); const doc = s.doc; if (!doc) return null;
  if (s.workspace === "ui") { const id = useUi.getState().sel[0]; const n = id ? doc.ui?.nodes[id] : undefined; return n ? { id: n.id, name: n.name } : null; }
  if (s.workspace === "vector") { const id = useVector.getState().sel[0]; const l = doc.layers.find((x) => x.id === id); return l ? { id: l.id, name: l.name } : null; }
  if (s.workspace === "marca" || s.workspace === "contenido" || s.workspace === "video") return null;
  const l = doc.layers.find((x) => x.id === s.activeLayerId);
  return l ? { id: l.id, name: l.name } : null;
}

export const targetName = (id: string): string | null => {
  const doc = useApp.getState().doc;
  return doc?.layers.find((l) => l.id === id)?.name ?? doc?.ui?.nodes[id]?.name ?? null;
};

/** El punto que se tocó, con la capa de la que cuelga y el segundo si es Video o Motion. */
export function anchorAt(x: number, y: number): CommentAnchor {
  const space = currentSpace();
  const target = selectedTarget();
  const layer = target && space !== "ui" ? useApp.getState().doc!.layers.find((l) => l.id === target.id) : undefined;
  return {
    space, x: Math.round(x), y: Math.round(y),
    ...(target ? { layerId: target.id } : {}),
    ...(layer ? { dx: Math.round(x) - layer.x, dy: Math.round(y) - layer.y } : {}),
    ...timeNow(space),
  };
}

export function timeNow(space: string): { time?: number } {
  if (space === "video") return { time: Math.round(useVideo.getState().time * 100) / 100 };
  if (space === "motion") return { time: Math.round(useMotion.getState().t * 100) / 100 };
  return {};
}

const who = () => ({ name: useReview.getState().name.trim() });
const annotate = useApp.getState;

export function postComment(text: string, anchor: CommentAnchor) {
  const body = text.trim(); if (!body || !who().name) return;
  const id = uid("com");
  annotate().annotate((d) => addComment(d, { id, who: who(), text: body, anchor }));
  useReview.setState({ point: null, placing: false, selected: id, filter: "open" });
}

export function postReply(commentId: string, text: string) {
  const body = text.trim(); if (!body || !who().name) return;
  annotate().annotate((d) => addReply(d, commentId, { id: uid("res"), who: who(), text: body }));
}

export const resolve = (commentId: string, done: boolean) => annotate().annotate((d) => setResolved(d, commentId, done, who().name || "Alguien"));
export const erase = (commentId: string, replyId?: string) => annotate().annotate((d) => removeComment(d, commentId, replyId));

export function approve(status: ApprovalStatus, note?: string) {
  const doc = useApp.getState().doc; if (!doc || !who().name) return;
  const a = { id: uid("vb"), author: who().name, at: Date.now(), status, stamp: contentStamp(doc), ...(note?.trim() ? { note: note.trim() } : {}) };
  annotate().annotate((d) => addApproval(d, a));
}

export const approvals = () => currentApprovals(useApp.getState().doc?.review);

/** Lleva a donde se escribió el comentario: modo, capa y segundo. */
export function goTo(c: ReviewComment) {
  useReview.setState({ selected: c.id });
  const st = useApp.getState(); const a = c.anchor;
  const space = a.space as WorkspaceId;
  if (st.workspace !== space && space !== "dibujo" && (a.x !== undefined || a.layerId || a.time !== undefined)) st.switchWorkspace(space);
  if (a.layerId) {
    if (space === "ui") { if (st.doc?.ui?.nodes[a.layerId]) useUi.getState().setSel([a.layerId]); }
    else if (st.doc?.layers.some((l) => l.id === a.layerId)) {
      if (space === "vector") useVector.getState().setSel([a.layerId]); else useApp.getState().setActive(a.layerId);
    }
  }
  if (a.time !== undefined) {
    if (space === "video") transport.goto(a.time);
    else if (space === "motion") useMotion.getState().setT(a.time);
  }
}

/** Elige otra copia del mismo proyecto y devuelve sus bytes. */
async function pickProjectBytes(): Promise<Uint8Array | null> {
  if (desktopFiles()) {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const path = await open({ multiple: false, filters: androidApp() ? undefined : [{ name: "Proyecto de Estudio", extensions: ["estudio"] }] });
    if (!path) return null;
    if (isContentUri(path)) return (await import("@tauri-apps/plugin-fs")).readFile(path);
    return projectRead(path);
  }
  const [file] = await pickFiles(".estudio");
  return file ? new Uint8Array(await file.arrayBuffer()) : null;
}

/**
 * «Juntar comentarios de otra copia»: trae comentarios, respuestas y vistos buenos sin tocar el diseño.
 * `confirmOther` pregunta si el archivo parece ser de otro proyecto.
 */
export async function mergeFromFile(confirmOther: (name: string) => Promise<boolean>): Promise<void> {
  const st = useApp.getState(); const doc = st.doc; if (!doc) return;
  if (st.readOnly) return st.toast("Este proyecto está abierto solo para ver.", "error");
  try {
    const bytes = await pickProjectBytes(); if (!bytes) return;
    const other = (await openProject(bytes)).doc;
    if (other.id !== doc.id && !(await confirmOther(other.name))) return;
    if (useApp.getState().doc?.id !== doc.id) return;
    const cur = useApp.getState().doc!;
    const news = reviewNews(cur.review, other.review);
    const info = newestInfo(cur.info, other.info);
    useApp.getState().annotate((d) => {
      const review = mergeReview(d.review, other.review);
      return news || info !== d.info ? { ...d, ...(review ? { review } : {}), ...(info ? { info } : {}) } : d;
    });
    useApp.getState().toast(news ? `Se juntaron ${news} novedad${news > 1 ? "es" : ""} de «${other.name}». El diseño no cambió.` : "Esa copia no trae comentarios nuevos.");
  } catch (e) { useApp.getState().toast((e as Error).message || "No se pudo leer el archivo.", "error"); }
}

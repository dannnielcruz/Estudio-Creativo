import { addGuide, moveGuide, removeGuide, type DocGuide } from "@estudio/document";
import { useApp } from "./store";
import { useGuides } from "./guideStore";

/** Arrastre de una guía (nueva desde una regla o existente), compartido por Vector, UI y Motion. */
export interface GuideDrag { kind: "guide"; id: string; axis: DocGuide["axis"]; raw: number; free: boolean; remove: boolean }

/** Si el clic cae sobre una regla (`data-ruler`) o una guía (`data-guide`) empieza el arrastre; si no, devuelve null. */
export function guideDragFromTarget(tgt: EventTarget | null, p: { x: number; y: number }, free: boolean): GuideDrag | null {
  const st = useApp.getState(); const doc = st.doc; if (!doc) return null;
  const el = tgt as HTMLElement | null;
  const axis = el?.dataset?.ruler as DocGuide["axis"] | undefined; const gid = el?.dataset?.guide;
  if (axis) {
    if (useGuides.getState().hidden) useGuides.getState().set({ hidden: false });
    const raw = axis === "x" ? p.x : p.y; const r = addGuide(doc, axis, raw, free);
    if (!r.id) { st.toast("Máximo de guías alcanzado.", "error"); return null; }
    st.preview(() => r.doc);
    return { kind: "guide", id: r.id, axis, raw, free, remove: false };
  }
  if (gid) { const g = doc.guides?.find((x) => x.id === gid); if (g) return { kind: "guide", id: g.id, axis: g.axis, raw: g.pos, free, remove: false }; }
  return null;
}
export function moveGuideDrag(d: GuideDrag, p: { x: number; y: number }, remove: boolean) {
  d.raw = d.axis === "x" ? p.x : p.y; d.remove = remove;
  useApp.getState().preview((x) => moveGuide(x, d.id, d.raw, d.free));
}
export function endGuideDrag(d: GuideDrag) {
  const st = useApp.getState();
  if (d.remove) { st.preview((x) => removeGuide(x, d.id)); st.endPreview("Quitar guía"); } else st.endPreview("Guía");
}

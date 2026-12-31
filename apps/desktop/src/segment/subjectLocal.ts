/** Revelado: crea un ajuste local con la máscara automática de cielo o persona. */
import { addLocal, newLocal, packMask, MAX_LOCALS, type RasterLayer, type SubjectKind } from "@estudio/document";
import { useApp } from "../store";
import { useDevelop } from "../developStore";
import { ensureAssets, getBitmap } from "../render";
import { segment } from "./segment";
import { create } from "zustand";

export const SUBJECT_LABEL: Record<SubjectKind, string> = { sky: "Cielo", person: "Persona" };
export const useSegmenting = create<{ busy: SubjectKind | null }>(() => ({ busy: null }));

/** Foto sobre la que actúa Revelado: la capa de imagen activa o, si no, la de más arriba. */
function revealLayer(): RasterLayer | undefined {
  const s = useApp.getState();
  const images = (s.doc?.layers ?? []).filter((l): l is RasterLayer => l.kind === "raster" && !!l.assetId);
  return images.find((l) => l.id === s.activeLayerId) ?? images.at(-1);
}

export async function addSubjectMask(kind: SubjectKind): Promise<void> {
  if (useSegmenting.getState().busy) return;
  const app = useApp.getState(); const doc = app.doc; const layer = revealLayer();
  if (!doc || !layer) { app.toast("Abre una foto en Revelado para seleccionar el cielo o una persona."); return; }
  if ((layer.local?.length ?? 0) >= MAX_LOCALS) { app.toast(`La foto ya tiene ${MAX_LOCALS} ajustes locales.`); return; }
  useSegmenting.setState({ busy: kind });
  try {
    await ensureAssets(doc);
    const bmp = getBitmap(layer.assetId); if (!bmp) throw new Error("la imagen no está lista");
    const found = await segment(bmp, bmp.width, bmp.height, kind);
    if (found.coverage < 0.003) { useApp.getState().toast(kind === "sky" ? "No encontré cielo en esta foto." : "No encontré personas en esta foto."); return; }
    if (useApp.getState().doc?.id !== doc.id) return;
    const local = { ...newLocal("mask"), subject: kind, mask: packMask(found.data, found.width, found.height) };
    useDevelop.getState().setLocalTool(null); useDevelop.getState().setLocalSel(local.id);
    useApp.getState().commit(`Seleccionar ${SUBJECT_LABEL[kind].toLowerCase()}`, (d) => addLocal(d, layer.id, local));
    useApp.getState().toast(`${kind === "sky" ? "Cielo seleccionado" : "Persona seleccionada"}. Mueve los ajustes de abajo para cambiar solo esa zona.`);
  } catch (e) {
    useApp.getState().toast(`No se pudo detectar automáticamente: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    useSegmenting.setState({ busy: null });
  }
}

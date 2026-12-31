import { deckById, decksOf, insertElement } from "@estudio/document";
import { useApp } from "./store";
import { useVector } from "./vectorStore";
import { useContent } from "./content/contentStore";
import { ensureAssets } from "./render";

/** La mesa que la persona tiene delante; si el modo no muestra capas, se pasa a Vector. */
function targetArtboard(): string | null {
  const st = useApp.getState(), doc = st.doc!;
  if (st.workspace === "vector") return useVector.getState().artboardId;
  if (st.workspace === "contenido") {
    const ui = useContent.getState();
    if (ui.tab === "presentacion") return ui.slideId ?? (deckById(doc, ui.deckId) ?? decksOf(doc)[0])?.slides[0] ?? null;
    return ui.selectedId;
  }
  return null;
}

export async function placeElement(id: string): Promise<boolean> {
  const st = useApp.getState(), doc = st.doc;
  if (!doc || st.readOnly) { st.toast("Abre primero un proyecto."); return false; }
  const artboardId = targetArtboard();
  let layerIds: string[] = [];
  await ensureAssets(doc);
  st.commit("Insertar elemento", (d) => { const r = insertElement(d, id, { artboardId }); layerIds = r.layerIds; return r.doc; });
  if (!["foto", "vector", "contenido"].includes(st.workspace)) {
    st.switchWorkspace("vector");
    st.toast("El elemento se puso en la primera mesa; aquí en Vector puedes acomodarlo.");
  }
  useApp.getState().setLayerSel(layerIds);
  if (useApp.getState().workspace === "vector") useVector.setState({ sel: layerIds });
  return true;
}

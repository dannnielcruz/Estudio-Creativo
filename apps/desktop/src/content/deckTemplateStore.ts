import { create } from "zustand";
import { addDeckFromTemplate, decksOf, deckTemplateById, type DeckTemplateId } from "@estudio/document";
import { useApp } from "../store";
import { openDecks } from "./deckActions";
import { useContent } from "./contentStore";

export const useDeckTemplates = create<{ open: boolean }>(() => ({ open: false }));
export function openDeckTemplates() { openDecks(); useDeckTemplates.setState({ open: true }); }
export const closeDeckTemplates = () => useDeckTemplates.setState({ open: false });

export function createFromTemplate(id: DeckTemplateId) {
  const app = useApp.getState();
  if (!app.doc || app.readOnly) { app.toast("Abre primero un proyecto."); return; }
  const tpl = deckTemplateById(id)!;
  let deckId = "", slideId: string | null = null;
  app.commit(`Presentación: ${tpl.name}`, (d) => {
    const same = decksOf(d).filter((x) => x.name.startsWith(tpl.name)).length;
    const r = addDeckFromTemplate(d, id, { name: same ? `${tpl.name} ${same + 1}` : tpl.name });
    deckId = r.deck.id; slideId = r.deck.slides[0] ?? null; return r.doc;
  });
  closeDeckTemplates();
  if (slideId) { openDecks(); useContent.getState().set({ deckId, slideId }); app.toast("Presentación creada con tu marca. Cambia los textos a la derecha."); }
  else app.toast("El proyecto ya tiene el máximo de presentaciones.", "error");
}

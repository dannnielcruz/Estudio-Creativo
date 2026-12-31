/** «Exportar Rive» en UI/Web: el prototipo desde la pantalla seleccionada, con sus avisos. */
import { create } from "zustand";
import { exportRiveUi } from "@estudio/document";
import { useApp } from "../store";
import { useUi } from "../uiStore";
import { saveFile } from "../platform";
import { topFrameOf } from "../uiActions";
import { riveUiHooks } from "./uiHooks";

export const useRiveNotes = create<{ warnings: string[]; busy: boolean }>(() => ({ warnings: [], busy: false }));

export async function exportUiRive() {
  const app = useApp.getState(), doc = app.doc;
  if (!doc?.ui) return void app.toast("Primero crea una pantalla para exportar.", "error");
  if (useRiveNotes.getState().busy) return;
  // Con una pantalla seleccionada se empieza por ella; si no, por la de inicio del prototipo.
  const start = topFrameOf(doc.ui, useUi.getState().sel[0]);
  useRiveNotes.setState({ busy: true, warnings: [] });
  try {
    const { bytes, warnings } = await exportRiveUi(doc.ui, start, riveUiHooks(doc));
    const name = `${doc.name.replace(/[\\/:*?"<>|]+/g, "-")}.riv`;
    const saved = await saveFile({ blob: new Blob([bytes as BlobPart], { type: "application/octet-stream" }), defaultName: name, filterName: "Rive", extensions: ["riv"] });
    if (saved) app.toast(`Exportado ${name}`);
    useRiveNotes.setState({ warnings });
  } catch (e) {
    app.toast((e as Error).message || "No se pudo exportar a Rive.", "error");
  } finally { useRiveNotes.setState({ busy: false }); }
}

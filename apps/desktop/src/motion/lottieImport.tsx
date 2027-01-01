// Importar Lottie en Motion (ADR 0137). La traducción está en packages/document; aquí el archivo y los avisos.
import { create } from "zustand";
import { addLottie, importLottie, readLottieFile, LOTTIE_MAX_BYTES } from "@estudio/document";
import { useApp } from "../store";
import { pickFiles } from "../platform";
import { layerBounds } from "../render";
import { useMotion } from "./motionStore";

const useNotes = create<{ warnings: string[] }>(() => ({ warnings: [] }));

export async function importLottieFile(file: File) {
  const app = useApp.getState();
  useNotes.setState({ warnings: [] });
  try {
    if (file.size > LOTTIE_MAX_BYTES) throw new Error("El archivo es demasiado grande.");
    const res = importLottie(readLottieFile(new Uint8Array(await file.arrayBuffer())), { box: layerBounds });
    useMotion.getState().setPlaying(false);
    useMotion.getState().setT(0);
    app.commit("Importar Lottie", (d) => addLottie(d, res));
    useNotes.setState({ warnings: res.warnings });
    app.toast(`Lottie importado: ${res.layers.length} capas.`, "info");
  } catch (e) {
    const why = e instanceof Error && !(e instanceof SyntaxError) ? e.message : "No es un archivo Lottie válido.";
    app.toast(`No se pudo importar: ${why}`, "error");
  }
}

export async function pickLottie() {
  const [file] = await pickFiles(".json,.lottie,application/json", false);
  if (file) await importLottieFile(file);
}

export function LottieNotes() {
  const warnings = useNotes((s) => s.warnings);
  if (!warnings.length) return null;
  return (
    <div className="rive-notes" role="status" data-testid="lottie-warnings">
      <b>Lo que no se pudo traducir del Lottie</b>
      <ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
      <button className="btn sm" onClick={() => useNotes.setState({ warnings: [] })}>Entendido</button>
    </div>
  );
}

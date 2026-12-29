import { useEffect, useState } from "react";
import { copyContents, fileSize, type CopyContents } from "../agent/share";
import { saveFile } from "../platform";
import { buildProjectFile } from "../project";
import { useApp } from "../store";

/** Antes de sacar una copia: qué proyecto y qué archivos van a salir. No se genera nada hasta confirmar. */
export function CopyForAgent({ onClose }: { onClose(): void }) {
  const [contents, setContents] = useState<CopyContents | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const doc = useApp.getState().doc;
    if (doc) void copyContents(doc).then(setContents, (e: Error) => setError(e.message));
  }, []);

  const save = async () => {
    const doc = useApp.getState().doc;
    if (!doc) return;
    setBusy(true); setError("");
    try {
      const built = await buildProjectFile(doc);
      const name = `${doc.name.replace(/[\\/:*?"<>|]+/g, " ").trim() || "proyecto"} (copia).estudio`;
      if (await saveFile({ blob: built.blob, defaultName: name, filterName: "Proyecto de Estudio Creativo", extensions: ["estudio"] })) {
        useApp.getState().toast(built.skippedMedia.length ? `Copia guardada sin ${built.skippedMedia.length} medios que no caben.` : "Copia guardada.");
        onClose();
        return;
      }
    } catch (e) { setError((e as Error).message || "No se pudo guardar la copia."); }
    setBusy(false);
  };

  return (
    <section data-testid="agent-copy">
      <h3>Copia para un agente</h3>
      {contents && (
        <>
          <p className="agents-note">Al entregar la copia, esto sale de tu equipo hacia el servicio del agente (con Sky, la nube de Meta). Tu proyecto no cambia.</p>
          <ul className="agents-changes">
            <li>Proyecto «{contents.project}»</li>
            {contents.images.count > 0 && <li>Imágenes de las capas: {contents.images.count} ({fileSize(contents.images.bytes)})</li>}
            {contents.media.map((m, i) => <li key={i}>{m.name} ({fileSize(m.bytes)})</li>)}
            {contents.fonts.length > 0 && <li>Fuentes: {contents.fonts.join(", ")}</li>}
          </ul>
          {contents.absent.length > 0 && <p className="agents-note">No viajan porque faltan en este equipo: {contents.absent.join(", ")}.</p>}
          {contents.missing.length > 0 && <p className="agents-note">Fuentes que no viajan y se verían con otra letra: {contents.missing.join(", ")}.</p>}
        </>
      )}
      {error && <p className="agents-error" role="alert">{error}</p>}
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>Cancelar</button>
        <button className="btn primary" disabled={!contents || busy} onClick={() => void save()}>{busy ? "Guardando…" : "Guardar copia"}</button>
      </div>
    </section>
  );
}

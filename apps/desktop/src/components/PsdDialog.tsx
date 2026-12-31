import { useMemo, useState } from "react";
import { create } from "zustand";
import { useApp } from "../store";
import { saveFile } from "../platform";
import { withTask } from "../busy";
import { buildPsd, psdReport } from "../psdExport";

export const usePsdExport = create<{ open: boolean; show(v: boolean): void }>((set) => ({ open: false, show: (open) => set({ open }) }));

const nextFrame = () => new Promise<void>((r) => setTimeout(r, 0));

/** Exportar a PSD: antes de guardar dice qué dejará de ser editable. */
export function PsdDialog() {
  const open = usePsdExport((s) => s.open);
  return open ? <Body /> : null;
}

function Body() {
  const doc = useApp((s) => s.doc);
  const [editableText, setEditableText] = useState(true);
  const [busy, setBusy] = useState("");
  const notes = useMemo(() => (doc ? psdReport(doc, { editableText }) : []), [doc, editableText]);
  if (!doc) return null;
  const close = () => { if (!busy) usePsdExport.getState().show(false); };
  const run = () => withTask("una exportación a PSD", async () => {
    setBusy("Preparando…");
    const toast = useApp.getState().toast;
    try {
      await nextFrame();
      const r = await buildPsd(doc, { editableText }, async (i, n) => { setBusy(`Capa ${i} de ${n}…`); await nextFrame(); });
      const saved = await saveFile({ blob: new Blob([r.bytes as BlobPart], { type: "image/vnd.adobe.photoshop" }), defaultName: `${doc.name}.psd`, filterName: "Photoshop", extensions: ["psd"] });
      if (saved) { toast(`PSD exportado: ${r.layers} ${r.layers === 1 ? "capa" : "capas"}.`); usePsdExport.getState().show(false); }
    } catch (e) { toast((e as Error).message || "No se pudo exportar el PSD.", "error"); }
    finally { setBusy(""); }
  });
  return (
    <div className="modal-scrim" role="presentation" onKeyDown={(e) => { if (e.key === "Escape") close(); }} onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Exportar a PSD" data-testid="psd-dialog" style={{ width: 460 }}>
        <h2>Exportar a Photoshop (PSD)</h2>
        <p className="hint small">Se conservan las capas, nombres, posición, opacidad, modos de fusión, máscaras, recortes y grupos.</p>
        <label className="voice-check"><input type="checkbox" checked={editableText} disabled={!!busy} onChange={(e) => setEditableText(e.target.checked)} data-testid="psd-editable-text" /> Mantener editable el texto sencillo</label>
        {editableText && doc.layers.some((l) => l.kind === "text") && <p className="hint small">Si al otro equipo le falta una tipografía, Photoshop pedirá sustituirla al editar ese texto.</p>}
        {notes.length > 0 ? (
          <div data-testid="psd-notes">
            <p><b>No quedará editable en Photoshop:</b></p>
            <ul style={{ maxHeight: 180, overflow: "auto", margin: 0, paddingLeft: 18 }}>
              {notes.map((n, i) => <li key={i} className="small"><b>{n.layer}</b>: {n.what}</li>)}
            </ul>
          </div>
        ) : <p className="hint small" data-testid="psd-clean">Todas las capas de este proyecto pasan sin convertirse.</p>}
        <div className="btn-row" style={{ justifyContent: "flex-end" }}>
          <button className="btn" onClick={close} disabled={!!busy}>Cancelar</button>
          <button className="btn primary" onClick={() => void run()} disabled={!!busy} data-testid="psd-export" autoFocus>{busy || "Exportar PSD"}</button>
        </div>
      </div>
    </div>
  );
}

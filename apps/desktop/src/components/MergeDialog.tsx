import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { withTask } from "../busy";
import { cancelDeepJobs } from "../deepStore";
import { mergeLimits, runMerge, type MergeMode } from "../mergeShots";
import { pickFiles } from "../platform";
import { RAW_ACCEPT } from "../rawExt";
import { useApp } from "../store";
import { Shell } from "./WarpDialogs";

export const useMerge = create<{ mode: MergeMode | null; show(mode: MergeMode | null): void }>((set) => ({ mode: null, show: (mode) => set({ mode }) }));

/** HDR y panoramas: se calculan en el equipo y se abren como foto de 16 bits en Revelado. */
export function MergeDialog() {
  const mode = useMerge((s) => s.mode);
  return mode ? <Body key={mode} mode={mode} /> : null;
}

function Body({ mode }: { mode: MergeMode }) {
  const [files, setFiles] = useState<File[]>([]);
  const [align, setAlign] = useState(true);
  const [deghost, setDeghost] = useState(true);
  const [crop, setCrop] = useState(true);
  const [status, setStatus] = useState<{ text: string; progress: number } | null>(null);
  const [error, setError] = useState("");
  const cancelled = useRef(false);
  const limit = mergeLimits(mode).files;
  const stop = () => { cancelled.current = true; cancelDeepJobs(); useMerge.getState().show(null); };
  useEffect(() => () => { cancelled.current = true; }, []);

  const run = async () => {
    if (status || files.length < 2) return;
    cancelled.current = false; setError("");
    try {
      await withTask(mode === "hdr" ? "un HDR que se está calculando" : "un panorama que se está uniendo", () =>
        runMerge({ mode, files, align, deghost, crop }, (text, progress) => setStatus({ text, progress }), () => cancelled.current));
      if (!cancelled.current) useMerge.getState().show(null);
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setStatus(null); setError((e as Error).message);
      useApp.getState().toast((e as Error).message, "error");
    }
  };

  return (
    <Shell title={mode === "hdr" ? "Unir en HDR" : "Crear panorama"} id="merge-title" onCancel={stop} onOk={() => void run()} okLabel={mode === "hdr" ? "Fundir" : "Unir"}>
      <div className="photo-fields">
        <p className="hint">{mode === "hdr"
          ? `Elige de 2 a ${limit} fotos del mismo encuadre con distinta exposición.`
          : `Elige de 2 a ${limit} fotos tomadas girando desde el mismo punto, traslapando cerca de un tercio.`}</p>
        <div className="row">
          <button className="btn sm" data-testid="merge-pick" disabled={!!status} onClick={async () => { const f = await pickFiles(`image/*,${RAW_ACCEPT}`, true); if (f.length) { setFiles(f); setError(""); } }}>Elegir fotos…</button>
          <span data-testid="merge-count">{files.length === 1 ? "1 foto" : `${files.length} fotos`}</span>
        </div>
        {files.length > 0 && <p className="hint small" style={{ wordBreak: "break-all" }}>{files.map((f) => f.name).join(", ")}</p>}
        {mode === "hdr" ? <>
          <label className="opt-line"><span>Alinear (fotos a pulso)</span><input type="checkbox" data-testid="merge-align" checked={align} disabled={!!status} onChange={(e) => setAlign(e.target.checked)} /></label>
          <label className="opt-line"><span>Quitar fantasmas de lo que se movió</span><input type="checkbox" data-testid="merge-deghost" checked={deghost} disabled={!!status} onChange={(e) => setDeghost(e.target.checked)} /></label>
        </> : <label className="opt-line"><span>Recortar los bordes irregulares</span><input type="checkbox" data-testid="merge-crop" checked={crop} disabled={!!status} onChange={(e) => setCrop(e.target.checked)} /></label>}
        {status && <div role="status" data-testid="merge-status"><p>{status.text}</p><progress value={status.progress} max={1} style={{ width: "100%" }} /></div>}
        {error && <p role="alert" data-testid="merge-error" className="hint">{error}</p>}
        <p className="hint">Todo se calcula en este equipo. El resultado se abre como un proyecto nuevo, de 16 bits, en Revelado.</p>
      </div>
    </Shell>
  );
}

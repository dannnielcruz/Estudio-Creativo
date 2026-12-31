import { scrollCue } from "../chrome/scrollCue";
import { useEffect } from "react";
import { fpsLabel, nominalFps, getVideo, projectDuration } from "@estudio/document";
import { useApp } from "../store";
import { HistoryPanel } from "../components/Panels";
import { pickFiles } from "../platform";
import { hydrateMedia } from "./mediaStore";
import { GUIDES, Preview, Transport } from "./Preview";
import { cutOnBeats, setReelFormat, zoomClip } from "./reelActions";
import { Timeline } from "./Timeline";
import { LeftPanel } from "./LeftPanel";
import { Inspector } from "./Inspector";
import { ExportDialog } from "./ExportDialog";
import { AutoDialogs } from "./auto/AutoDialogs";
import { autoVertical, openSilences } from "./auto/autoStore";
import { Icon } from "../components/Icon";
import {
  deleteSelected, toggleMarker, markRange, clearRange, duplicateSelected, importFiles, freezeAtPlayhead, reverseSelected, player, splitAtPlayhead, transport, useVideo, switchCamera } from "./videoStore";
import "./video.css";
import { openRecorder } from "./recorder/recordStore";
import { openScreenRecorder } from "../screenrec/store";
import { typing } from "../shortcuts/keys";
import { PanelPin } from "../touch/PanelPin";

function useVideoKeys() {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      // En Video las flechas y el espacio siguen siendo del transporte aunque el foco esté en un deslizador o una casilla.
      if (typing(t, e) && !(t as HTMLInputElement).type?.match(/range|checkbox/)) return;
      const st = useApp.getState(); if (st.screen !== "editor" || st.workspace !== "video") return;
      const mod = e.metaKey || e.ctrlKey; const k = e.key.toLowerCase();
      if (mod && k === "d") { e.preventDefault(); duplicateSelected(); return; }
      if (mod && k === "e") { e.preventDefault(); useVideo.getState().set({ exportOpen: true }); return; }
      if (mod) return;
      const ui = useVideo.getState();
      switch (e.key) {
        case " ": e.preventDefault(); transport.toggle(); return;
        case "ArrowLeft": e.preventDefault(); transport.step(e.shiftKey ? -nominalFps(getVideo(st.doc!).fps) : -1); return;
        case "ArrowRight": e.preventDefault(); transport.step(e.shiftKey ? nominalFps(getVideo(st.doc!).fps) : 1); return;
        case "Home": e.preventDefault(); transport.goto(0); return;
        case "End": e.preventDefault(); transport.end(); return;
        case "Delete": case "Backspace": e.preventDefault(); deleteSelected(e.shiftKey); return;
        case "Escape": ui.set({ selected: [], tool: "select" }); return;
      }
      if (/^[1-9]$/.test(k) && !mod && !e.altKey && switchCamera(Number(k) - 1)) { e.preventDefault(); return; }
      if (k === "k") transport.pause(); else if (k === "l") transport.forward(); else if (k === "j") transport.backward();
      else if (k === "s") splitAtPlayhead();
      else if (k === "f" && !e.metaKey && !e.ctrlKey && !e.altKey) void freezeAtPlayhead();
      else if (k === "m") toggleMarker();
      else if (k === "i" && !e.altKey && !e.shiftKey) markRange("in");
      else if (k === "o" && !e.altKey && !e.shiftKey) markRange("out");
      else if (e.altKey && e.code === "KeyX") { e.preventDefault(); clearRange(); }
      else if (k === "r" && !e.altKey) reverseSelected();
      else if (k === "p") zoomClip("golpe");
      else if (k === "b") cutOnBeats(1);
      else if (k === "g") ui.set({ guides: GUIDES[(GUIDES.findIndex((g) => g.id === ui.guides) + 1) % GUIDES.length].id });
      else if (k === "c") ui.set({ tool: ui.tool === "razor" ? "select" : "razor" });
      else if (k === "v") ui.set({ tool: "select" });
      else if (k === "n") ui.set({ snap: !ui.snap });
    };
    const up = (e: KeyboardEvent) => { const st = useApp.getState(); if (e.key === " " && st.screen === "editor" && st.workspace === "video" && !(e.target as HTMLElement).matches?.("input,textarea,select")) e.preventDefault(); };
    window.addEventListener("keydown", h); window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", h); window.removeEventListener("keyup", up); };
  }, []);
}

export function VideoWorkspace() {
  const doc = useApp((s) => s.doc)!;
  const exportOpen = useVideo((s) => s.exportOpen); const set = useVideo((s) => s.set);
  useVideoKeys();

  // Al entrar: recupera los archivos guardados en este equipo y sincroniza el cabezal.
  useEffect(() => {
    const v = getVideo(useApp.getState().doc!);
    void hydrateMedia(v.media).then((missing) => { set({ missing }); player.refresh(); });
    set({ time: Math.min(useVideo.getState().time, projectDuration(v)) });
    return () => { player.pause(); };
  }, [doc.id]);  

  const v = getVideo(doc); const hasClips = v.tracks.some((t) => t.clips.length);
  return (
    <div className="ws ws-video"
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }}
      onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); e.stopPropagation(); void importFiles(Array.from(e.dataTransfer.files)); } }}>
      <div className="optionsbar vid-options" ref={scrollCue}>
        <span className="vid-proj"><Icon name="film" size={16} /> {doc.width} × {doc.height} · {fpsLabel(v.fps)} fps</span>
        <span className="hint small kbd-hint">Espacio reproduce · S corta · Supr borra · Mayús+Supr borra y cierra el hueco · C cuchilla · J K L velocidad</span>
        <button className="btn sm" data-testid="reel-format" onClick={setReelFormat} title="Lienzo vertical 1080 × 1920 para reels"><Icon name="phone" size={14} /> Reel 9:16</button>
        <button className="btn sm" data-testid="vertical-auto" disabled={!hasClips} onClick={() => void autoVertical()} title="Pasar a vertical 9:16 siguiendo a la persona"><Icon name="phone" size={14} /> Vertical automático</button>
        <button className="btn sm" data-testid="silence-auto" disabled={!hasClips} onClick={() => void openSilences()} title="Buscar y cortar las pausas del clip elegido"><Icon name="scissors" size={14} /> Quitar silencios</button>
        <span className="grow" />
        <button className="btn sm" data-testid="record-screen" onClick={() => void openScreenRecorder()} title="Grabar la pantalla para un tutorial o una demo"><Icon name="play" size={14} /> Grabar pantalla</button>
        <button className="btn sm" data-testid="record-voice" onClick={openRecorder} title="Grabar tu voz con el micrófono"><Icon name="mic" size={14} /> Grabar voz</button>
        <button className="btn sm" onClick={async () => { const f = await pickFiles("video/*,audio/*,image/*,.mkv,.mov,.m4v", true); if (f.length) await importFiles(f); }}><Icon name="upload" size={14} /> Importar</button>
        <button className="btn sm" disabled={!hasClips} onClick={() => set({ exportOpen: true })} title="Exportar el video (Ctrl/⌘+E)" data-testid="export"><Icon name="download" size={14} /> Exportar</button>
      </div>
      <div className="ws-body">
        <LeftPanel />
        <div className="vid-center">
          <Preview />
          <Transport />
          <Timeline />
        </div>
        <aside className="sidepanel vid-right"><PanelPin side="right" />
          <Inspector />
          <HistoryPanel />
        </aside>
      </div>
      {exportOpen && <ExportDialog />}
      <AutoDialogs />
    </div>
  );
}

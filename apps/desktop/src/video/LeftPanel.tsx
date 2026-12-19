import { useRef } from "react";
import { findClip, formatDuration, getVideo, overlapWithPrevious, type MediaItem, type VTransitionType } from "@estudio/document";
import { useApp } from "../store";
import { pickFiles, saveFile } from "../platform";
import { hasMedia, relinkMany, relinkMedia, subscribeMedia } from "./mediaStore";
import { addTitle, addToTimeline, insertAtPlayhead, deleteMedia, importFiles, importSrt, player, setTransition, srtBlob, useVideo, type VideoPanel } from "./videoStore";
import { Icon } from "../components/Icon";
import { useEffect, useState } from "react";

const TABS: { id: VideoPanel; label: string; icon: string }[] = [
  { id: "media", label: "Medios", icon: "film" }, { id: "titles", label: "Títulos", icon: "title" }, { id: "transitions", label: "Transiciones", icon: "dissolve" },
];

export function LeftPanel() {
  const panel = useVideo((s) => s.panel); const set = useVideo((s) => s.set);
  return (
    <aside className="sidepanel vid-left">
      <div className="vid-tabs" role="tablist">
        {TABS.map((t) => <button key={t.id} role="tab" aria-selected={panel === t.id} className={panel === t.id ? "on" : ""} onClick={() => set({ panel: t.id })} data-testid={"tab-" + t.id}><Icon name={t.icon} size={15} />{t.label}</button>)}
      </div>
      <div className="vid-leftbody">
        {panel === "media" && <MediaBin />}
        {panel === "titles" && <TitlesPanel />}
        {panel === "transitions" && <TransitionsPanel />}
      </div>
    </aside>
  );
}

function MediaCard({ item }: { item: MediaItem }) {
  const present = hasMedia(item.id);
  const reconnect = async () => { const f = (await pickFiles(item.kind + "/*,.mkv,.mov"))[0]; if (f) { await relinkMedia(item, f); useApp.getState().toast("Archivo reconectado"); } };
  return (
    <div className={"media-card" + (present ? "" : " missing")} draggable={present} data-testid="media-card"
      onDragStart={(e) => { e.dataTransfer.setData("application/x-estudio-media", item.id); e.dataTransfer.effectAllowed = "copy"; }}
      onDoubleClick={() => present && addToTimeline(item.id)} title={present ? "Arrástralo a la línea de tiempo o haz doble clic" : "Falta el archivo original"}>
      <div className="mc-thumb" style={item.thumb ? { backgroundImage: `url(${item.thumb})` } : undefined}>
        {!item.thumb && <Icon name={item.kind === "audio" ? "music" : "film"} size={26} />}
        <span className="mc-dur">{item.kind === "image" ? "Imagen" : formatDuration(item.duration)}</span>
        {item.kind === "video" && !item.hasAudio && <span className="mc-mute" title="Sin audio"><Icon name="mute" size={11} /></span>}
      </div>
      <div className="mc-name" title={item.name}>{item.name}</div>
      <div className="mc-actions">
        {present
          ? <button className="vbtn sm" title="Añadir a la línea de tiempo en el cabezal" onClick={() => addToTimeline(item.id)}><Icon name="plus" size={14} /></button>
          : <button className="link" onClick={reconnect}>Reconectar</button>}
        {present && <button className="vbtn sm" title="Insertar en el cabezal y correr todo lo que sigue (Alt al soltar en la línea de tiempo)" onClick={() => insertAtPlayhead(item.id)} data-testid="media-insert"><Icon name="download" size={14} /></button>}
        <button className="vbtn sm" title="Quitar del proyecto (y sus clips)" onClick={() => deleteMedia(item.id)}><Icon name="trash" size={14} /></button>
      </div>
    </div>
  );
}

function MediaBin() {
  const doc = useApp((s) => s.doc)!; const importing = useVideo((s) => s.importing);
  const [, tick] = useState(0); useEffect(() => subscribeMedia(() => tick((n) => n + 1)), []);
  const items = Object.values(getVideo(doc).media);
  const [over, setOver] = useState(false);
  const absent = items.filter((m) => !hasMedia(m.id));
  const relinkBatch = async (dir: boolean) => {
    const files = await pickFiles("video/*,audio/*,image/*,.mkv,.mov,.m4v", true, dir);
    if (!files.length) return;
    const r = await relinkMany(absent, files); player.refresh();
    useApp.getState().toast(r.unmatched.length ? `Reconectados ${r.linked}; faltan ${r.unmatched.length} (${r.unmatched.slice(0, 2).map((m) => m.name).join(", ")}${r.unmatched.length > 2 ? "…" : ""})` : `Reconectados ${r.linked} medios`, r.unmatched.length ? "error" : "info");
  };
  const pick = async () => { const f = await pickFiles("video/*,audio/*,image/*,.mkv,.mov,.m4v", true); if (f.length) await importFiles(f); };
  return (
    <div className={"media-bin" + (over ? " over" : "")}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { setOver(false); if (e.dataTransfer.files.length) { e.preventDefault(); e.stopPropagation(); void importFiles(Array.from(e.dataTransfer.files)); } }}>
      <button className="btn primary wide" onClick={pick} data-testid="import"><Icon name="upload" size={16} /> Importar medios</button>
      {absent.length > 0 && (
        <div className="relink-banner" role="status" data-testid="relink-banner">
          <b>Faltan {absent.length} archivo{absent.length > 1 ? "s" : ""} de medios</b>
          <span>Elige los archivos (o su carpeta) y se reconectan todos de una vez, por nombre.</span>
          <div className="relink-actions">
            <button className="btn sm" onClick={() => relinkBatch(false)} data-testid="relink-files">Elegir archivos</button>
            <button className="btn sm" onClick={() => relinkBatch(true)} data-testid="relink-folder">Elegir carpeta</button>
          </div>
        </div>
      )}
      {importing > 0 && <div className="mc-importing">Importando {importing} archivo{importing > 1 ? "s" : ""}…</div>}
      {!items.length && !importing ? (
        <div className="bin-empty"><Icon name="film" size={30} /><b>Aún no hay medios</b><span>Importa videos, audios o imágenes, o arrástralos aquí. También puedes traerlos desde tu disco.</span></div>
      ) : (
        <div className="media-grid">{items.map((m) => <MediaCard key={m.id} item={m} />)}</div>
      )}
      <p className="vid-note">Al guardar el proyecto, los medios viajan dentro del archivo .estudio (hasta 1 GB). Si algo falta, reconéctalo en lote.</p>
    </div>
  );
}

const TITLE_PRESETS: { name: string; sample: string; style: Parameters<typeof addTitle>[0]; over: Parameters<typeof addTitle>[1]; text: string }[] = [
  { name: "Título grande", sample: "Aa", text: "Título", style: { fontSize: 140, bold: true }, over: { y: 0 } },
  { name: "Subtítulo", sample: "Aa", text: "Subtítulo", style: { fontSize: 64, bold: false }, over: { y: 0 } },
  { name: "Tercio inferior", sample: "Aa", text: "Nombre Apellido\nCargo o descripción", style: { fontSize: 48, bold: true, align: "left", background: "rgba(0,0,0,.55)" }, over: { x: -380, y: 360 } },
  { name: "Texto dorado", sample: "Aa", text: "Estreno", style: { fontSize: 120, bold: true, italic: true, color: "#fbbf24" }, over: { y: 0 } },
  { name: "Créditos", sample: "Aa", text: "Dirigido por\nTu Nombre", style: { fontSize: 56, bold: false }, over: { y: 0 } },
  { name: "Subtítulo de diálogo", sample: "Aa", text: "Escribe aquí lo que se dice", style: { fontSize: 52, bold: true, background: "rgba(0,0,0,.6)" }, over: { y: 420 } },
];

function TitlesPanel() {
  return (
    <div className="vid-presets">
      <p className="vid-help">Un título se coloca en el cabezal, en la pista de video libre más alta. Edita texto, tipografía y color en el panel derecho.</p>
      <div className="row" style={{ gap: 6, flexWrap: "wrap", margin: "6px 0" }}>
        <button className="btn sm" data-testid="srt-import" onClick={async () => { const f = (await pickFiles(".srt,.vtt,text/plain"))[0]; if (f) await importSrt(f); }}>Importar subtítulos (.srt)</button>
        <button className="btn sm" data-testid="srt-export" onClick={async () => {
          const b = srtBlob(); const st = useApp.getState();
          if (!b) { st.toast("No hay subtítulos: importa un .srt para crear la pista."); return; }
          await saveFile({ blob: b, defaultName: `${st.doc?.name || "subtitulos"}.srt`, filterName: "Subtítulos SRT", extensions: ["srt"] });
        }}>Exportar .srt</button>
      </div>
      <div className="preset-grid">
        {TITLE_PRESETS.map((p) => (
          <button key={p.name} className="preset-card" onClick={() => addTitle(p.style, p.over, p.text)} data-testid="title-preset">
            <span className="pc-sample" style={{ fontWeight: p.style?.bold ? 800 : 400, fontStyle: p.style?.italic ? "italic" : "normal", color: p.style?.color }}>{p.sample}</span>
            <b>{p.name}</b>
          </button>
        ))}
      </div>
    </div>
  );
}

const TRANSITIONS: { id: VTransitionType; name: string; desc: string }[] = [
  { id: "dissolve", name: "Disolvencia cruzada", desc: "Un clip se funde con el otro; el audio cruza suavemente." },
  { id: "wipe", name: "Barrido", desc: "El clip nuevo aparece de izquierda a derecha." },
  { id: "slide", name: "Deslizar", desc: "El clip nuevo entra desde la derecha." },
];

function TransitionsPanel() {
  const doc = useApp((s) => s.doc)!; const selected = useVideo((s) => s.selected);
  const v = getVideo(doc); const f = selected.length === 1 ? findClip(v, selected[0]) : null;
  const dur = useRef(1); const [d, setD] = useState(1); dur.current = d;
  const can = !!f && f.clip.kind !== undefined;
  const has = f?.clip.transition; const ov = f ? overlapWithPrevious(f.track, f.clip) : 0;
  return (
    <div className="vid-presets">
      <p className="vid-help">{!f ? "Selecciona un clip que tenga otro pegado justo antes, en la misma pista, y elige una transición." : has ? `“${f.clip.name}” tiene una transición de ${has.duration.toFixed(1)} s.` : ov > 0 ? "Este clip ya se solapa con el anterior." : `Aplica la transición al inicio de “${f.clip.name}”.`}</p>
      <label className="opt-line"><span>Duración</span><input type="range" min={0.2} max={3} step={0.1} value={d} onChange={(e) => setD(+e.target.value)} /><b>{d.toFixed(1)} s</b></label>
      <div className="tr-list">
        {TRANSITIONS.map((t) => (
          <button key={t.id} className={"tr-card" + (has?.type === t.id ? " on" : "")} disabled={!can} onClick={() => setTransition(f!.clip.id, t.id, dur.current)} data-testid={"tr-" + t.id}>
            <Icon name={t.id} size={22} /><span><b>{t.name}</b><em>{t.desc}</em></span>
          </button>
        ))}
      </div>
      {has && <button className="btn sm" onClick={() => setTransition(f!.clip.id, null)}>Quitar transición</button>}
      <p className="vid-help">Para fundidos a negro o desde negro, usa “Fundido de entrada/salida” en el inspector del clip.</p>
    </div>
  );
}

import { useState } from "react";
import { PRESET_GROUPS } from "@estudio/document";
import { useApp } from "../store";
import { WORKSPACES, type WorkspaceId } from "../workspaces";
import { deleteProject } from "../storage";
import { Icon } from "./Icon";

/** Caja proporcional dentro de un área fija de 56 px de alto: formatos apaisados y verticales se leen igual de bien. */
const shapeStyle = (w: number, h: number): React.CSSProperties => {
  const r = Math.min(8, Math.max(0.125, (w || 1) / (h || 1)));
  return r >= 1 ? { width: Math.min(100, 56 * r), aspectRatio: String(r) } : { height: 56, aspectRatio: String(r) };
};

export function Home({ onOpen }: { onOpen(): void }) {
  const { newProject, recents, openRecent } = useApp();
  const [group, setGroup] = useState(PRESET_GROUPS[0].id);
  const [custom, setCustom] = useState({ w: 1920, h: 1080 });
  const [localRecents, setLocal] = useState(recents);

  const create = (name: string, width: number, height: number, ws: WorkspaceId = "foto") =>
    newProject({ name, width, height, background: ws === "foto" || ws === "marca" ? "#ffffff" : "#ffffff" }, ws);
  const g = PRESET_GROUPS.find((x) => x.id === group)!;

  return (
    <main className="home">
      <section className="hero">
        <h1>¿Qué quieres crear hoy?</h1>
        <p>Elige un espacio y empieza. Tu proyecto se puede abrir en cualquier espacio con un clic.</p>
      </section>

      <div className="section-label"><span className="step">1</span><h2>Elige un espacio de trabajo</h2><p>Cada uno abre el mismo proyecto con herramientas distintas.</p></div>
      <section className="cards">
        {WORKSPACES.map((w) => {
          const preset = PRESET_GROUPS.find((x) => x.id === w.presetGroup)!.presets.find((p) => p.id === w.presetId)!;
          return (
            <button key={w.id} className="card" style={{ ["--ws" as string]: w.accent }}
              title={w.tagline} onClick={() => create(w.label === "Foto" ? "Proyecto de foto" : `Proyecto ${w.label}`, preset.width, preset.height, w.id)}>
              <span className="card-art"><span className="card-icon"><Icon name={w.icon} size={26} /></span></span>
              {!w.ready && <em className="soon">Vista previa</em>}
              <span className="card-body"><strong>{w.label}</strong><small>{w.createTitle}</small></span>
            </button>
          );
        })}
      </section>

      <div className="section-label"><span className="step">2</span><h2>…o empieza con un tamaño rápido</h2><p>Medidas listas para cada plataforma.</p></div>
      <section className="size-zone">
        <div className="block-head">
          <div className="seg">
            {PRESET_GROUPS.map((p) => (
              <button key={p.id} className={p.id === group ? "on" : ""} onClick={() => setGroup(p.id)}>{p.label}</button>
            ))}
          </div>
        </div>
        <div className="presets">
          {g.presets.map((p) => (
            <button key={p.id} className="preset" onClick={() => create(p.name, p.width, p.height)}>
              <span className="preset-stage"><span className="preset-shape" style={shapeStyle(p.width, p.height)} /></span>
              <strong>{p.name}</strong>
              <small>{p.width} × {p.height}{p.note ? ` · ${p.note}` : ""}</small>
            </button>
          ))}
          <div className="preset custom">
            <span className="preset-stage"><span className="preset-shape" style={shapeStyle(custom.w, custom.h)} /></span>
            <strong>Tamaño personalizado</strong>
            <div className="row">
              <input type="number" min={1} max={16384} value={custom.w} onChange={(e) => setCustom({ ...custom, w: +e.target.value })} aria-label="Ancho" />
              <span>×</span>
              <input type="number" min={1} max={16384} value={custom.h} onChange={(e) => setCustom({ ...custom, h: +e.target.value })} aria-label="Alto" />
            </div>
            <button className="btn primary" onClick={() => create("Sin título", custom.w, custom.h)}>Crear</button>
          </div>
        </div>
      </section>

      <section className="panel-block">
        <div className="block-head">
          <h2>Proyectos recientes</h2>
          <div className="row">
            <button className="btn" onClick={onOpen}><Icon name="open" size={16} /> Abrir archivo o imagen</button>
            <button className="btn" disabled title="Próximamente"><Icon name="cloud" size={16} /> Drive · iCloud · OneDrive · Dropbox</button>
          </div>
        </div>
        {localRecents.length === 0 ? (
          <p className="empty">Aún no hay proyectos. Crea uno arriba o arrastra una imagen a esta ventana.</p>
        ) : (
          <div className="recents">
            {localRecents.map((r) => (
              <div key={r.id} className="recent">
                <button className="thumb" onClick={() => openRecent(r.id, "foto")}>
                  {r.thumb ? <img src={r.thumb} alt="" /> : <span />}
                </button>
                <div className="recent-meta">
                  <strong title={r.name}>{r.name}</strong>
                  <small>{r.width}×{r.height} · {new Date(r.updatedAt).toLocaleDateString("es")}</small>
                </div>
                <button className="icon-btn sm" title="Quitar" onClick={async () => { await deleteProject(r.id); setLocal(localRecents.filter((x) => x.id !== r.id)); }}>
                  <Icon name="trash" size={15} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

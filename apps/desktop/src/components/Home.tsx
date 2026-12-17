import { useState } from "react";
import { PRESET_GROUPS } from "@estudio/document";
import { useApp } from "../store";
import { WORKSPACES, type WorkspaceId } from "../workspaces";
import { deleteProject } from "../storage";
import { Icon } from "./Icon";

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

      <section className="cards">
        {WORKSPACES.map((w) => {
          const preset = PRESET_GROUPS.find((x) => x.id === w.presetGroup)!.presets.find((p) => p.id === w.presetId)!;
          return (
            <button key={w.id} className="card" style={{ ["--ws" as string]: w.accent }}
              onClick={() => create(w.label === "Foto" ? "Proyecto de foto" : `Proyecto ${w.label}`, preset.width, preset.height, w.id)}>
              <span className="card-icon"><Icon name={w.icon} size={26} /></span>
              <strong>{w.createTitle}</strong>
              <small>{w.tagline}</small>
              {!w.ready && <em className="soon">Vista previa</em>}
            </button>
          );
        })}
      </section>

      <section className="panel-block">
        <div className="block-head">
          <h2>Empezar con un tamaño</h2>
          <div className="seg">
            {PRESET_GROUPS.map((p) => (
              <button key={p.id} className={p.id === group ? "on" : ""} onClick={() => setGroup(p.id)}>{p.label}</button>
            ))}
          </div>
        </div>
        <div className="presets">
          {g.presets.map((p) => (
            <button key={p.id} className="preset" onClick={() => create(p.name, p.width, p.height)}>
              <span className="preset-shape" style={{ aspectRatio: `${p.width}/${p.height}` }} />
              <strong>{p.name}</strong>
              <small>{p.width} × {p.height}{p.note ? ` · ${p.note}` : ""}</small>
            </button>
          ))}
          <div className="preset custom">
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

import { useApp } from "../store";
import { workspaceById, type WorkspaceId } from "../workspaces";
import { DocPreview } from "../components/DocPreview";
import { Icon } from "../components/Icon";

interface Cfg { left?: string[]; right: string[]; bottom?: "timeline" | "filmstrip"; frame?: "device"; soon: string[] }

const CFG: Partial<Record<WorkspaceId, Cfg>> = {
  vector: { left: ["Pluma", "Formas", "Nodos", "Degradados"], right: ["Trazado", "Relleno y borde", "Alinear", "Capas"], soon: ["Pluma y curvas Bézier", "Operaciones booleanas", "Exportar SVG", "Biblioteca de íconos"] },
  revelado: { right: ["Luz", "Color", "Curvas", "Detalle", "Preajustes"], bottom: "filmstrip", soon: ["Exposición, contraste y color", "Edición no destructiva", "Preajustes y lotes", "Calificación y etiquetas"] },
  video: { left: ["Medios", "Efectos", "Transiciones"], right: ["Inspector", "Color", "Audio"], bottom: "timeline", soon: ["Cortar, unir y recortar", "Subtítulos automáticos", "Transiciones y color", "Exportar MP4"] },
  motion: { right: ["Propiedades", "Fotogramas clave", "Efectos"], bottom: "timeline", soon: ["Animar capas con fotogramas clave", "Curvas de suavizado", "Plantillas de texto animado", "Exportar GIF / MP4 / Lottie"] },
  ui: { left: ["Páginas", "Capas", "Componentes"], right: ["Diseño", "Estilos", "Prototipo"], frame: "device", soon: ["Auto-layout y restricciones", "Componentes y variantes", "Prototipos interactivos", "Exportar a código y a Figma"] },
};

export function PlaceholderWorkspace({ id }: { id: WorkspaceId }) {
  const doc = useApp((s) => s.doc);
  const ws = workspaceById(id); const cfg = CFG[id]!;
  const switchWorkspace = useApp((s) => s.switchWorkspace);
  return (
    <div className="ws ws-placeholder">
      <div className="ph-banner">
        <Icon name="sparkle" size={16} />
        <span><b>{ws.label}</b> está en construcción. Ya ves aquí tu mismo proyecto{doc ? ` “${doc.name}”` : ""}; edítalo en <button className="link" onClick={() => switchWorkspace("foto")}>Foto</button> y los cambios aparecen al instante.</span>
      </div>
      <div className="ws-body">
        {cfg.left && (
          <aside className="sidepanel narrow">
            {cfg.left.map((t) => <div key={t} className="ph-block"><h3>{t}</h3><div className="ph-lines" /></div>)}
          </aside>
        )}
        <div className="ph-center">
          <div className="ph-stage"><DocPreview frame={cfg.frame} /></div>
          {cfg.bottom === "timeline" && doc && (
            <div className="ph-timeline">
              <div className="tl-head"><b>Línea de tiempo</b><span>{doc.timeline.fps} fps · {doc.timeline.duration}s</span></div>
              {["Video 1", "Texto", "Audio 1"].map((t, i) => <div key={t} className="tl-track"><span>{t}</span><i style={{ width: `${[70, 40, 85][i]}%`, marginLeft: `${[0, 15, 0][i]}%` }} /></div>)}
            </div>
          )}
          {cfg.bottom === "filmstrip" && doc && (
            <div className="ph-filmstrip">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className={i === 0 ? "on" : ""} />)}</div>
          )}
        </div>
        <aside className="sidepanel">
          {cfg.right.map((t) => <div key={t} className="ph-block"><h3>{t}</h3><div className="ph-lines" /><div className="ph-lines short" /></div>)}
          <div className="ph-soon"><h3>Próximamente</h3><ul>{cfg.soon.map((s) => <li key={s}>{s}</li>)}</ul></div>
        </aside>
      </div>
    </div>
  );
}

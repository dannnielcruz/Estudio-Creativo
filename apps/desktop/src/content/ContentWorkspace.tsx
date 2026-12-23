import "./content.css";
import { useApp } from "../store";
import { Icon } from "../components/Icon";
import { Menu } from "../chrome/Menu";
import { useContent } from "./contentStore";
import { SocialLeft, SocialRight, SocialStage } from "./SocialView";
import { IconLeft, IconRight, IconStage } from "./IconView";
import { BookLeft, BookRight, BookStage } from "./BookView";
import { ProfileLeft, ProfileRight, ProfileStage } from "./ProfileView";

const KINDS = [
  { id: "redes", label: "Redes sociales", icon: "post" },
  { id: "iconos", label: "Íconos", icon: "grid" },
  { id: "documento", label: "Documento", icon: "file" },
] as const;

/** Una sola barra: la vista de Contenido y, dentro de «Crear», un selector de qué se crea (no una segunda fila de pestañas). */
function ContentBar() {
  const view = useContent((s) => s.view); const tab = useContent((s) => s.tab); const set = useContent((s) => s.set);
  const kind = KINDS.find((k) => k.id === tab)!;
  return (
    <div className="ct-bar">
      <div className="ct-tabs seg" role="tablist" aria-label="Vista de Contenido">
        <button role="tab" aria-selected={view === "crear"} className={view === "crear" ? "on" : ""} data-testid="view-crear" onClick={() => set({ view: "crear" })}><Icon name="pencil" size={15} /> Crear</button>
        <button role="tab" aria-selected={view === "perfil"} className={view === "perfil" ? "on" : ""} data-testid="view-perfil" onClick={() => set({ view: "perfil" })}><Icon name="layout" size={15} /> Perfil</button>
      </div>
      {view === "crear" && (
        <Menu className="btn ct-kind" testid="content-kind" label={`Qué quieres crear: ${kind.label}`}
          trigger={<><Icon name={kind.icon} size={15} />{kind.label}<Icon name="chevron" size={12} /></>}
          items={KINDS.map((k) => ({ label: k.label, testid: `tab-${k.id}`, onClick: () => set({ tab: k.id }) }))} />
      )}
    </div>
  );
}

/**
 * Contenido: publicaciones para redes, íconos, documentos y la maqueta de perfil. No guarda un modelo propio
 * de dibujo: todo son mesas y capas del documento común, así Vector, Foto y Marca los ven y editan (ADR 0007).
 */
export function ContentWorkspace() {
  const tab = useContent((s) => s.tab); const view = useContent((s) => s.view);
  const doc = useApp((s) => s.doc);
  if (!doc) return null;
  const crear = view === "crear";
  return (
    <div className="ws ws-content">
      <div className="ws-body">
        {!crear ? <ProfileLeft /> : tab === "redes" ? <SocialLeft /> : tab === "iconos" ? <IconLeft /> : <BookLeft />}
        <main className="ct-center">
          <ContentBar />
          {!crear ? <ProfileStage /> : tab === "redes" ? <SocialStage /> : tab === "iconos" ? <IconStage /> : <BookStage />}
        </main>
        {!crear ? <ProfileRight /> : tab === "redes" ? <SocialRight /> : tab === "iconos" ? <IconRight /> : <BookRight />}
      </div>
    </div>
  );
}

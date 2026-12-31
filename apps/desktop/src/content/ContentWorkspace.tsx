import "./content.css";
import { useApp } from "../store";
import { Icon } from "../components/Icon";
import { Menu } from "../chrome/Menu";
import { useContent } from "./contentStore";
import { SocialLeft, SocialRight, SocialStage } from "./SocialView";
import { IconLeft, IconRight, IconStage } from "./IconView";
import { BookLeft, BookRight, BookStage } from "./BookView";
import { ProfileLeft, ProfileRight, ProfileStage } from "./ProfileView";
import { CalendarLeft, CalendarRight, CalendarStage } from "./CalendarView";
import { DeckLeft, DeckRight, DeckStage } from "./DeckView";
import { Presenter } from "./Presenter";

const KINDS = [
  { id: "redes", label: "Redes sociales", icon: "post" },
  { id: "iconos", label: "Íconos", icon: "grid" },
  { id: "documento", label: "Documento", icon: "file" },
  { id: "presentacion", label: "Presentaciones y manual", icon: "play" },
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
        <button role="tab" aria-selected={view === "calendario"} className={view === "calendario" ? "on" : ""} data-testid="view-calendario" onClick={() => set({ view: "calendario" })}><Icon name="calendar" size={15} /> Calendario</button>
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
 * Contenido: publicaciones para redes, íconos, documentos, la maqueta de perfil y el calendario. No guarda un modelo propio
 * de dibujo: todo son mesas y capas del documento común, así Vector, Foto y Marca los ven y editan (ADR 0007).
 */
export function ContentWorkspace() {
  const tab = useContent((s) => s.tab); const view = useContent((s) => s.view);
  const doc = useApp((s) => s.doc);
  if (!doc) return null;
  const crear = view === "crear";
  return (
    <div className={"ws ws-content ct-view-" + view}>
      <div className="ws-body">
        {view === "calendario" ? <CalendarLeft /> : !crear ? <ProfileLeft /> : tab === "redes" ? <SocialLeft /> : tab === "iconos" ? <IconLeft /> : tab === "documento" ? <BookLeft /> : <DeckLeft />}
        <main className="ct-center">
          <ContentBar />
          {view === "calendario" ? <CalendarStage /> : !crear ? <ProfileStage /> : tab === "redes" ? <SocialStage /> : tab === "iconos" ? <IconStage /> : tab === "documento" ? <BookStage /> : <DeckStage />}
        </main>
        {view === "calendario" ? <CalendarRight /> : !crear ? <ProfileRight /> : tab === "redes" ? <SocialRight /> : tab === "iconos" ? <IconRight /> : tab === "documento" ? <BookRight /> : <DeckRight />}
      </div>
      <Presenter />
    </div>
  );
}

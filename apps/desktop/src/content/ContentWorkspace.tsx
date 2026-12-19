import "./content.css";
import { useApp } from "../store";
import { Icon } from "../components/Icon";
import { useContent } from "./contentStore";
import { SocialLeft, SocialRight, SocialStage } from "./SocialView";
import { IconLeft, IconRight, IconStage } from "./IconView";
import { BookLeft, BookRight, BookStage } from "./BookView";

/**
 * Contenido: publicaciones para redes e íconos de app. No guarda un modelo propio de dibujo:
 * todo son mesas y capas del documento común, así Vector, Foto y Marca los ven y editan (ADR 0007).
 */
export function ContentWorkspace() {
  const tab = useContent((s) => s.tab); const set = useContent((s) => s.set);
  const doc = useApp((s) => s.doc);
  if (!doc) return null;
  return (
    <div className="ws ws-content">
      <div className="ws-body">
        {tab === "redes" ? <SocialLeft /> : tab === "iconos" ? <IconLeft /> : <BookLeft />}
        <main className="ct-center">
          <div className="ct-tabs seg" role="tablist" aria-label="Qué quieres crear">
            <button role="tab" aria-selected={tab === "redes"} className={tab === "redes" ? "on" : ""} data-testid="tab-redes" onClick={() => set({ tab: "redes" })}><Icon name="share" size={15} /> Redes sociales</button>
            <button role="tab" aria-selected={tab === "iconos"} className={tab === "iconos" ? "on" : ""} data-testid="tab-iconos" onClick={() => set({ tab: "iconos" })}><Icon name="grid" size={15} /> Íconos</button>
            <button role="tab" aria-selected={tab === "documento"} className={tab === "documento" ? "on" : ""} data-testid="tab-documento" onClick={() => set({ tab: "documento" })}><Icon name="file" size={15} /> Documento</button>
          </div>
          {tab === "redes" ? <SocialStage /> : tab === "iconos" ? <IconStage /> : <BookStage />}
        </main>
        {tab === "redes" ? <SocialRight /> : tab === "iconos" ? <IconRight /> : <BookRight />}
      </div>
    </div>
  );
}

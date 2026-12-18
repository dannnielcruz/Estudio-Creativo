import "./content.css";
import { useApp } from "../store";
import { Icon } from "../components/Icon";
import { useContent } from "./contentStore";
import { SocialLeft, SocialRight, SocialStage } from "./SocialView";
import { IconLeft, IconRight, IconStage } from "./IconView";

/**
 * Contenido: publicaciones para redes e íconos de app. No guarda un modelo propio de dibujo:
 * todo son mesas y capas del documento común, así Vector, Foto y Marca los ven y editan (ADR 0006).
 */
export function ContentWorkspace() {
  const tab = useContent((s) => s.tab); const set = useContent((s) => s.set);
  const doc = useApp((s) => s.doc);
  if (!doc) return null;
  return (
    <div className="ws ws-content">
      <div className="ws-body">
        {tab === "redes" ? <SocialLeft /> : <IconLeft />}
        <main className="ct-center">
          <div className="ct-tabs seg" role="tablist" aria-label="Qué quieres crear">
            <button role="tab" aria-selected={tab === "redes"} className={tab === "redes" ? "on" : ""} data-testid="tab-redes" onClick={() => set({ tab: "redes" })}><Icon name="share" size={15} /> Redes sociales</button>
            <button role="tab" aria-selected={tab === "iconos"} className={tab === "iconos" ? "on" : ""} data-testid="tab-iconos" onClick={() => set({ tab: "iconos" })}><Icon name="grid" size={15} /> Íconos</button>
          </div>
          {tab === "redes" ? <SocialStage /> : <IconStage />}
        </main>
        {tab === "redes" ? <SocialRight /> : <IconRight />}
      </div>
    </div>
  );
}

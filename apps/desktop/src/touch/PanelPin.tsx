import { isDexLayout, useTouch } from "./touchStore";
import { useChrome, type Side } from "../chrome/chromeStore";
import { Icon } from "../components/Icon";
import { DockGrip } from "./DockGrip";

/** ¿Aquí se pueden anclar los paneles? En la tablet, con su interfaz táctil o en DeX; en Mac y Windows no. */
export const canPinPanels = (isTouch: boolean) => isTouch || isDexLayout(isTouch, navigator.userAgent);

/** Cabecera de cada panel: anclado queda fijo; desanclado se esconde al trabajar en el lienzo. */
export function PanelPin({ side }: { side: Side }) {
  const show = useTouch((s) => canPinPanels(s.isTouch));
  const pinned = useChrome((s) => !s.unpinned[side]);
  if (!show) return null;
  const name = side === "left" ? "izquierdo" : "derecho";
  return (
    <div className="panel-pin">
      <DockGrip />
      <button type="button" className={"pin-btn" + (pinned ? " on" : "")} aria-pressed={pinned} data-testid={`panel-pin-${side}`} title={pinned ? `Desanclar el panel ${name}` : `Anclar el panel ${name}`} onClick={() => useChrome.getState().setPinned(side, !pinned)}>
        <Icon name="pin" size={16} />
        {pinned ? "Anclado" : "Anclar"}
      </button>
    </div>
  );
}

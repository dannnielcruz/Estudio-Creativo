import { useApp } from "../store";
import { Icon } from "../components/Icon";
import { AdjustSection } from "../components/AdjustSection";
import { FxSection, HistoryPanel, LayersPanel, Section } from "../components/Panels";
import { addAdjustLayer, addMask, applyLayerMask, deleteMask, invertLayerMask, toggleAlphaLock, toggleClip, toggleMask, toggleReference } from "../maskOps";
import { clearActive, fillActive, flattenImage, mergeDown, mergeDownBlocker, mergeVisible } from "../layerOps";
import { flipActive, rotateActive90 } from "../photoOps";
import { rasterizeActive } from "../filterOps";
import { beginTransform } from "../transformOps";
import { pickFiles } from "../platform";
import { PanelPin } from "../touch/PanelPin";

interface Action { id: string; label: string; run: () => void; disabled?: boolean; on?: boolean }

function Actions({ items }: { items: Action[] }) {
  return (
    <div className="draw-actions">
      {items.map((a) => (
        <button key={a.id} className={"draw-action" + (a.on ? " on" : "")} data-testid={`layer-act-${a.id}`} disabled={a.disabled} aria-pressed={a.on} onClick={a.run}>{a.label}</button>
      ))}
    </div>
  );
}

const importImage = async () => { for (const f of await pickFiles("image/*", true)) await useApp.getState().importImage(f); };

/** Todo lo que se le puede hacer a la capa activa, a la vista. */
function LayerSettings() {
  const doc = useApp((s) => s.doc);
  const id = useApp((s) => s.activeLayerId);
  const editTarget = useApp((s) => s.editTarget);
  const patchLayer = useApp((s) => s.patchLayer);
  if (!doc) return null;
  const l = doc.layers.find((x) => x.id === id);
  const raster = l?.kind === "raster" && !l.adjustsBelow && !l.smart;
  const off = !l;
  const move = () => { useApp.getState().setTool("move"); beginTransform(); };
  return (
    <>
      <Section title="Pintura de la capa">
        <Actions items={[
          { id: "lock", label: "Bloquear", on: !!l?.locked, disabled: off, run: () => l && patchLayer(l.id, { locked: !l.locked }, "Bloquear capa") },
          { id: "alpha", label: "Solo sobre lo pintado", on: !!l?.alphaLock, disabled: l?.kind !== "raster", run: toggleAlphaLock },
          { id: "clip", label: "Recortar a la de abajo", on: !!l?.clip, disabled: off || doc.layers[0]?.id === id, run: toggleClip },
          { id: "reference", label: "Referencia del relleno", on: !!l?.reference, disabled: l?.kind !== "raster", run: toggleReference },
          { id: "fill", label: "Rellenar con el color", disabled: !raster, run: fillActive },
          { id: "clear", label: "Limpiar", disabled: !raster, run: clearActive },
        ]} />
      </Section>
      <Section title="Máscara">
        {l?.mask ? (
          <Actions items={[
            { id: "mask-paint", label: "Pintar en la máscara", on: editTarget === "mask", run: () => useApp.setState({ editTarget: editTarget === "mask" ? "layer" : "mask" }) },
            { id: "mask-toggle", label: l.mask.enabled ? "Desactivar" : "Activar", run: toggleMask },
            { id: "mask-invert", label: "Invertir", run: invertLayerMask },
            { id: "mask-apply", label: "Aplicar", disabled: l.kind !== "raster", run: applyLayerMask },
            { id: "mask-delete", label: "Eliminar", run: deleteMask },
          ]} />
        ) : (
          <Actions items={[
            { id: "mask-reveal", label: "Mostrar todo", disabled: off, run: () => addMask("reveal") },
            { id: "mask-hide", label: "Ocultar todo", disabled: off, run: () => addMask("hide") },
            { id: "mask-selection", label: "Desde la selección", disabled: off, run: () => addMask("selection") },
          ]} />
        )}
      </Section>
      <Section title="Combinar y transformar">
        <Actions items={[
          { id: "merge-down", label: "Combinar con la de abajo", disabled: !!mergeDownBlocker(doc, id), run: () => void mergeDown() },
          { id: "merge-visible", label: "Combinar visibles", disabled: doc.layers.filter((x) => x.visible).length < 2, run: () => void mergeVisible() },
          { id: "flatten", label: "Aplanar todo", disabled: !doc.layers.length, run: () => void flattenImage() },
          { id: "transform", label: "Escalar y girar", disabled: off || !!l?.locked, run: move },
          { id: "flip-h", label: "Voltear horizontal", disabled: off, run: () => flipActive("h") },
          { id: "flip-v", label: "Voltear vertical", disabled: off, run: () => flipActive("v") },
          { id: "rot", label: "Girar 90°", disabled: off, run: () => rotateActive90(1) },
          { id: "rasterize", label: "Rasterizar", disabled: !l || (l.kind === "raster" && !l.rotation), run: rasterizeActive },
        ]} />
      </Section>
      <Section title="Añadir">
        <Actions items={[
          { id: "adjust", label: "Capa de ajuste", run: () => addAdjustLayer() },
          { id: "import", label: "Imagen como capa", run: () => void importImage() },
        ]} />
      </Section>
      {l && <AdjustSection l={l} />}
      {l && <FxSection l={l} />}
    </>
  );
}

export function DrawSide() {
  return (
    <aside className="sidepanel draw-side" data-testid="draw-side" aria-label="Capas"><PanelPin side="right" />
      <LayersPanel />
      <LayerSettings />
      <HistoryPanel />
      <p className="draw-side-note"><Icon name="layers" size={14} /> Las capas son las mismas que en Foto y en los demás modos.</p>
    </aside>
  );
}

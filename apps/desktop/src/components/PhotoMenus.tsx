import { FILTERS, clearGuides } from "@estudio/document";
import { useApp } from "../store";
import { Icon } from "./Icon";
import { usePalette } from "../search/paletteStore";
import { Menu } from "../chrome/Menu";
import { addAdjustLayer, addMask, applyLayerMask, deleteMask, invertLayerMask, toggleClip, toggleMask } from "../maskOps";
import { rasterizeActive, useFilterDialog } from "../filterOps";
import { flipActive, rotateActive90, upscaleImage, usePhotoDialog } from "../photoOps";
import { linkSmartToFile, syncLinks, unlinkSmart } from "../linkOps";
import { convertToSmart, releaseSmart, replaceSmartContent } from "../smartOps";
import { setDocColorMode } from "../colorMode";
import { loadIccFromPicker, useIcc } from "../icc";
import { copySelection, pasteClip } from "../clipboardOps";
import { invertSelection } from "../selectionOps";

/** Etiqueta de menú: ícono + nombre + flecha, para que se lea como menú desplegable. */
const T = ({ icon, label }: { icon: string; label: string }) => <><Icon name={icon} size={15} />{label}<span className="menu-caret"><Icon name="chevron" size={12} /></span></>;

/** Barra de menús de Foto (Capa, Filtro, Seleccionar, Editar, Imagen): fila fija sobre el lienzo, siempre visible. */
export function PhotoMenus() {
  const doc = useApp((s) => s.doc);
  const showRulers = useApp((s) => s.showRulers);
  const proof = useApp((s) => s.proofCmyk);
  const cmykDoc = useApp((s) => s.doc?.colorMode === "cmyk");
  const iccName = useIcc((s) => s.profile?.name ?? null);
  const s_grid = useApp((s) => s.gridSize) > 0;
  const activeId = useApp((s) => s.activeLayerId);
  if (!doc) return null;
  return (
    <nav className="photo-menus menubar" role="menubar" aria-label="Menús de Foto" data-testid="photo-menubar">
      {(() => {
        const lay = doc.layers.find((x) => x.id === activeId);
        return (
          <Menu testid="layer-menu" trigger={<T icon="list" label="Capa" />} items={[
            { label: "Convertir en objeto inteligente", onClick: convertToSmart, testid: "layer-smart", disabled: !lay || lay.kind !== "raster" || !lay.assetId || !!lay.smart },
            { label: "Vincular a archivo… (escritorio)", onClick: () => void linkSmartToFile(), testid: "layer-smart-link", disabled: !lay || lay.kind !== "raster" || !lay.assetId || !!lay.adjustsBelow },
            { label: "Actualizar vínculos", onClick: () => void syncLinks(true), testid: "layer-smart-sync", disabled: !doc.layers.some((x) => x.kind === "raster" && x.link) },
            { label: "Desvincular (dejar incrustado)", onClick: unlinkSmart, testid: "layer-smart-unlink", disabled: !(lay?.kind === "raster" && lay.link) },
            { label: "Reemplazar contenido…", onClick: () => void replaceSmartContent(), testid: "layer-smart-replace", disabled: !(lay?.kind === "raster" && lay.smart) },
            { label: "Rasterizar objeto inteligente", onClick: releaseSmart, testid: "layer-smart-release", disabled: !(lay?.kind === "raster" && lay.smart) },
            { label: "Nueva capa de ajuste", onClick: () => addAdjustLayer(), testid: "layer-new-adjust" },
            { label: "Añadir máscara (mostrar todo)", onClick: () => addMask("reveal"), testid: "mask-add-reveal", disabled: !lay || !!lay.mask },
            { label: "Añadir máscara (ocultar todo)", onClick: () => addMask("hide"), testid: "mask-add-hide", disabled: !lay || !!lay.mask },
            { label: "Máscara desde la selección", onClick: () => addMask("selection"), testid: "mask-add-sel", disabled: !lay || !!lay.mask },
            { label: lay?.mask?.enabled === false ? "Activar máscara" : "Desactivar máscara", onClick: toggleMask, testid: "mask-toggle", disabled: !lay?.mask },
            { label: "Invertir máscara", onClick: invertLayerMask, testid: "mask-invert", disabled: !lay?.mask },
            { label: "Aplicar máscara", onClick: applyLayerMask, testid: "mask-apply", disabled: !lay?.mask },
            { label: "Eliminar máscara", onClick: deleteMask, testid: "mask-delete", disabled: !lay?.mask },
            { label: lay?.clip ? "Liberar recorte" : "Recortar a la capa inferior", onClick: toggleClip, testid: "clip-toggle", disabled: !lay },
            { label: "Vectorizar capa…", onClick: () => usePhotoDialog.getState().open("vectorize"), testid: "layer-vectorize", disabled: !lay || lay.kind !== "raster" },
            { label: "Rasterizar capa (texto, forma, trazado, giro)", onClick: rasterizeActive, testid: "layer-rasterize", disabled: !lay || (lay.kind === "raster" && !lay.rotation) },
          ]} />
        );
      })()}
      <Menu testid="filter-menu" trigger={<T icon="sparkle" label="Filtro" />} items={FILTERS.map((f) => ({ label: f.label + (f.params.length ? "…" : ""), onClick: () => useFilterDialog.getState().open(f.id), testid: "filter-" + f.id }))} />
      <Menu testid="select-menu" trigger={<T icon="marquee" label="Seleccionar" />} items={[
        { label: "Todo", onClick: () => useApp.getState().setSelection({ x: 0, y: 0, width: doc.width, height: doc.height }), testid: "sel-all" },
        { label: "Deseleccionar", onClick: () => useApp.getState().setSelection(null), testid: "sel-none" },
        { label: "Invertir selección", onClick: () => invertSelection(), testid: "sel-invert" },
        { label: "Ampliar…", onClick: () => usePhotoDialog.getState().open("selGrow"), testid: "sel-grow" },
        { label: "Contraer…", onClick: () => usePhotoDialog.getState().open("selShrink"), testid: "sel-shrink" },
        { label: "Suavizar bordes…", onClick: () => usePhotoDialog.getState().open("selFeather"), testid: "sel-feather" },
      ]} />
      <Menu testid="edit-menu" trigger={<T icon="pen" label="Editar" />} items={[
        { label: "Copiar (Ctrl+C)", onClick: () => copySelection(false), testid: "edit-copy" },
        { label: "Cortar (Ctrl+X)", onClick: () => copySelection(true), testid: "edit-cut" },
        { label: "Pegar (Ctrl+V)", onClick: () => { if (!pasteClip()) useApp.getState().toast("No hay nada que pegar.", "error"); }, testid: "edit-paste" },
        { label: showRulers ? "Ocultar reglas y guías" : "Mostrar reglas y guías (con imán)", onClick: () => useApp.getState().setShowRulers(!showRulers), testid: "edit-rulers" },
        { label: s_grid ? "Ocultar cuadrícula" : "Mostrar cuadrícula (50 px, con imán)", onClick: () => useApp.getState().setGridSize(s_grid ? 0 : 50), testid: "edit-grid" },
        { label: "Cuadrícula de 10 px", onClick: () => useApp.getState().setGridSize(10), testid: "edit-grid-10" },
        { label: "Cuadrícula de 100 px", onClick: () => useApp.getState().setGridSize(100), testid: "edit-grid-100" },
        { label: cmykDoc ? "Documento en modo RGB" : "Documento en modo CMYK", onClick: () => setDocColorMode(cmykDoc ? "rgb" : "cmyk"), testid: "edit-colormode" },
        { label: proof ? "Ocultar prueba de color CMYK" : (iccName ? `Prueba de color CMYK (perfil ${iccName})` : "Prueba de color CMYK (vista aproximada)"), onClick: () => useApp.getState().setProofCmyk(!proof), testid: "edit-proof" },
        { label: iccName ? `Perfil CMYK: ${iccName} (cambiar…)` : "Cargar perfil CMYK (.icc)…", onClick: () => void loadIccFromPicker(), testid: "edit-icc-load" },
        { label: "Quitar perfil CMYK (volver a la aproximación)", onClick: () => useIcc.getState().clear(), testid: "edit-icc-clear", disabled: !iccName },
        { label: "Borrar todas las guías", onClick: () => useApp.getState().commit("Borrar guías", (d) => clearGuides(d)), testid: "edit-clear-guides", disabled: !doc.guides?.length },
      ]} />
      <Menu testid="image-menu" trigger={<T icon="image" label="Imagen" />} items={[
        { label: "Voltear capa horizontal", onClick: () => flipActive("h"), testid: "img-flip-h" },
        { label: "Voltear capa vertical", onClick: () => flipActive("v"), testid: "img-flip-v" },
        { label: "Girar capa 90° a la derecha", onClick: () => rotateActive90(1), testid: "img-rot-cw" },
        { label: "Girar capa 90° a la izquierda", onClick: () => rotateActive90(-1), testid: "img-rot-ccw" },
        { label: "Transformar capa…", onClick: () => usePhotoDialog.getState().open("transform"), testid: "img-transform" },
        { label: "Tamaño de imagen…", onClick: () => usePhotoDialog.getState().open("imageSize"), testid: "img-size" },
        { label: "Escalar imagen ×2 (con nitidez)", onClick: () => upscaleImage(2), testid: "img-up2" },
        { label: "Escalar imagen ×4 (con nitidez)", onClick: () => upscaleImage(4), testid: "img-up4" },
        { label: "Tamaño de lienzo…", onClick: () => usePhotoDialog.getState().open("canvasSize"), testid: "img-canvas" },
      ]} />
    <span className="grow" />
      <button className="btn menubar-search" onClick={() => usePalette.getState().show()} title="Buscar cualquier función (Ctrl/⌘ K)"><Icon name="search" size={15} /> ¿Buscas algo? <kbd>{/Mac/i.test(navigator.platform) ? "⌘K" : "Ctrl K"}</kbd></button>
    </nav>
  );
}

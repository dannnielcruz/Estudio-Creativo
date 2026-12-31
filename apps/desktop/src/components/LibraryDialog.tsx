import { useState } from "react";
import { insertFromLibrary, removeFromLibrary, renameLibraryItem, saveToLibrary, useLibrary, type LibraryItem } from "../elementLibrary";
import { useApp } from "../store";
import { Icon } from "./Icon";
import { Shell } from "./WarpDialogs";
import { ElementsGrid } from "./ElementsGrid";

/** Elementos guardados en este equipo, para usarlos en cualquier proyecto. */
export function LibraryDialog() {
  return useLibrary((s) => s.open) ? <Body /> : null;
}

function Body() {
  const items = useLibrary((s) => s.items);
  const hasSelection = useApp((s) => !!s.doc && !!s.activeLayerId);
  const tab = useLibrary((s) => s.tab);
  const [confirm, setConfirm] = useState<string | null>(null);
  const close = () => useLibrary.getState().show(false);
  const insert = async (i: LibraryItem) => { if (await insertFromLibrary(i)) close(); };
  return (
    <Shell title="Biblioteca" id="library-title" wide okLabel="Listo" onCancel={close} onOk={close}>
      <div className="photo-fields">
        <div className="seg sm" role="tablist" aria-label="Biblioteca">
          {(["listos", "mios"] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} data-testid={`library-tab-${t}`} onClick={() => useLibrary.setState({ tab: t })}>{t === "listos" ? "Listos para usar" : "Guardados por mí"}</button>)}
        </div>
        {tab === "listos" ? <><ElementsGrid onInserted={close} /><p className="hint">Son capas normales: toman los colores y tipografías de tu marca y puedes cambiar lo que quieras.</p></> : <>
        <div><button className="btn sm" data-testid="library-save" disabled={!hasSelection} onClick={() => void saveToLibrary()}><Icon name="plus" size={14} /> Guardar lo seleccionado</button></div>
        {!items.length && <p className="hint">Aún no hay nada. Selecciona capas (un logo, un adorno, un texto con su estilo) y guárdalas para usarlas en otros proyectos.</p>}
        <ul style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: 10, listStyle: "none", margin: 0, padding: 0, maxHeight: "50vh", overflow: "auto" }}>
          {items.map((i) => (
            <li key={i.id} data-testid="library-item" style={{ display: "grid", gap: 4 }}>
              <button className="btn" data-testid="library-insert" title={`Poner «${i.name}» en el proyecto`} onClick={() => void insert(i)} style={{ height: 120, padding: 6, display: "grid", placeItems: "center" }}>
                <img src={i.thumb} alt="" style={{ maxWidth: "100%", maxHeight: 104, objectFit: "contain" }} />
              </button>
              <input aria-label="Nombre del elemento" data-testid="library-name" defaultValue={i.name} onBlur={(e) => void renameLibraryItem(i, e.target.value)} />
              <button className="btn sm" data-testid="library-remove" onClick={() => { if (confirm === i.id) void removeFromLibrary(i.id); else setConfirm(i.id); }}>
                <Icon name="trash" size={13} /> {confirm === i.id ? "Confirmar borrado" : "Quitar"}
              </button>
            </li>
          ))}
        </ul>
        <p className="hint">Se guarda solo en este equipo. Las tipografías del sistema no viajan con el elemento.</p>
        </>}
      </div>
    </Shell>
  );
}

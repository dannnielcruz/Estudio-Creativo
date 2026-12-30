import { useState } from "react";
import { insertFromLibrary, removeFromLibrary, renameLibraryItem, saveToLibrary, useLibrary, type LibraryItem } from "../elementLibrary";
import { useApp } from "../store";
import { Icon } from "./Icon";
import { Shell } from "./WarpDialogs";

/** Elementos guardados en este equipo, para usarlos en cualquier proyecto. */
export function LibraryDialog() {
  return useLibrary((s) => s.open) ? <Body /> : null;
}

function Body() {
  const items = useLibrary((s) => s.items);
  const hasSelection = useApp((s) => !!s.doc && !!s.activeLayerId);
  const [confirm, setConfirm] = useState<string | null>(null);
  const close = () => useLibrary.getState().show(false);
  const insert = async (i: LibraryItem) => { if (await insertFromLibrary(i)) close(); };
  return (
    <Shell title="Biblioteca" id="library-title" wide okLabel="Listo" onCancel={close} onOk={close}>
      <div className="photo-fields">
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
      </div>
    </Shell>
  );
}

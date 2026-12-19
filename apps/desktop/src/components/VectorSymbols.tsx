import { useState } from "react";
import { instanceGroups, symbolsOf } from "@estudio/document";
import { useApp } from "../store";
import { useVector } from "../vectorStore";
import { detachSelectedInstance, makeSymbolFromSelection, placeSymbol, removeSymbol, renameSymbolTo, selectedInstance, updateSymbolFromSelection } from "../vectorActions";
import { Section } from "./Panels";
import { Icon } from "./Icon";

/** Símbolos de Vector: un dibujo maestro con instancias que se actualizan juntas. */
export function VectorSymbols() {
  const doc = useApp((s) => s.doc); const sel = useVector((s) => s.sel);
  const [name, setName] = useState(""); const [editing, setEditing] = useState<string | null>(null); const [draft, setDraft] = useState("");
  if (!doc) return null;
  const list = symbolsOf(doc); const inst = selectedInstance(doc, sel);
  const hasPath = doc.layers.some((l) => sel.includes(l.id) && l.kind === "path");
  const create = () => { makeSymbolFromSelection(name.trim() || `Símbolo ${list.length + 1}`); setName(""); };
  return (
    <Section title="Símbolos">
      <div className="row">
        <input value={name} placeholder="Nombre del símbolo" aria-label="Nombre del símbolo" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && hasPath && create()} style={{ flex: 1, minWidth: 0 }} data-testid="symbol-name" />
        <button className="btn sm" disabled={!hasPath} onClick={create} data-act="make-symbol" title="Convierte la selección en un símbolo y la deja como su primera instancia"><Icon name="plus" size={13} /> Crear</button>
      </div>
      {inst && (
        <div className="btn-row">
          <button className="btn sm primary" onClick={updateSymbolFromSelection} data-act="update-symbol" title="Lo que cambiaste en esta instancia pasa a todas las demás">Actualizar símbolo</button>
          <button className="btn sm" onClick={detachSelectedInstance} data-act="detach-symbol" title="Esta copia deja de depender del símbolo">Separar</button>
        </div>
      )}
      <ul className="layers" data-testid="symbol-list">
        {list.length === 0 && <li className="empty">Selecciona un dibujo (logo, ícono, botón) y créalo como símbolo para reutilizarlo y cambiarlo en todos lados a la vez.</li>}
        {list.map((s) => {
          const n = instanceGroups(doc, s.id).length;
          return (
            <li key={s.id} data-symbol={s.id}>
              {editing === s.id
                ? <input autoFocus value={draft} aria-label="Renombrar símbolo" onChange={(e) => setDraft(e.target.value)} onBlur={() => { renameSymbolTo(s.id, draft); setEditing(null); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setEditing(null); }} style={{ flex: 1, minWidth: 0 }} />
                : <span className="lname" onDoubleClick={() => { setEditing(s.id); setDraft(s.name); }} title="Doble clic para renombrar">{s.name}</span>}
              <span className="tag" title="Instancias en el documento">{n}</span>
              <button className="icon-btn sm" title="Insertar una instancia" aria-label={`Insertar ${s.name}`} onClick={() => placeSymbol(s.id)} data-act="place-symbol"><Icon name="plus" size={14} /></button>
              <button className="icon-btn sm" title="Eliminar símbolo (las instancias se quedan como dibujo normal)" aria-label={`Eliminar ${s.name}`} onClick={() => removeSymbol(s.id)}><Icon name="trash" size={14} /></button>
            </li>
          );
        })}
      </ul>
      <span className="hint small">Las instancias se pueden mover y escalar. Si giras o deformas una, sepárala antes de actualizar.</span>
    </Section>
  );
}

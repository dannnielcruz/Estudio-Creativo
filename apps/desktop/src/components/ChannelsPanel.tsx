import { useState } from "react";
import { channelsOf } from "@estudio/document";
import { useApp } from "../store";
import { Section } from "./Panels";
import { Icon } from "./Icon";
import { deleteChannel, loadChannel, renameSavedChannel, saveSelectionAsChannel, selectColorChannel } from "../channelOps";

/** Selecciones guardadas (canales alfa) y selección desde los canales de color de la imagen. */
export function ChannelsPanel() {
  const doc = useApp((s) => s.doc); const hasSel = useApp((s) => !!s.selection || !!s.selMask);
  const [editing, setEditing] = useState<string | null>(null); const [name, setName] = useState("");
  if (!doc) return null;
  const list = channelsOf(doc);
  const commit = () => { if (editing && name.trim()) renameSavedChannel(editing, name); setEditing(null); };
  return (
    <Section title="Canales y selecciones" defaultOpen={false} actions={<button className="icon-btn sm" disabled={!hasSel} onClick={() => saveSelectionAsChannel()} title="Añadir la selección como canal" data-testid="ch-save"><Icon name="plus" size={16} /></button>}>
      <div className="seg sm" role="group" aria-label="Seleccionar desde un canal de color" data-testid="ch-color">
        {([["r", "Rojo"], ["g", "Verde"], ["b", "Azul"], ["lum", "Luz"]] as const).map(([k, l]) => <button key={k} data-testid={"ch-" + k} title={`Seleccionar según el canal ${l.toLowerCase()} (lo claro se selecciona)`} onClick={() => selectColorChannel(k)}>{l}</button>)}
      </div>
      {!list.length && <p className="empty">Haz una selección y guárdala con + para reutilizarla después.</p>}
      {list.map((c) => (
        <div className="layer-row" key={c.id} data-testid="ch-row">
          {editing === c.id
            ? <input className="field" autoFocus value={name} aria-label="Nombre de la selección" data-testid="ch-name-input" onChange={(e) => setName(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); else if (e.key === "Escape") setEditing(null); }} />
            : <span className="name" onDoubleClick={() => { setEditing(c.id); setName(c.name); }} title="Doble clic para renombrar">{c.name}</span>}
          <span style={{ display: "inline-flex", gap: 2 }}>
            <button className="icon-btn sm" title="Cargar como selección" data-testid="ch-load" onClick={() => loadChannel(c.id, "replace")}>⤓</button>
            <button className="icon-btn sm" title="Sumar a la selección" data-testid="ch-add" onClick={() => loadChannel(c.id, "add")}>＋</button>
            <button className="icon-btn sm" title="Restar de la selección" data-testid="ch-sub" onClick={() => loadChannel(c.id, "subtract")}>－</button>
            <button className="icon-btn sm" title="Intersectar con la selección" data-testid="ch-int" onClick={() => loadChannel(c.id, "intersect")}>∩</button>
            <button className="icon-btn sm" title="Eliminar" data-testid="ch-del" onClick={() => deleteChannel(c.id)}><Icon name="trash" size={14} /></button>
          </span>
        </div>
      ))}
    </Section>
  );
}

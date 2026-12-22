import { useEffect, useMemo, useRef, useState } from "react";
import { noteRun } from "./macros";
import { useApp } from "../store";
import { Icon } from "../components/Icon";
import { allCommands } from "./registry";
import { search } from "./engine";
import { usePalette } from "./paletteStore";
import type { Command, Hit } from "./types";
import "./commands";

/** Empuje pequeño por uso reciente y por pertenecer al espacio activo; nunca supera una buena coincidencia. */
function boostFor(c: Command, ws: string, usage: ReturnType<typeof usePalette.getState>["usage"]): number {
  const u = usage[c.id]; let b = 0;
  if (u) b += Math.min(0.18, 0.05 * u.n) + (Date.now() - u.t < 864e5 ? 0.04 : 0);
  if (c.space && c.space === ws) b += 0.06;
  return b;
}

export function execute(c: Command) {
  const s = useApp.getState(); const has = s.screen === "editor" && !!s.doc;
  if (c.needsDoc && !has) { s.toast("Abre o crea un proyecto primero.", "info"); return; }
  usePalette.getState().used(c.id);
  if (c.needsDoc && c.space && s.workspace !== c.space) s.switchWorkspace(c.space);
  noteRun(c.id);
  void c.run();
}

export function Palette() {
  const open = usePalette((s) => s.open);
  const usage = usePalette((s) => s.usage);
  const ws = useApp((s) => s.workspace);
  const has = useApp((s) => s.screen === "editor" && !!s.doc);
  const [q, setQ] = useState(""); const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null); const list = useRef<HTMLUListElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) { opener.current = document.activeElement as HTMLElement; setQ(""); setSel(0); requestAnimationFrame(() => input.current?.focus()); }
    else opener.current?.focus?.();
  }, [open]);

  const hits: Hit[] = useMemo(() => {
    if (!open) return [];
    const cmds = allCommands();
    const dis = (c: Command) => !!c.needsDoc && !has;
    const boost = (c: Command) => boostFor(c, ws, usage);
    if (q.trim()) return search(q, cmds, { limit: 30, boost, disabled: dis });
    // Sin texto: lo que más usas y lo del espacio actual.
    const pool = cmds.filter((c) => c.group !== "Capas del proyecto" && c.group !== "Nuevo proyecto" && c.group !== "Proyecto");
    return pool.map((cmd) => ({ cmd, score: boost(cmd) + (cmd.id.startsWith("espacio.") ? 0.02 : 0), disabled: dis(cmd) }))
      .filter((h) => h.score > 0.02 && !h.disabled).sort((a, b) => b.score - a.score).slice(0, 8);
  }, [open, q, ws, usage, has]);

  useEffect(() => { setSel(0); }, [q]);
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" }); }, [sel]);

  if (!open) return null;
  const hide = () => usePalette.getState().hide();
  const run = (h: Hit | undefined) => { if (!h) return; hide(); setTimeout(() => execute(h.cmd), 0); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setSel((i) => Math.min(hits.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSel((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); run(hits[sel]); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); hide(); }
    else if (e.key === "Tab") e.preventDefault();
  };
  return (
    <div className="modal-scrim palette-scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) hide(); }} data-testid="palette-scrim">
      <div className="palette" role="dialog" aria-modal="true" aria-label="Buscador" data-testid="palette" onKeyDown={onKey}>
        <div className="palette-field">
          <Icon name="search" size={18} />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Busca una herramienta, función o ajuste… (ej. «quitar fondo»)"
            role="combobox" aria-expanded="true" aria-controls="palette-list" aria-autocomplete="list" aria-activedescendant={hits[sel] ? `pal-${sel}` : undefined}
            spellCheck={false} autoComplete="off" data-testid="palette-input" />
          <kbd>Esc</kbd>
        </div>
        <ul className="palette-list" id="palette-list" role="listbox" ref={list} data-testid="palette-list">
          {!q.trim() && hits.length > 0 && <li className="palette-label" role="presentation">Sugerencias</li>}
          {hits.map((h, i) => (
            <li key={h.cmd.id} id={`pal-${i}`} data-i={i} role="option" aria-selected={i === sel} aria-disabled={h.disabled} data-id={h.cmd.id} data-clickable
              className={"palette-item" + (i === sel ? " on" : "") + (h.disabled ? " off" : "")} onPointerMove={() => i !== sel && setSel(i)} onClick={() => run(h)}>
              <span className="palette-ico"><Icon name={h.cmd.icon ?? "search"} size={17} /></span>
              <span className="palette-main"><b>{h.cmd.title}</b>{h.cmd.hint && <small>{h.cmd.hint}</small>}</span>
              <span className="palette-meta">{h.disabled ? "Abre un proyecto" : h.cmd.shortcut ?? h.cmd.group}</span>
            </li>
          ))}
          {q.trim() && hits.length === 0 && <li className="palette-empty" role="presentation" data-testid="palette-empty">Nada parecido a «{q}». Prueba con otras palabras, por ejemplo lo que quieres lograr («hacer más nítida», «recortar el fondo»).</li>}
        </ul>
        <footer className="palette-foot"><span><kbd>↑</kbd><kbd>↓</kbd> moverte</span><span><kbd>↵</kbd> elegir</span><span>Funciona sin internet</span></footer>
      </div>
    </div>
  );
}

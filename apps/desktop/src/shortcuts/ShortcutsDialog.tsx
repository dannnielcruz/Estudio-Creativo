import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../store";
import { WORKSPACES } from "../workspaces";
import { Icon } from "../components/Icon";
import { SHORTCUTS, SHORTCUT_SCOPES } from "./defs";
import { formatKeys } from "./keys";
import { TOOL_LABELS, effectiveKeys, useToolKeys, type ToolSpace } from "./toolKeys";
import { useShortcuts } from "./dialogStore";
import "./shortcuts.css";

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Lista de todos los atajos, por modo y con buscador. Se abre con Ctrl/⌘ + / o desde Ayuda. */
export function ShortcutsDialog() {
  const open = useShortcuts((s) => s.open); const hide = useShortcuts((s) => s.hide);
  const ws = useApp((s) => s.workspace); const screen = useApp((s) => s.screen);
  const [scope, setScope] = useState<string>("current"); const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const [custom, setCustom] = useState(false); const [capture, setCapture] = useState<string | null>(null);
  const overrides = useToolKeys((s) => s.overrides); const setKey = useToolKeys((s) => s.setKey); const resetKeys = useToolKeys((s) => s.reset);
  useEffect(() => { if (open) { setCustom(false); setCapture(null); setQ(""); setScope("current"); requestAnimationFrame(() => input.current?.focus()); } }, [open]);
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => {
      if (capture) {
        e.preventDefault(); e.stopPropagation();
        const [sp, tool] = capture.split(":") as [ToolSpace, string];
        if (e.key === "Escape") { setCapture(null); return; }
        if (/^[a-z]$/i.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) { setKey(sp, tool, e.key); setCapture(null); }
        return;
      }
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); hide(); }
    };
    window.addEventListener("keydown", h, true); return () => window.removeEventListener("keydown", h, true);
  }, [open, hide, capture, setKey]);
  const current = screen === "editor" && SHORTCUT_SCOPES.some((s) => s.id === ws) ? ws : "foto";
  const active = scope === "current" ? current : scope;
  const groups = useMemo(() => {
    const needle = norm(q.trim());
    const rows = SHORTCUTS.filter((s) => needle ? (norm(s.label + " " + s.group + " " + formatKeys(s.keys.split(" / ")[0])).includes(needle)) : s.ws === active);
    const map = new Map<string, typeof rows>();
    for (const r of rows) { const g = needle ? `${r.ws === "global" ? "Todos los modos" : WORKSPACES.find((w) => w.id === r.ws)?.label} · ${r.group}` : r.group; map.set(g, [...(map.get(g) ?? []), r]); }
    return [...map.entries()];
  }, [q, active]);
  const customSpace: ToolSpace | null = active === "foto" || active === "vector" || active === "ui" ? active : null;
  if (!open) return null;
  return (
    <div className="sc-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) hide(); }}>
      <div className="sc-dialog" role="dialog" aria-modal="true" aria-label="Atajos de teclado" data-testid="shortcuts-dialog">
        <header className="sc-head">
          <h2>Atajos de teclado</h2>
          <button className="icon-btn" onClick={hide} aria-label="Cerrar"><Icon name="x" size={16} /></button>
        </header>
        <div className="sc-search"><Icon name="search" size={15} /><input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Busca un atajo o una acción (por ejemplo: cortar, agrupar)" aria-label="Buscar atajos" /></div>
        {!q.trim() && (
          <div className="sc-tabs" role="tablist">
            {SHORTCUT_SCOPES.map((s) => <button key={s.id} role="tab" aria-selected={active === s.id} className={"sc-tab" + (active === s.id ? " on" : "")} onClick={() => setScope(s.id)}>{s.label}{s.id === current && scope === "current" ? " ·" : ""}</button>)}
          </div>
        )}
        <div className="sc-body">
          {customSpace && !q.trim() && (
            <div className="sc-custom">
              <button className="btn sm" onClick={() => { setCustom(!custom); setCapture(null); }} data-testid="sc-custom-toggle" aria-expanded={custom}>{custom ? "Cerrar personalización" : "Personalizar teclas de herramientas"}</button>
              {custom && (
                <div className="sc-custom-list" data-testid="sc-custom-list">
                  <p>Pulsa una tecla para asignarla. Si ya la usa otra herramienta de este modo, se intercambian. Los cambios se guardan en este equipo.</p>
                  {Object.entries(TOOL_LABELS[customSpace]).map(([tool, label]) => (
                    <div className="sc-row" key={tool}>
                      <span>{label}</span>
                      <button className={"btn sm" + (capture === `${customSpace}:${tool}` ? " primary" : "")} data-testid={`sc-key-${customSpace}-${tool}`} onClick={() => setCapture(`${customSpace}:${tool}`)}>
                        {capture === `${customSpace}:${tool}` ? "Pulsa una letra…" : effectiveKeys(customSpace, overrides)[tool].toUpperCase()}
                      </button>
                    </div>
                  ))}
                  <button className="btn sm" onClick={() => resetKeys(customSpace)} data-testid="sc-reset">Restablecer las de este modo</button>
                </div>
              )}
            </div>
          )}
          {groups.length === 0 && <p className="sc-empty">Ningún atajo coincide con “{q}”.</p>}
          {groups.map(([g, rows]) => (
            <section key={g} className="sc-group">
              <h3>{g}</h3>
              {rows.map((r) => (
                <div className="sc-row" key={r.ws + r.label + r.keys}>
                  <span>{r.label}</span>
                  <span className="sc-keys">{r.keys.split(" / ").map((k, i) => <span key={i}>{i > 0 && <i>o</i>}<kbd>{formatKeys(k)}</kbd></span>)}</span>
                </div>
              ))}
            </section>
          ))}
        </div>
        <footer className="sc-foot">Cada modo tiene sus propios atajos; los de “Todos los modos” funcionan en cualquiera. ⌘ en Mac equivale a Ctrl en Windows.</footer>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../store";
import { WORKSPACES } from "../workspaces";
import { Icon } from "../components/Icon";
import { SHORTCUTS, SHORTCUT_SCOPES } from "./defs";
import { formatKeys } from "./keys";
import { TOOL_LABELS, effectiveKeys, useToolKeys, type ToolSpace } from "./toolKeys";
import { useShortcuts } from "./dialogStore";
import { allCommands } from "../search/registry";
import { builtinUse, comboFromEvent, isAssignable, useCommandKeys } from "./commandKeys";
import "./shortcuts.css";

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Lista de todos los atajos, por modo y con buscador. Se abre con Ctrl/⌘ + / o desde Ayuda. */
export function ShortcutsDialog() {
  const open = useShortcuts((s) => s.open); const hide = useShortcuts((s) => s.hide);
  const ws = useApp((s) => s.workspace); const screen = useApp((s) => s.screen);
  const [scope, setScope] = useState<string>("current"); const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const [cmdOpen, setCmdOpen] = useState(false); const [cmdQ, setCmdQ] = useState(""); const [cmdCapture, setCmdCapture] = useState<string | null>(null); const [cmdMsg, setCmdMsg] = useState("");
  const cmdKeys = useCommandKeys((s) => s.map);
  const [custom, setCustom] = useState(false); const [capture, setCapture] = useState<string | null>(null);
  const overrides = useToolKeys((s) => s.overrides); const setKey = useToolKeys((s) => s.setKey); const resetKeys = useToolKeys((s) => s.reset);
  useEffect(() => { if (open) { setCustom(false); setCapture(null); setCmdOpen(false); setCmdCapture(null); setCmdMsg(""); setCmdQ(""); setQ(""); setScope("current"); requestAnimationFrame(() => input.current?.focus()); } }, [open]);
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => {
      if (cmdCapture) {
        e.preventDefault(); e.stopPropagation();
        if (e.key === "Escape") { setCmdCapture(null); setCmdMsg(""); return; }
        const combo = comboFromEvent(e); if (!combo) return;
        if (!isAssignable(combo)) { setCmdMsg("Usa Ctrl/⌘, Alt o una tecla F junto con la tecla."); return; }
        const used = builtinUse(combo); if (used) { setCmdMsg(`Esa combinación ya la usa «${used}».`); return; }
        useCommandKeys.getState().set(cmdCapture, combo); setCmdCapture(null); setCmdMsg(""); return;
      }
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
  }, [open, hide, capture, setKey, cmdCapture]);
  const current = screen === "editor" && SHORTCUT_SCOPES.some((s) => s.id === ws) ? ws : "foto"; // Dibujo comparte los de Foto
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
          {!q.trim() && (
            <div className="sc-custom">
              <button className="btn sm" onClick={() => { setCmdOpen(!cmdOpen); setCmdCapture(null); setCmdMsg(""); }} data-testid="sc-cmd-toggle" aria-expanded={cmdOpen}>{cmdOpen ? "Cerrar atajos de comandos" : "Atajos propios para cualquier comando"}</button>
              {cmdOpen && <CommandKeysPanel q={cmdQ} setQ={setCmdQ} capture={cmdCapture} setCapture={(id) => { setCmdCapture(id); setCmdMsg(""); }} msg={cmdMsg} keys={cmdKeys} />}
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

/** Asignar una combinación (Ctrl/⌘, Alt o tecla F) a cualquier comando del buscador. */
function CommandKeysPanel({ q, setQ, capture, setCapture, msg, keys }: { q: string; setQ: (s: string) => void; capture: string | null; setCapture: (id: string | null) => void; msg: string; keys: Record<string, string> }) {
  const cmds = allCommands();
  const needle = norm(q.trim());
  const shown = needle
    ? cmds.filter((c) => norm(`${c.title} ${c.hint ?? ""} ${c.keywords ?? ""}`).includes(needle)).slice(0, 8)
    : cmds.filter((c) => keys[c.id]);
  const clear = useCommandKeys((s) => s.clear); const reset = useCommandKeys((s) => s.reset);
  return (
    <div className="sc-custom-list" data-testid="sc-cmd-list">
      <p>Busca un comando y asígnale una combinación con Ctrl/⌘, Alt o una tecla F. Se guarda en este equipo y funciona en cualquier modo donde el comando esté disponible.</p>
      <input className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Busca un comando (por ejemplo: licuar, congelar)" aria-label="Buscar comando" data-testid="sc-cmd-search" />
      {msg && <p className="sc-empty" role="alert" data-testid="sc-cmd-msg">{msg}</p>}
      {!needle && !shown.length && <p className="sc-empty">Aún no asignaste ninguno.</p>}
      {shown.map((c) => (
        <div className="sc-row" key={c.id}>
          <span>{c.title}</span>
          <span style={{ display: "inline-flex", gap: 6 }}>
            <button className={"btn sm" + (capture === c.id ? " primary" : "")} data-testid={"sc-cmd-" + c.id} onClick={() => setCapture(capture === c.id ? null : c.id)}>
              {capture === c.id ? "Pulsa la combinación…" : keys[c.id] ? formatKeys(keys[c.id]) : "Asignar"}
            </button>
            {keys[c.id] && <button className="btn sm" aria-label={"Quitar el atajo de " + c.title} onClick={() => clear(c.id)}>Quitar</button>}
          </span>
        </div>
      ))}
      {Object.keys(keys).length > 0 && <button className="btn sm" onClick={reset} data-testid="sc-cmd-reset">Quitar todos mis atajos de comandos</button>}
    </div>
  );
}

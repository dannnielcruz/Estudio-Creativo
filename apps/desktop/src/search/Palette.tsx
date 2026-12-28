import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { reducedMotion } from "../anim/reduced";
import { REDUCED_FADE_MS, springTiming } from "../anim/tokens";
import { noteRun } from "./macros";
import { useApp } from "../store";
import { Icon } from "../components/Icon";
import { allCommands } from "./registry";
import { search } from "./engine";
import { usePalette } from "./paletteStore";
import type { Command, Hit } from "./types";
import "./commands";
import { inSpace, type WorkspaceId } from "../workspaces";

/** Empuje pequeño por uso reciente y por pertenecer al espacio activo; nunca supera una buena coincidencia. */
function boostFor(c: Command, ws: WorkspaceId, usage: ReturnType<typeof usePalette.getState>["usage"]): number {
  const u = usage[c.id]; let b = 0;
  if (u) b += Math.min(0.18, 0.05 * u.n) + (Date.now() - u.t < 864e5 ? 0.04 : 0);
  if (c.space && inSpace(ws, c.space)) b += 0.06;
  return b;
}

export function execute(c: Command) {
  const s = useApp.getState(); const has = s.screen === "editor" && !!s.doc;
  if (c.needsDoc && !has) { s.toast("Abre o crea un proyecto primero.", "info"); return; }
  usePalette.getState().used(c.id);
  if (c.needsDoc && c.space && !inSpace(s.workspace, c.space)) s.switchWorkspace(c.space);
  noteRun(c.id);
  void c.run();
}

type Box = { x: number; y: number; w: number; h: number };

/** Recorte del panel que deja ver solo `b` (coordenadas relativas al panel), con las puntas redondeadas. */
const clip = (b: Box, of: DOMRect, radius: string) => `inset(${b.y}px ${of.width - b.x - b.w}px ${of.height - b.y - b.h}px ${b.x}px round ${radius})`;

/**
 * El botón Buscar crece hasta ser la paleta: su círculo (con la lupa) viaja, se estira a cápsula de búsqueda y
 * después baja la lista. Al cerrar hace el camino inverso. Se recorta el panel (no se escala), así nada se deforma.
 */
function morphFrames(box: HTMLElement, button: HTMLElement): Keyframe[] | null {
  const r = box.getBoundingClientRect(), b = button.getBoundingClientRect();
  const field = box.querySelector(".palette-field")?.getBoundingClientRect(), icon = box.querySelector(".palette-field svg")?.getBoundingClientRect();
  if (!b.width || !field || !icon) return null;
  const capsule = { x: field.left - r.left, y: field.top - r.top, w: field.width, h: field.height };
  // El círculo se recorta alrededor de la lupa del campo y se coloca justo encima del botón.
  const h = Math.min(b.height, field.height), w = Math.max(h, Math.min(b.width, field.width));
  const dot = { x: Math.max(capsule.x, icon.left + icon.width / 2 - r.left - h / 2), y: capsule.y + (capsule.h - h) / 2, w, h };
  const dx = b.left - (r.left + dot.x), dy = b.top - (r.top + dot.y);
  return [
    { offset: 0, transform: `translate(${dx}px, ${dy}px)`, clipPath: clip(dot, r, `${dot.h / 2}px`), easing: "cubic-bezier(.32,.72,0,1)" },
    { offset: 0.45, transform: "translate(0px, 0px)", clipPath: clip(capsule, r, `${capsule.h / 2}px`), easing: "cubic-bezier(.32,.72,0,1)" },
    { offset: 1, transform: "translate(0px, 0px)", clipPath: clip({ x: 0, y: 0, w: r.width, h: r.height }, r, getComputedStyle(box).borderTopLeftRadius) },
  ];
}

/** Abre o cierra la paleta. Devuelve false si otra animación la interrumpió. */
async function morph(box: HTMLElement | null, scrim: HTMLElement | null, opening: boolean): Promise<boolean> {
  if (!box || !scrim) return true;
  for (const a of [...box.getAnimations(), ...scrim.getAnimations()]) a.cancel();
  const reduced = reducedMotion();
  const total = reduced ? REDUCED_FADE_MS : springTiming("hero").duration;
  const duration = opening || reduced ? total : total * 0.6;
  const button = document.querySelector<HTMLElement>('[data-testid="search-open"]');
  const path = !reduced && button ? morphFrames(box, button) : null;
  let frames: Keyframe[] = path ?? (reduced ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, scale: 0.96 }, { opacity: 1, scale: 1 }]);
  if (!opening) {
    // Mismo camino al revés; al llegar al botón se desvanece sobre él.
    frames = [...frames].reverse().map((f) => ({ ...f, offset: f.offset == null ? undefined : 1 - f.offset }));
    if (path) frames = [frames[0], frames[1], { ...frames[2], offset: 0.92, opacity: 1 }, { ...frames[2], offset: 1, opacity: 0 }];
  }
  // Mientras está abierta, el botón «es» la paleta.
  if (button && path) button.style.opacity = "0";
  const a = box.animate(frames, { duration, easing: path ? "linear" : "ease", fill: opening ? "none" : "forwards" });
  scrim.animate(opening ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }], { duration, easing: "ease", fill: opening ? "none" : "forwards" });
  const done = await a.finished.then(() => true, () => false);
  if (done && button && !opening) button.style.opacity = "";
  return done;
}

export function Palette() {
  const open = usePalette((s) => s.open);
  const usage = usePalette((s) => s.usage);
  const ws = useApp((s) => s.workspace);
  const has = useApp((s) => s.screen === "editor" && !!s.doc);
  const [q, setQ] = useState(""); const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null); const list = useRef<HTMLUListElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  // Sigue montado mientras se cierra (inerte: no recibe clics ni foco).
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  const scrim = useRef<HTMLDivElement>(null); const box = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false); const height = useRef(0); const grow = useRef<Animation | null>(null);

  // Antes de pintar: el foco entra en el mismo fotograma (no se pierde ni una letra) y la paleta sale del botón Buscar.
  useLayoutEffect(() => {
    if (open === wasOpen.current) return;
    wasOpen.current = open;
    if (open) { opener.current = document.activeElement as HTMLElement; setQ(""); setSel(0); height.current = 0; input.current?.focus(); }
    else opener.current?.focus?.();
    void morph(box.current, scrim.current, open).then((done) => { if (done && !wasOpen.current) setShown(false); });
  }, [open, shown]);

  const hits: Hit[] = useMemo(() => {
    if (!shown) return [];
    const cmds = allCommands();
    const dis = (c: Command) => !!c.needsDoc && !has;
    const boost = (c: Command) => boostFor(c, ws, usage);
    if (q.trim()) return search(q, cmds, { limit: 30, boost, disabled: dis });
    // Sin texto: lo que más usas y lo del espacio actual.
    const pool = cmds.filter((c) => c.group !== "Capas del proyecto" && c.group !== "Nuevo proyecto" && c.group !== "Proyecto");
    return pool.map((cmd) => ({ cmd, score: boost(cmd) + (cmd.id.startsWith("espacio.") ? 0.02 : 0), disabled: dis(cmd) }))
      .filter((h) => h.score > 0.02 && !h.disabled).sort((a, b) => b.score - a.score).slice(0, 8);
  }, [shown, q, ws, usage, has]);

  useEffect(() => { setSel(0); }, [q]);
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" }); }, [sel]);

  // La lista crece y se encoge con resorte conforme cambian los resultados.
  useLayoutEffect(() => {
    const el = list.current; if (!el) return;
    const from = grow.current?.playState === "running" ? el.offsetHeight : height.current;
    grow.current?.cancel();
    height.current = el.offsetHeight;
    if (from && from !== height.current && !reducedMotion()) grow.current = el.animate([{ height: `${from}px` }, { height: `${height.current}px` }], springTiming("standard"));
  }, [hits]);

  if (!shown) return null;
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
    <div ref={scrim} className="modal-scrim palette-scrim" inert={!open} data-closing={!open || undefined} onPointerDown={(e) => {
      // Mientras crece, parte del panel aún está recortada: un clic ahí no es un clic «fuera».
      const r = box.current?.getBoundingClientRect();
      const inside = !!r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (e.target === e.currentTarget && !inside) hide();
    }} data-testid="palette-scrim">
      <div ref={box} className="palette" role={open ? "dialog" : undefined} aria-modal={open || undefined} aria-label="Buscador" data-testid="palette" onKeyDown={onKey}>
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

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toAppInter } from "@estudio/document";
import { useApp } from "../store";
import { projectToAppInter } from "../interOps";
import { keepTextFocus, useTextEdit } from "../textOps";
import { BASE_FONTS, cssFamily, familyLabel, useFonts } from "../fonts";
import { importFonts, removeImportedFont, useImportedFonts } from "../projectFonts";

/** Nombres con alfabeto no latino o fuentes de símbolos: se leen mal en su propia tipografía, así que llevan el nombre normal y una muestra real. */
const SYMBOLIC = /wingdings|webdings|symbol|dingbats|ornament|emoji|icons?\b|glyph|marlett|bookshelf|zapf/i;
export const needsSample = (name: string) => /[^\u0020-\u024F\u1E00-\u1EFF\u2000-\u206F\s]/.test(name) || SYMBOLIC.test(name);

/**
 * Selector de tipografía: las de la marca, las básicas y todas las instaladas en el equipo.
 * Lista propia (no el menú nativo, que en macOS ignora la fuente de cada opción): cada nombre se ve en su tipografía real;
 * las simbólicas y de alfabetos no latinos muestran el nombre en la fuente de la interfaz y, en la misma línea, el mismo nombre en la suya.
 */
export function FontSelect({ value, onChange, label = "Tipografía", testId, onPreview, extra, disabled }: { value: string; onChange(css: string): void; label?: string; testId?: string;
  /** Fuente bajo el puntero (o con el foco) al recorrer la lista; `null` = volver a la elegida. */
  onPreview?(css: string | null): void;
  /** Opciones propias de un modo que no están en las listas generales. */
  extra?: readonly string[];
  disabled?: boolean }) {
  const { families, canQuery, load, queryAll } = useFonts();
  const brand = useApp((s) => s.doc?.brand ?? null);
  const doc = useApp((s) => s.doc);
  const imported = useImportedFonts((s) => s.families);
  const [pos, setPos] = useState<{ left: number; top: number; max: number } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  // Con el dedo no hay puntero: mantener pulsado un nombre lo prueba (la lista se atenúa) y soltar no lo elige.
  const hold = useRef<{ timer: number; x: number; y: number; on: boolean }>({ timer: 0, x: 0, y: 0, on: false });
  const [holding, setHolding] = useState(false);
  const endHold = () => { window.clearTimeout(hold.current.timer); setHolding(false); };
  useEffect(() => () => window.clearTimeout(hold.current.timer), []);
  useEffect(() => { load(); }, [load]);
  // Al cerrar la lista (elegir, Esc, clic fuera o desmontar) se quita la prueba.
  const preview = useRef(onPreview); preview.current = onPreview;
  useEffect(() => (pos ? () => preview.current?.(null) : undefined), [pos]);
  useEffect(() => {
    if (!pos) return;
    const away = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest?.(".font-pop,.font-trigger")) setPos(null); };
    document.addEventListener("pointerdown", away);
    requestAnimationFrame(() => pop.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: "center" }));
    return () => document.removeEventListener("pointerdown", away);
  }, [pos]);
  const brandFonts = brand ? [...new Set([brand.fonts.heading, brand.fonts.body])] : [];
  const legacyInter = !!doc && toAppInter(doc) !== doc;
  const more = (extra ?? []).filter((f) => !BASE_FONTS.includes(f));
  const have = new Set([...BASE_FONTS, ...more, ...brandFonts, ...families.map(cssFamily)]);
  const nameFor = (css: string) => (css ? familyLabel(css) : "Varias");
  // Si se está escribiendo en el lienzo, el foco se queda allí.
  const pick = (css: string) => { setPos(null); if (!useTextEdit.getState().id) trigger.current?.focus(); onChange(css); };
  const row = (css: string, name: string, key: string) => (
    <button key={key} type="button" role="option" aria-selected={css === value} className={"font-opt" + (needsSample(name) ? " has-sample" : "")} data-font={name} onClick={() => { if (hold.current.on) { hold.current.on = false; return; } pick(css); }}
      onPointerDown={(e) => {
        hold.current.on = false;
        if (e.pointerType !== "touch" || !onPreview) return;
        hold.current = { x: e.clientX, y: e.clientY, on: false, timer: window.setTimeout(() => { hold.current.on = true; setHolding(true); onPreview(css); }, 400) };
      }}
      onPointerMove={(e) => { if (e.pointerType === "touch" && !hold.current.on && Math.hypot(e.clientX - hold.current.x, e.clientY - hold.current.y) > 10) window.clearTimeout(hold.current.timer); }}
      onPointerUp={endHold} onPointerCancel={endHold} onContextMenu={(e) => { if (onPreview) e.preventDefault(); }}
      // El dedo no tiene puntero: al deslizar la lista no debe cambiar nada.
      onPointerEnter={(e) => { if (e.pointerType !== "touch") onPreview?.(css); }} onFocus={() => { if (!hold.current.on) onPreview?.(css); }}>
      {needsSample(name)
        ? (<><span className="fo-name">{name}</span><span className="fo-sample" style={{ fontFamily: css }}>{name}</span></>)
        : <span className="fo-name" style={{ fontFamily: css }}>{name}</span>}
    </button>
  );
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.stopPropagation(); setPos(null); trigger.current?.focus(); return; }
    const items = Array.from(pop.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? []);
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") { e.preventDefault(); items[Math.min(items.length - 1, i + 1)]?.focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); items[Math.max(0, i - 1)]?.focus(); }
  };
  return (
    <span className="font-select">
      <button ref={trigger} type="button" className="font-trigger btn sm" aria-haspopup="listbox" aria-expanded={!!pos} aria-label={`${label}: ${nameFor(value)}`} data-testid={testId} disabled={disabled}
        style={{ fontFamily: value }} onClick={() => {
          // Junto a un panel o al fondo de la pantalla, la lista se corre o se abre hacia arriba, sin tapar el botón.
          const r = trigger.current!.getBoundingClientRect();
          const below = innerHeight - r.bottom - 18, above = r.top - 18, down = below >= 260 || below >= above;
          const max = Math.min(420, down ? below : above);
          setPos(pos ? null : { left: Math.max(8, Math.min(r.left, innerWidth - 308)), top: down ? r.bottom + 6 : r.top - 6 - max, max });
        }}
        onKeyDown={(e) => { if (e.key === "Escape" && pos) { e.stopPropagation(); setPos(null); } if (e.key === "ArrowDown" && !pos) { e.preventDefault(); trigger.current!.click(); } }}>
        <span className="ft-name">{nameFor(value)}</span><span aria-hidden className="ft-caret">▾</span>
      </button>
      {pos && createPortal(
        <div ref={pop} className="menu-pop font-pop" role="listbox" aria-label={label} data-open="true" data-floating data-text-style onPointerLeave={(e) => { if (e.pointerType !== "touch") onPreview?.(null); }} data-holding={holding || undefined} onMouseDown={keepTextFocus} onKeyDown={onKey}
          style={{ position: "fixed", left: pos.left, top: pos.top, maxHeight: pos.max, right: "auto", transformOrigin: "top left" }}>
          <button type="button" className="font-import" data-testid="font-import" onClick={() => { setPos(null); void importFonts(); }}>Importar fuente…</button>
          {legacyInter && <button type="button" className="font-import" data-testid="font-app-inter" onClick={() => { setPos(null); projectToAppInter(); }}>Pasar el proyecto a la Inter de la app</button>}
          {imported.length > 0 && <><div className="font-group">Importadas</div>{imported.map((f) => (
            <div key={"i" + f} className="font-imported">
              {row(cssFamily(f), f, "i" + f)}
              <button type="button" className="icon-btn sm" aria-label={`Quitar ${f}`} title="Quitar de este equipo" onClick={() => void removeImportedFont(f)}>×</button>
            </div>))}</>}
          {!!value && !have.has(value) && row(value, familyLabel(value), "cur")}
          {brandFonts.length > 0 && <><div className="font-group">Marca</div>{brandFonts.map((f) => row(f, familyLabel(f), "b" + f))}</>}
          <div className="font-group">Básicas</div>
          {BASE_FONTS.map((f) => row(f, familyLabel(f), f))}
          {more.map((f) => row(f, familyLabel(f), "x" + f))}
          {families.length > 0 && <><div className="font-group">En este equipo ({families.length})</div>{families.map((f) => row(cssFamily(f), f, "s" + f))}</>}
        </div>,
        document.querySelector(".app") ?? document.body,
      )}
      {canQuery && <button className="chip" type="button" title="Leer todas las tipografías instaladas en este equipo" onClick={() => void queryAll()}>Todas</button>}
    </span>
  );
}

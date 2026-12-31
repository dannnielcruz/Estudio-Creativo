import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useApp } from "../store";
import { useChrome } from "../chrome/chromeStore";
import { scrollCue } from "../chrome/scrollCue";
import { Icon } from "../components/Icon";
import { snapStop, stopHeight, type Stop } from "./sheet";

/**
 * Hoja inferior de la tablet en vertical. No mueve los paneles de cada modo: lee sus secciones, las ofrece como
 * pestañas y deja a la vista solo la elegida (los atributos `data-sheet-active`; el acomodo está en touch.css).
 */
const PANELS = ".ws .ws-body > .sidepanel, .ws .ws-body > .ui-right > .sidepanel";
/** Los paneles de la izquierda son una sola pestaña. */
const WHOLE: [string, string][] = [["vid-left", "Medios"], ["ui-left", "Capas"], ["ct-left", "Contenido"]];
/** Alto del agarre y las pestañas: lo que queda debajo es del panel. */
const SHEET_HEAD = 72;
const SHORT: Record<string, string> = { "Canales y selecciones": "Canales" };
const FIRST = ["Capas", "Historial"];

interface Tab { key: string; label: string; panel: HTMLElement; els: HTMLElement[] }

function readTabs(): Tab[] {
  const tabs: Tab[] = [];
  document.querySelectorAll<HTMLElement>(PANELS).forEach((panel) => {
    const kids = (Array.from(panel.children) as HTMLElement[]).filter((c) => !c.classList.contains("panel-pin"));
    const whole = WHOLE.find(([cls]) => panel.classList.contains(cls));
    if (whole) return void tabs.push({ key: whole[1], label: whole[1], panel, els: kids });
    const loose: HTMLElement[] = [];
    for (const el of kids) {
      const title = el.classList.contains("side-section") ? el.querySelector(":scope > .side-head h3")?.textContent?.trim() : undefined;
      if (title) tabs.push({ key: title, label: SHORT[title] ?? title, panel, els: [el] });
      else loose.push(el);
    }
    if (loose.length) tabs.push({ key: "Ajustes", label: "Ajustes", panel, els: loose });
  });
  // Con capas, el historial va justo después; si no, cada modo conserva su orden.
  const layers = tabs.some((t) => t.label === FIRST[0]);
  const rank = (t: Tab) => (layers && FIRST.includes(t.label) ? FIRST.indexOf(t.label) : FIRST.length);
  return tabs.sort((a, b) => rank(a) - rank(b));
}

function show(tabs: Tab[], active: Tab | undefined) {
  const panels = new Set(tabs.map((t) => t.panel));
  for (const t of tabs) for (const el of t.els) el.toggleAttribute("data-sheet-active", t === active);
  for (const p of panels) p.toggleAttribute("data-sheet-active", p === active?.panel);
  // La sección elegida se ve abierta aunque se hubiera dejado plegada en horizontal.
  for (const el of active?.els ?? []) if (el.matches('.side-section[data-open="false"]')) el.querySelector<HTMLElement>(".side-toggle")?.click();
}

/** Colapsada se corta el panel entre filas: nada a medias. Lo que no cabe entero no asoma. */
function trim(panel: HTMLElement, low: boolean) {
  for (const prop of ["height", "bottom", "padding-bottom"]) panel.style.removeProperty(prop);
  if (!low) return;
  panel.scrollTop = 0;
  const top = panel.getBoundingClientRect().top;
  const space = stopHeight("low", window.innerHeight) - SHEET_HEAD;
  const rows = Array.from(panel.querySelectorAll<HTMLElement>("button, input, select, li, canvas, svg, p, h3, label, .hist-scale"))
    .map((e) => e.getBoundingClientRect())
    .filter((r) => r.height > 0)
    .map((r) => [r.top - top, r.bottom - top]);
  const cut = rows
    .map(([, bottom]) => bottom)
    .filter((y) => y <= space - 4 && !rows.some(([a, b]) => a < y - 1 && b > y + 1))
    .reduce((a, b) => Math.max(a, b), 0);
  if (!cut) return;
  // El panel acaba donde acaba la fila; `bottom` compensa para que no se mueva.
  const height = Math.ceil(cut) + 1;
  panel.style.height = `${height}px`;
  panel.style.bottom = `${space - height}px`;
  panel.style.paddingBottom = "0";
}

export function BottomSheet() {
  const workspace = useApp((s) => s.workspace);
  const docId = useApp((s) => s.doc?.id ?? "");
  const stop = useChrome((s) => s.sheets[docId] ?? "low");
  const chosen = useChrome((s) => s.sheetTabs[workspace]);
  const pinned = useChrome((s) => !s.unpinned.right);
  const dragging = useChrome((s) => s.sheetDrag !== null);
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [changes, setChanges] = useState(0);
  const active = tabs.find((t) => t.key === chosen) ?? tabs[0];

  useLayoutEffect(() => {
    let frame = 0;
    const read = () => {
      const next = readTabs();
      setTabs((prev) => (prev.length === next.length && prev.every((t, i) => t.key === next[i].key && t.els.length === next[i].els.length && t.els.every((e, j) => e === next[i].els[j])) ? prev : next));
    };
    read();
    const mo = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { read(); setChanges((n) => n + 1); });
    });
    const app = document.querySelector(".app");
    if (app) mo.observe(app, { childList: true, subtree: true });
    return () => { mo.disconnect(); cancelAnimationFrame(frame); };
  }, [workspace, docId]);
  useLayoutEffect(() => { show(tabs, active); }, [tabs, active]);
  useLayoutEffect(() => {
    for (const t of tabs) trim(t.panel, t.panel === active?.panel && stop === "low" && !dragging);
  }, [tabs, active, stop, dragging, changes]);

  const setStop = useCallback((s: Stop) => useChrome.getState().setSheet(docId, s), [docId]);
  // Sin anclar, tocar el espacio de trabajo la baja.
  useEffect(() => {
    if (pinned || stop === "low") return;
    const down = (e: PointerEvent) => { if ((e.target as HTMLElement).closest?.(".ws") && !(e.target as HTMLElement).closest(".sidepanel")) setStop("low"); };
    document.addEventListener("pointerdown", down, true);
    return () => document.removeEventListener("pointerdown", down, true);
  }, [pinned, stop, setStop]);

  // El arrastre se sigue en toda la ventana: al subir, el dedo sale de la hoja antes de que esta crezca.
  const dragged = useRef(false);
  const start = (down: React.PointerEvent) => {
    const from = stopHeight(stop, window.innerHeight);
    let lastY = down.clientY, lastT = down.timeStamp, velocity = 0, height = from, moved = false;
    const move = (e: PointerEvent) => {
      if (e.pointerId !== down.pointerId || (!moved && Math.abs(e.clientY - down.clientY) < 10)) return;
      moved = true;
      const dt = e.timeStamp - lastT;
      if (dt > 0) velocity = (lastY - e.clientY) / dt;
      lastY = e.clientY; lastT = e.timeStamp;
      const h = window.innerHeight;
      height = Math.min(stopHeight("high", h), Math.max(stopHeight("low", h), from + down.clientY - e.clientY));
      useChrome.getState().setSheetDrag(height);
    };
    const end = (e: PointerEvent) => {
      if (e.pointerId !== down.pointerId) return;
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", end); window.removeEventListener("pointercancel", end);
      if (!moved) return;
      dragged.current = true;
      window.setTimeout(() => (dragged.current = false), 0);
      // Si el dedo se detuvo antes de soltar, no hay empujón.
      setStop(snapStop(height, e.timeStamp - lastT > 100 ? 0 : velocity, window.innerHeight));
      useChrome.getState().setSheetDrag(null);
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", end); window.addEventListener("pointercancel", end);
  };
  const choose = (t: Tab) => {
    if (dragged.current) return;
    if (t === active) return setStop(stop === "low" ? "mid" : "low");
    useChrome.getState().setSheetTab(workspace, t.key);
  };

  return (
    <div
      className="bsheet" data-testid="bottom-sheet"
      onPointerDown={start}
    >
      <button type="button" className="bsheet-grip" data-testid="sheet-grip" aria-expanded={stop !== "low"} aria-label={stop === "low" ? "Subir los paneles" : "Bajar los paneles"} title="Arrastra para subir o bajar los paneles"
        onClick={() => { if (!dragged.current) setStop(stop === "low" ? "mid" : "low"); }}>
        <span aria-hidden />
      </button>
      <div className="bsheet-row">
        <div className="bsheet-tabs" role="tablist" aria-label="Paneles" ref={scrollCue}>
          {tabs.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={t === active} className="bsheet-tab" onClick={() => choose(t)}>{t.label}</button>
          ))}
        </div>
        <button type="button" className={"bsheet-pin" + (pinned ? " on" : "")} aria-pressed={pinned} data-testid="sheet-pin" title={pinned ? "Anclada: la hoja se queda donde la dejes" : "Sin anclar: baja al tocar el lienzo"}
          onClick={() => useChrome.getState().setPinned("right", !pinned)}>
          <Icon name="pin" size={16} /> {pinned ? "Anclado" : "Anclar"}
        </button>
      </div>
    </div>
  );
}

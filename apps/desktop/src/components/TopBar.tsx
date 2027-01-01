import { useProjectSettings } from "./ProjectSettingsDialog";
import { exportItems } from "../menus/exportItems";
import { useVersions } from "../versions/HistoryDialog";
import { undoTransformStep } from "../transformOps";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useApp } from "../store";
import { WORKSPACES } from "../workspaces";
import { Icon } from "./Icon";
import { fileActions, useFile } from "../fileStore";
import { cloudAvailable } from "../fileio";
import { SaveStatus } from "./SaveStatus";
import { Menu } from "../chrome/Menu";
import { useChrome } from "../chrome/chromeStore";
import { toggleRightPanel } from "../chrome/panel";
import { springValue, type SpringHandle } from "../anim/animate";
import { useAi } from "../ai/aiStore";
import { usePhotoDialog } from "../photoOps";
import { usePalette } from "../search/paletteStore";
import { useSchool } from "../school/schoolStore";
import { useReview } from "../review/reviewStore";
import { visibleComments } from "@estudio/document";
import { play } from "../chrome/sound";
import { AppearanceMenu } from "./AppearanceMenu";
import { useNewProject } from "./newProject/store";
import { openInNewWindow, useSession } from "../multiwin/session";
import { sendSelectionTo, useXfer } from "../multiwin/xfer";
import { usePen } from "../pen/penStore";
import { useDraw } from "../draw/drawStore";
import { androidApp, runningInTauri } from "../platform";
import { useTouch } from "../touch/touchStore";
import { NameButton } from "../touch/NameButton";
import { TouchDock } from "../touch/TouchDock";
import { useSheetMode } from "../touch/useSheetMode";
import { scrollCue } from "../chrome/scrollCue";
import { MenuButton, MenuSheet } from "../touch/MenuSheet";

/** Comentarios del proyecto, con cuántos siguen abiertos. */
function ReviewButton() {
  const open = useReview((s) => s.open);
  const n = useApp((s) => (s.doc ? visibleComments(s.doc.review, "open").length : 0));
  return (
    // En tablet la barra va justa: el botón solo ocupa sitio cuando hay algo que ver (si no, está en el menú).
    <button className={"icon-btn cm-button" + (open ? " lit" : "") + (n || open ? "" : " cm-quiet")} onClick={() => useReview.getState().show(!open)} aria-pressed={open} data-testid="review-button"
      title={n ? `Comentarios (${n} sin resolver)` : "Comentarios y visto bueno"} aria-label="Comentarios">
      <Icon name="comment" />{n > 0 && <span className="cm-count" data-testid="review-count">{n}</span>}
    </button>
  );
}

/** Píldora deslizante del switcher de espacios: un resorte que, si cambias de idea a medio camino, sigue desde donde va. */
function useSwitcherPill(activeId: string | null, layoutKey = "") {
  const nav = useRef<HTMLElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const springs = useRef<{ x: SpringHandle; w: SpringHandle; shown: boolean } | null>(null);
  useLayoutEffect(() => {
    if (!springs.current) {
      const at = { x: 0, w: 1 };
      const draw = () => {
        const p = pill.current; if (!p) return;
        const full = parseFloat(p.style.width) || at.w;
        p.style.transform = `translateX(${at.x}px) scaleX(${at.w / full})`;
      };
      springs.current = { shown: false, x: springValue({ spring: "tapState", onUpdate: (v) => { at.x = v; draw(); } }), w: springValue({ spring: "tapState", from: 1, onUpdate: (v) => { at.w = v; draw(); } }) };
    }
    const place = (animate: boolean) => {
      const n = nav.current, p = pill.current, s = springs.current; if (!n || !p || !s) return;
      const tab = activeId ? n.querySelector<HTMLElement>(`[data-ws="${activeId}"]`) : null;
      if (!tab) { p.style.opacity = "0"; s.shown = false; return; }
      p.style.width = tab.offsetWidth + "px"; p.style.opacity = "1";
      if (animate && s.shown) { s.x.to(tab.offsetLeft); s.w.to(tab.offsetWidth); } else { s.x.set(tab.offsetLeft); s.w.set(tab.offsetWidth); }
      s.shown = true;
    };
    place(true);
    const re = () => place(false); window.addEventListener("resize", re);
    return () => window.removeEventListener("resize", re);
  }, [activeId, layoutKey]);
  return { nav, pill };
}

type Rail = { mode: "full" | "compact" | "more"; n: number; tight?: boolean; snug?: boolean };
const RAIL_FULL: Rail = { mode: "full", n: WORKSPACES.length };

/**
 * Rail de modos: con espacio muestra todos los nombres; si no cabe, solo el activo lleva nombre (los demás, ícono + globo con nombre);
 * si aun así no cabe, las acciones de la derecha se quedan en ícono, luego la marca se queda en logo y se juntan los botones, y solo después los sobrantes pasan al menú «Más». Nunca hay pestañas recortadas ni scroll oculto.
 * Mide el desborde real de la barra (scrollWidth) y baja de nivel antes de pintar.
 */
/** ¿Se pisan el rail y las acciones de la derecha? (el contenido que se sale por la izquierda no suma a scrollWidth). */
function railOverflows(h: HTMLElement) {
  if (h.scrollWidth > h.clientWidth + 1) return true;
  const nav = h.querySelector<HTMLElement>("nav.switcher"), right = h.querySelector<HTMLElement>(".topbar-right");
  const first = right ? (Array.from(right.children) as HTMLElement[]).find((c) => c.offsetWidth > 0) : null;
  if (nav && first) {
    const a = nav.getBoundingClientRect(), b = first.getBoundingClientRect();
    // En la tablet el rail puede ir en su propia fila: solo se pisan si comparten altura.
    if (a.right > b.left + 1 && a.top < b.bottom && b.top < a.bottom) return true;
  }
  return false;
}

function useRailFit(head: React.RefObject<HTMLElement | null>, deps: unknown[], scrolls: boolean) {
  const [rail, setRail] = useState<Rail>(RAIL_FULL);
  // El reinicio va ANTES de la medición: si fuera después, su valor pisaría el ajuste de la misma pasada
  // y el riel quedaba completo, montado sobre las acciones (Video, Motion…).
  useLayoutEffect(() => { setRail(RAIL_FULL); }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const h = head.current; if (!h || scrolls) return;
    if (!railOverflows(h)) return;
    setRail((r) => (r.mode === "full" ? { mode: "compact", n: WORKSPACES.length } : r.mode === "compact" && !r.tight ? { ...r, tight: true } : r.mode === "compact" && !r.snug ? { ...r, snug: true } : r.mode === "compact" ? { mode: "more", n: WORKSPACES.length - 1, tight: true, snug: true } : r.n > 1 ? { ...r, n: r.n - 1 } : r));
  });
  useEffect(() => {
    const h = head.current; if (!h || typeof ResizeObserver === "undefined") return;
    let w = h.clientWidth;
    const ro = new ResizeObserver(() => { if (h.clientWidth !== w) { w = h.clientWidth; setRail(RAIL_FULL); } });
    ro.observe(h); return () => ro.disconnect();
  }, [head]);
  // Si el riel se desliza (tablet en vertical) no hay nada que encoger: van todos los modos, con su nombre.
  return scrolls ? RAIL_FULL : rail;
}

export function TopBar({ onOpen, onSave, onExport }: { onOpen(): void; onSave(): void; onExport(t: "png" | "jpg" | "tiff" | "pdf"): void }) {
  const isTouch = useTouch((s) => s.isTouch);
  const { workspace, screen, doc, theme, setTheme, switchWorkspace, goHome, undo, redo, histIndex, histLabels, rename } = useApp();
  const setDialog = useFile((s) => s.setDialog);
  const { panelCollapsed, setFocus } = useChrome();
  const panelOpen = !panelCollapsed;
  const inEditor = screen === "editor" && !!doc;
  const sheetMode = useSheetMode();
  const head = useRef<HTMLElement>(null);
  const windowsOpen = useSession((s) => s.windows);
  const rail = useRailFit(head, [inEditor, workspace, windowsOpen, doc?.id, doc?.name, sheetMode], sheetMode);
  const { nav, pill } = useSwitcherPill(inEditor ? workspace : null, rail.mode + rail.n + !!rail.tight + !!rail.snug);
  const shown = rail.mode === "more" ? (() => { const ids = new Set<string>(); if (inEditor) ids.add(workspace); for (const w of WORKSPACES) if (ids.size < rail.n) ids.add(w.id); return WORKSPACES.filter((w) => ids.has(w.id)); })() : WORKSPACES;
  const hidden = WORKSPACES.filter((w) => !shown.includes(w));
  // En vertical los modos van en una fila que se desliza: el activo queda a la vista y el fundido avisa que hay más.
  useEffect(() => (sheetMode ? scrollCue(nav.current) : undefined), [sheetMode, nav]);
  useEffect(() => {
    const n = nav.current, tab = n?.querySelector<HTMLElement>(".ws-tab.active");
    if (sheetMode && n && tab) n.scrollTo({ left: tab.offsetLeft - (n.clientWidth - tab.offsetWidth) / 2 });
  }, [sheetMode, workspace, inEditor, nav]);
  // Clic en la pestaña ya activa: abre el selector de modos (en vez de no hacer nada).
  const [picker, setPicker] = useState<{ left: number; top: number } | null>(null);
  useEffect(() => {
    if (!picker) return;
    const away = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest?.(".ws-picker,.ws-tab.active")) setPicker(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setPicker(null); };
    document.addEventListener("pointerdown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [picker]);
  // Sin proyecto abierto, elegir un modo pide la configuración del lienzo; con proyecto, se cambia al instante.
  const goMode = (id: typeof workspace) => {
    if (!doc) return useNewProject.getState().open(id);
    play("switch"); switchWorkspace(id);
  };
  const onTab = (id: typeof workspace, el: HTMLElement) => {
    if (inEditor && id === workspace) {
      if (picker) return setPicker(null);
      const r = el.getBoundingClientRect(); return setPicker({ left: r.left, top: r.bottom + 8 });
    }
    setPicker(null); goMode(id);
  };
  // Microinteracciones: brillo breve al terminar de guardar y el ícono de Exportar "late" al exportar.
  const saveStatus = useApp((s) => s.saveStatus);
  const prevSave = useRef(saveStatus);
  const [glow, setGlow] = useState(false);
  useEffect(() => {
    const was = prevSave.current; prevSave.current = saveStatus;
    if (saveStatus === "saved" && (was === "saving" || was === "pending")) { setGlow(true); const t = window.setTimeout(() => setGlow(false), 1000); return () => window.clearTimeout(t); }
  }, [saveStatus]);
  const [beat, setBeat] = useState(false);
  const doExport = (t: "png" | "jpg" | "tiff" | "pdf") => { setBeat(true); play("export"); window.setTimeout(() => setBeat(false), 1500); onExport(t); };
  const doSave = () => { play("save"); onSave(); };
  const windows = useSession((s) => s.windows);
  const penRole = usePen((s) => s.role);
  const touchCapable = useTouch((s) => s.touchCapable);
  const setPenRole = usePen((s) => s.setRole);
  const others = useXfer((s) => s.others).filter((o) => o.docId && o.docId !== doc?.id);
  return (
    <header className="topbar" ref={head} data-rail={rail.mode} data-tight={rail.tight || undefined} data-snug={rail.snug || undefined}>
      <button className="brand" onClick={goHome} title="Inicio">
        <span className="logo" /> <span className="brand-name">Estudio</span>
      </button>
      <nav className={"switcher" + (inEditor ? " has-active" : "")} data-rail={rail.mode} aria-label="Espacios de trabajo" ref={nav}>
        <span className="ws-pill" ref={pill} aria-hidden />
        {shown.map((w) => (
          <button key={w.id} data-ws={w.id} className={"ws-tab" + (inEditor && workspace === w.id ? " active" : "")}
            style={{ ["--ws" as string]: `var(--ws-${w.id})`, ["--ws-s" as string]: `var(--ws-strong-${w.id})` }} onClick={(e) => onTab(w.id, e.currentTarget)} aria-haspopup={inEditor && workspace === w.id ? "menu" : undefined} aria-expanded={inEditor && workspace === w.id ? !!picker : undefined}
            title={`${w.label}: ${w.tagline}` + (doc ? "" : " (abre la configuración de un proyecto nuevo)")}>
            <Icon name={w.icon} size={17} /> <span>{w.label}</span>
          </button>
        ))}
        {hidden.length > 0 && (
          <Menu testid="ws-more" className="ws-tab ws-more" trigger={<><Icon name="more" size={17} /><span className="sr-only">Más espacios</span></>}
            items={hidden.map((w) => ({ label: w.label, testid: `ws-more-${w.id}`, onClick: () => goMode(w.id) }))} />
        )}
      </nav>
      {picker && (
        <div className="ws-picker menu-pop" role="menu" data-open="true" data-testid="ws-picker" style={{ position: "fixed", left: picker.left, top: picker.top, right: "auto", transformOrigin: "top left" }}>
          {WORKSPACES.map((w) => (
            <button key={w.id} role="menuitem" data-testid={`ws-pick-${w.id}`} aria-current={w.id === workspace ? "true" : undefined}
              style={{ ["--ws" as string]: `var(--ws-${w.id})`, ["--ws-s" as string]: `var(--ws-strong-${w.id})` }} onClick={(e) => { setPicker(null); play("switch"); switchWorkspace(w.id); }}>
              <Icon name={w.icon} size={17} /> <span style={{ marginLeft: 8, fontWeight: 600 }}>{w.label}</span> <small style={{ marginLeft: "auto", color: "var(--muted)" }}>{w.tagline}</small>
            </button>
          ))}
        </div>
      )}
      <div className="topbar-right">
        <button className="btn tb-file" onClick={() => useSchool.getState().openCatalog()} title="Aprende con lecciones guiadas" data-testid="school-open"><Icon name="title" size={16} /> <span>Escuela</span></button>
        <button className="btn search-btn" onClick={() => usePalette.getState().show()} title="Buscar funciones (Ctrl/⌘ K o F)" data-testid="search-open"><Icon name="search" size={16} /> <span>Buscar</span> <kbd>{/Mac/i.test(navigator.platform) ? "⌘K" : "Ctrl K"}</kbd></button>
        {inEditor && doc && (
          <>
            <input className="doc-name" aria-label="Nombre del proyecto" style={{ width: `${Math.min(26, Math.max(9, doc.name.length + 2))}ch` }}
              onBlur={(e) => e.target.value !== doc.name && rename(e.target.value)}
              defaultValue={doc.name} key={doc.id + doc.name} />
            {isTouch && <NameButton name={doc.name} onRename={rename} />}
            <button className="icon-btn tb-file" onClick={() => useProjectSettings.getState().set(true)} title="Ajustes del proyecto" aria-label="Ajustes del proyecto" data-testid="project-settings-open"><Icon name="file" /></button>
            <button className="icon-btn" disabled={histIndex <= 0} onClick={() => { if (!undoTransformStep()) undo(); }} title="Deshacer (Ctrl/⌘+Z)" aria-label="Deshacer"><Icon name="undo" /></button>
            <button className="icon-btn" disabled={histIndex >= histLabels.length - 1} onClick={redo} title="Rehacer (Ctrl/⌘+Shift+Z)" aria-label="Rehacer"><Icon name="redo" /></button>
            <button className="btn tb-file tb-slim" onClick={() => useAi.getState().openDialog()} title="Imagen con IA (Ctrl/⌘+Shift+I)" data-testid="ai-open"><Icon name="sparkle" size={16} /> <span>IA</span></button>
            <Menu testid="window-menu" label="Ventanas y pantallas" className="icon-btn" trigger={<span title="Ventanas y pantallas" aria-label="Ventanas y pantallas" style={{ display: "inline-flex", alignItems: "center" }}><Icon name="layout" size={18} />{windows > 1 && <span key={windows} className="win-count" data-testid="win-count">{windows}</span>}</span>}
              items={[
                // La tablet solo tiene una ventana.
                ...(androidApp() ? [] : [...WORKSPACES.map((w) => ({ label: `Abrir otra ventana en ${w.label}`, testid: `new-window-${w.id}`, onClick: () => void openInNewWindow(w.id) })), { label: "", sep: true, onClick: () => {} }]),
                { label: "Usar esta pantalla como tableta gráfica", testid: "pen-pad", onClick: () => setPenRole("pad") },
                penRole === "canvas"
                  ? { label: "Dejar de recibir lápiz de otra pantalla", testid: "pen-stop", onClick: () => setPenRole("off") }
                  : { label: "Recibir lápiz de otra pantalla (esta es el lienzo)", testid: "pen-canvas", onClick: () => setPenRole("canvas") },
                { label: "Recibir lápiz de una tablet por la red…", testid: "pen-net-receive", onClick: () => { usePen.getState().setDialog("receive"); if (runningInTauri()) void usePen.getState().listenNet().catch((e) => useApp.getState().toast(String(e), "error")); } },
                { label: "Usar esta tablet como tableta gráfica de otro equipo…", testid: "pen-net-connect", onClick: () => usePen.getState().setDialog("connect") },
                ...(others.length ? [{ label: "", sep: true, onClick: () => {} }] : []),
                ...others.map((o) => ({ label: `Enviar capas a «${o.name}»`, testid: `send-to-${o.id}`, onClick: () => void sendSelectionTo(o.id) })),
              ]} />
            <SaveStatus />
            <ReviewButton />
            <button className="icon-btn tb-file tb-history" onClick={() => useVersions.getState().show(true)} title="Historial de versiones" aria-label="Historial de versiones" data-testid="versions-open"><Icon name="history" /></button>
            <button className={"btn tb-file tb-slim" + (glow ? " glow" : "")} onClick={doSave} aria-label="Guardar" title="Guardar (Ctrl/⌘+S)"><Icon name="save" size={16} /> <span>Guardar</span></button>
            {androidApp() && <button className="btn tb-file tb-slim" onClick={() => void fileActions.saveAs()} data-testid="save-as-button" title="Guardar como…">Guardar como</button>}
            {cloudAvailable() && (
              <span className="tb-file tb-wrap"><Menu testid="cloud-menu" trigger={<><Icon name="cloud" size={16} /> Nube</>} items={[
                { label: "Abrir desde la nube…", onClick: () => setDialog("open"), testid: "cloud-open-item" },
                { label: "Guardar en la nube…", onClick: () => setDialog("save"), testid: "cloud-save-item" },
                { label: "Importar desde la nube…", onClick: () => setDialog("import"), testid: "cloud-import-item" },
                // En la tablet «Guardar como» ya tiene su propio botón.
                ...(androidApp() ? [] : [{ label: "Guardar como…", onClick: () => void fileActions.saveAs(), testid: "save-as-item" }]),
              ]} /></span>
            )}
            <span className="tb-file tb-wrap"><Menu primary trigger={<><span className={"beat-ico" + (beat ? " on" : "")}><Icon name="download" size={16} /></span> Exportar</>} items={[
              ...exportItems(workspace, doExport).map((i) => ({ label: i.label, onClick: i.run, testid: i.testid })),
            ]} /></span>
            <MenuButton />
            <button className={"icon-btn" + (panelOpen ? " lit" : "")} onClick={toggleRightPanel} aria-pressed={panelOpen} title="Paneles (Ctrl/⌘+.)" aria-label="Mostrar u ocultar panel derecho"><Icon name="sidebar" /></button>
            {workspace === "foto" && (
              <button className="btn draw-enter" data-testid="draw-enter" title="Ir al modo Dibujo (Mayús+D)" aria-label="Dibujar" onClick={() => useDraw.getState().enter()}><Icon name="brush" size={16} /> <span className="draw-enter-label">Dibujar</span></button>
            )}
            <button className="icon-btn" onClick={() => setFocus(true)} title="Modo enfoque (Ctrl/⌘+\)" aria-label="Modo enfoque"><Icon name="fit" /></button>
          </>
        )}
        {!inEditor && <button className="btn" onClick={onOpen}><Icon name="open" size={16} /> Abrir</button>}
        {!inEditor && cloudAvailable() && <button className="btn" onClick={() => setDialog("open")} data-testid="cloud-open-top"><Icon name="cloud" size={16} /> Nube</button>}
        {inEditor && !sheetMode && <TouchDock />}
        {inEditor && <MenuSheet onOpen={onOpen} onSave={doSave} onExport={doExport} />}
        <AppearanceMenu />
        <button className="icon-btn" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} title="Cambiar tema" aria-label="Cambiar tema">
          <Icon name={theme === "dark" ? "sun" : "moon"} />
        </button>
      </div>
    </header>
  );
}

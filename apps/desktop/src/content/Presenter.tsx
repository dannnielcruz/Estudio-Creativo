import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { deckSlides } from "@estudio/document";
import { useApp } from "../store";
import { Icon } from "../components/Icon";
import { androidApp, runningInTauri } from "../platform";
import { ArtboardCanvas, fitBox } from "./artboardRender";
import { currentDeck } from "./deckActions";
import { useContent } from "./contentStore";

/** Pantalla completa de verdad según dónde esté: ventana en Mac/Windows, barras ocultas en la tablet. Devuelve cómo deshacerlo. */
async function goFullScreen(): Promise<() => void> {
  try {
    if (androidApp()) {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("set_immersive", { on: true });
      return () => void invoke("set_immersive", { on: false }).catch(() => undefined);
    }
    if (runningInTauri()) {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      const win = getCurrentWindow();
      if (await win.isFullscreen()) return () => undefined;
      await win.setFullscreen(true);
      return () => void win.setFullscreen(false).catch(() => undefined);
    }
    await document.documentElement.requestFullscreen?.();
    return () => { if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined); };
  } catch { return () => undefined; }
}

const NEXT = new Set(["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"]);
const BACK = new Set(["ArrowLeft", "ArrowUp", "PageUp", "Backspace"]);

function Stage({ start }: { start: number }) {
  const doc = useApp((s) => s.doc)!;
  const deck = currentDeck(); const slides = deck ? deckSlides(doc, deck) : [];
  const [index, setIndex] = useState(start);
  const [size, setSize] = useState({ width: window.innerWidth, height: window.innerHeight });
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const last = slides.length - 1;
  const at = Math.max(0, Math.min(last, index));
  const close = () => { const s = slides[at]; useContent.getState().set({ presenting: null, ...(s ? { slideId: s.id } : {}) }); };
  const step = (n: number) => setIndex((i) => Math.max(0, Math.min(last, i + n)));
  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keys.current = (e) => {
    // Mientras se presenta, ninguna tecla llega al editor.
    e.stopImmediatePropagation(); e.preventDefault();
    if (e.key === "Escape") close();
    else if (NEXT.has(e.key)) step(1);
    else if (BACK.has(e.key)) step(-1);
    else if (e.key === "Home") setIndex(0);
    else if (e.key === "End") setIndex(last);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keys.current(e);
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("keydown", onKey, true); window.addEventListener("resize", onResize);
    (document.activeElement as HTMLElement | null)?.blur();
    root.current?.focus();
    let undo: (() => void) | null = null; let gone = false;
    void goFullScreen().then((u) => { if (gone) u(); else undo = u; });
    return () => { gone = true; undo?.(); window.removeEventListener("keydown", onKey, true); window.removeEventListener("resize", onResize); };
  }, []);
  const slide = slides[at];
  if (!slide) return null;
  const fit = fitBox(slide.width, slide.height, size.width, size.height, 4);
  return (
    <div className="presenter" role="dialog" aria-modal="true" aria-label="Presentación" data-testid="presenter" tabIndex={-1} ref={root}
      onPointerDown={(e) => { swipe.current = { x: e.clientX, y: e.clientY }; }}
      onPointerUp={(e) => {
        const from = swipe.current; swipe.current = null;
        if (!from || (e.target as HTMLElement).closest("button")) return;
        const dx = e.clientX - from.x;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(e.clientY - from.y)) step(dx < 0 ? 1 : -1);
        else if (Math.abs(dx) < 10) step(e.clientX < window.innerWidth / 3 ? -1 : 1);
      }}>
      <ArtboardCanvas doc={doc} ab={slide} width={fit.width} height={fit.height} label={`Lámina ${at + 1} de ${slides.length}`} />
      <div className="presenter-bar">
        <button aria-label="Lámina anterior" data-testid="present-prev" disabled={at === 0} onClick={() => step(-1)}>‹</button>
        <span data-testid="present-count" aria-live="polite">{at + 1} / {slides.length}</span>
        <button aria-label="Lámina siguiente" data-testid="present-next" disabled={at === last} onClick={() => step(1)}>›</button>
        <button aria-label="Salir de la presentación" data-testid="present-exit" onClick={close}><Icon name="x" size={18} /></button>
      </div>
    </div>
  );
}

export function Presenter() {
  const start = useContent((s) => s.presenting);
  return start === null ? null : createPortal(<Stage start={start} />, document.body);
}

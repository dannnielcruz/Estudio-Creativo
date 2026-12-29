import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../components/Icon";
import { useTouch } from "../touch/touchStore";
import { ColorPanel, type ColorPanelProps } from "./ColorPanel";
import { useColor } from "./store";
import { holdTextFocus } from "../textFocus";

export interface ColorControlProps extends Omit<ColorPanelProps, "compact" | "onPickingChange"> {
  /** Nombre accesible y título de la ventana. */
  label: string;
  /** Clase del botón; sin ella es una muestra redonda. */
  className?: string;
  /** Contenido del botón (por defecto, la muestra del color). */
  children?: React.ReactNode;
  disabled?: boolean;
  testid?: string;
  style?: React.CSSProperties;
}

const M = 8;

/**
 * El único control de color de la app: un botón-muestra que abre el selector junto a él.
 * No usar el campo de color del navegador: abre el cuadro del sistema (hay una prueba que lo impide).
 */
export function ColorControl({ label, className = "color-trigger", children, disabled, testid, style, ...panel }: ColorControlProps) {
  const id = useId();
  const open = useColor((s) => s.openId === id);
  const btn = useRef<HTMLButtonElement>(null);
  const byKeyboard = useRef(false);
  const close = () => {
    if (useColor.getState().openId !== id) return;
    useColor.getState().set({ openId: null });
  };
  useEffect(() => close, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <button
        ref={btn}
        type="button"
        className={className}
        style={{ "--c": panel.value, ...style } as React.CSSProperties}
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        data-testid={testid}
        data-color={panel.value}
        data-color-control
        onMouseDown={holdTextFocus}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          // Un clic sin pulsaciones viene del teclado (Enter o espacio).
          byKeyboard.current = e.detail === 0;
          useColor.getState().set({ openId: open ? null : id });
        }}
      >
        {children}
      </button>
      {open && !disabled && (
        <ColorWindow
          {...panel}
          label={label}
          anchor={btn}
          autoFocus={byKeyboard.current}
          onClose={(refocus) => {
            close();
            if (refocus) btn.current?.focus();
          }}
        />
      )}
    </>
  );
}

/** Ventana pedida por un menú (no tiene botón): aparece arriba, bajo la barra de menús. */
export function ColorRequestHost() {
  const request = useColor((s) => (s.openId === "request" ? s.request : null));
  const [value, setValue] = useState(request?.value ?? "#ffffff");
  const anchor = useRef<HTMLDivElement>(null);
  useEffect(() => setValue(request?.value ?? "#ffffff"), [request]);
  if (!request) return null;
  return (
    <>
      <div ref={anchor} className="color-anchor" aria-hidden />
      <ColorWindow
        label={request.label}
        value={value}
        anchor={anchor}
        onChange={(c) => {
          setValue(c);
          request.onChange(c);
        }}
        onCommit={request.onCommit}
        onClose={() => useColor.setState({ openId: null, request: null })}
      />
    </>
  );
}

/** Junto al control: a su derecha; si no cabe, a su izquierda; si no, debajo o encima. Siempre dentro de la ventana. */
function place(anchor: DOMRect, w: number, h: number) {
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const gap = 12;
  let x: number;
  let y = anchor.top - 12;
  if (anchor.right + gap + w <= vw - M && anchor.left < vw / 2) x = anchor.right + gap;
  else if (anchor.left - gap - w >= M) x = anchor.left - gap - w;
  else {
    x = anchor.left;
    y = anchor.bottom + gap + h <= vh - M ? anchor.bottom + gap : anchor.top - gap - h;
  }
  return { x: Math.max(M, Math.min(x, vw - w - M)), y: Math.max(M, Math.min(y, vh - h - M)) };
}

function ColorWindow({ label, anchor, autoFocus, onClose, ...panel }: Omit<ColorPanelProps, "compact"> & { autoFocus?: boolean; label: string; anchor: React.RefObject<HTMLElement | null>; onClose(refocus: boolean): void }) {
  const win = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [pinned, setPinned] = useState(false);
  const [picking, setPicking] = useState(false);
  const compact = useColor((s) => s.compact);
  const touch = useTouch((s) => s.isTouch);
  const moved = useRef(false);

  useLayoutEffect(() => {
    const fit = () => {
      const el = win.current;
      const a = anchor.current;
      if (!el || !a) return;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      setPos((p) => {
        if (moved.current && p) return { x: Math.max(M, Math.min(p.x, window.innerWidth - w - M)), y: Math.max(M, Math.min(p.y, window.innerHeight - h - M)) };
        return place(a.getBoundingClientRect(), w, h);
      });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(win.current!);
    window.addEventListener("resize", fit);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [anchor, compact, touch]);

  // Solo al abrir con teclado entra el foco (y su anillo); con ratón, dedo o lápiz no.
  const placed = pos !== null;
  useEffect(() => {
    if (autoFocus && placed) win.current?.querySelector<HTMLElement>(".color-area")?.focus({ preventScroll: true });
  }, [autoFocus, placed]);

  useEffect(() => {
    if (pinned || picking) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!win.current?.contains(t) && !anchor.current?.contains(t) && !(t as Element).closest?.(".color-dropper")) onClose(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      e.preventDefault();
      onClose(true);
    };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", esc, true);
    };
  }, [pinned, picking, onClose, anchor]);

  const grab = useRef<{ dx: number; dy: number } | null>(null);
  return createPortal(
    <div
      ref={win}
      className="color-window"
      role="dialog"
      aria-label={label}
      data-testid="color-window"
      data-pinned={pinned || undefined}
      data-picking={picking || undefined}
      style={pos ? { left: pos.x, top: pos.y } : { left: 0, top: 0, visibility: "hidden" }}
      // Los portales propagan eventos por el árbol de React: que no lleguen al lienzo ni al botón que lo abrió.
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={holdTextFocus}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose(true);
        if (!e.metaKey && !e.ctrlKey) e.stopPropagation();
      }}
    >
      <header
        className="color-head"
        data-no-swipe
        onPointerDown={(e) => {
          if ((e.target as Element).closest("button") || !pos) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          grab.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
        }}
        onPointerMove={(e) => {
          if (!grab.current || !win.current) return;
          moved.current = true;
          setPos({
            x: Math.max(M, Math.min(e.clientX - grab.current.dx, window.innerWidth - win.current.offsetWidth - M)),
            y: Math.max(M, Math.min(e.clientY - grab.current.dy, window.innerHeight - win.current.offsetHeight - M)),
          });
        }}
        onPointerUp={() => (grab.current = null)}
        onPointerCancel={() => (grab.current = null)}
      >
        <b>{label}</b>
        <button type="button" className="icon-btn sm" aria-label={compact ? "Ver todo el selector" : "Reducir el selector"} title={compact ? "Ver todo" : "Reducir"} data-testid="color-compact" onClick={() => useColor.getState().set({ compact: !compact })}>
          <Icon name={compact ? "plus" : "minus"} size={16} />
        </button>
        <button type="button" className={"icon-btn sm" + (pinned ? " on" : "")} aria-pressed={pinned} aria-label="Dejar abierto" title="Dejar abierto mientras dibujas" data-testid="color-pin" onClick={() => setPinned(!pinned)}>
          <Icon name="pin" size={16} />
        </button>
        <button type="button" className="icon-btn sm" aria-label="Cerrar" title="Cerrar" data-testid="color-close" onClick={() => onClose(true)}>
          <Icon name="x" size={16} />
        </button>
      </header>
      <div className="color-scroll">
        <ColorPanel
          {...panel}
          compact={compact}
          onPickingChange={setPicking}
        />
      </div>
    </div>,
    document.querySelector(".app") ?? document.body,
  );
}

import { useLayoutEffect, useRef } from "react";
import { reducedMotion } from "../anim/reduced";
import { springTiming } from "../anim/tokens";
import { useApp } from "../store";
import { useContent } from "../content/contentStore";
import { useMotion } from "../motion/motionStore";
import { dragAway } from "./dragAway";

/** Texto y avance (0–1) de la tarea en curso, si la hay. */
export function progressOf(motion: number | null, content: string | null) {
  if (motion !== null) return { text: `Exportando animación ${Math.round(motion * 100)} %`, value: motion };
  if (!content) return null;
  const n = content.match(/(\d+)\s*\/\s*(\d+)/);
  return { text: content, value: n && +n[2] ? +n[1] / +n[2] : 0 };
}

/**
 * §11.2: los avisos viven en una sola cápsula, abajo (no tapan menús ni modos), que cambia de forma de un mensaje
 * al siguiente. Un error se queda por delante de los avisos informativos hasta que se va.
 */
export function StatusCapsule() {
  const toasts = useApp((s) => s.toasts);
  const motion = useMotion((s) => s.exporting);
  const content = useContent((s) => s.busy);
  // §11.3: una tarea larga muestra su avance aquí aunque se esté mirando otra parte; un error va por delante.
  const task = progressOf(motion, content);
  const error = [...toasts].reverse().find((x) => x.kind === "error");
  const t = error ?? (task ? undefined : toasts.at(-1));
  const el = useRef<HTMLDivElement>(null);
  const width = useRef(0);
  useLayoutEffect(() => {
    const box = el.current;
    if (!box) return void (width.current = 0);
    const from = width.current, to = box.offsetWidth;
    width.current = to;
    if (from && from !== to && !reducedMotion()) box.animate([{ width: `${from}px` }, { width: `${to}px` }], springTiming("standard"));
  }, [t?.id, !t && !!task]); // eslint-disable-line react-hooks/exhaustive-deps
  const dismiss = (id: number | string) => useApp.setState({ toasts: useApp.getState().toasts.filter((x) => x.id !== id) });
  return (
    <div className="toasts">
      {!t && task && (
        <div ref={el} role="status" className="toast info progress" data-testid="task-capsule">
          <span className="toast-text">{task.text}</span>
          <span className="toast-bar" style={{ scale: `${task.value} 1` }} aria-hidden />
        </div>
      )}
      {t && (
        <div ref={el} role="status" className={"toast " + t.kind} onClick={() => dismiss(t.id)} onPointerDown={(e) => dragAway(e.nativeEvent, e.currentTarget, () => dismiss(t.id))}>
          <span key={t.id} className="toast-text">
            {t.kind === "info" && /exportad/i.test(t.text) && (
              <svg className="toast-check" viewBox="0 0 24 24" aria-hidden><path d="M4 12.5 9.5 18 20 6.5" /></svg>
            )}
            {t.text}
          </span>
        </div>
      )}
    </div>
  );
}

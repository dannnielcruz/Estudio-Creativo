import { useLayoutEffect, useRef } from "react";
import { reducedMotion } from "../anim/reduced";
import { springTiming } from "../anim/tokens";
import { useApp } from "../store";
import { dragAway } from "./dragAway";

/**
 * §11.2: los avisos viven en una sola cápsula, abajo (no tapan menús ni modos), que cambia de forma de un mensaje
 * al siguiente. Un error se queda por delante de los avisos informativos hasta que se va.
 */
export function StatusCapsule() {
  const toasts = useApp((s) => s.toasts);
  const t = [...toasts].reverse().find((x) => x.kind === "error") ?? toasts.at(-1);
  const el = useRef<HTMLDivElement>(null);
  const width = useRef(0);
  useLayoutEffect(() => {
    const box = el.current;
    if (!box) return void (width.current = 0);
    const from = width.current, to = box.offsetWidth;
    width.current = to;
    if (from && from !== to && !reducedMotion()) box.animate([{ width: `${from}px` }, { width: `${to}px` }], springTiming("standard"));
  }, [t?.id]);
  const dismiss = (id: number | string) => useApp.setState({ toasts: useApp.getState().toasts.filter((x) => x.id !== id) });
  return (
    <div className="toasts">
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

import { project, rubberband, VelocityTracker } from "../anim/gesture";

/** §11.1: la cápsula sigue al dedo hacia abajo (hacia arriba se resiste) y se descarta si el impulso la saca. */
export function dragAway(down: PointerEvent, el: HTMLElement, dismiss: () => void) {
  const speed = new VelocityTracker();
  speed.add(0, down.clientY, down.timeStamp);
  let dy = 0;
  el.setPointerCapture?.(down.pointerId);
  const move = (e: PointerEvent) => {
    dy = e.clientY - down.clientY;
    speed.add(0, e.clientY, e.timeStamp);
    el.style.translate = `0 ${dy < 0 ? rubberband(dy, 48) : dy}px`;
  };
  const up = (e: PointerEvent) => {
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", up);
    el.removeEventListener("pointercancel", up);
    if (e.type === "pointerup" && dy > 4 && dy + project(speed.get(e.timeStamp).y, 0.99) > 40) return dismiss();
    el.style.translate = "";
  };
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
}

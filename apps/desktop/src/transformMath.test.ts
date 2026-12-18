import { describe, expect, it } from "vitest";
import { dragHandle, moveBox, normRot, rotateTo, scaleBox, toDoc, toLocal, type TBox } from "./transformMath";

const box: TBox = { cx: 100, cy: 100, w: 200, h: 100, rot: 0 };
const near = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

describe("transformación libre", () => {
  it("estirar el tirador derecho cambia solo el ancho y deja fijo el borde izquierdo", () => {
    const r = dragHandle(box, { hx: 1, hy: 0 }, 400, 123);
    near(r.w, 400); near(r.h, 100); near(r.cx - r.w / 2, 0);
  });
  it("una esquina estira ancho y alto por separado; con Mayús conserva la proporción", () => {
    const free = dragHandle(box, { hx: 1, hy: 1 }, 300, 250);
    near(free.w, 300); near(free.h, 200); near(free.cx - free.w / 2, 0); near(free.cy - free.h / 2, 50);
    const keep = dragHandle(box, { hx: 1, hy: 1 }, 300, 250, { keep: true });
    near(keep.w / keep.h, 2);
  });
  it("con Alt escala desde el centro", () => {
    const r = dragHandle(box, { hx: 1, hy: 1 }, 250, 175, { center: true });
    near(r.cx, 100); near(r.cy, 100); near(r.w, 300); near(r.h, 150);
  });
  it("cruzar el ancla voltea sin romper y respeta los límites", () => {
    const r = dragHandle(box, { hx: 1, hy: 0 }, -100, 100);
    near(r.w, 100); near(r.cx, -50);
    expect(dragHandle(box, { hx: 1, hy: 0 }, 0, 0).w).toBeGreaterThanOrEqual(1);
  });
  it("funciona con la caja girada", () => {
    const b: TBox = { ...box, rot: 90 };
    const handle = toDoc(b, 100, 0); // tirador derecho girado: queda abajo del centro
    near(handle.x, 100); near(handle.y, 200);
    const r = dragHandle(b, { hx: 1, hy: 0 }, 100, 300); // 100 px más abajo
    near(r.w, 300); near(r.h, 100);
    const back = toLocal(r, 100, 300); near(back.x, 150);
  });
  it("girar sigue al ratón y Mayús ajusta a 15°", () => {
    const start = Math.atan2(0, 100);
    near(rotateTo(box, start, 0, 100, 200).rot, 90);
    near(rotateTo(box, start, 0, 100 + 100 * Math.cos(0.3), 100 + 100 * Math.sin(0.3), true).rot, 15);
    near(normRot(270), -90); near(normRot(-190), 170);
  });
  it("mover y escalar por factores", () => {
    expect(moveBox(box, 5, -5)).toMatchObject({ cx: 105, cy: 95 });
    expect(scaleBox(box, 2, 3, false)).toMatchObject({ w: 400, h: 300 });
    expect(scaleBox(box, 2, 3, true)).toMatchObject({ w: 400, h: 200 });
  });
});

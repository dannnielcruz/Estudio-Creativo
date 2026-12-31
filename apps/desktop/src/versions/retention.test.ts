import { describe, expect, it } from "vitest";
import { planPrune } from "./retention";

const HOUR = 3_600_000, DAY = 24 * HOUR, now = new Date(2026, 11, 31, 18).getTime();
const v = (id: string, ago: number, kind: "auto" | "manual" = "auto", size = 100, docId = "a", hash = id) =>
  ({ id, docId, at: now - ago, kind, bytes: 0, assets: { x: { hash, size, mime: "image/png", width: 1, height: 1 } } });

describe("qué versiones se borran", () => {
  it("del último día conserva todo; de antes, una por día y nada de más de 30 días", () => {
    const list = [v("h1", HOUR), v("h2", 2 * HOUR), v("ayer-tarde", 2 * DAY), v("ayer-temprano", 2 * DAY + HOUR), v("viejo", 40 * DAY), v("nombrada", 40 * DAY, "manual")];
    expect(planPrune(list, { now, budget: 1e9 }).sort()).toEqual(["ayer-temprano", "viejo"]);
  });
  it("si no cabe, quita las automáticas más antiguas antes que las nombradas y nunca la más nueva", () => {
    const list = [v("nueva", HOUR), v("media", 2 * HOUR), v("antigua", 3 * HOUR), v("mia", 4 * HOUR, "manual")];
    expect(planPrune(list, { now, budget: 200 })).toEqual(["antigua", "media"]);
    expect(planPrune(list, { now, budget: 0 })).toEqual(["antigua", "media", "mia"]);
  });
  it("una imagen compartida cuenta una sola vez y la última de cada proyecto se queda", () => {
    const list = [v("a1", HOUR, "auto", 500, "a", "misma"), v("a2", 2 * HOUR, "auto", 500, "a", "misma"), v("b1", 3 * HOUR, "auto", 500, "b")];
    expect(planPrune(list, { now, budget: 1000 })).toEqual([]);
    expect(planPrune(list, { now, budget: 0 })).toEqual(["a2"]);
  });
  it("no borra la que se acaba de protegir", () => {
    const list = [v("x", HOUR), v("antes-de-restaurar", 2 * HOUR)];
    expect(planPrune(list, { now, budget: 0, protect: "antes-de-restaurar" })).toEqual([]);
  });
});
